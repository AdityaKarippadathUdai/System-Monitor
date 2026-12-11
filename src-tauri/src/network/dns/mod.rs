pub mod analytics;
pub mod correlation;
pub mod diagnostics;
pub mod history;
pub mod linux;
pub mod models;
pub mod monitor;
pub mod parser;
pub mod performance;
pub mod servers;
#[cfg(target_os = "windows")]
pub mod windows;

pub use monitor::DnsMonitorManager;

#[cfg(test)]
mod tests {
    use super::analytics::{compute_domain_analytics, compute_domain_details, filter_transactions};
    use super::correlation::DnsCorrelator;
    use super::history::{validate_export_path, DnsHistoryStore};
    use super::linux::{
        parse_resolv_conf, parse_resolvectl_statistics, parse_resolvectl_status,
    };
    use super::models::{
        DnsObservationSource, DnsQueryFilter, DnsServerRole, DnsTransaction, DnsTransactionStatus,
        DnsTransport,
    };
    use super::parser::{extract_dns_messages_from_frame, parse_dns_payload, read_dns_name, DnsParseError};
    use super::performance::{compute_performance, compute_statistics};
    use crate::models::NetworkInterface;
    use std::time::{Duration, Instant};

    fn sample_iface(name: &str, itype: &str) -> NetworkInterface {
        NetworkInterface {
            name: name.to_string(),
            display_name: name.to_string(),
            r#type: itype.to_string(),
            ip4: Some("192.168.1.50".to_string()),
            ip6: None,
            mac: None,
            is_up: true,
            speed_mbps: Some(1000),
            mtu: Some(1500),
            rx_bytes_total: 0,
            tx_bytes_total: 0,
            rx_speed_bytes_sec: 0,
            tx_speed_bytes_sec: 0,
            rx_packets: None,
            tx_packets: None,
            rx_errors: None,
            tx_errors: None,
            rx_dropped: None,
            tx_dropped: None,
            packet_loss_percent: None,
            subnet_mask: None,
            ip6_prefix: None,
            gateway: None,
            dns_servers: Vec::new(),
        }
    }

    fn build_sample_query(tx_id: u16, domain: &str, qtype: u16) -> Vec<u8> {
        super::diagnostics::build_dns_query_packet(tx_id, domain, qtype)
    }

    fn build_sample_a_response(tx_id: u16, domain: &str, ip: [u8; 4], ttl: u32, rcode: u16) -> Vec<u8> {
        let mut pkt = Vec::new();
        pkt.extend_from_slice(&tx_id.to_be_bytes());
        let flags: u16 = 0x8180 | (rcode & 0x0F);
        pkt.extend_from_slice(&flags.to_be_bytes());
        pkt.extend_from_slice(&1u16.to_be_bytes()); // QD=1
        pkt.extend_from_slice(&(if rcode == 0 { 1u16 } else { 0u16 }).to_be_bytes()); // AN
        pkt.extend_from_slice(&0u16.to_be_bytes());
        pkt.extend_from_slice(&0u16.to_be_bytes());

        for lbl in domain.split('.') {
            pkt.push(lbl.len() as u8);
            pkt.extend_from_slice(lbl.as_bytes());
        }
        pkt.push(0);
        pkt.extend_from_slice(&1u16.to_be_bytes()); // A
        pkt.extend_from_slice(&1u16.to_be_bytes()); // IN

        if rcode == 0 {
            pkt.extend_from_slice(&[0xC0, 0x0C]); // compressed pointer to QNAME at offset 12
            pkt.extend_from_slice(&1u16.to_be_bytes()); // A
            pkt.extend_from_slice(&1u16.to_be_bytes()); // IN
            pkt.extend_from_slice(&ttl.to_be_bytes());
            pkt.extend_from_slice(&4u16.to_be_bytes());
            pkt.extend_from_slice(&ip);
        }
        pkt
    }

