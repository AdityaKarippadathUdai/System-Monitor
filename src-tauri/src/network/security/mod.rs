pub mod alerts;
pub mod allowlist;
pub mod baseline;
pub mod connection_analysis;
pub mod dns_analysis;
pub mod endpoint_history;
pub mod engine;
pub mod models;
pub mod notifications;
pub mod port_monitor;
pub mod rules;
pub mod settings;
pub mod timeline;
pub mod traffic_analysis;

pub use engine::{SecurityEvaluationInput, SecurityMonitorManager};

#[cfg(test)]
mod tests {
    use super::endpoint_history::classify_ip_range;
    use super::models::{
        AllowlistRuleType, IpAddressRange, NewAllowlistRuleInput, SecurityAlertStatus,
        SecurityCategory, SecurityMonitoringState,
    };
    use super::*;
    use crate::network::dns::models::{
        DnsMonitoringState, DnsMonitoringStatus, DnsObservationSource, DnsPrivacySettings,
        DnsServerConfiguration, DnsTransaction, DnsTransactionStatus, DnsTransport,
    };
    use crate::network::models::{
        ConnectionProcess, NetworkAttributionCapabilities, NetworkConnection, NetworkStatistics,
        NetworkTrafficOverview, ProcessIdentity, ProcessNetworkUsage,
    };
    use crate::network::packet_monitor::models::{
        PacketCapturePermissions, PacketCaptureState, PacketCaptureStatus,
    };
    use std::collections::HashMap;

    fn sample_overview(upload_speed: u64, download_speed: u64, active_conns: usize) -> NetworkTrafficOverview {
        NetworkTrafficOverview {
            selected_interface: "eth0".to_string(),
            active_interface: "eth0".to_string(),
            include_virtual: false,
            connection_status: "Connected".to_string(),
            current_ipv4: Some("192.168.1.25".to_string()),
            current_ipv6: None,
            download_speed_bytes_sec: download_speed,
            upload_speed_bytes_sec: upload_speed,
            peak_download_bytes_sec: download_speed,
            peak_upload_bytes_sec: upload_speed,
            total_downloaded_bytes: 100_000,
            total_uploaded_bytes: 50_000,
            session_downloaded_bytes: 100_000,
            session_uploaded_bytes: 50_000,
            active_interfaces_count: 1,
            disconnected_interfaces_count: 0,
            total_interfaces_count: 1,
            active_connections_count: active_conns,
            total_connections_count: active_conns,
            period_totals: HashMap::new(),
            statistics: NetworkStatistics::default(),
            interfaces: Vec::new(),
            capabilities: NetworkAttributionCapabilities {
                level: "full".to_string(),
                per_process_bytes_supported: true,
                is_elevated: false,
                platform_method: "Test Backend".to_string(),
                limitation_reason: None,
                unreadable_process_count: 0,
            },
            timestamp: 1_700_000_000_000,
        }
    }

    fn sample_conn(
        id: &str,
        proc_name: &str,
        protocol: &str,
        local_ip: &str,
        local_port: u16,
        remote_ip: &str,
        remote_port: Option<u16>,
        state: &str,
        is_listening: bool,
    ) -> NetworkConnection {
        NetworkConnection {
            id: id.to_string(),
            pid: Some(4242),
            process_name: proc_name.to_string(),
            executable_path: Some(format!("/usr/bin/{}", proc_name)),
            protocol: protocol.to_string(),
            address_family: "IPv4".to_string(),
            local_address: local_ip.to_string(),
            local_port,
            remote_address: remote_ip.to_string(),
            remote_port,
            state: state.to_string(),
            is_loopback: local_ip.starts_with("127."),
            is_listening,
            interface_name: Some("eth0".to_string()),
            created_at_ms: 1_700_000_000_000,
            duration_seconds: 2,
            last_seen_ms: 1_700_000_000_000,
            status: "current".to_string(),
            rx_bytes_total: None,
            tx_bytes_total: None,
            packets_rx: None,
            packets_tx: None,
            rx_speed_bytes_sec: None,
            tx_speed_bytes_sec: None,
            icon_data_url: None,
            process: Some(ConnectionProcess {
                pid: Some(4242),
                name: proc_name.to_string(),
                executable_path: Some(format!("/usr/bin/{}", proc_name)),
                application_key: proc_name.to_lowercase(),
                instance_key: format!("4242:100:{}", proc_name),
                ..Default::default()
            }),
            security_indicators: Vec::new(),
            inode: None,
        }
    }

