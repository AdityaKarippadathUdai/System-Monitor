use crate::cpu::CpuMonitor;
use crate::disk::DiskMonitor;
use crate::gpu::GpuMonitor;
use crate::memory::collect_memory_stats;
use crate::models::{KillResult, NetworkInterface, ProcessInfo, SystemOverview};
use crate::network::device_discovery::models::{
    DeviceDetails, DeviceDiscoveryDashboard, DeviceDiscoveryInterface, DeviceDiscoveryPermissions,
    DeviceDiscoverySettings, DeviceDiscoveryStatistics, DeviceDiscoveryStatus, DeviceExportResult,
    DeviceExportScope, DeviceFilter, DeviceHistory, DeviceUpdateInput, NetworkDevice,
    OuiImportResult,
};
use crate::network::device_discovery::DeviceDiscoveryEngine;
use crate::network::dns::models::{
    DnsCacheInfo, DnsDiagnosticsReport, DnsDomainAnalytics, DnsDomainDetails, DnsExportResult,
    DnsHistoryResponse, DnsMonitoringStatus, DnsPerformanceMetrics, DnsPrivacySettings,
    DnsQueryFilter, DnsServerConfiguration, DnsStatistics, DnsStreamBatch, DnsTransaction,
    DnsTransactionDetails,
};
use crate::network::dns::DnsMonitorManager;
use crate::network::models::{
    ApplicationNetworkSummary, ConnectionDetails, ConnectionHistoryResponse,
    ConnectionMonitoringStatus, ConnectionStatistics, ConnectionsStreamPayload,
    NetworkAttributionStatus, NetworkConnection, NetworkHistoryResponse, NetworkInterfaceDetails,
    NetworkStatistics, NetworkTrafficOverview, ProcessNetworkDetails, ProcessNetworkHistory,
    ProcessNetworkStreamPayload, ProcessNetworkUsage,
};
use crate::network::packet_monitor::filters::BpfValidationResult;
use crate::network::packet_monitor::models::{
    PacketCaptureConfig, PacketCaptureInterface, PacketCapturePermissions, PacketCaptureStatus,
    PacketDetails, PacketExportProgress, PacketExportResult, PacketFilter, PacketMetadata,
    PacketStatistics, PacketStreamBatch,
};
use crate::network::packet_monitor::PacketCaptureManager;
use crate::network::wifi::models::{
    WifiAccessPointDetails, WifiBandStatistics, WifiCapabilities, WifiChannelAnalysis,
    WifiConnection, WifiHistoryResponse, WifiInterface, WifiNetwork, WifiScanResult, WifiScanStatus,
    WifiSecurityGuideItem, WifiSignalHistory, WifiSignalMeasurement,
};
use crate::network::wifi::security::build_security_guide;
use crate::network::wifi::WifiManager;
use crate::network::security::models::{
    AllowlistRule, EndpointDetails, ListeningPortRecord, MonitoredEndpoint, NetworkAnomaly,
    NewAllowlistRuleInput, PortClassification, PortSecuritySnapshot, SecurityAlert,
    SecurityAlertDetails, SecurityAlertFilter, SecurityBaseline, SecurityDetectionRule,
    SecurityEvent, SecurityEventFilter, SecurityExportResult, SecurityMonitoringStatus,
    SecurityOverview, SecurityRuleConfig, SecuritySettings, SecurityStatistics,
    SecurityStreamPayload,
};
use crate::network::security::{SecurityEvaluationInput, SecurityMonitorManager};
use crate::network::speed_test::models::{
    JitterMeasurement, LatencyMeasurement, LatencyMethod, LatencyStatistics,
    NetworkMonitoringSettings, NetworkQualityDashboard, NetworkQualityHistory,
    NetworkStabilityStatus, NewSpeedTestServerInput, PacketLossMeasurement,
    PacketLossSessionConfig, QualityNotificationDispatch, SpeedTestExportResult,
    SpeedTestProgress, SpeedTestServer,
};
use crate::network::speed_test::SpeedTestEngine;
use crate::network::analytics::collector::{resolve_window, AnalyticsInputBundle};
use crate::network::analytics::models::{
    AnalyticsFilterQuery, NetworkAnalyticsCoverage, NetworkAnalyticsExportResult,
    NetworkAnalyticsOverview, NetworkAnalyticsReport, NetworkAnalyticsReportRequest,
    NetworkAnalyticsSettings, NetworkAnalyticsSnapshot, NetworkApplicationAnalytics,
    NetworkConversation, NetworkDeviceAnalytics, NetworkDnsAnalytics, NetworkEndpointAnalytics,
    NetworkProtocolStatistics, NetworkQualityAnalytics, NetworkTimelinePoint,
    NetworkTrafficAnalytics, NetworkTrafficSeries, NetworkWifiAnalytics, SavedFilterPayload,
    SavedNetworkFilter,
};
use crate::network::analytics::NetworkAnalyticsEngine;
use crate::network::pcap_analysis::models::{
    PcapAnalysisProgress, PcapAnalysisStatus, PcapConversation, PcapExportOptions,
    PcapExportResult, PcapFileMetadata, PcapFilter, PcapFilterValidationResult, PcapPacketDetails,
    PcapPacketPage, PcapStatistics,
};
use crate::network::pcap_analysis::PcapAnalysisEngine;
use crate::network::{AdvancedNetworkMonitor, NetworkMonitor, NetworkStreamPayload};
use crate::platform::{build_system_info, collect_static_platform_info, PlatformStaticInfo};
use crate::processes::ProcessMonitor;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use sysinfo::{
    CpuRefreshKind, Disks, MemoryRefreshKind, Networks, ProcessRefreshKind, RefreshKind, System,
};

pub struct MonitorEngine {
    sys: Mutex<System>,
    disks: Mutex<Disks>,
    networks: Mutex<Networks>,
    cpu_monitor: Mutex<CpuMonitor>,
    gpu_monitor: Mutex<GpuMonitor>,
    disk_monitor: Mutex<DiskMonitor>,
    network_monitor: Mutex<NetworkMonitor>,
    advanced_network: Mutex<AdvancedNetworkMonitor>,
    packet_capture: Mutex<PacketCaptureManager>,
    wifi: Mutex<WifiManager>,
    dns: Mutex<DnsMonitorManager>,
    security: Mutex<SecurityMonitorManager>,
    pub speed_test: Arc<SpeedTestEngine>,
    pub device_discovery: Arc<DeviceDiscoveryEngine>,
    pub analytics: Arc<NetworkAnalyticsEngine>,
    pub pcap_analysis: Arc<PcapAnalysisEngine>,
    process_monitor: Mutex<ProcessMonitor>,
    static_platform: PlatformStaticInfo,
    boot_time_secs: u64,
}

impl MonitorEngine {
    pub fn new() -> Self {
        let mut sys = System::new_with_specifics(
            RefreshKind::new()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything())
                .with_processes(ProcessRefreshKind::everything()),
        );
        sys.refresh_all();

        let disks = Disks::new_with_refreshed_list();
        let networks = Networks::new_with_refreshed_list();
        let static_platform = collect_static_platform_info();
        let boot_time_secs = System::boot_time();