    #[test]
    fn test_parse_dns_query_and_compressed_response() {
        let q = build_sample_query(0x1234, "api.github.com", 1);
        let parsed_q = parse_dns_payload(&q).expect("valid DNS query");
        assert!(!parsed_q.is_response);
        assert_eq!(parsed_q.transaction_id, 0x1234);
        assert_eq!(parsed_q.questions.len(), 1);
        assert_eq!(parsed_q.questions[0].name, "api.github.com");
        assert_eq!(parsed_q.questions[0].qtype, "A");

        let resp = build_sample_a_response(0x1234, "api.github.com", [140, 82, 121, 6], 60, 0);
        let parsed_r = parse_dns_payload(&resp).expect("valid compressed DNS response");
        assert!(parsed_r.is_response);
        assert_eq!(parsed_r.rcode, "NOERROR");
        assert_eq!(parsed_r.answers.len(), 1);
        assert_eq!(parsed_r.answers[0].name, "api.github.com");
        assert_eq!(parsed_r.answers[0].summary, "140.82.121.6");
        assert_eq!(parsed_r.answers[0].ttl, 60);
    }

    #[test]
    fn test_parse_dns_rejects_compression_loops_and_truncation() {
        // Self-loop pointer at offset 12 -> 0xC00C
        let loop_pkt = vec![
            0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xC0, 0x0C,
            0x00, 0x01, 0x00, 0x01,
        ];
        assert_eq!(read_dns_name(&loop_pkt, 12), Err(DnsParseError::CompressionLoop));
        assert!(matches!(
            parse_dns_payload(&loop_pkt),
            Err(DnsParseError::CompressionLoop)
        ));

        // Too short buffer
        assert!(matches!(
            parse_dns_payload(&[0x00, 0x01]),
            Err(DnsParseError::TooShort)
        ));

        // TC=1 truncated message should parse safely without panicking
        let mut trunc = build_sample_a_response(0x55AA, "large.example.org", [1, 1, 1, 1], 30, 0);
        trunc[2] |= 0x02; // set TC flag
        trunc.truncate(trunc.len() - 4);
        let parsed = parse_dns_payload(&trunc).expect("TC=1 truncated message handled gracefully");
        assert!(parsed.truncated);
    }

    #[test]
    fn test_extract_dns_from_ethernet_ipv4_udp_frame() {
        let dns = build_sample_query(0xCAFE, "example.com", 28);
        let udp_len = (8 + dns.len()) as u16;
        let ip_len = (20 + udp_len) as u16;
        let mut frame = Vec::new();
        // Ethernet (14 B)
        frame.extend_from_slice(&[0xff; 6]);
        frame.extend_from_slice(&[0x11; 6]);
        frame.extend_from_slice(&0x0800u16.to_be_bytes());
        // IPv4 (20 B)
        frame.extend_from_slice(&[0x45, 0x00]);
        frame.extend_from_slice(&ip_len.to_be_bytes());
        frame.extend_from_slice(&[0, 1, 0, 0, 64, 17, 0, 0]);
        frame.extend_from_slice(&[192, 168, 1, 10]);
        frame.extend_from_slice(&[1, 1, 1, 1]);
        // UDP (8 B)
        frame.extend_from_slice(&51234u16.to_be_bytes());
        frame.extend_from_slice(&53u16.to_be_bytes());
        frame.extend_from_slice(&udp_len.to_be_bytes());
        frame.extend_from_slice(&0u16.to_be_bytes());
        frame.extend_from_slice(&dns);

        let msgs = extract_dns_messages_from_frame(1, &frame, &[53]);
        assert_eq!(msgs.len(), 1);
        assert_eq!(msgs[0].src_ip, "192.168.1.10");
        assert_eq!(msgs[0].dst_ip, "1.1.1.1");
        assert_eq!(msgs[0].transport, DnsTransport::Udp);
        assert_eq!(msgs[0].message.questions[0].qtype, "AAAA");
    }