    fn sample_dns_status(enabled: bool) -> DnsMonitoringStatus {
        DnsMonitoringStatus {
            state: if enabled {
                DnsMonitoringState::Running
            } else {
                DnsMonitoringState::Disabled
            },
            enabled,
            active_interface: Some("eth0".to_string()),
            capture_backend: "Test Capture".to_string(),
            sharing_packet_capture: false,
            permission_available: true,
            permission_explanation: "OK".to_string(),
            setup_instructions: Vec::new(),
            encrypted_dns_warning: String::new(),
            total_observed: 0,
            retained_in_memory: 0,
            history_stored_count: 0,
            dropped_frames: 0,
            last_error: None,
            started_at_ms: None,
            privacy: DnsPrivacySettings::default(),
        }
    }

    fn sample_dns_servers() -> DnsServerConfiguration {
        DnsServerConfiguration {
            servers: vec![],
            search_domains: vec![],
            local_stub_detected: false,
            stub_addresses: vec![],
            vpn_dns_detected: false,
            encrypted_dns_configured: false,
            encrypted_dns_note: String::new(),
            os_source: "Test".to_string(),
            warnings: vec![],
            timestamp_ms: 1_700_000_000_000,
        }
    }

    fn sample_pkt_status() -> (PacketCaptureStatus, PacketCapturePermissions) {
        (
            PacketCaptureStatus {
                state: PacketCaptureState::Stopped,
                capturing: false,
                display_paused: false,
                active_interface: None,
                active_bpf_filter: None,
                pending_bpf_restart_required: false,
                started_at_ms: None,
                duration_limit_secs: None,
                backend: "Test".to_string(),
                link_layer: None,
                promiscuous: false,
                snaplen: 2048,
                max_packets: 1000,
                max_memory_bytes: 1024 * 1024,
                memory_used_bytes: 0,
                retained_packets: 0,
                total_captured: 0,
                backend_dropped: None,
                app_dropped: 0,
                bpf_filter_supported: true,
                last_error: None,
                warning: None,
            },
            PacketCapturePermissions {
                available: true,
                status: PacketCaptureState::Stopped,
                backend: "Test".to_string(),
                library_loaded: true,
                is_elevated: false,
                has_capture_capability: true,
                bpf_filter_supported: true,
                pcapng_export_supported: true,
                npcap_installed: None,
                dumpcap_available: None,
                explanation: "OK".to_string(),
                setup_instructions: vec![],
                guidance_url: None,
            },
        )
    }

    #[test]
    fn test_rule_deduplication_and_cooldowns() {
        let mut mgr = SecurityMonitorManager::with_storage_paths(None, None);
        let ov = sample_overview(25 * 1024 * 1024, 1_000_000, 5);
        let dns_st = sample_dns_status(false);
        let dns_srv = sample_dns_servers();
        let (pkt_st, pkt_perms) = sample_pkt_status();

        let p1 = mgr.evaluate_tick(SecurityEvaluationInput {
            overview: &ov,
            processes: &[],
            connections: &[],
            new_connection_events: &[],
            dns_status: &dns_st,
            dns_servers: &dns_srv,
            dns_transactions: &[],
            packet_status: &pkt_st,
            packet_permissions: &pkt_perms,
            now_ms: 1_700_000_000_000,
        });
        assert_eq!(p1.new_alerts.len(), 1);
        assert_eq!(p1.notifications.len(), 1);

        // Immediate repeat 5s later deduplicates into the existing active alert & suppresses duplicate OS notification
        let p2 = mgr.evaluate_tick(SecurityEvaluationInput {
            overview: &ov,
            processes: &[],
            connections: &[],
            new_connection_events: &[],
            dns_status: &dns_st,
            dns_servers: &dns_srv,
            dns_transactions: &[],
            packet_status: &pkt_st,
            packet_permissions: &pkt_perms,
            now_ms: 1_700_000_005_000,
        });
        assert_eq!(p2.new_alerts.len(), 0);
        assert_eq!(p2.updated_alerts.len(), 1);
        assert_eq!(p2.updated_alerts[0].occurrence_count, 2);
        assert_eq!(p2.notifications.len(), 0);
    }