        Self {
            sys: Mutex::new(sys),
            disks: Mutex::new(disks),
            networks: Mutex::new(networks),
            cpu_monitor: Mutex::new(CpuMonitor::new()),
            gpu_monitor: Mutex::new(GpuMonitor::new()),
            disk_monitor: Mutex::new(DiskMonitor::new()),
            network_monitor: Mutex::new(NetworkMonitor::new()),
            advanced_network: Mutex::new(AdvancedNetworkMonitor::new()),
            packet_capture: Mutex::new(PacketCaptureManager::new()),
            wifi: Mutex::new(WifiManager::new()),
            dns: Mutex::new(DnsMonitorManager::new()),
            security: Mutex::new(SecurityMonitorManager::new()),
            speed_test: Arc::new(SpeedTestEngine::new()),
            device_discovery: Arc::new(DeviceDiscoveryEngine::new()),
            analytics: Arc::new(NetworkAnalyticsEngine::new()),
            pcap_analysis: Arc::new(PcapAnalysisEngine::new()),
            process_monitor: Mutex::new(ProcessMonitor::new()),
            static_platform,
            boot_time_secs,
        }
    }

    pub fn get_overview(&self) -> SystemOverview {
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        let now_sec = now_ms / 1000;
        let uptime_seconds = now_sec.saturating_sub(self.boot_time_secs);

        let (cpu, memory, system_info) = {
            let mut sys = self.sys.lock().unwrap();
            sys.refresh_cpu_usage();
            sys.refresh_memory();

            let cpu_stats = {
                let mut cpu_mon = self.cpu_monitor.lock().unwrap();
                cpu_mon.collect(&sys, uptime_seconds)
            };

            let mem_stats = collect_memory_stats(&sys);

            let sys_info = build_system_info(
                &self.static_platform,
                &sys,
                self.boot_time_secs,
                uptime_seconds,
                cpu_stats.model_name.clone(),
                mem_stats.total_bytes,
            );

            (cpu_stats, mem_stats, sys_info)
        };

        let disks_stats = {
            let mut disks = self.disks.lock().unwrap();
            disks.refresh_list();
            disks.refresh();
            let mut disk_mon = self.disk_monitor.lock().unwrap();
            disk_mon.collect(&disks)
        };

        let network_stats = {
            let mut networks = self.networks.lock().unwrap();
            networks.refresh_list();
            networks.refresh();
            let mut net_mon = self.network_monitor.lock().unwrap();
            net_mon.collect(&networks)
        };

        {
            let mut adv = self.advanced_network.lock().unwrap();
            adv.record_lightweight_tick(&network_stats, now_ms);
        }

        let gpus = {
            let mut gpu_mon = self.gpu_monitor.lock().unwrap();
            gpu_mon.collect()
        };

        let highest = cpu.usage_percent.max(memory.usage_percent);
        let overall_status = if highest > 90.0 {
            "critical".to_string()
        } else if highest > 75.0 {
            "warning".to_string()
        } else if highest > 55.0 {
            "moderate".to_string()
        } else {
            "healthy".to_string()
        };

        SystemOverview {
            cpu,
            memory,
            gpus,
            disks: disks_stats,
            network: network_stats,
            system_info,
            timestamp: now_ms,
            overall_status,
        }
    }

    pub fn get_processes(&self) -> Vec<ProcessInfo> {
        let mut procs = {
            let mut sys = self.sys.lock().unwrap();
            sys.refresh_processes();
            let mut proc_mon = self.process_monitor.lock().unwrap();
            proc_mon.collect(&sys)
        };

        // Enrich processes with any measured per-process network speeds from the latest network sample
        let net_map: HashMap<u32, (Option<u64>, Option<u64>)> = {
            let adv = self.advanced_network.lock().unwrap();
            adv.get_cached_processes()
                .into_iter()
                .filter(|p| p.is_measured)
                .map(|p| (p.pid, (p.download_speed_bytes_sec, p.upload_speed_bytes_sec)))
                .collect()
        };

        if !net_map.is_empty() {
            for proc_item in &mut procs {
                if let Some(&(rx, tx)) = net_map.get(&proc_item.pid) {
                    proc_item.net_rx_bytes_sec = rx;
                    proc_item.net_tx_bytes_sec = tx;
                }
            }
        }

        procs
    }

    pub fn kill_process(&self, pid: u32) -> KillResult {
        let mut sys = self.sys.lock().unwrap();
        sys.refresh_processes();
        let proc_mon = self.process_monitor.lock().unwrap();
        proc_mon.kill_process(&sys, pid)
    }

    pub fn collect_network_stream(&self) -> NetworkStreamPayload {
        let network_stats = {
            let mut networks = self.networks.lock().unwrap();
            networks.refresh_list();
            networks.refresh();
            let mut net_mon = self.network_monitor.lock().unwrap();
            net_mon.collect(&networks)
        };

        let mut sys = self.sys.lock().unwrap();
        sys.refresh_processes();

        let mut adv = self.advanced_network.lock().unwrap();
        adv.collect_full(&network_stats, &sys)
    }

    pub fn collect_network_streams(
        &self,
    ) -> (
        NetworkStreamPayload,
        ProcessNetworkStreamPayload,
        ConnectionsStreamPayload,
    ) {
        let network_stats = {
            let mut networks = self.networks.lock().unwrap();
            networks.refresh_list();
            networks.refresh();
            let mut net_mon = self.network_monitor.lock().unwrap();
            net_mon.collect(&networks)
        };

        let mut sys = self.sys.lock().unwrap();
        sys.refresh_processes();

        let mut adv = self.advanced_network.lock().unwrap();
        let stream = adv.collect_full(&network_stats, &sys);
        let proc_stream = adv.build_process_stream_payload(&stream);
        let conn_stream = adv
            .build_connections_stream_payload()
            .expect("connections stream populated by collect_full");
        (stream, proc_stream, conn_stream)
    }

    pub fn set_network_polling_interval(&self, ms: u64) {
        let mut adv = self.advanced_network.lock().unwrap();
        adv.set_connection_polling_interval(ms);
    }

    pub fn get_network_interfaces(&self) -> Vec<NetworkInterface> {
        let network_stats = {
            let mut networks = self.networks.lock().unwrap();
            networks.refresh_list();
            networks.refresh();
            let mut net_mon = self.network_monitor.lock().unwrap();
            net_mon.collect(&networks)
        };
        network_stats.interfaces
    }

    pub fn get_network_overview(&self) -> NetworkTrafficOverview {
        self.collect_network_stream().overview
    }

    pub fn get_network_processes(&self) -> Vec<ProcessNetworkUsage> {
        self.collect_network_stream().processes
    }

    pub fn get_network_connections(&self) -> Vec<NetworkConnection> {
        self.collect_network_stream().connections
    }

    pub fn get_connection_details(&self, connection_id: String) -> Option<ConnectionDetails> {
        let adv = self.advanced_network.lock().unwrap();
        if let Some(details) = adv.get_connection_details(&connection_id) {
            return Some(details);
        }
        if !adv.get_cached_interfaces().is_empty() {
            return None;
        }
        drop(adv);
        let _ = self.collect_network_stream();
        let adv = self.advanced_network.lock().unwrap();
        adv.get_connection_details(&connection_id)
    }

    pub fn get_connection_history(
        &self,
        period: Option<String>,
        protocol: Option<String>,
        event_type: Option<String>,
        application: Option<String>,
        remote_ip: Option<String>,
        port: Option<u16>,
    ) -> ConnectionHistoryResponse {
        let p = period.unwrap_or_else(|| "5m".to_string());
        let adv = self.advanced_network.lock().unwrap();
        adv.get_connection_history(
            &p,
            protocol.as_deref(),
            event_type.as_deref(),
            application.as_deref(),
            remote_ip.as_deref(),
            port,
        )
    }

    pub fn get_listening_sockets(&self) -> Vec<NetworkConnection> {
        let _ = self.collect_network_stream();
        let adv = self.advanced_network.lock().unwrap();
        adv.get_listening_sockets()
    }

    pub fn get_connection_statistics(&self) -> ConnectionStatistics {
        let adv = self.advanced_network.lock().unwrap();
        if !adv.get_cached_interfaces().is_empty() {
            return adv.get_connection_statistics();
        }
        drop(adv);
        let _ = self.collect_network_stream();
        let adv = self.advanced_network.lock().unwrap();
        adv.get_connection_statistics()
    }

    pub fn get_connection_monitoring_status(
        &self,
        active: bool,
        interval_ms: u64,
    ) -> ConnectionMonitoringStatus {
        let adv = self.advanced_network.lock().unwrap();
        if !adv.get_cached_interfaces().is_empty() {
            return adv.get_connection_monitoring_status(active, interval_ms);
        }
        drop(adv);
        let _ = self.collect_network_stream();
        let adv = self.advanced_network.lock().unwrap();
        adv.get_connection_monitoring_status(active, interval_ms)
    }

    pub fn get_process_network_usage(&self, pid: u32) -> Option<ProcessNetworkUsage> {
        let mut sys = self.sys.lock().unwrap();
        sys.refresh_processes();
        let adv = self.advanced_network.lock().unwrap();
        if let Some(cached) = adv.get_process_usage(pid, &sys) {
            return Some(cached);
        }
        drop(adv);
        drop(sys);
        let _ = self.collect_network_stream();
        let sys = self.sys.lock().unwrap();
        let adv = self.advanced_network.lock().unwrap();
        adv.get_process_usage(pid, &sys)
    }

    pub fn get_process_network_details(&self, pid: u32) -> Option<ProcessNetworkDetails> {
        let _ = self.collect_network_stream();
        let sys = self.sys.lock().unwrap();
        let adv = self.advanced_network.lock().unwrap();
        adv.get_process_details(pid, &sys)
    }

    pub fn get_process_network_history(
        &self,
        period: Option<String>,
        pid: Option<u32>,
        application_key: Option<String>,
    ) -> ProcessNetworkHistory {
        let p = period.unwrap_or_else(|| "24h".to_string());
        let adv = self.advanced_network.lock().unwrap();
        adv.get_process_history(&p, pid, application_key.as_deref())
    }

    pub fn get_top_network_processes(
        &self,
        period: Option<String>,
        limit: Option<usize>,
    ) -> ApplicationNetworkSummary {
        let p = period.unwrap_or_else(|| "24h".to_string());
        let lim = limit.unwrap_or(15).clamp(1, 100);
        let adv = self.advanced_network.lock().unwrap();
        adv.get_top_applications(&p, lim)
    }

    pub fn get_network_attribution_status(&self) -> NetworkAttributionStatus {
        {
            let adv = self.advanced_network.lock().unwrap();
            if !adv.get_cached_interfaces().is_empty() {
                return adv.get_attribution_status();
            }
        }
        let _ = self.collect_network_stream();
        let adv = self.advanced_network.lock().unwrap();
        adv.get_attribution_status()
    }

    pub fn set_network_interface(&self, interface_name: String) -> String {
        let mut adv = self.advanced_network.lock().unwrap();
        adv.set_interface(interface_name)
    }

    pub fn set_include_virtual_interfaces(&self, include: bool) -> bool {
        let mut adv = self.advanced_network.lock().unwrap();
        adv.set_include_virtual(include)
    }

    pub fn get_network_statistics(&self, interface_name: Option<String>) -> NetworkStatistics {
        let adv = self.advanced_network.lock().unwrap();
        if let Some(stats) = adv.get_statistics(interface_name.as_deref()) {
            return stats;
        }
        drop(adv);
        self.collect_network_stream().overview.statistics
    }

    pub fn get_network_interface_details(
        &self,
        interface_name: String,
        period: Option<String>,
    ) -> Option<NetworkInterfaceDetails> {
        let p = period.unwrap_or_else(|| "5m".to_string());
        {
            let adv = self.advanced_network.lock().unwrap();
            if adv.get_cached_interfaces().is_empty() {
                drop(adv);
                let _ = self.collect_network_stream();
            } else {
                return adv.get_interface_details(&interface_name, &p);
            }
        }
        let adv = self.advanced_network.lock().unwrap();
        adv.get_interface_details(&interface_name, &p)
    }

    pub fn get_network_history(
        &self,
        period: String,
        interface_name: Option<String>,
    ) -> NetworkHistoryResponse {
        let adv = self.advanced_network.lock().unwrap();
        adv.get_history(&period, interface_name.as_deref())
    }

    pub fn flush_network_history(&self) {
        let mut adv = self.advanced_network.lock().unwrap();
        adv.flush_history();
        drop(adv);
        let mut wifi = self.wifi.lock().unwrap();
        wifi.history.flush_if_needed(true);
        drop(wifi);
        let mut dns = self.dns.lock().unwrap();
        dns.flush_history();
        drop(dns);
        let mut sec = self.security.lock().unwrap();
        sec.flush_if_needed(true);
        drop(sec);
        self.speed_test.flush();
        let _ = self.device_discovery.stop_discovery();
        self.device_discovery.flush();
    }

    pub fn get_packet_capture_interfaces(&self) -> Vec<PacketCaptureInterface> {
        let ifaces = self.get_network_interfaces();
        let pm = self.packet_capture.lock().unwrap();
        pm.list_interfaces(&ifaces)
    }

    pub fn get_packet_capture_permissions(&self) -> PacketCapturePermissions {
        let mut pm = self.packet_capture.lock().unwrap();
        pm.get_permissions()
    }

    pub fn get_packet_capture_status(&self) -> PacketCaptureStatus {
        let mut pm = self.packet_capture.lock().unwrap();
        let _ = pm.drain_events();
        pm.get_status()
    }

    pub fn start_packet_capture(
        &self,
        config: PacketCaptureConfig,
    ) -> Result<PacketCaptureStatus, String> {
        let ifaces = self.get_network_interfaces();
        let status = {
            let mut pm = self.packet_capture.lock().unwrap();
            pm.start_capture(config, &ifaces)?
        };
        let tap_opt = {
            let mut dns = self.dns.lock().unwrap();
            if dns.is_enabled() {
                Some(dns.attach_shared_tap())
            } else {
                None
            }
        };
        if let Some(tap_tx) = tap_opt {
            let mut pm = self.packet_capture.lock().unwrap();
            pm.set_dns_tap(Some(tap_tx), vec![53]);
        }
        Ok(status)
    }

    pub fn stop_packet_capture(&self) -> PacketCaptureStatus {
        let status = {
            let mut pm = self.packet_capture.lock().unwrap();
            pm.set_dns_tap(None, vec![]);
            pm.stop_capture()
        };
        let should_resume_dedicated = {
            let dns = self.dns.lock().unwrap();
            dns.is_enabled()
        };
        if should_resume_dedicated {
            let ifaces = self.get_network_interfaces();
            let mut dns = self.dns.lock().unwrap();
            let active_iface = dns.get_status(&ifaces).active_interface;
            let _ = dns.stop_monitoring(&ifaces);
            let _ = dns.start_monitoring(active_iface, &ifaces, false);
        }
        status
    }

    pub fn pause_packet_display(&self) -> PacketCaptureStatus {
        let mut pm = self.packet_capture.lock().unwrap();
        pm.pause_display()
    }

    pub fn resume_packet_display(&self) -> PacketCaptureStatus {
        let mut pm = self.packet_capture.lock().unwrap();
        pm.resume_display()
    }

    pub fn clear_packet_capture(&self) -> PacketCaptureStatus {
        let mut pm = self.packet_capture.lock().unwrap();
        pm.clear_capture()
    }

    pub fn get_captured_packets(&self, limit: Option<usize>) -> Vec<PacketMetadata> {
        let mut pm = self.packet_capture.lock().unwrap();
        let _ = pm.drain_events();
        pm.get_filtered_packets(limit)
    }

    pub fn get_packet_details(&self, packet_id: u64) -> Option<PacketDetails> {
        let pm = self.packet_capture.lock().unwrap();
        pm.get_packet_details(packet_id)
    }

    pub fn apply_packet_display_filter(&self, filter: PacketFilter) -> Vec<PacketMetadata> {
        let mut pm = self.packet_capture.lock().unwrap();
        let _ = pm.drain_events();
        pm.apply_display_filter(filter)
    }

    pub fn apply_packet_capture_filter(&self, filter_expr: String) -> BpfValidationResult {
        let mut pm = self.packet_capture.lock().unwrap();
        pm.apply_capture_filter(filter_expr)
    }

    pub fn get_packet_statistics(&self, range_secs: Option<u64>) -> PacketStatistics {
        let mut pm = self.packet_capture.lock().unwrap();
        let _ = pm.drain_events();
        pm.get_statistics(range_secs)
    }

    pub fn drain_packet_capture_tick(
        &self,
        range_secs: u64,
    ) -> Option<(Option<PacketStreamBatch>, PacketCaptureStatus, PacketStatistics)> {
        let mut pm = self.packet_capture.lock().unwrap();
        let was_active = pm.get_status().capturing;
        let batch = pm.drain_events();
        let status = pm.get_status();
        if !was_active && !status.capturing && batch.is_none() {
            return None;
        }
        let stats = pm.get_statistics(Some(range_secs));
        Some((batch, status, stats))
    }

    pub fn export_packet_capture<F>(
        &self,
        format: &str,
        file_path: &str,
        on_progress: F,
    ) -> Result<PacketExportResult, String>
    where
        F: FnMut(PacketExportProgress),
    {
        let pm = self.packet_capture.lock().unwrap();
        pm.export_capture(format, file_path, on_progress)
    }

    pub fn evaluate_gaming(
        &self,
        gaming: &crate::gaming::GamingManager,
        cfg: &crate::desktop::models::GamingConfig,
        manual_only_startup: bool,
        refresh_procs: bool,
    ) -> (
        crate::desktop::models::GamingStatus,
        crate::desktop::models::FpsTelemetry,
        Option<f32>,
    ) {
        let mut sys = self.sys.lock().unwrap();
        if refresh_procs {
            sys.refresh_processes();
        }
        gaming.evaluate(&sys, cfg, manual_only_startup)
    }

    pub fn get_wifi_interfaces(&self) -> Vec<WifiInterface> {
        let mut w = self.wifi.lock().unwrap();
        w.get_interfaces()
    }

    pub fn set_wifi_interface(&self, iface: Option<String>) {
        let mut w = self.wifi.lock().unwrap();
        w.set_active_interface(iface);
    }

    pub fn get_wifi_capabilities(&self, force_refresh: Option<bool>) -> WifiCapabilities {
        let mut w = self.wifi.lock().unwrap();
        w.get_capabilities(force_refresh.unwrap_or(false))
    }

    pub fn get_wifi_connection(&self, iface: Option<String>) -> WifiConnection {
        let sys_ifaces = self.get_network_interfaces();
        let mut w = self.wifi.lock().unwrap();
        w.get_connection(&sys_ifaces, iface.as_deref())
    }

    pub fn get_wifi_scan_status(&self) -> WifiScanStatus {
        let w = self.wifi.lock().unwrap();
        w.get_scan_status()
    }

    pub fn scan_wifi_networks(&self, iface: Option<String>, force_rescan: Option<bool>) -> WifiScanResult {
        let mut w = self.wifi.lock().unwrap();
        w.scan_networks(iface.as_deref(), force_rescan.unwrap_or(true))
    }

    pub fn stop_wifi_scan(&self) -> WifiScanStatus {
        let mut w = self.wifi.lock().unwrap();
        w.stop_scan()
    }

    pub fn set_wifi_auto_scan_config(&self, enabled: bool, interval_secs: Option<u64>) -> WifiScanStatus {
        let mut w = self.wifi.lock().unwrap();
        w.set_auto_scan_config(enabled, interval_secs)
    }

    pub fn get_wifi_networks(&self) -> Vec<WifiNetwork> {
        let w = self.wifi.lock().unwrap();
        w.get_networks()
    }

    pub fn get_wifi_network_details(&self, id: String) -> Option<WifiAccessPointDetails> {
        let w = self.wifi.lock().unwrap();
        w.get_network_details(&id)
    }

    pub fn get_wifi_signal(&self) -> Option<WifiSignalMeasurement> {
        let sys_ifaces = self.get_network_interfaces();
        let mut w = self.wifi.lock().unwrap();
        w.get_signal(&sys_ifaces)
    }

    pub fn get_wifi_signal_history(&self, range_secs: Option<u64>) -> WifiSignalHistory {
        let sys_ifaces = self.get_network_interfaces();
        let mut w = self.wifi.lock().unwrap();
        w.get_signal_history(range_secs, &sys_ifaces)
    }

    pub fn get_wifi_channel_analysis(&self) -> WifiChannelAnalysis {
        let w = self.wifi.lock().unwrap();
        w.get_channel_analysis()
    }

    pub fn get_wifi_band_statistics(&self) -> WifiBandStatistics {
        let mut w = self.wifi.lock().unwrap();
        w.get_band_statistics()
    }

    pub fn get_wifi_history(&self, period: Option<String>) -> WifiHistoryResponse {
        let w = self.wifi.lock().unwrap();
        w.get_history(period.as_deref())
    }

    pub fn set_wifi_retention_days(&self, days: u32) -> u32 {
        let mut w = self.wifi.lock().unwrap();
        w.set_retention_days(days)
    }

    pub fn clear_wifi_history(&self) -> WifiHistoryResponse {
        let mut w = self.wifi.lock().unwrap();
        w.clear_history()
    }

    pub fn get_wifi_security_guide(&self) -> Vec<WifiSecurityGuideItem> {
        build_security_guide()
    }

    pub fn tick_wifi_stream(
        &self,
    ) -> Option<(WifiConnection, Option<WifiSignalMeasurement>, WifiScanStatus)> {
        let sys_ifaces = self.get_network_interfaces();
        let mut w = self.wifi.lock().unwrap();
        let conn = w.tick_signal_only(&sys_ifaces)?;
        let sig = w
            .signal_tracker
            .query_history(60, Some(&conn), conn.timestamp_ms)
            .current;
        let status = w.get_scan_status();
        Some((conn, sig, status))
    }

    // =========================================================================
    // Phase 6: DNS Monitor Methods
    // =========================================================================

    pub fn get_dns_monitor_status(&self) -> DnsMonitoringStatus {
        let ifaces = self.get_network_interfaces();
        let mut dns = self.dns.lock().unwrap();
        dns.get_status(&ifaces)
    }

    pub fn start_dns_monitoring(&self, interface_name: Option<String>) -> Result<DnsMonitoringStatus, String> {
        let ifaces = self.get_network_interfaces();
        let pkt_active = {
            let pm = self.packet_capture.lock().unwrap();
            pm.get_status().capturing
        };
        let (status, tap_opt) = {
            let mut dns = self.dns.lock().unwrap();
            dns.start_monitoring(interface_name, &ifaces, pkt_active)?
        };
        if let Some(tap_tx) = tap_opt {
            let mut pm = self.packet_capture.lock().unwrap();
            pm.set_dns_tap(Some(tap_tx), vec![53]);
        }
        Ok(status)
    }

    pub fn stop_dns_monitoring(&self) -> DnsMonitoringStatus {
        {
            let mut pm = self.packet_capture.lock().unwrap();
            pm.set_dns_tap(None, vec![]);
        }
        let ifaces = self.get_network_interfaces();
        let mut dns = self.dns.lock().unwrap();
        dns.stop_monitoring(&ifaces)
    }

    pub fn get_dns_queries(&self, filter: Option<DnsQueryFilter>) -> Vec<DnsTransaction> {
        let dns = self.dns.lock().unwrap();
        dns.get_queries(&filter.unwrap_or_default())
    }

    pub fn get_dns_query_details(&self, query_id: u64) -> Option<DnsTransactionDetails> {
        let dns = self.dns.lock().unwrap();
        dns.get_query_details(query_id)
    }

    pub fn get_dns_servers(&self) -> DnsServerConfiguration {
        let ifaces = self.get_network_interfaces();
        let mut dns = self.dns.lock().unwrap();
        dns.get_server_configuration(&ifaces)
    }

    pub fn get_dns_statistics(&self) -> DnsStatistics {
        let ifaces = self.get_network_interfaces();
        let mut dns = self.dns.lock().unwrap();
        dns.get_statistics(&ifaces)
    }

    pub fn get_dns_domain_analytics(&self, window: Option<String>) -> DnsDomainAnalytics {
        let dns = self.dns.lock().unwrap();
        dns.get_domain_analytics(window.as_deref().unwrap_or("1h"))
    }

    pub fn get_dns_domain_details(&self, domain: String) -> DnsDomainDetails {
        let dns = self.dns.lock().unwrap();
        dns.get_domain_details(&domain)
    }

    pub fn get_dns_performance(
        &self,
        window: Option<String>,
        dns_server: Option<String>,
        query_type: Option<String>,
    ) -> DnsPerformanceMetrics {
        let dns = self.dns.lock().unwrap();
        dns.get_performance(
            window.as_deref().unwrap_or("15m"),
            dns_server.as_deref(),
            query_type.as_deref(),
        )
    }

    pub fn get_dns_history(
        &self,
        period: Option<String>,
        limit: Option<usize>,
    ) -> DnsHistoryResponse {
        let dns = self.dns.lock().unwrap();
        dns.get_history(period.as_deref().unwrap_or("24h"), limit)
    }

    pub fn set_dns_retention_days(&self, days: u32) -> u32 {
        let mut dns = self.dns.lock().unwrap();
        dns.set_retention_days(days)
    }

    pub fn set_dns_privacy_config(
        &self,
        persist_history: bool,
        retention_days: u32,
        max_in_memory_queries: Option<usize>,
    ) -> DnsPrivacySettings {
        let mut dns = self.dns.lock().unwrap();
        dns.set_privacy_config(persist_history, retention_days, max_in_memory_queries)
    }

    pub fn clear_dns_history(&self) -> DnsHistoryResponse {
        let mut dns = self.dns.lock().unwrap();
        dns.clear_history();
        dns.get_history("24h", Some(500))
    }

    pub fn export_dns_history(&self, file_path: String, format: String) -> DnsExportResult {
        let dns = self.dns.lock().unwrap();
        dns.export_history(&file_path, &format)
    }

    pub fn get_dns_diagnostics(&self) -> DnsDiagnosticsReport {
        let ifaces = self.get_network_interfaces();
        let mut dns = self.dns.lock().unwrap();
        dns.get_diagnostics(&ifaces)
    }

    pub fn run_dns_diagnostic(
        &self,
        target_server: Option<String>,
        test_domain: Option<String>,
    ) -> Result<DnsDiagnosticsReport, String> {
        let ifaces = self.get_network_interfaces();
        let mut dns = self.dns.lock().unwrap();
        dns.run_diagnostics(target_server.as_deref(), test_domain.as_deref(), &ifaces)
    }

    pub fn get_dns_cache_information(&self) -> DnsCacheInfo {
        let mut dns = self.dns.lock().unwrap();
        dns.get_cache_information()
    }

    pub fn drain_dns_tick(&self) -> (Option<DnsStreamBatch>, Option<String>) {
        let ifaces = self.get_network_interfaces();
        let mut dns = self.dns.lock().unwrap();
        dns.poll_and_drain(&ifaces)
    }

    // =========================================================================
    // Phase 7: Network Security Monitor Methods (reuses existing snapshots)
    // =========================================================================

    pub fn evaluate_security_from_cached_snapshots(&self) -> SecurityStreamPayload {
        let (overview, processes, connections, new_events) = {
            let adv = self.advanced_network.lock().unwrap();
            let ov = adv.get_cached_overview();
            let procs = adv.get_cached_processes();
            let conns = adv.get_cached_connections();
            let evts = adv.get_last_connection_events();
            (ov, procs, conns, evts)
        };

        let overview = match overview {
            Some(ov) => ov,
            None => self.collect_network_stream().overview,
        };
        let (processes, connections, new_events) = if processes.is_empty() && connections.is_empty() {
            let adv = self.advanced_network.lock().unwrap();
            (
                adv.get_cached_processes(),
                adv.get_cached_connections(),
                adv.get_last_connection_events(),
            )
        } else {
            (processes, connections, new_events)
        };

        let ifaces = overview.interfaces.clone();
        let (dns_status, dns_servers, dns_transactions) = {
            let mut dns = self.dns.lock().unwrap();
            let st = dns.get_status(&ifaces);
            let srv = dns.get_server_configuration(&ifaces);
            let txs = dns.get_queries(&DnsQueryFilter {
                limit: Some(500),
                ..Default::default()
            });
            (st, srv, txs)
        };

        let (pkt_status, pkt_perms) = {
            let mut pm = self.packet_capture.lock().unwrap();
            let perms = pm.get_permissions();
            let st = pm.get_status();
            (st, perms)
        };

        let now_ms = crate::network::security::engine::now_ms();
        let mut sec = self.security.lock().unwrap();
        sec.evaluate_tick(SecurityEvaluationInput {
            overview: &overview,
            processes: &processes,
            connections: &connections,
            new_connection_events: &new_events,
            dns_status: &dns_status,
            dns_servers: &dns_servers,
            dns_transactions: &dns_transactions,
            packet_status: &pkt_status,
            packet_permissions: &pkt_perms,
            now_ms,
        })
    }

    pub fn get_security_overview(&self) -> SecurityOverview {
        let sec = self.security.lock().unwrap();
        let cached = sec.get_overview();
        if sec.get_monitored_endpoints().is_empty() && cached.status.last_evaluated_ms.is_none() {
            drop(sec);
            return self.evaluate_security_from_cached_snapshots().overview;
        }
        cached
    }

    pub fn get_security_status(&self) -> SecurityMonitoringStatus {
        self.get_security_overview().status
    }

    pub fn get_security_statistics(&self) -> SecurityStatistics {
        self.get_security_overview().statistics
    }

    pub fn get_security_alerts(&self, filter: Option<SecurityAlertFilter>) -> Vec<SecurityAlert> {
        let sec = self.security.lock().unwrap();
        sec.get_alerts(filter)
    }

    pub fn get_security_alert_details(&self, alert_id: String) -> Option<SecurityAlertDetails> {
        let sec = self.security.lock().unwrap();
        sec.get_alert_details(&alert_id)
    }

    pub fn update_security_alert_status(
        &self,
        alert_id: String,
        status: String,
        reason: Option<String>,
    ) -> Result<SecurityAlert, String> {
        let mut sec = self.security.lock().unwrap();
        sec.update_alert_status(&alert_id, &status, reason)
    }

    pub fn add_security_alert_note(
        &self,
        alert_id: String,
        note: String,
    ) -> Result<SecurityAlert, String> {
        let mut sec = self.security.lock().unwrap();
        sec.add_alert_note(&alert_id, &note)
    }

    pub fn get_security_events(&self, filter: Option<SecurityEventFilter>) -> Vec<SecurityEvent> {
        let sec = self.security.lock().unwrap();
        sec.get_events(filter)
    }

    pub fn get_security_rules(&self) -> Vec<SecurityDetectionRule> {
        let sec = self.security.lock().unwrap();
        sec.get_rules()
    }

    pub fn update_security_rule(
        &self,
        rule: SecurityRuleConfig,
    ) -> Result<Vec<SecurityDetectionRule>, String> {
        let mut sec = self.security.lock().unwrap();
        sec.update_rule(rule)
    }

    pub fn get_security_settings(&self) -> SecuritySettings {
        let sec = self.security.lock().unwrap();
        sec.settings.clone()
    }

    pub fn update_security_settings(&self, settings: SecuritySettings) -> SecuritySettings {
        let mut sec = self.security.lock().unwrap();
        sec.update_settings(settings)
    }

    pub fn set_security_monitoring_enabled(&self, enabled: bool) -> SecurityMonitoringStatus {
        let mut sec = self.security.lock().unwrap();
        sec.set_monitoring_enabled(enabled)
    }

    pub fn get_security_allowlist(&self) -> Vec<AllowlistRule> {
        let sec = self.security.lock().unwrap();
        sec.get_allowlist()
    }

    pub fn add_security_allowlist_rule(
        &self,
        input: NewAllowlistRuleInput,
    ) -> Result<AllowlistRule, String> {
        let mut sec = self.security.lock().unwrap();
        sec.add_allowlist_rule(input)
    }

    pub fn remove_security_allowlist_rule(&self, id: String) -> bool {
        let mut sec = self.security.lock().unwrap();
        sec.remove_allowlist_rule(&id)
    }

    pub fn toggle_security_allowlist_rule(
        &self,
        id: String,
        enabled: bool,
    ) -> Option<AllowlistRule> {
        let mut sec = self.security.lock().unwrap();
        sec.toggle_allowlist_rule(&id, enabled)
    }

    pub fn get_security_listening_ports(&self) -> PortSecuritySnapshot {
        let sec = self.security.lock().unwrap();
        sec.get_listening_ports_snapshot()
    }

    pub fn classify_security_listening_port(
        &self,
        port_key: String,
        classification: PortClassification,
    ) -> Result<ListeningPortRecord, String> {
        let mut sec = self.security.lock().unwrap();
        sec.classify_listening_port(&port_key, classification)
    }

    pub fn get_security_endpoints(&self) -> Vec<MonitoredEndpoint> {
        let sec = self.security.lock().unwrap();
        sec.get_monitored_endpoints()
    }

    pub fn get_security_endpoint_details(&self, ip_or_id: String) -> Option<EndpointDetails> {
        let sec = self.security.lock().unwrap();
        sec.get_endpoint_details(&ip_or_id)
    }

    pub fn get_security_baseline(&self) -> SecurityBaseline {
        let sec = self.security.lock().unwrap();
        sec.get_baseline()
    }

    pub fn reset_security_baseline(&self) -> SecurityBaseline {
        let mut sec = self.security.lock().unwrap();
        sec.reset_baseline_data()
    }

    pub fn get_security_anomalies(&self) -> Vec<NetworkAnomaly> {
        let sec = self.security.lock().unwrap();
        sec.get_anomalies()
    }

    pub fn clear_security_history(&self) -> SecurityOverview {
        let mut sec = self.security.lock().unwrap();
        sec.clear_security_history()
    }

    pub fn export_security_alerts(&self, file_path: String, format: String) -> SecurityExportResult {
        let sec = self.security.lock().unwrap();
        sec.export_alerts(&file_path, &format)
    }

    // =========================================================================
    // Phase 8: Network Speed & Quality Monitor Helpers
    // =========================================================================

    pub fn collect_speed_test_context(&self) -> (Vec<NetworkInterface>, Vec<String>, String, String) {
        let adv = self.advanced_network.lock().unwrap();
        let ov_opt = adv.get_cached_overview();
        drop(adv);
        let ov = match ov_opt {
            Some(o) => o,
            None => self.collect_network_stream().overview,
        };
        let dns_cfg = {
            let mut dns = self.dns.lock().unwrap();
            dns.get_server_configuration(&ov.interfaces)
        };
        let dns_ips: Vec<String> = dns_cfg.servers.into_iter().map(|s| s.address).collect();
        (ov.interfaces, dns_ips, ov.connection_status, ov.active_interface)
    }

    pub fn get_network_quality_dashboard(&self, window: Option<String>) -> NetworkQualityDashboard {
        let (ifaces, dns_ips, conn_st, active_iface) = self.collect_speed_test_context();
        self.speed_test.get_dashboard(
            &ifaces,
            &dns_ips,
            &conn_st,
            &active_iface,
            window.as_deref().unwrap_or("15m"),
        )
    }

    pub fn get_speed_test_progress(&self) -> SpeedTestProgress {
        self.speed_test.get_progress()
    }

    pub fn cancel_speed_test(&self) -> SpeedTestProgress {
        self.speed_test.cancel_speed_test()
    }

    pub fn add_speed_test_server(
        &self,
        input: NewSpeedTestServerInput,
    ) -> Result<Vec<SpeedTestServer>, String> {
        self.speed_test.add_custom_server(input)
    }

    pub fn remove_speed_test_server(&self, server_id: String) -> Result<Vec<SpeedTestServer>, String> {
        self.speed_test.remove_custom_server(&server_id)
    }

    pub fn select_speed_test_server(&self, server_id: String) -> Result<SpeedTestServer, String> {
        self.speed_test.select_server(&server_id)
    }

    pub fn get_latency_statistics(
        &self,
        window: Option<String>,
        target_id: Option<String>,
    ) -> LatencyStatistics {
        self.speed_test
            .get_latency_statistics(window.as_deref().unwrap_or("15m"), target_id.as_deref())
    }

    pub fn get_jitter_metrics(
        &self,
        window: Option<String>,
        target_id: Option<String>,
    ) -> JitterMeasurement {
        self.speed_test
            .get_jitter_metrics(window.as_deref().unwrap_or("15m"), target_id.as_deref())
    }

    pub fn start_packet_loss_monitor(
        &self,
        config: PacketLossSessionConfig,
    ) -> Result<PacketLossMeasurement, String> {
        self.speed_test.start_packet_loss_monitor(config)
    }

    pub fn stop_packet_loss_monitor(&self) -> PacketLossMeasurement {
        self.speed_test.stop_packet_loss_monitor()
    }

    pub fn get_packet_loss_status(&self) -> PacketLossMeasurement {
        self.speed_test.get_packet_loss_status()
    }

    pub fn get_network_stability_status(&self) -> NetworkStabilityStatus {
        self.speed_test.get_stability_status()
    }

    pub fn get_network_quality_history(&self, period: Option<String>) -> NetworkQualityHistory {
        self.speed_test
            .get_history(period.as_deref().unwrap_or("24h"))
    }

    pub fn get_network_quality_settings(&self) -> NetworkMonitoringSettings {
        self.speed_test.get_settings()
    }

    pub fn update_network_quality_settings(
        &self,
        settings: NetworkMonitoringSettings,
    ) -> NetworkMonitoringSettings {
        self.speed_test.update_settings(settings)
    }

    pub fn clear_network_quality_history(&self) -> NetworkQualityHistory {
        self.speed_test.clear_history()
    }

    pub fn export_network_quality_history(
        &self,
        file_path: String,
        format: String,
    ) -> SpeedTestExportResult {
        self.speed_test.export_history(&file_path, &format)
    }

    pub async fn run_quality_probe_tick(
        &self,
    ) -> (Vec<LatencyMeasurement>, Vec<QualityNotificationDispatch>) {
        let (ifaces, dns_ips, _, _) = self.collect_speed_test_context();
        self.speed_test.run_probe_cycle(&ifaces, &dns_ips).await
    }

    pub async fn measure_single_latency_target(
        &self,
        host: String,
        port: Option<u16>,
        method: LatencyMethod,
        http_url: Option<String>,
    ) -> Result<LatencyMeasurement, String> {
        self.speed_test
            .measure_single_target(host, port, method, http_url)
            .await
    }

    // =========================================================================
    // Phase 9: Network Device Discovery Helpers
    // =========================================================================

    pub fn current_cpu_usage_percent(&self) -> f32 {
        let mut sys = self.sys.lock().unwrap();
        sys.refresh_cpu_usage();
        sys.global_cpu_info().cpu_usage()
    }

    pub fn ingest_device_security_candidates(
        &self,
        candidates: Vec<crate::network::security::port_monitor::SecurityFindingCandidate>,
    ) -> (
        Vec<SecurityAlert>,
        Vec<SecurityAlert>,
        Vec<SecurityEvent>,
        Vec<crate::network::security::models::SecurityNotificationDispatch>,
    ) {
        if !self.device_discovery.get_settings().enable_security_integration {
            return (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        }
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        let mut sec = self.security.lock().unwrap();
        sec.ingest_external_candidates(candidates, now_ms)
    }

    pub fn get_device_discovery_dashboard(
        &self,
        interface_name: Option<String>,
    ) -> DeviceDiscoveryDashboard {
        let ifaces = self.get_network_interfaces();
        self.device_discovery
            .get_dashboard(&ifaces, interface_name)
    }

    pub fn get_device_discovery_interfaces(&self) -> Vec<DeviceDiscoveryInterface> {
        let ifaces = self.get_network_interfaces();
        self.device_discovery.get_interfaces(&ifaces)
    }

    pub fn get_device_discovery_status(&self) -> DeviceDiscoveryStatus {
        self.device_discovery.get_status()
    }

    pub fn get_device_discovery_permissions(&self) -> DeviceDiscoveryPermissions {
        self.device_discovery.get_permissions()
    }

    pub fn stop_device_discovery(&self) -> DeviceDiscoveryStatus {
        self.device_discovery.stop_discovery()
    }

    pub fn get_discovered_devices(&self, filter: Option<DeviceFilter>) -> Vec<NetworkDevice> {
        self.device_discovery.get_devices(filter)
    }

    pub fn get_unknown_devices(&self) -> Vec<NetworkDevice> {
        self.device_discovery.get_unknown_devices()
    }

    pub fn get_device_details(&self, device_id: String) -> Option<DeviceDetails> {
        self.device_discovery.get_device_details(&device_id)
    }

    pub fn update_discovered_device(&self, input: DeviceUpdateInput) -> Result<NetworkDevice, String> {
        self.device_discovery.update_device(input)
    }

    pub fn get_device_discovery_history(
        &self,
        period: Option<String>,
        device_id: Option<String>,
    ) -> DeviceHistory {
        self.device_discovery
            .get_history(period.as_deref(), device_id.as_deref())
    }

    pub fn get_device_discovery_statistics(&self) -> DeviceDiscoveryStatistics {
        self.device_discovery.get_statistics()
    }

    pub fn get_device_discovery_settings(&self) -> DeviceDiscoverySettings {
        self.device_discovery.get_settings()
    }

    pub fn update_device_discovery_settings(
        &self,
        settings: DeviceDiscoverySettings,
    ) -> DeviceDiscoverySettings {
        self.device_discovery.update_settings(settings)
    }

    pub fn set_auto_discovery_config(
        &self,
        enabled: bool,
        interval_secs: Option<u64>,
    ) -> DeviceDiscoverySettings {
        self.device_discovery
            .set_auto_discovery(enabled, interval_secs)
    }

    pub fn clear_device_discovery_history(&self) -> DeviceHistory {
        self.device_discovery.clear_history()
    }

    pub fn import_oui_vendor_database(&self, file_path: String) -> OuiImportResult {
        self.device_discovery.import_oui_database(&file_path)
    }

    pub fn export_discovered_devices(
        &self,
        file_path: String,
        format: String,
        scope: DeviceExportScope,
        selected_ids: Option<Vec<String>>,
    ) -> DeviceExportResult {
        self.device_discovery.export(
            &file_path,
            &format,
            scope,
            &selected_ids.unwrap_or_default(),
        )
    }

    pub fn set_device_discovery_interface(&self, interface_name: String) -> String {
        self.device_discovery.set_selected_interface(interface_name)
    }

    // =========================================================================
    // Phase 10: Network Analytics & PCAP Analysis Helpers
    // =========================================================================

    pub fn collect_analytics_bundle(
        &self,
        filter: &Option<AnalyticsFilterQuery>,
    ) -> AnalyticsInputBundle {
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        let window = resolve_window(filter, now_ms);

        let (
            overview,
            interfaces,
            history_points_current,
            history_points_prev,
            connections,
            connection_events,
            processes,
            apps_current,
            attribution_status,
            capabilities,
            default_iface,
            default_virt,
        ) = {
            let adv = self.advanced_network.lock().unwrap();
            let req_iface = filter
                .as_ref()
                .and_then(|f| f.interface_name.as_deref())
                .filter(|s| !s.trim().is_empty());
            let (def_iface, def_virt) = adv.get_selected_interface_and_virtual();
            let iface = req_iface.unwrap_or(def_iface.as_str());
            (
                adv.get_cached_overview(),
                adv.get_cached_interfaces(),
                adv.get_history_window(window.start_ms, window.end_ms, Some(iface)),
                adv.get_history_window(window.prev_start_ms, window.prev_end_ms, Some(iface)),
                adv.get_cached_connections(),
                adv.get_all_connection_events(),
                adv.get_cached_processes(),
                adv.get_apps_window(window.start_ms, window.end_ms),
                adv.get_cached_attribution_status(),
                adv.get_cached_capabilities(),
                iface.to_string(),
                filter
                    .as_ref()
                    .and_then(|f| f.include_virtual)
                    .unwrap_or(def_virt),
            )
        };

        let (packet_status, packet_stats, packet_recent) = {
            let mut pm = self.packet_capture.lock().unwrap();
            let _ = pm.drain_events();
            (
                pm.get_status(),
                pm.get_statistics(Some(3600)),
                pm.get_filtered_packets(Some(1000)),
            )
        };

        let (wifi_caps, wifi_conn, wifi_networks, wifi_signal_history, wifi_bands, wifi_channels, wifi_history) = {
            let mut w = self.wifi.lock().unwrap();
            (
                w.get_capabilities(false),
                w.get_connection(&interfaces, None),
                w.get_networks(),
                w.get_signal_history(Some(3600), &interfaces),
                w.get_band_statistics(),
                w.get_channel_analysis(),
                w.get_history(Some("30d")),
            )
        };

        let (dns_status, dns_servers, dns_stats, dns_queries) = {
            let mut d = self.dns.lock().unwrap();
            (
                d.get_status(&interfaces),
                d.get_server_configuration(&interfaces),
                d.get_statistics(&interfaces),
                d.get_queries(&DnsQueryFilter {
                    limit: Some(2000),
                    ..Default::default()
                }),
            )
        };

        let (security_stats, security_alerts, security_endpoints, listening_sockets) = {
            let sec = self.security.lock().unwrap();
            (
                sec.get_overview().statistics,
                sec.get_alerts(None),
                sec.get_monitored_endpoints(),
                sec.get_listening_ports_snapshot().listening_ports,
            )
        };

        let speed_dashboard = self.get_network_quality_dashboard(Some(window.label.clone()));
        let speed_history = self.speed_test.get_history("30d");

        let device_stats = self.device_discovery.get_statistics();
        let device_list = self.device_discovery.get_devices(None);
        let device_history = self.device_discovery.get_history(Some("30d"), None);

        let (snapshots_current, snapshots_prev, retention_days) =
            self.analytics.snapshots_for_bundle(&window, &default_iface);

        AnalyticsInputBundle {
            now_ms,
            window,
            selected_interface: default_iface,
            include_virtual: default_virt,
            overview,
            interfaces,
            history_points_current,
            history_points_prev,
            connections,
            listening_sockets,
            connection_events,
            processes,
            apps_current,
            attribution_status,
            capabilities,
            packet_status,
            packet_stats,
            packet_recent,
            wifi_caps,
            wifi_conn,
            wifi_networks,
            wifi_signal_history,
            wifi_bands,
            wifi_channels,
            wifi_history,
            dns_status,
            dns_servers,
            dns_stats,
            dns_queries,
            security_stats,
            security_alerts,
            security_endpoints,
            speed_dashboard,
            speed_history,
            device_stats,
            device_list,
            device_history,
            snapshots_current,
            snapshots_prev,
            retention_days,
        }
    }

    pub fn maybe_record_analytics_snapshot(&self) -> bool {
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        let bundle = self.collect_analytics_bundle(&None);
        let ov = &bundle.overview;
        let snap = NetworkAnalyticsSnapshot {
            bucket_ts_ms: now_ms,
            interface_name: bundle.selected_interface.clone(),
            download_bytes_sec: ov.as_ref().map(|o| o.download_speed_bytes_sec).unwrap_or(0),
            upload_bytes_sec: ov.as_ref().map(|o| o.upload_speed_bytes_sec).unwrap_or(0),
            downloaded_delta_bytes: ov
                .as_ref()
                .map(|o| o.download_speed_bytes_sec.saturating_mul(60))
                .unwrap_or(0),
            uploaded_delta_bytes: ov
                .as_ref()
                .map(|o| o.upload_speed_bytes_sec.saturating_mul(60))
                .unwrap_or(0),
            active_connections: bundle.connections.len(),
            dns_queries: bundle.dns_queries.len() as u64,
            dns_avg_latency_ms: bundle.dns_stats.avg_response_time_ms,
            security_alerts: bundle.security_stats.active_alerts,
            quality_score: bundle.speed_dashboard.quality_score.score,
            latency_ms: bundle.speed_dashboard.latency_stats.current_ms,
            wifi_signal_dbm: bundle.wifi_conn.rssi_dbm,
            online_devices: Some(bundle.device_stats.online_count),
        };
        self.analytics.maybe_record_snapshot(snap)
    }

    pub fn get_analytics_overview(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkAnalyticsOverview {
        let compare = filter.as_ref().and_then(|f| f.compare_previous).unwrap_or(true);
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_overview(&bundle, compare)
    }

    pub fn get_analytics_traffic(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkTrafficAnalytics {
        let compare = filter.as_ref().and_then(|f| f.compare_previous).unwrap_or(true);
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_traffic(&bundle, compare)
    }

    pub fn get_analytics_traffic_series(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkTrafficSeries {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_traffic_series(&bundle)
    }

    pub fn get_analytics_protocols(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkProtocolStatistics {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_protocols(&bundle)
    }

    pub fn get_analytics_applications(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkApplicationAnalytics {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_applications(&bundle)
    }

    pub fn get_analytics_endpoints(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkEndpointAnalytics {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_endpoints(&bundle)
    }

    pub fn get_analytics_dns(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkDnsAnalytics {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_dns(&bundle)
    }

    pub fn get_analytics_devices(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkDeviceAnalytics {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_devices(&bundle)
    }

    pub fn get_analytics_wifi(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkWifiAnalytics {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_wifi(&bundle)
    }

    pub fn get_analytics_quality(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkQualityAnalytics {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_quality(&bundle)
    }

    pub fn get_analytics_conversations(&self, filter: Option<AnalyticsFilterQuery>) -> Vec<NetworkConversation> {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_conversations(&bundle)
    }

    pub fn get_analytics_timeline(&self, filter: Option<AnalyticsFilterQuery>) -> Vec<NetworkTimelinePoint> {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_timeline(&bundle)
    }

    pub fn get_analytics_coverage(&self, filter: Option<AnalyticsFilterQuery>) -> NetworkAnalyticsCoverage {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.get_coverage(&bundle)
    }

    pub fn generate_analytics_report(&self, req: NetworkAnalyticsReportRequest) -> Result<NetworkAnalyticsReport, String> {
        let bundle = self.collect_analytics_bundle(&req.filter);
        self.analytics.generate_report(&bundle, &req)
    }

    pub fn list_analytics_reports(&self) -> Vec<NetworkAnalyticsReport> {
        self.analytics.list_reports()
    }

    pub fn export_analytics_section(
        &self,
        section: String,
        format: String,
        file_path: Option<String>,
        filter: Option<AnalyticsFilterQuery>,
    ) -> Result<NetworkAnalyticsExportResult, String> {
        let bundle = self.collect_analytics_bundle(&filter);
        self.analytics.export_section(&bundle, &section, &format, file_path.as_deref())
    }

    pub fn get_analytics_settings(&self) -> NetworkAnalyticsSettings {
        self.analytics.settings()
    }

    pub fn update_analytics_settings(&self, settings: NetworkAnalyticsSettings) -> NetworkAnalyticsSettings {
        self.analytics.update_settings(settings)
    }

    pub fn list_saved_filters(&self, scope: Option<String>) -> Vec<SavedNetworkFilter> {
        self.analytics.list_saved_filters(scope.as_deref())
    }

    pub fn save_network_filter(
        &self,
        name: String,
        scope: String,
        description: String,
        filter: SavedFilterPayload,
    ) -> SavedNetworkFilter {
        self.analytics.save_filter(name, scope, description, filter)
    }

    pub fn delete_saved_filter(&self, id: String) -> bool {
        self.analytics.delete_filter(&id)
    }

    pub fn clear_analytics_history(&self) {
        self.analytics.clear_history();
    }

    pub fn load_pcap_file<F: FnMut(PcapAnalysisProgress)>(
        &self,
        file_path: String,
        on_progress: F,
    ) -> Result<PcapFileMetadata, String> {
        let settings = self.analytics.settings();
        let meta = self.pcap_analysis.load_file(
            &file_path,
            settings.pcap_max_file_size_mb,
            settings.pcap_max_packets,
            settings.pcap_max_memory_mb,
            on_progress,
        )?;
        if let Ok(val) = serde_json::to_value(&meta) {
            self.analytics.record_pcap_metadata(val);
        }
        Ok(meta)
    }

    pub fn cancel_pcap_analysis(&self) {
        self.pcap_analysis.request_cancel();
    }

    pub fn get_pcap_status(&self, capture_id: Option<String>) -> PcapAnalysisStatus {
        self.pcap_analysis.get_status(capture_id.as_deref())
    }

    pub fn get_pcap_metadata(&self, capture_id: Option<String>) -> Option<PcapFileMetadata> {
        self.pcap_analysis.get_metadata(capture_id.as_deref())
    }

    pub fn get_recent_pcaps(&self) -> Vec<serde_json::Value> {
        self.analytics.recent_pcap_metadata()
    }

    pub fn validate_pcap_filter(
        &self,
        capture_id: Option<String>,
        filter: PcapFilter,
    ) -> PcapFilterValidationResult {
        self.pcap_analysis.validate_filter(capture_id.as_deref(), &filter)
    }

    pub fn get_pcap_packets(
        &self,
        capture_id: Option<String>,
        filter: Option<PcapFilter>,
        offset: usize,
        limit: usize,
        sort_by: Option<String>,
        sort_order: Option<String>,
    ) -> Result<PcapPacketPage, String> {
        self.pcap_analysis
            .get_packets(capture_id.as_deref(), filter, offset, limit, sort_by, sort_order)
    }

    pub fn get_pcap_packet_details(
        &self,
        capture_id: Option<String>,
        packet_id: u64,
    ) -> Result<PcapPacketDetails, String> {
        self.pcap_analysis.get_packet_details(capture_id.as_deref(), packet_id)
    }

    pub fn get_pcap_conversations(&self, capture_id: Option<String>) -> Vec<PcapConversation> {
        self.pcap_analysis.get_conversations(capture_id.as_deref())
    }

    pub fn get_pcap_statistics(
        &self,
        capture_id: Option<String>,
        filter: Option<PcapFilter>,
    ) -> Result<PcapStatistics, String> {
        self.pcap_analysis
            .get_statistics(capture_id.as_deref(), filter.as_ref())
    }

    pub fn export_pcap_subset<F>(
        &self,
        options: PcapExportOptions,
        filter: Option<PcapFilter>,
        on_progress: F,
    ) -> Result<PcapExportResult, String>
    where
        F: FnMut(PacketExportProgress),
    {
        self.pcap_analysis
            .export_capture(&options, filter.as_ref(), on_progress)
    }

    pub fn close_pcap_capture(&self, capture_id: Option<String>) {
        self.pcap_analysis.close_capture(capture_id.as_deref());
    }

    pub fn shutdown_analytics_and_pcap(&self) {
        self.pcap_analysis.request_cancel();
        self.analytics.flush();
    }
}