    #[test]
    fn test_correlation_retransmission_rtt_and_timeout() {
        let mut correlator = DnsCorrelator::new(100);
        let t0 = Instant::now();
        let q_wire = super::parser::ExtractedDnsWireMessage {
            src_ip: "10.0.0.5".into(),
            dst_ip: "8.8.8.8".into(),
            src_port: 40001,
            dst_port: 53,
            transport: DnsTransport::Udp,
            message: parse_dns_payload(&build_sample_query(0xABCD, "rust-lang.org", 1)).unwrap(),
        };

        let tx1 = correlator
            .process_wire_message(q_wire.clone(), 1_000, t0, None, DnsObservationSource::PacketCapture)
            .unwrap();
        assert_eq!(tx1.status, DnsTransactionStatus::Pending);
        assert_eq!(tx1.retransmission_count, 0);

        // Retransmission on same tuple increments count cleanly
        let tx_retx = correlator
            .process_wire_message(
                q_wire,
                1_100,
                t0 + Duration::from_millis(100),
                None,
                DnsObservationSource::PacketCapture,
            )
            .unwrap();
        assert_eq!(tx_retx.id, tx1.id);
        assert_eq!(tx_retx.retransmission_count, 1);

        // Matched response computes monotonic RTT
        let r_wire = super::parser::ExtractedDnsWireMessage {
            src_ip: "8.8.8.8".into(),
            dst_ip: "10.0.0.5".into(),
            src_port: 53,
            dst_port: 40001,
            transport: DnsTransport::Udp,
            message: parse_dns_payload(&build_sample_a_response(
                0xABCD,
                "rust-lang.org",
                [13, 224, 1, 2],
                300,
                0,
            ))
            .unwrap(),
        };
        let tx_done = correlator
            .process_wire_message(
                r_wire,
                1_150,
                t0 + Duration::from_millis(150),
                None,
                DnsObservationSource::PacketCapture,
            )
            .unwrap();
        assert_eq!(tx_done.status, DnsTransactionStatus::Completed);
        assert_eq!(tx_done.response_code.as_deref(), Some("NOERROR"));
        assert!((tx_done.response_time_ms.unwrap() - 150.0).abs() < 1.0);
        assert_eq!(tx_done.resolved_ips, vec!["13.224.1.2".to_string()]);
    }

