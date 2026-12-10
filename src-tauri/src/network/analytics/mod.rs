pub mod applications;
pub mod collector;
pub mod conversations;
pub mod devices;
pub mod dns;
pub mod endpoints;
pub mod history;
pub mod models;
pub mod protocols;
pub mod quality;
pub mod reports;
pub mod timeline;
pub mod traffic;
pub mod wifi;

use collector::{resolve_window, AnalyticsInputBundle};
use history::{now_ms, AnalyticsStorage};
use models::{
    AnalyticsFilterQuery, NetworkAnalyticsCoverage, NetworkAnalyticsExportResult,
    NetworkAnalyticsOverview, NetworkAnalyticsReport, NetworkAnalyticsReportRequest,
    NetworkAnalyticsSettings, NetworkAnalyticsSnapshot, NetworkApplicationAnalytics,
    NetworkConversation, NetworkDeviceAnalytics, NetworkDnsAnalytics, NetworkEndpointAnalytics,
    NetworkProtocolStatistics, NetworkQualityAnalytics, NetworkTimelinePoint,
    NetworkTrafficAnalytics, NetworkTrafficSeries, NetworkWifiAnalytics, SavedFilterPayload,
    SavedNetworkFilter,
};
use std::sync::Mutex;

pub struct NetworkAnalyticsEngine {
    storage: Mutex<AnalyticsStorage>,
}

impl NetworkAnalyticsEngine {
    pub fn new() -> Self {
        Self {
            storage: Mutex::new(AnalyticsStorage::new()),
        }
    }

    pub fn settings(&self) -> NetworkAnalyticsSettings {
        self.storage.lock().map(|s| s.settings()).unwrap_or_default()
    }

    pub fn update_settings(&self, next: NetworkAnalyticsSettings) -> NetworkAnalyticsSettings {
        if let Ok(mut guard) = self.storage.lock() {
            guard.update_settings(next)
        } else {
            next
        }
    }

    pub fn resolve_query_window(&self, filter: &Option<AnalyticsFilterQuery>) -> collector::AnalyticsWindow {
        resolve_window(filter, now_ms())
    }

    pub fn snapshots_for_bundle(&self, window: &collector::AnalyticsWindow, iface: &str) -> (Vec<NetworkAnalyticsSnapshot>, Vec<NetworkAnalyticsSnapshot>, u32) {
        if let Ok(guard) = self.storage.lock() {
            let cur = guard.snapshots_in_range(window.start_ms, window.end_ms, iface);
            let prev = guard.snapshots_in_range(window.prev_start_ms, window.prev_end_ms, iface);
            let retention = guard.settings().retention_days;
            (cur, prev, retention)
        } else {
            (Vec::new(), Vec::new(), 30)
        }
    }

    pub fn maybe_record_snapshot(&self, snap: NetworkAnalyticsSnapshot) -> bool {
        if let Ok(mut guard) = self.storage.lock() {
            let cur_ms = now_ms();
            if guard.should_record_snapshot(cur_ms) {
                guard.record_snapshot(snap);
                guard.flush();
                return true;
            }
        }
        false
    }

    pub fn get_overview(&self, bundle: &AnalyticsInputBundle, compare_previous: bool) -> NetworkAnalyticsOverview {
        traffic::build_overview_analytics(bundle, compare_previous)
    }

    pub fn get_traffic(&self, bundle: &AnalyticsInputBundle, compare_previous: bool) -> NetworkTrafficAnalytics {
        traffic::build_traffic_analytics(bundle, compare_previous)
    }

    pub fn get_traffic_series(&self, bundle: &AnalyticsInputBundle) -> NetworkTrafficSeries {
        traffic::build_traffic_series(bundle).0
    }

    pub fn get_protocols(&self, bundle: &AnalyticsInputBundle) -> NetworkProtocolStatistics {
        protocols::build_protocol_analytics(bundle)
    }