    #[test]
    fn test_allowlist_suppression_and_clear_history_preserves_rules() {
        let mut mgr = SecurityMonitorManager::with_storage_paths(None, None);
        mgr.add_allowlist_rule(NewAllowlistRuleInput {
            rule_type: AllowlistRuleType::ProcessIdentity,
            value: "curl".to_string(),
            secondary_value: None,
            protocol: None,
            label: Some("Allow curl".to_string()),
            reason: Some("Authorized CLI".to_string()),
        })
        .expect("allowlist rule added");

        // Broad wildcards must be rejected
        assert!(mgr
            .add_allowlist_rule(NewAllowlistRuleInput {
                rule_type: AllowlistRuleType::Endpoint,
                value: "*".to_string(),
                secondary_value: None,
                protocol: None,
                label: None,
                reason: None,
            })
            .is_err());

        let ov = sample_overview(10_000, 10_000, 1);
        let conn = sample_conn("c1", "curl", "TCP", "192.168.1.25", 52000, "198.51.100.10", Some(23), "ESTABLISHED", false);
        let dns_st = sample_dns_status(false);
        let dns_srv = sample_dns_servers();
        let (pkt_st, pkt_perms) = sample_pkt_status();

        let out = mgr.evaluate_tick(SecurityEvaluationInput {
            overview: &ov,
            processes: &[],
            connections: &[conn],
            new_connection_events: &[],
            dns_status: &dns_st,
            dns_servers: &dns_srv,
            dns_transactions: &[],
            packet_status: &pkt_st,
            packet_permissions: &pkt_perms,
            now_ms: 1_700_000_000_000,
        });
        assert!(out.new_alerts.is_empty());
        assert_eq!(out.overview.statistics.suppressed_events_count, 1);

        // Clearing security history must keep allowlist intact
        let after_clear = mgr.clear_security_history();
        assert_eq!(after_clear.statistics.total_alerts, 0);
        assert_eq!(mgr.get_allowlist().len(), 1);
    }

    #[test]
    fn test_port_monitor_change_detection_and_dns_degradation() {
        let mut mgr = SecurityMonitorManager::with_storage_paths(None, None);
        let ov = sample_overview(1_000, 1_000, 2);
        let dns_st = sample_dns_status(false);
        let dns_srv = sample_dns_servers();
        let (pkt_st, pkt_perms) = sample_pkt_status();

        // Baseline tick with initial listener on 8080 by node
        let l1 = sample_conn("l1", "node", "TCP", "0.0.0.0", 8080, "0.0.0.0", None, "LISTEN", true);
        let tick1 = mgr.evaluate_tick(SecurityEvaluationInput {
            overview: &ov,
            processes: &[],
            connections: &[l1],
            new_connection_events: &[],
            dns_status: &dns_st,
            dns_servers: &dns_srv,
            dns_transactions: &[],
            packet_status: &pkt_st,
            packet_permissions: &pkt_perms,
            now_ms: 1_700_000_000_000,
        });
        assert_eq!(tick1.overview.status.state, SecurityMonitoringState::PartialVisibility);

        // Different process binds same listening port 8080 -> alert generated
        let l2 = sample_conn("l2", "python3", "TCP", "0.0.0.0", 8080, "0.0.0.0", None, "LISTEN", true);
        let tick2 = mgr.evaluate_tick(SecurityEvaluationInput {
            overview: &ov,
            processes: &[],
            connections: &[l2],
            new_connection_events: &[],
            dns_status: &dns_st,
            dns_servers: &dns_srv,
            dns_transactions: &[],
            packet_status: &pkt_st,
            packet_permissions: &pkt_perms,
            now_ms: 1_700_000_010_000,
        });
        assert!(tick2
            .new_alerts
            .iter()
            .any(|a| a.rule_id == "port_process_or_binding_changed" && a.category == SecurityCategory::PortService));
    }

