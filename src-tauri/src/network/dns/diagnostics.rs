use super::models::{
    DnsDiagnosticItem, DnsDiagnosticStatus, DnsDiagnosticsReport, DnsObservationSource,
    DnsServerConfiguration,
};
use super::parser::parse_dns_payload;
use std::net::{IpAddr, SocketAddr, TcpStream, UdpSocket};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub fn build_passive_diagnostics(config: &DnsServerConfiguration) -> DnsDiagnosticsReport {
    let mut passive_checks = Vec::new();

    // 1. Configured DNS servers present
    if config.servers.is_empty() {
        passive_checks.push(DnsDiagnosticItem {
            id: "configured-servers".to_string(),
            name: "Configured DNS Servers".to_string(),
            category: "Configuration".to_string(),
            status: DnsDiagnosticStatus::Failed,
            summary: "No DNS servers discovered".to_string(),
            details: "No DNS resolver addresses were found from the operating system configuration."
                .to_string(),
            target: None,
            latency_ms: None,
            observation_source: DnsObservationSource::OsApi,
        });
    } else {
        let preview: Vec<String> = config
            .servers
            .iter()
            .take(4)
            .map(|s| s.address.clone())
            .collect();
        passive_checks.push(DnsDiagnosticItem {
            id: "configured-servers".to_string(),
            name: "Configured DNS Servers".to_string(),
            category: "Configuration".to_string(),
            status: DnsDiagnosticStatus::Passed,
            summary: format!("{} server(s) configured ({})", config.servers.len(), preview.join(", ")),
            details: format!("Discovered via {}.", config.os_source),
            target: preview.first().cloned(),
            latency_ms: None,
            observation_source: DnsObservationSource::OsApi,
        });
    }

    // 2. OS DNS configuration availability
    passive_checks.push(DnsDiagnosticItem {
        id: "os-config-availability".to_string(),
        name: "OS DNS Configuration Access".to_string(),
        category: "System".to_string(),
        status: if config.os_source != "unavailable" {
            DnsDiagnosticStatus::Passed
        } else {
            DnsDiagnosticStatus::Warning
        },
        summary: format!("Source: {}", config.os_source),
        details: if config.os_source != "unavailable" {
            "Operating system resolver configuration was read safely in read-only mode.".to_string()
        } else {
            "Could not query OS resolver configuration sources.".to_string()
        },
        target: None,
        latency_ms: None,
        observation_source: DnsObservationSource::OsApi,
    });

    // 3. Local stub resolver detection
    passive_checks.push(DnsDiagnosticItem {
        id: "local-stub-resolver".to_string(),
        name: "Local Stub Resolver".to_string(),
        category: "Routing".to_string(),
        status: if config.local_stub_detected {
            DnsDiagnosticStatus::Warning
        } else {
            DnsDiagnosticStatus::Passed
        },
        summary: if config.local_stub_detected {
            format!("Local stub detected ({})", config.stub_addresses.join(", "))
        } else {
            "Direct upstream / interface DNS (no local loopback stub)".to_string()
        },
        details: if config.local_stub_detected {
            "Local stub resolvers receive queries on loopback and forward upstream on physical/VPN interfaces. Inspecting only loopback may miss upstream hops."
                .to_string()
        } else {
            "Queries are dispatched directly to configured interface or upstream resolvers."
                .to_string()
        },
        target: config.stub_addresses.first().cloned(),
        latency_ms: None,
        observation_source: DnsObservationSource::OsApi,
    });

    // 4. VPN DNS configuration
    passive_checks.push(DnsDiagnosticItem {
        id: "vpn-dns".to_string(),
        name: "VPN DNS Detection".to_string(),
        category: "Tunnel".to_string(),
        status: if config.vpn_dns_detected {
            DnsDiagnosticStatus::Warning
        } else {
            DnsDiagnosticStatus::Passed
        },
        summary: if config.vpn_dns_detected {
            "VPN tunnel DNS server detected".to_string()
        } else {
            "No VPN-specific DNS interface detected".to_string()
        },
        details: if config.vpn_dns_detected {
            "A VPN interface specifies DNS servers. Queries inside an encrypted VPN tunnel are only visible on the virtual tunnel interface if plaintext."
                .to_string()
        } else {
            "DNS servers are associated with standard interfaces or global OS configuration."
                .to_string()
        },
        target: None,
        latency_ms: None,
        observation_source: DnsObservationSource::OsApi,
    });

    // 5. Encrypted DNS detection
    passive_checks.push(DnsDiagnosticItem {
        id: "encrypted-dns".to_string(),
        name: "Encrypted DNS (DoT/DoH/DoQ)".to_string(),
        category: "Visibility".to_string(),
        status: if config.encrypted_dns_configured {
            DnsDiagnosticStatus::Warning
        } else {
            DnsDiagnosticStatus::NotTested
        },
        summary: if config.encrypted_dns_configured {
            "OS-level encrypted DNS (DoT/DoH) is active".to_string()
        } else {
            "No OS-level DoT/DoH enforcement reported (browser DoH may still apply)".to_string()
        },
        details: config.encrypted_dns_note.clone(),
        target: None,
        latency_ms: None,
        observation_source: DnsObservationSource::OsApi,
    });

    DnsDiagnosticsReport {
        timestamp_ms: now_ms(),
        passive_checks,
        active_tests: vec![DnsDiagnosticItem {
            id: "active-probe-ready".to_string(),
            name: "On-Demand DNS Probe".to_string(),
            category: "Active Test".to_string(),
            status: DnsDiagnosticStatus::NotTested,
            summary: "Not tested yet (opt-in on user click)".to_string(),
            details:
                "Active DNS diagnostics never run automatically in the background. Click 'Run Diagnostic Tests' to test UDP/TCP reachability, IPv4/IPv6 resolution, and NXDOMAIN handling."
                    .to_string(),
            target: None,
            latency_ms: None,
            observation_source: DnsObservationSource::DiagnosticProbe,
        }],
        encrypted_dns_notice: config.encrypted_dns_note.clone(),
    }
}