    pub fn get_applications(&self, bundle: &AnalyticsInputBundle) -> NetworkApplicationAnalytics {
        applications::build_application_analytics(bundle)
    }

    pub fn get_endpoints(&self, bundle: &AnalyticsInputBundle) -> NetworkEndpointAnalytics {
        endpoints::build_endpoint_analytics(bundle)
    }

    pub fn get_dns(&self, bundle: &AnalyticsInputBundle) -> NetworkDnsAnalytics {
        dns::build_dns_analytics(bundle)
    }

    pub fn get_devices(&self, bundle: &AnalyticsInputBundle) -> NetworkDeviceAnalytics {
        devices::build_device_analytics(bundle)
    }

    pub fn get_wifi(&self, bundle: &AnalyticsInputBundle) -> NetworkWifiAnalytics {
        wifi::build_wifi_analytics(bundle)
    }

    pub fn get_quality(&self, bundle: &AnalyticsInputBundle) -> NetworkQualityAnalytics {
        quality::build_quality_analytics(bundle)
    }

    pub fn get_conversations(&self, bundle: &AnalyticsInputBundle) -> Vec<NetworkConversation> {
        conversations::build_analytics_conversations(bundle)
    }

    pub fn get_timeline(&self, bundle: &AnalyticsInputBundle) -> Vec<NetworkTimelinePoint> {
        timeline::build_analytics_timeline(bundle)
    }

    pub fn get_coverage(&self, bundle: &AnalyticsInputBundle) -> NetworkAnalyticsCoverage {
        let (_, gaps) = traffic::build_traffic_series(bundle);
        collector::compute_coverage(bundle, gaps)
    }

    pub fn generate_report(
        &self,
        bundle: &AnalyticsInputBundle,
        req: &NetworkAnalyticsReportRequest,
    ) -> Result<NetworkAnalyticsReport, String> {
        let report = reports::generate_analytics_report(bundle, req)?;
        if let Ok(mut guard) = self.storage.lock() {
            guard.save_report(report.clone());
        }
        Ok(report)
    }

    pub fn list_reports(&self) -> Vec<NetworkAnalyticsReport> {
        self.storage
            .lock()
            .map(|s| s.list_reports())
            .unwrap_or_default()
    }

    pub fn export_section(
        &self,
        bundle: &AnalyticsInputBundle,
        section: &str,
        format: &str,
        file_path: Option<&str>,
    ) -> Result<NetworkAnalyticsExportResult, String> {
        reports::export_analytics_section(bundle, section, format, file_path)
    }

    pub fn list_saved_filters(&self, scope: Option<&str>) -> Vec<SavedNetworkFilter> {
        self.storage
            .lock()
            .map(|s| s.list_filters(scope))
            .unwrap_or_default()
    }

    pub fn save_filter(
        &self,
        name: String,
        scope: String,
        description: String,
        filter: SavedFilterPayload,
    ) -> SavedNetworkFilter {
        if let Ok(mut guard) = self.storage.lock() {
            guard.save_filter(name, scope, description, filter)
        } else {
            SavedNetworkFilter {
                id: format!("flt-{}", now_ms()),
                name,
                scope,
                description,
                filter,
                created_at_ms: now_ms(),
                updated_at_ms: now_ms(),
            }
        }
    }

    pub fn delete_filter(&self, id: &str) -> bool {
        self.storage
            .lock()
            .map(|mut s| s.delete_filter(id))
            .unwrap_or(false)
    }

    pub fn record_pcap_metadata(&self, metadata: serde_json::Value) {
        if let Ok(mut guard) = self.storage.lock() {
            guard.record_pcap_metadata(metadata);
        }
    }

    pub fn recent_pcap_metadata(&self) -> Vec<serde_json::Value> {
        self.storage
            .lock()
            .map(|s| s.recent_pcap_metadata())
            .unwrap_or_default()
    }

    pub fn clear_history(&self) {
        if let Ok(mut guard) = self.storage.lock() {
            guard.clear_history();
        }
    }