    #[test]
    fn test_analytics_percentiles_and_filtering() {
        let now = 1_700_000_000_000u64;
        let txs = vec![
            DnsTransaction {
                id: 1,
                timestamp_ms: now - 1000,
                response_timestamp_ms: Some(now - 990),
                transaction_id: 1,
                domain: "a.example.com".into(),
                tld: "com".into(),
                query_type: "A".into(),
                query_class: "IN".into(),
                client_ip: Some("192.168.1.2".into()),
                client_port: Some(50000),
                dns_server: "1.1.1.1".into(),
                server_port: Some(53),
                transport: DnsTransport::Udp,
                status: DnsTransactionStatus::Completed,
                response_code: Some("NOERROR".into()),
                response_time_ms: Some(10.0),
                answer_summary: "A 1.2.3.4".into(),
                resolved_ips: vec!["1.2.3.4".into()],
                retransmission_count: 0,
                truncated: false,
                observation_source: DnsObservationSource::PacketCapture,
                interface_name: Some("eth0".into()),
                query_size_bytes: 32,
                response_size_bytes: Some(48),
                min_ttl: Some(60),
                process_name: None,
            },
            DnsTransaction {
                id: 2,
                timestamp_ms: now - 500,
                response_timestamp_ms: Some(now - 250),
                transaction_id: 2,
                domain: "missing.example.org".into(),
                tld: "org".into(),
                query_type: "AAAA".into(),
                query_class: "IN".into(),
                client_ip: Some("192.168.1.2".into()),
                client_port: Some(50001),
                dns_server: "8.8.8.8".into(),
                server_port: Some(53),
                transport: DnsTransport::Udp,
                status: DnsTransactionStatus::Completed,
                response_code: Some("NXDOMAIN".into()),
                response_time_ms: Some(250.0),
                answer_summary: "NXDOMAIN".into(),
                resolved_ips: vec![],
                retransmission_count: 0,
                truncated: false,
                observation_source: DnsObservationSource::PacketCapture,
                interface_name: Some("eth0".into()),
                query_size_bytes: 38,
                response_size_bytes: Some(40),
                min_ttl: None,
                process_name: None,
            },
        ];

        let stats = compute_statistics(&txs, 2, None, now);
        assert_eq!(stats.total_queries_observed, 2);
        assert_eq!(stats.successful_responses, 1);
        assert_eq!(stats.failed_queries, 1);
        assert_eq!(stats.nxdomain_count, 1);
        assert_eq!(stats.avg_response_time_ms, Some(130.0));

        let perf = compute_performance(&txs, "5m", None, None, now);
        assert_eq!(perf.slow_queries_count, 1);
        assert_eq!(perf.min_ms, Some(10.0));
        assert_eq!(perf.max_ms, Some(250.0));

        let dom_analytics = compute_domain_analytics(&txs, "5m", now);
        assert_eq!(dom_analytics.unique_domains, 2);
        assert_eq!(dom_analytics.nxdomain_domains.len(), 1);

        let details = compute_domain_details(&txs, "a.example.com");
        assert_eq!(details.resolved_ips, vec!["1.2.3.4".to_string()]);

        let filtered = filter_transactions(
            &txs,
            &DnsQueryFilter {
                status: Some("nxdomain".into()),
                ..Default::default()
            },
            now,
        );
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].domain, "missing.example.org");
    }

    #[test]
    fn test_linux_resolvectl_and_resolv_conf_parsers() {
        let resolv = "\
# Generated by systemd-resolved
nameserver 127.0.0.53
nameserver 1.1.1.1
search corp.local lan
";
        let (srvs, domains) = parse_resolv_conf(resolv, "/etc/resolv.conf");
        assert_eq!(srvs.len(), 2);
        assert_eq!(srvs[0].role, DnsServerRole::LocalStub);
        assert_eq!(srvs[1].role, DnsServerRole::Upstream);
        assert_eq!(domains, vec!["corp.local", "lan"]);

        let resolvectl_out = "\
Global
       Protocols: +LLMNR +mDNS -DNSOverTLS DNSSEC=no/unsupported
Link 2 (eth0)
    Current Scopes: DNS
Current DNS Server: 9.9.9.9
       DNS Servers: 9.9.9.9 149.112.112.112
        DNS Domain: home.arpa
Link 4 (wg0)
    Current Scopes: DNS
       DNS Servers: 10.64.0.1
";
        let ifaces = vec![
            sample_iface("eth0", "ethernet"),
            sample_iface("wg0", "vpn"),
        ];
        let parsed = parse_resolvectl_status(resolvectl_out, &ifaces);
        assert_eq!(parsed.servers.len(), 3);
        assert!(parsed
            .servers
            .iter()
            .any(|s| s.address == "10.64.0.1" && s.role == DnsServerRole::Vpn));

        let stats_out = "\
Transactions
Current Transactions: 0
Total Transactions: 1200

Cache
Current Cache Size: 42
Cache Hits: 900
Cache Misses: 300
";
        let cache = parse_resolvectl_statistics(stats_out);
        assert!(cache.supported);
        assert_eq!(cache.current_cache_size, Some(42));
        assert_eq!(cache.cache_hits, Some(900));
        assert_eq!(cache.cache_misses, Some(300));
    }

    #[test]
    fn test_export_path_validation_blocks_traversal() {
        assert!(validate_export_path("../secret.csv", "csv").is_err());
        assert!(validate_export_path("dns.exe", "csv").is_err());
        assert!(validate_export_path("/tmp/dns_export.csv", "csv").is_ok());

        let store = DnsHistoryStore::with_storage_path(None);
        assert!(!store.privacy_settings(false).monitoring_enabled);
        assert!(!store.privacy_settings(false).persist_history);
    }
}