    #[test]
    fn test_alert_lifecycle_notes_and_ip_classification() {
        assert_eq!(classify_ip_range("127.0.0.1"), IpAddressRange::Loopback);
        assert_eq!(classify_ip_range("192.168.1.5"), IpAddressRange::Private);
        assert_eq!(classify_ip_range("169.254.1.2"), IpAddressRange::LinkLocal);
        assert_eq!(classify_ip_range("93.184.216.34"), IpAddressRange::Public);

        let mut mgr = SecurityMonitorManager::with_storage_paths(None, None);
        let ov = sample_overview(30 * 1024 * 1024, 1_000, 1);
        let dns_st = sample_dns_status(true);
        let dns_srv = sample_dns_servers();
        let (pkt_st, pkt_perms) = sample_pkt_status();

        // Populate NXDOMAIN burst >= 12
        let txs: Vec<DnsTransaction> = (0..13)
            .map(|i| DnsTransaction {
                id: i + 1,
                timestamp_ms: 1_700_000_000_000,
                response_timestamp_ms: Some(1_700_000_000_010),
                transaction_id: (100 + i) as u16,
                domain: format!("missing-{}.example.test", i),
                tld: "test".to_string(),
                query_type: "A".to_string(),
                query_class: "IN".to_string(),
                client_ip: Some("192.168.1.25".to_string()),
                client_port: Some(50000),
                dns_server: "1.1.1.1".to_string(),
                server_port: Some(53),
                transport: DnsTransport::Udp,
                status: DnsTransactionStatus::Completed,
                response_code: Some("NXDOMAIN".to_string()),
                response_time_ms: Some(10.0),
                answer_summary: "NXDOMAIN".to_string(),
                resolved_ips: vec![],
                retransmission_count: 0,
                truncated: false,
                observation_source: DnsObservationSource::PacketCapture,
                interface_name: Some("eth0".to_string()),
                query_size_bytes: 40,
                response_size_bytes: Some(40),
                min_ttl: None,
                process_name: None,
            })
            .collect();

        let p = mgr.evaluate_tick(SecurityEvaluationInput {
            overview: &ov,
            processes: &[],
            connections: &[],
            new_connection_events: &[],
            dns_status: &dns_st,
            dns_servers: &dns_srv,
            dns_transactions: &txs,
            packet_status: &pkt_st,
            packet_permissions: &pkt_perms,
            now_ms: 1_700_000_000_000,
        });
        assert!(p.new_alerts.iter().any(|a| a.rule_id == "dns_nxdomain_spike"));
        let alert_id = p.new_alerts[0].id.clone();

        let ack = mgr
            .update_alert_status(&alert_id, "acknowledged", Some("Investigating traffic".to_string()))
            .expect("status updated");
        assert_eq!(ack.status, SecurityAlertStatus::Acknowledged);
        assert_eq!(ack.status_history.len(), 2);

        let noted = mgr.add_alert_note(&alert_id, "Confirmed developer upload").expect("note added");
        assert_eq!(noted.notes.len(), 1);
    }

    #[test]
    fn test_baseline_requires_min_observation_and_unmeasured_process_skipped() {
        let mut mgr = SecurityMonitorManager::with_storage_paths(None, None);
        let mut ov = sample_overview(10 * 1024 * 1024, 1_000, 5);
        ov.capabilities.per_process_bytes_supported = false;
        ov.capabilities.level = "connections_only".to_string();

        let proc_unmeasured = ProcessNetworkUsage {
            pid: 99,
            name: "mystery".to_string(),
            executable_path: None,
            user: None,
            category: "app".to_string(),
            identity: ProcessIdentity::default(),
            icon_data_url: None,
            download_speed_bytes_sec: Some(90_000_000),
            upload_speed_bytes_sec: Some(90_000_000),
            total_downloaded_bytes: None,
            total_uploaded_bytes: None,
            combined_speed_bytes_sec: Some(180_000_000),
            combined_total_bytes: None,
            traffic_share_percent: None,
            is_measured: false,
            measurement_source: "socket_ownership_only".to_string(),
            active_connections: 1,
            total_sockets: 1,
            protocols: vec!["TCP".to_string()],
            status: "active".to_string(),
        };

        let dns_st = sample_dns_status(false);
        let dns_srv = sample_dns_servers();
        let (pkt_st, pkt_perms) = sample_pkt_status();

        let tick = mgr.evaluate_tick(SecurityEvaluationInput {
            overview: &ov,
            processes: &[proc_unmeasured],
            connections: &[],
            new_connection_events: &[],
            dns_status: &dns_st,
            dns_servers: &dns_srv,
            dns_transactions: &[],
            packet_status: &pkt_st,
            packet_permissions: &pkt_perms,
            now_ms: 1_700_000_000_000,
        });
        assert!(!tick.overview.status.baseline_ready);
        assert!(!tick
            .new_alerts
            .iter()
            .any(|a| a.rule_id == "traffic_app_bandwidth_anomaly" || a.rule_id == "traffic_baseline_deviation"));
    }
}