    pub fn flush(&self) {
        if let Ok(mut guard) = self.storage.lock() {
            guard.flush();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::device_discovery::models::{
        DeviceDiscoveryStatistics, DeviceHistory,
    };
    use crate::network::dns::models::{
        DnsMonitoringState, DnsMonitoringStatus, DnsObservationSource, DnsPrivacySettings,
        DnsServerConfiguration, DnsStatistics, DnsTransaction, DnsTransactionStatus, DnsTransport,
    };
    use crate::network::models::{
        NetworkAttributionCapabilities, NetworkAttributionStatus, NetworkConnection,
        NetworkHistoryPoint,
    };
    use crate::network::packet_monitor::models::{
        PacketCaptureState, PacketCaptureStatus, PacketStatistics,
    };
    use crate::network::security::models::SecurityStatistics;
    use crate::network::speed_test::models::*;
    use crate::network::wifi::models::*;

    fn dummy_bundle(now_ms: u64) -> AnalyticsInputBundle {
        AnalyticsInputBundle {
            now_ms,
            window: resolve_window(&None, now_ms),
            selected_interface: "all".to_string(),
            include_virtual: false,
            overview: None,
            interfaces: Vec::new(),
            history_points_current: vec![
                NetworkHistoryPoint {
                    timestamp: now_ms - 600_000,
                    time_label: "00:00".to_string(),
                    download_bytes_sec: 1000,
                    upload_bytes_sec: 500,
                    peak_download_bytes_sec: 1200,
                    peak_upload_bytes_sec: 600,
                    downloaded_delta_bytes: 50_000,
                    uploaded_delta_bytes: 25_000,
                    active_connections: 4,
                },
                NetworkHistoryPoint {
                    timestamp: now_ms - 60_000,
                    time_label: "00:09".to_string(),
                    download_bytes_sec: 2000,
                    upload_bytes_sec: 1000,
                    peak_download_bytes_sec: 2500,
                    peak_upload_bytes_sec: 1100,
                    downloaded_delta_bytes: 100_000,
                    uploaded_delta_bytes: 40_000,
                    active_connections: 6,
                },
            ],
            history_points_prev: Vec::new(),
            connections: vec![NetworkConnection {
                id: "c1".to_string(),
                pid: Some(123),
                process_name: "curl".to_string(),
                executable_path: None,
                protocol: "TCP".to_string(),
                address_family: "IPv4".to_string(),
                local_address: "192.168.1.50".to_string(),
                local_port: 51000,
                remote_address: "1.1.1.1".to_string(),
                remote_port: Some(443),
                state: "ESTABLISHED".to_string(),
                is_loopback: false,
                is_listening: false,
                interface_name: Some("eth0".to_string()),
                created_at_ms: now_ms - 5000,
                duration_seconds: 5,
                last_seen_ms: now_ms,
                status: "current".to_string(),
                rx_bytes_total: None,
                tx_bytes_total: None,
                packets_rx: None,
                packets_tx: None,
                rx_speed_bytes_sec: None,
                tx_speed_bytes_sec: None,
                icon_data_url: None,
                process: None,
                security_indicators: Vec::new(),
                inode: None,
            }],
            listening_sockets: Vec::new(),
            connection_events: Vec::new(),
            processes: Vec::new(),
            apps_current: Vec::new(),
            attribution_status: NetworkAttributionStatus {
                state: "connections_only".to_string(),
                label: "Socket Activity Only".to_string(),
                level: "connections_only".to_string(),
                per_process_bytes_supported: false,
                socket_ownership_supported: true,
                is_elevated: false,
                platform_method: "procfs".to_string(),
                kernel_support: "Socket table available".to_string(),
                limitation_reason: Some("Socket activity only".to_string()),
                remediation_hint: None,
                unreadable_process_count: 0,
            },
            capabilities: NetworkAttributionCapabilities {
                level: "connections_only".to_string(),
                per_process_bytes_supported: false,
                is_elevated: false,
                platform_method: "procfs".to_string(),
                limitation_reason: None,
                unreadable_process_count: 0,
            },
            packet_status: PacketCaptureStatus {
                state: PacketCaptureState::Stopped,
                capturing: false,
                display_paused: false,
                active_interface: None,
                active_bpf_filter: None,
                pending_bpf_restart_required: false,
                started_at_ms: None,
                duration_limit_secs: None,
                backend: "none".to_string(),
                link_layer: None,
                promiscuous: false,
                snaplen: 2048,
                max_packets: 5000,
                max_memory_bytes: 33_554_432,
                memory_used_bytes: 0,
                retained_packets: 0,
                total_captured: 0,
                backend_dropped: None,
                app_dropped: 0,
                bpf_filter_supported: false,
                last_error: None,
                warning: None,
            },
            packet_stats: PacketStatistics::default(),
            packet_recent: Vec::new(),
            wifi_caps: WifiCapabilities {
                status: WifiCapabilityStatus::NoWirelessAdapter,
                status_label: "None".to_string(),
                supported: false,
                can_scan: false,
                radio_enabled: None,
                network_manager_available: None,
                iw_available: None,
                wlan_api_available: None,
                backend: "none".to_string(),
                limitation_reason: None,
                setup_instructions: Vec::new(),
                interfaces: Vec::new(),
            },
            wifi_conn: WifiConnection {
                interface_name: String::new(),
                connected: false,
                status_label: "Disconnected".to_string(),
                ssid: None,
                hidden_ssid: false,
                bssid: None,
                signal_percent: None,
                signal_quality: WifiSignalQuality::Unknown,
                signal_quality_label: "Unknown".to_string(),
                rssi_dbm: None,
                signal_scale_note: String::new(),
                frequency_mhz: None,
                band: WifiBand::Unknown,
                band_label: "Unknown".to_string(),
                channel: None,
                channel_width_mhz: None,
                standard: WifiStandard::Unknown,
                standard_label: "Unknown".to_string(),
                security: WifiSecurity::Unknown,
                security_label: "Unknown".to_string(),
                auth_method: None,
                link_speed_mbps: None,
                rx_rate_mbps: None,
                tx_rate_mbps: None,
                ipv4: None,
                ipv6: None,
                gateway: None,
                dns_servers: Vec::new(),
                vendor: String::new(),
                vendor_is_known: false,
                mac_randomized_or_local: false,
                timestamp_ms: now_ms,
            },
            wifi_networks: Vec::new(),
            wifi_signal_history: WifiSignalHistory {
                interface_name: None,
                range_secs: 300,
                points: Vec::new(),
                current: None,
                min_rssi_dbm: None,
                max_rssi_dbm: None,
                avg_rssi_dbm: None,
                avg_signal_percent: None,
                scale_note: String::new(),
            },
            wifi_bands: WifiBandStatistics {
                bands: Vec::new(),
                total_networks: 0,
                unknown_band_count: 0,
                supports_6ghz: None,
                note: String::new(),
                timestamp_ms: now_ms,
            },
            wifi_channels: WifiChannelAnalysis {
                channels_24ghz: Vec::new(),
                channels_5ghz: Vec::new(),
                channels_6ghz: Vec::new(),
                unknown_frequency_count: 0,
                recommended_24ghz_channels: vec![1, 6, 11],
                methodology_note: String::new(),
                regional_note: String::new(),
                timestamp_ms: now_ms,
            },
            wifi_history: WifiHistoryResponse {
                period: "24h".to_string(),
                retention_days: 7,
                total_entries: 0,
                currently_observed_count: 0,
                entries: Vec::new(),
                privacy_note: String::new(),
            },
            dns_status: DnsMonitoringStatus {
                state: DnsMonitoringState::Disabled,
                enabled: false,
                active_interface: None,
                capture_backend: "none".to_string(),
                sharing_packet_capture: false,
                permission_available: false,
                permission_explanation: String::new(),
                setup_instructions: Vec::new(),
                encrypted_dns_warning: String::new(),
                total_observed: 0,
                retained_in_memory: 0,
                history_stored_count: 0,
                dropped_frames: 0,
                last_error: None,
                started_at_ms: None,
                privacy: DnsPrivacySettings::default(),
            },
            dns_servers: DnsServerConfiguration {
                servers: Vec::new(),
                search_domains: Vec::new(),
                local_stub_detected: false,
                stub_addresses: Vec::new(),
                vpn_dns_detected: false,
                encrypted_dns_configured: false,
                encrypted_dns_note: String::new(),
                os_source: "test".to_string(),
                warnings: Vec::new(),
                timestamp_ms: now_ms,
            },
            dns_stats: DnsStatistics {
                total_queries_observed: 0,
                queries_per_sec: 0.0,
                successful_responses: 0,
                failed_queries: 0,
                nxdomain_count: 0,
                servfail_count: 0,
                refused_count: 0,
                timeout_count: 0,
                pending_count: 0,
                retransmission_count: 0,
                avg_response_time_ms: None,
                slowest_response_time_ms: None,
                unique_domains_count: 0,
                active_dns_servers_count: 0,
                rcode_breakdown: Vec::new(),
                query_type_breakdown: Vec::new(),
                transport_breakdown: Vec::new(),
                cache_summary_available: false,
                cache_hits: None,
                cache_misses: None,
                cache_current_size: None,
                observation_note: String::new(),
                timestamp_ms: now_ms,
            },
            dns_queries: vec![DnsTransaction {
                id: 1,
                timestamp_ms: now_ms - 10_000,
                response_timestamp_ms: Some(now_ms - 9_985),
                transaction_id: 0x1234,
                domain: "example.com".to_string(),
                tld: "com".to_string(),
                query_type: "A".to_string(),
                query_class: "IN".to_string(),
                client_ip: Some("192.168.1.50".to_string()),
                client_port: Some(50000),
                dns_server: "1.1.1.1".to_string(),
                server_port: Some(53),
                transport: DnsTransport::Udp,
                status: DnsTransactionStatus::Completed,
                response_code: Some("NOERROR".to_string()),
                response_time_ms: Some(15.0),
                answer_summary: "93.184.216.34".to_string(),
                resolved_ips: vec!["93.184.216.34".to_string()],
                retransmission_count: 0,
                truncated: false,
                observation_source: DnsObservationSource::PacketCapture,
                interface_name: None,
                query_size_bytes: 40,
                response_size_bytes: Some(56),
                min_ttl: Some(300),
                process_name: None,
            }],
            security_stats: SecurityStatistics::default(),
            security_alerts: Vec::new(),
            security_endpoints: Vec::new(),
            speed_dashboard: NetworkQualityDashboard {
                active_interface: "all".to_string(),
                connection_status: "Connected".to_string(),
                latest_speed_test: None,
                progress: SpeedTestProgress {
                    run_id: String::new(),
                    stage: SpeedTestStage::Idle,
                    stage_label: "Idle".to_string(),
                    percent_complete: 0.0,
                    server_name: None,
                    current_download_mbps: None,
                    current_upload_mbps: None,
                    current_latency_ms: None,
                    download_latency_ms: None,
                    upload_latency_ms: None,
                    bytes_downloaded: 0,
                    bytes_uploaded: 0,
                    elapsed_secs: 0.0,
                    is_running: false,
                    warning: None,
                },
                latency_stats: LatencyStatistics {
                    window: "24h".to_string(),
                    target_id: None,
                    method: None,
                    current_ms: None,
                    avg_ms: None,
                    min_ms: None,
                    max_ms: None,
                    median_ms: None,
                    p95_ms: None,
                    sample_count: 0,
                    valid_count: 0,
                    failed_count: 0,
                    points: Vec::new(),
                },
                jitter: JitterMeasurement {
                    window: "24h".to_string(),
                    current_jitter_ms: None,
                    avg_jitter_ms: None,
                    max_jitter_ms: None,
                    sample_count: 0,
                    method_note: String::new(),
                    points: Vec::new(),
                },
                packet_loss: PacketLossMeasurement {
                    session_id: String::new(),
                    running: false,
                    target: "1.1.1.1".to_string(),
                    method: LatencyMethod::Tcp,
                    probes_sent: 0,
                    probes_received: 0,
                    probes_timed_out: 0,
                    packet_loss_percent: None,
                    started_at_ms: None,
                    last_updated_ms: None,
                    last_rtt_ms: None,
                    caveat: String::new(),
                    history: Vec::new(),
                },
                stability: NetworkStabilityStatus {
                    state: NetworkStabilityState::Connected,
                    label: "Connected".to_string(),
                    gateway_reachable: None,
                    dns_available: None,
                    internet_reachable: None,
                    consecutive_failures: 0,
                    interruption_count: 0,
                    uptime_percent: None,
                    last_interruption_ms: None,
                    last_recovery_secs: None,
                    total_probes: 0,
                    target_statuses: Vec::new(),
                    recent_events: Vec::new(),
                    disclaimer: String::new(),
                },
                quality_score: NetworkQualityScore {
                    score: None,
                    label: QualityScoreLabel::InsufficientData,
                    available: false,
                    missing_metrics: Vec::new(),
                    latency_component: None,
                    jitter_component: None,
                    packet_loss_component: None,
                    stability_component: None,
                    weights: QualityScoreWeights::default(),
                    formula_note: String::new(),
                    disclaimer: String::new(),
                    calculated_at_ms: now_ms,
                },
                servers: Vec::new(),
                selected_server_id: None,
                active_targets: Vec::new(),
                settings: NetworkMonitoringSettings::default(),
                timestamp_ms: now_ms,
            },
            speed_history: NetworkQualityHistory {
                period: "24h".to_string(),
                speed_tests: Vec::new(),
                latency_samples_count: 0,
                latency_series: Vec::new(),
                jitter_series: Vec::new(),
                packet_loss_series: Vec::new(),
                stability_events: Vec::new(),
                data_file_path: String::new(),
                retention_days: 30,
            },
            device_stats: DeviceDiscoveryStatistics::default(),
            device_list: Vec::new(),
            device_history: DeviceHistory {
                period: "24h".to_string(),
                events: Vec::new(),
                points: Vec::new(),
                total_events: 0,
                retention_days: 30,
                disclaimer: String::new(),
            },
            snapshots_current: Vec::new(),
            snapshots_prev: Vec::new(),
            retention_days: 30,
        }
    }

    #[test]
    fn traffic_series_marks_sampling_gaps() {
        let now = 1_700_000_000_000u64;
        let bundle = dummy_bundle(now);
        let (series, gaps) = traffic::build_traffic_series(&bundle);
        assert_eq!(series.points.len(), 2);
        assert!(gaps >= 1);
        assert!(series.points[1].has_data_gap);
    }

    #[test]
    fn endpoints_keep_packet_bytes_none_without_packet_capture() {
        let now = 1_700_000_000_000u64;
        let bundle = dummy_bundle(now);
        let ep = endpoints::build_endpoint_analytics(&bundle);
        assert_eq!(ep.total_unique_endpoints, 1);
        assert!(ep.endpoints[0].packet_bytes_observed.is_none());
    }

    #[test]
    fn overview_aggregates_dns_and_comparison() {
        let now = 1_700_000_000_000u64;
        let bundle = dummy_bundle(now);
        let ov = traffic::build_overview_analytics(&bundle, true);
        assert_eq!(ov.dns_total_queries, 1);
        assert_eq!(ov.dns_median_latency_ms, Some(15.0));
        assert!(ov.comparison.is_some());
        assert_eq!(ov.comparison.unwrap().downloaded_bytes.trend, "unavailable");
    }
}