/// Runs user-initiated, single-shot diagnostic DNS queries against a configured or validated DNS server IP.
/// Strictly read-only: never modifies OS settings or runs continuous background probes.
pub fn run_active_dns_tests(
    target_server: Option<&str>,
    test_domain: Option<&str>,
    config: &DnsServerConfiguration,
) -> Result<Vec<DnsDiagnosticItem>, String> {
    let server_ip_str = match target_server.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(s) => s.to_string(),
        None => config
            .servers
            .iter()
            .find(|s| s.is_primary)
            .or_else(|| config.servers.first())
            .map(|s| s.address.clone())
            .ok_or_else(|| "No DNS server IP is available or specified to test.".to_string())?,
    };

    let server_ip: IpAddr = server_ip_str
        .parse()
        .map_err(|_| format!("Invalid DNS server IP address '{}'.", server_ip_str))?;

    let domain = validate_test_domain(test_domain.unwrap_or("example.com"))?;
    let socket_addr = SocketAddr::new(server_ip, 53);

    let mut results = Vec::new();

    // Test 1: UDP Port 53 Reachability & IPv4 A Query
    results.push(probe_udp_dns(
        "udp-a-resolution",
        &format!("UDP/53 IPv4 (A) Resolution ({})", domain),
        socket_addr,
        &domain,
        1,
    ));

    // Test 2: UDP Port 53 IPv6 AAAA Query
    results.push(probe_udp_dns(
        "udp-aaaa-resolution",
        &format!("UDP/53 IPv6 (AAAA) Resolution ({})", domain),
        socket_addr,
        &domain,
        28,
    ));

    // Test 3: TCP Port 53 Reachability
    results.push(probe_tcp_dns(socket_addr, &domain));

    // Test 4: RFC 6761 .invalid NXDOMAIN Validation
    results.push(probe_nxdomain_check(socket_addr));

    Ok(results)
}

fn validate_test_domain(raw: &str) -> Result<String, String> {
    let cleaned = raw.trim().trim_end_matches('.').to_ascii_lowercase();
    if cleaned.is_empty() || cleaned.len() > 253 {
        return Err("Test domain length must be between 1 and 253 characters.".to_string());
    }
    if !cleaned
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
    {
        return Err("Test domain contains unsupported characters.".to_string());
    }
    Ok(cleaned)
}

pub fn build_dns_query_packet(tx_id: u16, domain: &str, qtype: u16) -> Vec<u8> {
    let mut pkt = Vec::with_capacity(64);
    pkt.extend_from_slice(&tx_id.to_be_bytes());
    pkt.extend_from_slice(&0x0100u16.to_be_bytes()); // RD=1 standard query
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QDCOUNT=1
    pkt.extend_from_slice(&0u16.to_be_bytes());
    pkt.extend_from_slice(&0u16.to_be_bytes());
    pkt.extend_from_slice(&0u16.to_be_bytes());

    for label in domain.split('.').filter(|l| !l.is_empty()) {
        let bytes = label.as_bytes();
        let len = bytes.len().min(63) as u8;
        pkt.push(len);
        pkt.extend_from_slice(&bytes[..len as usize]);
    }
    pkt.push(0); // Root terminator
    pkt.extend_from_slice(&qtype.to_be_bytes());
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QCLASS=IN
    pkt
}

fn probe_udp_dns(
    id: &str,
    name: &str,
    target: SocketAddr,
    domain: &str,
    qtype: u16,
) -> DnsDiagnosticItem {
    let bind_addr: SocketAddr = if target.is_ipv6() {
        "[::]:0".parse().unwrap()
    } else {
        "0.0.0.0:0".parse().unwrap()
    };

    let Ok(sock) = UdpSocket::bind(bind_addr) else {
        return DnsDiagnosticItem {
            id: id.to_string(),
            name: name.to_string(),
            category: "Resolution".to_string(),
            status: DnsDiagnosticStatus::Unsupported,
            summary: "Local UDP socket unavailable for address family".to_string(),
            details: format!("Could not bind local UDP socket to test {}", target),
            target: Some(target.ip().to_string()),
            latency_ms: None,
            observation_source: DnsObservationSource::DiagnosticProbe,
        };
    };

    let _ = sock.set_read_timeout(Some(Duration::from_millis(1800)));
    let _ = sock.set_write_timeout(Some(Duration::from_millis(1000)));

    let tx_id = (now_ms() & 0xFFFF) as u16 ^ (qtype.wrapping_mul(17));
    let query = build_dns_query_packet(tx_id, domain, qtype);
    let started = Instant::now();

    if let Err(e) = sock.send_to(&query, target) {
        return DnsDiagnosticItem {
            id: id.to_string(),
            name: name.to_string(),
            category: "Resolution".to_string(),
            status: DnsDiagnosticStatus::Failed,
            summary: format!("Failed to send UDP query: {}", e),
            details: format!("UDP query to {} failed before transmission.", target),
            target: Some(target.ip().to_string()),
            latency_ms: None,
            observation_source: DnsObservationSource::DiagnosticProbe,
        };
    }

    let mut buf = [0u8; 2048];
    match sock.recv_from(&mut buf) {
        Ok((n, _)) => {
            let rtt = ((started.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0;
            match parse_dns_payload(&buf[..n]) {
                Ok(msg) if msg.transaction_id == tx_id => {
                    let ans = if msg.answers.is_empty() {
                        format!("{} (0 answers)", msg.rcode)
                    } else {
                        let first: Vec<String> = msg
                            .answers
                            .iter()
                            .take(2)
                            .map(|a| a.summary.clone())
                            .collect();
                        format!("{} ({})", msg.rcode, first.join(", "))
                    };
                    let status = if msg.rcode == "NOERROR" {
                        DnsDiagnosticStatus::Passed
                    } else if msg.rcode == "NXDOMAIN" {
                        DnsDiagnosticStatus::Warning
                    } else {
                        DnsDiagnosticStatus::Failed
                    };
                    DnsDiagnosticItem {
                        id: id.to_string(),
                        name: name.to_string(),
                        category: "Resolution".to_string(),
                        status,
                        summary: format!("{} in {:.2} ms", ans, rtt),
                        details: format!(
                            "Received valid DNS response from {} over UDP/53 (AA={}, TC={}, RA={}).",
                            target.ip(),
                            msg.authoritative_answer,
                            msg.truncated,
                            msg.recursion_available
                        ),
                        target: Some(target.ip().to_string()),
                        latency_ms: Some(rtt),
                        observation_source: DnsObservationSource::DiagnosticProbe,
                    }
                }
                _ => DnsDiagnosticItem {
                    id: id.to_string(),
                    name: name.to_string(),
                    category: "Resolution".to_string(),
                    status: DnsDiagnosticStatus::Warning,
                    summary: "Unexpected or mismatched UDP DNS payload".to_string(),
                    details: format!("Received {} bytes from {} but transaction ID or DNS format did not match.", n, target),
                    target: Some(target.ip().to_string()),
                    latency_ms: Some(rtt),
                    observation_source: DnsObservationSource::DiagnosticProbe,
                },
            }
        }
        Err(e) => DnsDiagnosticItem {
            id: id.to_string(),
            name: name.to_string(),
            category: "Resolution".to_string(),
            status: DnsDiagnosticStatus::Failed,
            summary: format!("No UDP DNS response within timeout ({})", e),
            details: format!(
                "UDP/53 probe to {} timed out or was blocked (firewall/network/server down).",
                target
            ),
            target: Some(target.ip().to_string()),
            latency_ms: None,
            observation_source: DnsObservationSource::DiagnosticProbe,
        },
    }
}

fn probe_tcp_dns(target: SocketAddr, domain: &str) -> DnsDiagnosticItem {
    use std::io::{Read, Write};

    let started = Instant::now();
    match TcpStream::connect_timeout(&target, Duration::from_millis(1800)) {
        Ok(mut stream) => {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(1800)));
            let _ = stream.set_write_timeout(Some(Duration::from_millis(1000)));
            let tx_id = ((now_ms() & 0xFFFF) as u16) ^ 0x5A5A;
            let payload = build_dns_query_packet(tx_id, domain, 1);
            let mut framed = Vec::with_capacity(payload.len() + 2);
            framed.extend_from_slice(&(payload.len() as u16).to_be_bytes());
            framed.extend_from_slice(&payload);

            if stream.write_all(&framed).is_err() {
                return DnsDiagnosticItem {
                    id: "tcp-53-reachability".to_string(),
                    name: "TCP/53 DNS Transport Check".to_string(),
                    category: "Reachability".to_string(),
                    status: DnsDiagnosticStatus::Warning,
                    summary: "TCP connected but query write failed".to_string(),
                    details: format!("TCP/53 connection opened to {}, then failed writing.", target),
                    target: Some(target.ip().to_string()),
                    latency_ms: None,
                    observation_source: DnsObservationSource::DiagnosticProbe,
                };
            }

            let mut len_buf = [0u8; 2];
            if stream.read_exact(&mut len_buf).is_ok() {
                let msg_len = (u16::from_be_bytes(len_buf) as usize).min(4096);
                let mut msg_buf = vec![0u8; msg_len];
                if stream.read_exact(&mut msg_buf).is_ok() {
                    let rtt =
                        ((started.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0;
                    if let Ok(msg) = parse_dns_payload(&msg_buf) {
                        return DnsDiagnosticItem {
                            id: "tcp-53-reachability".to_string(),
                            name: "TCP/53 DNS Transport Check".to_string(),
                            category: "Reachability".to_string(),
                            status: DnsDiagnosticStatus::Passed,
                            summary: format!("TCP/53 responded ({}) in {:.2} ms", msg.rcode, rtt),
                            details: format!(
                                "DNS over TCP/53 succeeded against {}. Large/truncated responses can fall back to TCP cleanly.",
                                target.ip()
                            ),
                            target: Some(target.ip().to_string()),
                            latency_ms: Some(rtt),
                            observation_source: DnsObservationSource::DiagnosticProbe,
                        };
                    }
                }
            }

            let rtt = ((started.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0;
            DnsDiagnosticItem {
                id: "tcp-53-reachability".to_string(),
                name: "TCP/53 DNS Transport Check".to_string(),
                category: "Reachability".to_string(),
                status: DnsDiagnosticStatus::Warning,
                summary: "TCP/53 connected, response incomplete".to_string(),
                details: format!("Connected to {}, but full DNS/TCP response was not read.", target),
                target: Some(target.ip().to_string()),
                latency_ms: Some(rtt),
                observation_source: DnsObservationSource::DiagnosticProbe,
            }
        }
        Err(e) => DnsDiagnosticItem {
            id: "tcp-53-reachability".to_string(),
            name: "TCP/53 DNS Transport Check".to_string(),
            category: "Reachability".to_string(),
            status: DnsDiagnosticStatus::Warning,
            summary: format!("TCP/53 unreachable ({})", e),
            details: format!(
                "Could not open TCP/53 to {}. Some stub resolvers or firewalls only permit UDP/53.",
                target
            ),
            target: Some(target.ip().to_string()),
            latency_ms: None,
            observation_source: DnsObservationSource::DiagnosticProbe,
        },
    }
}

fn probe_nxdomain_check(target: SocketAddr) -> DnsDiagnosticItem {
    let probe = probe_udp_dns(
        "nxdomain-handling",
        "NXDOMAIN Handling Check (RFC 6761 .invalid)",
        target,
        "sysmon-nxdomain-check.invalid",
        1,
    );
    let mut out = probe;
    if out.summary.starts_with("NXDOMAIN") {
        out.status = DnsDiagnosticStatus::Passed;
        out.details = format!(
            "Resolver {} properly returned NXDOMAIN for the reserved .invalid test domain (no wildcard DNS hijacking detected).",
            target.ip()
        );
    } else if out.summary.starts_with("NOERROR") {
        out.status = DnsDiagnosticStatus::Warning;
        out.details = format!(
            "Resolver {} returned NOERROR for a reserved .invalid domain, which may indicate DNS interception or synthetic responses.",
            target.ip()
        );
    }
    out
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
