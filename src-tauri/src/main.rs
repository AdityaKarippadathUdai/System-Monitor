// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod cpu;
mod desktop;
mod disk;
mod gaming;
mod gpu;
mod memory;
mod models;
mod network;
mod platform;
mod processes;
mod shortcuts;
mod startup;
mod sys_monitor;
mod tray;

use desktop::models::{
    DesktopConfig, DesktopTelemetryPayload, ShortcutConfig, ShortcutStatus, StartupConfig,
    StartupStatus,
};
use desktop::DesktopManager;
use gaming::GamingManager;
use models::{KillResult, NetworkInterface, PingResult, ProcessInfo, SystemOverview};
use network::models::{
    ApplicationNetworkSummary, ConnectionDetails, ConnectionHistoryResponse,
    ConnectionMonitoringStatus, ConnectionStatistics, NetworkAttributionStatus, NetworkConnection,
    NetworkHistoryResponse, NetworkInterfaceDetails, NetworkStatistics, NetworkTrafficOverview,
    ProcessNetworkDetails, ProcessNetworkHistory, ProcessNetworkUsage,
};
use network::packet_monitor::filters::BpfValidationResult;
use network::packet_monitor::models::{
    PacketCaptureConfig, PacketCaptureInterface, PacketCapturePermissions, PacketCaptureStatus,
    PacketDetails, PacketExportProgress, PacketExportResult, PacketFilter, PacketMetadata,
    PacketStatistics,
};
use network::dns::models::{
    DnsCacheInfo, DnsDiagnosticsReport, DnsDomainAnalytics, DnsDomainDetails, DnsExportResult,
    DnsHistoryResponse, DnsMonitoringStatus, DnsPerformanceMetrics, DnsPrivacySettings,
    DnsQueryFilter, DnsServerConfiguration, DnsStatistics, DnsTransaction, DnsTransactionDetails,
};
use network::wifi::models::{
    WifiAccessPointDetails, WifiBandStatistics, WifiCapabilities, WifiChannelAnalysis,
    WifiConnection, WifiHistoryResponse, WifiInterface, WifiNetwork, WifiScanResult, WifiScanStatus,
    WifiSecurityGuideItem, WifiSignalHistory, WifiSignalMeasurement,
};
use network::security::models::{
    AllowlistRule, EndpointDetails, ListeningPortRecord, MonitoredEndpoint, NetworkAnomaly,
    NewAllowlistRuleInput, PortClassification, PortSecuritySnapshot, SecurityAlert,
    SecurityAlertDetails, SecurityAlertFilter, SecurityBaseline, SecurityDetectionRule,
    SecurityEvent, SecurityEventFilter, SecurityExportResult, SecurityMonitoringStatus,
    SecurityOverview, SecurityRuleConfig, SecuritySettings, SecurityStatistics,
};
use network::speed_test::models::{
    JitterMeasurement, LatencyMeasurement, LatencyMethod, LatencyStatistics,
    NetworkMonitoringSettings, NetworkQualityDashboard, NetworkQualityHistory,
    NetworkStabilityStatus, NewSpeedTestServerInput, PacketLossMeasurement,
    PacketLossSessionConfig, SpeedTestConfig, SpeedTestExportResult, SpeedTestProgress,
    SpeedTestResult, SpeedTestServer,
};
use network::device_discovery::models::{
    DeviceDetails, DeviceDiscoveryDashboard, DeviceDiscoveryInterface, DeviceDiscoveryPermissions,
    DeviceDiscoverySettings, DeviceDiscoveryStatistics, DeviceDiscoveryStatus, DeviceExportResult,
    DeviceExportScope, DeviceFilter, DeviceHistory, DeviceUpdateInput, DiscoveryMethod,
    NetworkDevice, OuiImportResult,
};
use network::analytics::models::{
    AnalyticsFilterQuery, NetworkAnalyticsCoverage, NetworkAnalyticsExportResult,
    NetworkAnalyticsOverview, NetworkAnalyticsReport, NetworkAnalyticsReportRequest,
    NetworkAnalyticsSettings, NetworkApplicationAnalytics, NetworkConversation,
    NetworkDeviceAnalytics, NetworkDnsAnalytics, NetworkEndpointAnalytics,
    NetworkProtocolStatistics, NetworkQualityAnalytics, NetworkTimelinePoint,
    NetworkTrafficAnalytics, NetworkTrafficSeries, NetworkWifiAnalytics, SavedFilterPayload,
    SavedNetworkFilter,
};
use network::pcap_analysis::models::{
    PcapAnalysisProgress, PcapAnalysisStatus, PcapConversation, PcapExportOptions,
    PcapExportResult, PcapFileMetadata, PcapFilter, PcapFilterValidationResult, PcapPacketDetails,
    PcapPacketPage, PcapStatistics,
};
use shortcuts::GlobalShortcutManager;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use sys_monitor::MonitorEngine;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

pub struct AppState {
    pub engine: Arc<MonitorEngine>,
    pub desktop: Arc<DesktopManager>,
    pub gaming: Arc<GamingManager>,
    pub shortcuts: Arc<GlobalShortcutManager>,
    pub poll_interval_ms: Arc<AtomicU64>,
    pub network_active: Arc<AtomicBool>,
    pub network_interval_ms: Arc<AtomicU64>,
    pub wifi_active: Arc<AtomicBool>,
    pub monitoring_enabled: Arc<AtomicBool>,
    pub manual_gaming_only_startup: Arc<AtomicBool>,
    pub force_quit: Arc<AtomicBool>,
    pub shutdown: Arc<AtomicBool>,
}

#[tauri::command]
fn ping() -> &'static str {
    "pong"
}

#[tauri::command]
async fn get_system_overview(state: State<'_, AppState>) -> Result<SystemOverview, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_overview())
        .await
        .map_err(|e| format!("Failed to gather overview: {}", e))
}

#[tauri::command]
async fn get_processes(state: State<'_, AppState>) -> Result<Vec<ProcessInfo>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_processes())
        .await
        .map_err(|e| format!("Failed to list processes: {}", e))
}

#[tauri::command]
async fn kill_process(pid: u32, state: State<'_, AppState>) -> Result<KillResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.kill_process(pid))
        .await
        .map_err(|e| format!("Failed to terminate process: {}", e))
}

#[tauri::command]
fn set_polling_interval(interval_ms: u64, state: State<'_, AppState>) -> u64 {
    let clamped = interval_ms.clamp(250, 10_000);
    state.poll_interval_ms.store(clamped, Ordering::Relaxed);
    clamped
}

#[tauri::command]
fn set_network_monitoring_active(
    active: bool,
    interval_ms: Option<u64>,
    state: State<'_, AppState>,
) -> bool {
    state.network_active.store(active, Ordering::Relaxed);
    if let Some(ms) = interval_ms {
        let clamped = ms.clamp(500, 10_000);
        state.network_interval_ms.store(clamped, Ordering::Relaxed);
        state.engine.set_network_polling_interval(clamped);
    }
    active
}

#[tauri::command]
async fn get_network_interfaces(
    state: State<'_, AppState>,
) -> Result<Vec<NetworkInterface>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_interfaces())
        .await
        .map_err(|e| format!("Failed to list network interfaces: {}", e))
}

#[tauri::command]
async fn get_network_overview(
    state: State<'_, AppState>,
) -> Result<NetworkTrafficOverview, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_overview())
        .await
        .map_err(|e| format!("Failed to gather network overview: {}", e))
}

#[tauri::command]
async fn get_network_processes(
    state: State<'_, AppState>,
) -> Result<Vec<ProcessNetworkUsage>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_processes())
        .await
        .map_err(|e| format!("Failed to gather process network usage: {}", e))
}

#[tauri::command]
async fn get_network_connections(
    state: State<'_, AppState>,
) -> Result<Vec<NetworkConnection>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_connections())
        .await
        .map_err(|e| format!("Failed to gather network connections: {}", e))
}

#[tauri::command]
async fn get_connection_details(
    connection_id: String,
    state: State<'_, AppState>,
) -> Result<Option<ConnectionDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_connection_details(connection_id))
        .await
        .map_err(|e| format!("Failed to read connection details: {}", e))
}

#[tauri::command]
async fn get_connection_history(
    period: Option<String>,
    protocol: Option<String>,
    event_type: Option<String>,
    application: Option<String>,
    remote_ip: Option<String>,
    port: Option<u16>,
    state: State<'_, AppState>,
) -> Result<ConnectionHistoryResponse, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || {
        engine.get_connection_history(period, protocol, event_type, application, remote_ip, port)
    })
    .await
    .map_err(|e| format!("Failed to read connection history: {}", e))
}

#[tauri::command]
async fn get_listening_sockets(
    state: State<'_, AppState>,
) -> Result<Vec<NetworkConnection>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_listening_sockets())
        .await
        .map_err(|e| format!("Failed to gather listening sockets: {}", e))
}

#[tauri::command]
async fn get_connection_statistics(
    state: State<'_, AppState>,
) -> Result<ConnectionStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_connection_statistics())
        .await
        .map_err(|e| format!("Failed to gather connection statistics: {}", e))
}

#[tauri::command]
async fn get_connection_monitoring_status(
    state: State<'_, AppState>,
) -> Result<ConnectionMonitoringStatus, String> {
    let engine = state.engine.clone();
    let active = state.network_active.load(Ordering::Relaxed);
    let interval_ms = state.network_interval_ms.load(Ordering::Relaxed);
    tokio::task::spawn_blocking(move || engine.get_connection_monitoring_status(active, interval_ms))
        .await
        .map_err(|e| format!("Failed to inspect connection monitoring status: {}", e))
}

#[tauri::command]
async fn get_process_network_usage(
    pid: u32,
    state: State<'_, AppState>,
) -> Result<Option<ProcessNetworkUsage>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_process_network_usage(pid))
        .await
        .map_err(|e| format!("Failed to read process network usage: {}", e))
}

#[tauri::command]
async fn get_process_network_details(
    pid: u32,
    state: State<'_, AppState>,
) -> Result<Option<ProcessNetworkDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_process_network_details(pid))
        .await
        .map_err(|e| format!("Failed to inspect process network details: {}", e))
}

#[tauri::command]
async fn get_process_network_history(
    period: Option<String>,
    pid: Option<u32>,
    application_key: Option<String>,
    state: State<'_, AppState>,
) -> Result<ProcessNetworkHistory, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || {
        engine.get_process_network_history(period, pid, application_key)
    })
    .await
    .map_err(|e| format!("Failed to read process network history: {}", e))
}

#[tauri::command]
async fn get_top_network_processes(
    period: Option<String>,
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<ApplicationNetworkSummary, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_top_network_processes(period, limit))
        .await
        .map_err(|e| format!("Failed to read top network applications: {}", e))
}

#[tauri::command]
async fn get_network_attribution_status(
    state: State<'_, AppState>,
) -> Result<NetworkAttributionStatus, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_attribution_status())
        .await
        .map_err(|e| format!("Failed to inspect network attribution status: {}", e))
}

#[tauri::command]
fn set_network_interface(interface_name: String, state: State<'_, AppState>) -> String {
    state.engine.set_network_interface(interface_name)
}

#[tauri::command]
fn set_include_virtual_interfaces(include: bool, state: State<'_, AppState>) -> bool {
    state.engine.set_include_virtual_interfaces(include)
}

#[tauri::command]
async fn get_network_statistics(
    interface_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<NetworkStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_statistics(interface_name))
        .await
        .map_err(|e| format!("Failed to read network statistics: {}", e))
}

#[tauri::command]
async fn get_network_interface_details(
    interface_name: String,
    period: Option<String>,
    state: State<'_, AppState>,
) -> Result<Option<NetworkInterfaceDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_interface_details(interface_name, period))
        .await
        .map_err(|e| format!("Failed to read network interface details: {}", e))
}

#[tauri::command]
async fn get_network_history(
    period: String,
    interface_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<NetworkHistoryResponse, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_history(period, interface_name))
        .await
        .map_err(|e| format!("Failed to read network history: {}", e))
}

#[tauri::command]
async fn get_packet_capture_interfaces(
    state: State<'_, AppState>,
) -> Result<Vec<PacketCaptureInterface>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_packet_capture_interfaces())
        .await
        .map_err(|e| format!("Failed to list packet capture interfaces: {}", e))
}

#[tauri::command]
async fn get_packet_capture_permissions(
    state: State<'_, AppState>,
) -> Result<PacketCapturePermissions, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_packet_capture_permissions())
        .await
        .map_err(|e| format!("Failed to inspect packet capture permissions: {}", e))
}

#[tauri::command]
async fn get_packet_capture_status(
    state: State<'_, AppState>,
) -> Result<PacketCaptureStatus, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_packet_capture_status())
        .await
        .map_err(|e| format!("Failed to get packet capture status: {}", e))
}

#[tauri::command]
async fn start_packet_capture(
    config: PacketCaptureConfig,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<PacketCaptureStatus, String> {
    let engine = state.engine.clone();
    let res = tokio::task::spawn_blocking(move || engine.start_packet_capture(config))
        .await
        .map_err(|e| format!("Failed to start packet capture: {}", e))?;
    match res {
        Ok(status) => {
            let _ = app_handle.emit("packet_capture_status", &status);
            Ok(status)
        }
        Err(err_msg) => {
            let _ = app_handle.emit("packet_capture_error", &err_msg);
            Err(err_msg)
        }
    }
}

#[tauri::command]
async fn stop_packet_capture(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<PacketCaptureStatus, String> {
    let engine = state.engine.clone();
    let status = tokio::task::spawn_blocking(move || engine.stop_packet_capture())
        .await
        .map_err(|e| format!("Failed to stop packet capture: {}", e))?;
    let _ = app_handle.emit("packet_capture_status", &status);
    Ok(status)
}

#[tauri::command]
async fn pause_packet_display(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<PacketCaptureStatus, String> {
    let engine = state.engine.clone();
    let status = tokio::task::spawn_blocking(move || engine.pause_packet_display())
        .await
        .map_err(|e| format!("Failed to pause packet display: {}", e))?;
    let _ = app_handle.emit("packet_capture_status", &status);
    Ok(status)
}

#[tauri::command]
async fn resume_packet_display(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<PacketCaptureStatus, String> {
    let engine = state.engine.clone();
    let status = tokio::task::spawn_blocking(move || engine.resume_packet_display())
        .await
        .map_err(|e| format!("Failed to resume packet display: {}", e))?;
    let _ = app_handle.emit("packet_capture_status", &status);
    Ok(status)
}

#[tauri::command]
async fn clear_packet_capture(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<PacketCaptureStatus, String> {
    let engine = state.engine.clone();
    let status = tokio::task::spawn_blocking(move || engine.clear_packet_capture())
        .await
        .map_err(|e| format!("Failed to clear packet capture: {}", e))?;
    let _ = app_handle.emit("packet_capture_status", &status);
    Ok(status)
}

#[tauri::command]
async fn get_captured_packets(
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<PacketMetadata>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_captured_packets(limit))
        .await
        .map_err(|e| format!("Failed to list captured packets: {}", e))
}

#[tauri::command]
async fn get_packet_details(
    packet_id: u64,
    state: State<'_, AppState>,
) -> Result<Option<PacketDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_packet_details(packet_id))
        .await
        .map_err(|e| format!("Failed to read packet details: {}", e))
}

#[tauri::command]
async fn apply_packet_display_filter(
    filter: PacketFilter,
    state: State<'_, AppState>,
) -> Result<Vec<PacketMetadata>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.apply_packet_display_filter(filter))
        .await
        .map_err(|e| format!("Failed to apply packet display filter: {}", e))
}

#[tauri::command]
async fn apply_packet_capture_filter(
    filter_expr: String,
    state: State<'_, AppState>,
) -> Result<BpfValidationResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.apply_packet_capture_filter(filter_expr))
        .await
        .map_err(|e| format!("Failed to validate packet capture filter: {}", e))
}

#[tauri::command]
async fn get_packet_statistics(
    range_secs: Option<u64>,
    state: State<'_, AppState>,
) -> Result<PacketStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_packet_statistics(range_secs))
        .await
        .map_err(|e| format!("Failed to fetch packet statistics: {}", e))
}

#[tauri::command]
async fn export_packet_capture(
    format: String,
    file_path: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<PacketExportResult, String> {
    let engine = state.engine.clone();
    let app_clone = app_handle.clone();
    tokio::task::spawn_blocking(move || {
        engine.export_packet_capture(&format, &file_path, |progress| {
            let _ = app_clone.emit("packet_export_progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Failed to export capture: {}", e))?
}

#[tauri::command]
async fn ping_target(target: String, port: Option<u16>) -> PingResult {
    network::ping_target(target, port).await
}

#[tauri::command]
fn set_wifi_monitoring_active(active: bool, state: State<'_, AppState>) -> bool {
    state.wifi_active.store(active, Ordering::Relaxed);
    active
}

#[tauri::command]
async fn get_wifi_interfaces(state: State<'_, AppState>) -> Result<Vec<WifiInterface>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_interfaces())
        .await
        .map_err(|e| format!("Failed to list Wi-Fi interfaces: {}", e))
}

#[tauri::command]
fn set_wifi_interface(interface_name: Option<String>, state: State<'_, AppState>) {
    state.engine.set_wifi_interface(interface_name);
}

#[tauri::command]
async fn get_wifi_capabilities(
    force_refresh: Option<bool>,
    state: State<'_, AppState>,
) -> Result<WifiCapabilities, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_capabilities(force_refresh))
        .await
        .map_err(|e| format!("Failed to check Wi-Fi capabilities: {}", e))
}

#[tauri::command]
async fn get_wifi_connection(
    interface_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<WifiConnection, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_connection(interface_name))
        .await
        .map_err(|e| format!("Failed to inspect Wi-Fi connection: {}", e))
}

#[tauri::command]
async fn get_wifi_scan_status(state: State<'_, AppState>) -> Result<WifiScanStatus, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_scan_status())
        .await
        .map_err(|e| format!("Failed to read Wi-Fi scan status: {}", e))
}

#[tauri::command]
async fn scan_wifi_networks(
    interface_name: Option<String>,
    force_rescan: Option<bool>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<WifiScanResult, String> {
    let pre_status = state.engine.get_wifi_scan_status();
    let _ = app_handle.emit("wifi_scan_started", &pre_status);
    let engine = state.engine.clone();
    let result = tokio::task::spawn_blocking(move || engine.scan_wifi_networks(interface_name, force_rescan))
        .await
        .map_err(|e| format!("Failed to scan Wi-Fi networks: {}", e))?;
    if let Some(ref err) = result.status.last_error {
        let _ = app_handle.emit("wifi_scan_error", err);
    } else {
        let _ = app_handle.emit("wifi_scan_completed", &result);
        let _ = app_handle.emit("wifi_networks_updated", &result.networks);
    }
    Ok(result)
}

#[tauri::command]
async fn stop_wifi_scan(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<WifiScanStatus, String> {
    let engine = state.engine.clone();
    let status = tokio::task::spawn_blocking(move || engine.stop_wifi_scan())
        .await
        .map_err(|e| format!("Failed to stop Wi-Fi scan: {}", e))?;
    let _ = app_handle.emit("wifi_scan_completed", &status);
    Ok(status)
}

#[tauri::command]
fn set_wifi_auto_scan_config(
    enabled: bool,
    interval_secs: Option<u64>,
    state: State<'_, AppState>,
) -> WifiScanStatus {
    state.engine.set_wifi_auto_scan_config(enabled, interval_secs)
}

#[tauri::command]
async fn get_wifi_networks(state: State<'_, AppState>) -> Result<Vec<WifiNetwork>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_networks())
        .await
        .map_err(|e| format!("Failed to get scanned Wi-Fi networks: {}", e))
}

#[tauri::command]
async fn get_wifi_network_details(
    network_id: String,
    state: State<'_, AppState>,
) -> Result<Option<WifiAccessPointDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_network_details(network_id))
        .await
        .map_err(|e| format!("Failed to read access point details: {}", e))
}

#[tauri::command]
async fn get_wifi_signal(state: State<'_, AppState>) -> Result<Option<WifiSignalMeasurement>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_signal())
        .await
        .map_err(|e| format!("Failed to read Wi-Fi signal: {}", e))
}

#[tauri::command]
async fn get_wifi_signal_history(
    range_secs: Option<u64>,
    state: State<'_, AppState>,
) -> Result<WifiSignalHistory, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_signal_history(range_secs))
        .await
        .map_err(|e| format!("Failed to read Wi-Fi signal history: {}", e))
}

#[tauri::command]
async fn get_wifi_channel_analysis(
    state: State<'_, AppState>,
) -> Result<WifiChannelAnalysis, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_channel_analysis())
        .await
        .map_err(|e| format!("Failed to analyze Wi-Fi channels: {}", e))
}

#[tauri::command]
async fn get_wifi_band_statistics(
    state: State<'_, AppState>,
) -> Result<WifiBandStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_band_statistics())
        .await
        .map_err(|e| format!("Failed to analyze Wi-Fi bands: {}", e))
}

#[tauri::command]
async fn get_wifi_history(
    period: Option<String>,
    state: State<'_, AppState>,
) -> Result<WifiHistoryResponse, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_wifi_history(period))
        .await
        .map_err(|e| format!("Failed to read Wi-Fi history: {}", e))
}

#[tauri::command]
async fn set_wifi_retention_days(
    days: u32,
    state: State<'_, AppState>,
) -> Result<u32, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.set_wifi_retention_days(days))
        .await
        .map_err(|e| format!("Failed to update Wi-Fi retention setting: {}", e))
}

#[tauri::command]
async fn clear_wifi_history(state: State<'_, AppState>) -> Result<WifiHistoryResponse, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.clear_wifi_history())
        .await
        .map_err(|e| format!("Failed to clear Wi-Fi history: {}", e))
}

#[tauri::command]
fn get_wifi_security_guide(state: State<'_, AppState>) -> Vec<WifiSecurityGuideItem> {
    state.engine.get_wifi_security_guide()
}

#[tauri::command]
async fn get_dns_monitor_status(
    state: State<'_, AppState>,
) -> Result<DnsMonitoringStatus, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_monitor_status())
        .await
        .map_err(|e| format!("Failed to get DNS monitor status: {}", e))
}

#[tauri::command]
async fn start_dns_monitoring(
    app: AppHandle,
    interface_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<DnsMonitoringStatus, String> {
    let engine = state.engine.clone();
    let res = tokio::task::spawn_blocking(move || engine.start_dns_monitoring(interface_name))
        .await
        .map_err(|e| format!("Failed to start DNS monitoring: {}", e))?;
    match res {
        Ok(status) => {
            let _ = app.emit("dns_monitor_status", &status);
            Ok(status)
        }
        Err(err) => {
            let _ = app.emit("dns_monitor_error", &err);
            Err(err)
        }
    }
}

#[tauri::command]
async fn stop_dns_monitoring(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<DnsMonitoringStatus, String> {
    let engine = state.engine.clone();
    let status = tokio::task::spawn_blocking(move || engine.stop_dns_monitoring())
        .await
        .map_err(|e| format!("Failed to stop DNS monitoring: {}", e))?;
    let _ = app.emit("dns_monitor_status", &status);
    Ok(status)
}

#[tauri::command]
async fn get_dns_queries(
    filter: Option<DnsQueryFilter>,
    state: State<'_, AppState>,
) -> Result<Vec<DnsTransaction>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_queries(filter))
        .await
        .map_err(|e| format!("Failed to query DNS transactions: {}", e))
}

#[tauri::command]
async fn get_dns_query_details(
    query_id: u64,
    state: State<'_, AppState>,
) -> Result<Option<DnsTransactionDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_query_details(query_id))
        .await
        .map_err(|e| format!("Failed to load DNS query details: {}", e))
}

#[tauri::command]
async fn get_dns_servers(
    state: State<'_, AppState>,
) -> Result<DnsServerConfiguration, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_servers())
        .await
        .map_err(|e| format!("Failed to discover DNS servers: {}", e))
}

#[tauri::command]
async fn get_dns_statistics(state: State<'_, AppState>) -> Result<DnsStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_statistics())
        .await
        .map_err(|e| format!("Failed to compute DNS statistics: {}", e))
}

#[tauri::command]
async fn get_dns_domain_analytics(
    window: Option<String>,
    state: State<'_, AppState>,
) -> Result<DnsDomainAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_domain_analytics(window))
        .await
        .map_err(|e| format!("Failed to compute DNS domain analytics: {}", e))
}

#[tauri::command]
async fn get_dns_domain_details(
    domain: String,
    state: State<'_, AppState>,
) -> Result<DnsDomainDetails, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_domain_details(domain))
        .await
        .map_err(|e| format!("Failed to load DNS domain details: {}", e))
}

#[tauri::command]
async fn get_dns_performance(
    window: Option<String>,
    dns_server: Option<String>,
    query_type: Option<String>,
    state: State<'_, AppState>,
) -> Result<DnsPerformanceMetrics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_performance(window, dns_server, query_type))
        .await
        .map_err(|e| format!("Failed to compute DNS performance metrics: {}", e))
}

#[tauri::command]
async fn get_dns_history(
    period: Option<String>,
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<DnsHistoryResponse, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_history(period, limit))
        .await
        .map_err(|e| format!("Failed to load DNS history: {}", e))
}

#[tauri::command]
fn set_dns_retention_days(days: u32, state: State<'_, AppState>) -> u32 {
    state.engine.set_dns_retention_days(days)
}

#[tauri::command]
fn set_dns_privacy_config(
    persist_history: bool,
    retention_days: u32,
    max_in_memory_queries: Option<usize>,
    state: State<'_, AppState>,
) -> DnsPrivacySettings {
    state
        .engine
        .set_dns_privacy_config(persist_history, retention_days, max_in_memory_queries)
}

#[tauri::command]
fn clear_dns_history(state: State<'_, AppState>) -> DnsHistoryResponse {
    state.engine.clear_dns_history()
}

#[tauri::command]
async fn export_dns_history(
    file_path: String,
    format: String,
    state: State<'_, AppState>,
) -> Result<DnsExportResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.export_dns_history(file_path, format))
        .await
        .map_err(|e| format!("Failed to export DNS history: {}", e))
}

#[tauri::command]
async fn get_dns_diagnostics(
    state: State<'_, AppState>,
) -> Result<DnsDiagnosticsReport, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_diagnostics())
        .await
        .map_err(|e| format!("Failed to load DNS diagnostics: {}", e))
}

#[tauri::command]
async fn run_dns_diagnostic(
    app: AppHandle,
    target_server: Option<String>,
    test_domain: Option<String>,
    state: State<'_, AppState>,
) -> Result<DnsDiagnosticsReport, String> {
    let _ = app.emit("dns_diagnostic_progress", "Running on-demand DNS probes...");
    let engine = state.engine.clone();
    let report = tokio::task::spawn_blocking(move || {
        engine.run_dns_diagnostic(target_server, test_domain)
    })
    .await
    .map_err(|e| format!("Failed to run DNS diagnostics: {}", e))??;
    let _ = app.emit("dns_diagnostic_completed", &report);
    Ok(report)
}

#[tauri::command]
async fn get_dns_cache_information(state: State<'_, AppState>) -> Result<DnsCacheInfo, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_dns_cache_information())
        .await
        .map_err(|e| format!("Failed to inspect OS DNS cache: {}", e))
}

#[tauri::command]
async fn get_security_overview(state: State<'_, AppState>) -> Result<SecurityOverview, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_overview())
        .await
        .map_err(|e| format!("Failed to read security overview: {}", e))
}

#[tauri::command]
async fn get_security_status(
    state: State<'_, AppState>,
) -> Result<SecurityMonitoringStatus, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_status())
        .await
        .map_err(|e| format!("Failed to read security status: {}", e))
}

#[tauri::command]
async fn get_security_statistics(state: State<'_, AppState>) -> Result<SecurityStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_statistics())
        .await
        .map_err(|e| format!("Failed to read security statistics: {}", e))
}

#[tauri::command]
async fn get_security_alerts(
    filter: Option<SecurityAlertFilter>,
    state: State<'_, AppState>,
) -> Result<Vec<SecurityAlert>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_alerts(filter))
        .await
        .map_err(|e| format!("Failed to fetch security alerts: {}", e))
}

#[tauri::command]
async fn get_security_alert_details(
    alert_id: String,
    state: State<'_, AppState>,
) -> Result<Option<SecurityAlertDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_alert_details(alert_id))
        .await
        .map_err(|e| format!("Failed to fetch security alert details: {}", e))
}

#[tauri::command]
async fn update_security_alert_status(
    app: AppHandle,
    alert_id: String,
    status: String,
    reason: Option<String>,
    state: State<'_, AppState>,
) -> Result<SecurityAlert, String> {
    let engine = state.engine.clone();
    let updated = tokio::task::spawn_blocking(move || {
        engine.update_security_alert_status(alert_id, status, reason)
    })
    .await
    .map_err(|e| format!("Failed to update security alert status: {}", e))??;
    let _ = app.emit("security_alert_updated", &updated);
    Ok(updated)
}

#[tauri::command]
async fn add_security_alert_note(
    app: AppHandle,
    alert_id: String,
    note: String,
    state: State<'_, AppState>,
) -> Result<SecurityAlert, String> {
    let engine = state.engine.clone();
    let updated =
        tokio::task::spawn_blocking(move || engine.add_security_alert_note(alert_id, note))
            .await
            .map_err(|e| format!("Failed to add investigation note: {}", e))??;
    let _ = app.emit("security_alert_updated", &updated);
    Ok(updated)
}

#[tauri::command]
async fn get_security_events(
    filter: Option<SecurityEventFilter>,
    state: State<'_, AppState>,
) -> Result<Vec<SecurityEvent>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_events(filter))
        .await
        .map_err(|e| format!("Failed to fetch security events: {}", e))
}

#[tauri::command]
async fn get_security_rules(
    state: State<'_, AppState>,
) -> Result<Vec<SecurityDetectionRule>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_rules())
        .await
        .map_err(|e| format!("Failed to fetch security rules: {}", e))
}

#[tauri::command]
async fn update_security_rule(
    rule: SecurityRuleConfig,
    state: State<'_, AppState>,
) -> Result<Vec<SecurityDetectionRule>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.update_security_rule(rule))
        .await
        .map_err(|e| format!("Failed to update security rule: {}", e))?
}

#[tauri::command]
async fn get_security_settings(state: State<'_, AppState>) -> Result<SecuritySettings, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_settings())
        .await
        .map_err(|e| format!("Failed to read security settings: {}", e))
}

#[tauri::command]
async fn update_security_settings(
    settings: SecuritySettings,
    state: State<'_, AppState>,
) -> Result<SecuritySettings, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.update_security_settings(settings))
        .await
        .map_err(|e| format!("Failed to save security settings: {}", e))
}

#[tauri::command]
async fn set_security_monitoring_enabled(
    app: AppHandle,
    enabled: bool,
    state: State<'_, AppState>,
) -> Result<SecurityMonitoringStatus, String> {
    let engine = state.engine.clone();
    let st = tokio::task::spawn_blocking(move || engine.set_security_monitoring_enabled(enabled))
        .await
        .map_err(|e| format!("Failed to toggle security monitoring: {}", e))?;
    let _ = app.emit("security_monitor_status", &st);
    Ok(st)
}

#[tauri::command]
async fn get_security_allowlist(state: State<'_, AppState>) -> Result<Vec<AllowlistRule>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_allowlist())
        .await
        .map_err(|e| format!("Failed to read allowlist: {}", e))
}

#[tauri::command]
async fn add_security_allowlist_rule(
    input: NewAllowlistRuleInput,
    state: State<'_, AppState>,
) -> Result<AllowlistRule, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.add_security_allowlist_rule(input))
        .await
        .map_err(|e| format!("Failed to add allowlist rule: {}", e))?
}

#[tauri::command]
async fn remove_security_allowlist_rule(
    id: String,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.remove_security_allowlist_rule(id))
        .await
        .map_err(|e| format!("Failed to remove allowlist rule: {}", e))
}

#[tauri::command]
async fn toggle_security_allowlist_rule(
    id: String,
    enabled: bool,
    state: State<'_, AppState>,
) -> Result<Option<AllowlistRule>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.toggle_security_allowlist_rule(id, enabled))
        .await
        .map_err(|e| format!("Failed to toggle allowlist rule: {}", e))
}

#[tauri::command]
async fn get_security_listening_ports(
    state: State<'_, AppState>,
) -> Result<PortSecuritySnapshot, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_listening_ports())
        .await
        .map_err(|e| format!("Failed to inspect listening ports: {}", e))
}

#[tauri::command]
async fn classify_security_listening_port(
    port_key: String,
    classification: PortClassification,
    state: State<'_, AppState>,
) -> Result<ListeningPortRecord, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || {
        engine.classify_security_listening_port(port_key, classification)
    })
    .await
    .map_err(|e| format!("Failed to classify listening port: {}", e))?
}

#[tauri::command]
async fn get_security_endpoints(
    state: State<'_, AppState>,
) -> Result<Vec<MonitoredEndpoint>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_endpoints())
        .await
        .map_err(|e| format!("Failed to fetch endpoint history: {}", e))
}

#[tauri::command]
async fn get_security_endpoint_details(
    ip_or_id: String,
    state: State<'_, AppState>,
) -> Result<Option<EndpointDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_endpoint_details(ip_or_id))
        .await
        .map_err(|e| format!("Failed to fetch endpoint details: {}", e))
}

#[tauri::command]
async fn get_security_baseline(state: State<'_, AppState>) -> Result<SecurityBaseline, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_baseline())
        .await
        .map_err(|e| format!("Failed to fetch security baseline: {}", e))
}

#[tauri::command]
async fn reset_security_baseline(state: State<'_, AppState>) -> Result<SecurityBaseline, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.reset_security_baseline())
        .await
        .map_err(|e| format!("Failed to reset security baseline: {}", e))
}

#[tauri::command]
async fn get_security_anomalies(
    state: State<'_, AppState>,
) -> Result<Vec<NetworkAnomaly>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_security_anomalies())
        .await
        .map_err(|e| format!("Failed to read network anomalies: {}", e))
}

#[tauri::command]
async fn clear_security_history(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SecurityOverview, String> {
    let engine = state.engine.clone();
    let overview = tokio::task::spawn_blocking(move || engine.clear_security_history())
        .await
        .map_err(|e| format!("Failed to clear security history: {}", e))?;
    let _ = app.emit("security_overview_stream", &overview);
    Ok(overview)
}

#[tauri::command]
async fn export_security_alerts(
    file_path: String,
    format: String,
    state: State<'_, AppState>,
) -> Result<SecurityExportResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.export_security_alerts(file_path, format))
        .await
        .map_err(|e| format!("Failed to export security alerts: {}", e))
}

#[tauri::command]
async fn get_network_quality_dashboard(
    window: Option<String>,
    state: State<'_, AppState>,
) -> Result<NetworkQualityDashboard, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_quality_dashboard(window))
        .await
        .map_err(|e| format!("Failed to load network quality dashboard: {}", e))
}

#[tauri::command]
async fn start_network_speed_test(
    app: AppHandle,
    config: Option<SpeedTestConfig>,
    state: State<'_, AppState>,
) -> Result<SpeedTestResult, String> {
    let engine = state.engine.clone();
    let cfg = config.unwrap_or_default();
    let active_iface = tokio::task::spawn_blocking({
        let e = engine.clone();
        move || Some(e.collect_speed_test_context().3)
    })
    .await
    .ok()
    .flatten();

    let st_engine = engine.speed_test.clone();
    let progress_app = app.clone();
    let progress_engine = engine.speed_test.clone();
    let stop_reporter = Arc::new(AtomicBool::new(false));
    let stop_flag = stop_reporter.clone();

    let reporter_handle = tauri::async_runtime::spawn(async move {
        while !stop_flag.load(Ordering::Relaxed) {
            let p = progress_engine.get_progress();
            let _ = progress_app.emit("speed_test_progress", &p);
            tokio::time::sleep(tokio::time::Duration::from_millis(250)).await;
        }
    });

    let res = st_engine.run_speed_test(cfg, active_iface).await;
    stop_reporter.store(true, Ordering::Relaxed);
    let _ = reporter_handle.await;

    let final_progress = engine.get_speed_test_progress();
    let _ = app.emit("speed_test_progress", &final_progress);

    match res {
        Ok(result) => {
            let _ = app.emit("speed_test_completed", &result);
            Ok(result)
        }
        Err(err) => {
            let _ = app.emit("speed_test_error", &err);
            Err(err)
        }
    }
}

#[tauri::command]
fn cancel_network_speed_test(app: AppHandle, state: State<'_, AppState>) -> SpeedTestProgress {
    let p = state.engine.cancel_speed_test();
    let _ = app.emit("speed_test_progress", &p);
    p
}

#[tauri::command]
fn get_speed_test_progress(state: State<'_, AppState>) -> SpeedTestProgress {
    state.engine.get_speed_test_progress()
}

#[tauri::command]
async fn refresh_speed_test_servers(
    state: State<'_, AppState>,
) -> Result<Vec<SpeedTestServer>, String> {
    Ok(state.engine.speed_test.refresh_servers(3000).await)
}

#[tauri::command]
fn add_speed_test_server(
    input: NewSpeedTestServerInput,
    state: State<'_, AppState>,
) -> Result<Vec<SpeedTestServer>, String> {
    state.engine.add_speed_test_server(input)
}

#[tauri::command]
fn remove_speed_test_server(
    server_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<SpeedTestServer>, String> {
    state.engine.remove_speed_test_server(server_id)
}

#[tauri::command]
fn select_speed_test_server(
    server_id: String,
    state: State<'_, AppState>,
) -> Result<SpeedTestServer, String> {
    state.engine.select_speed_test_server(server_id)
}

#[tauri::command]
async fn measure_latency_now(
    app: AppHandle,
    host: String,
    port: Option<u16>,
    method: Option<LatencyMethod>,
    http_url: Option<String>,
    state: State<'_, AppState>,
) -> Result<LatencyMeasurement, String> {
    let m = state
        .engine
        .measure_single_latency_target(
            host,
            port,
            method.unwrap_or(LatencyMethod::Tcp),
            http_url,
        )
        .await?;
    let _ = app.emit("quality_latency_sample", &m);
    Ok(m)
}

#[tauri::command]
async fn get_latency_statistics(
    window: Option<String>,
    target_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<LatencyStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_latency_statistics(window, target_id))
        .await
        .map_err(|e| format!("Failed to read latency statistics: {}", e))
}

#[tauri::command]
async fn get_jitter_metrics(
    window: Option<String>,
    target_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<JitterMeasurement, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_jitter_metrics(window, target_id))
        .await
        .map_err(|e| format!("Failed to compute jitter metrics: {}", e))
}

#[tauri::command]
fn start_packet_loss_monitor(
    app: AppHandle,
    config: PacketLossSessionConfig,
    state: State<'_, AppState>,
) -> Result<PacketLossMeasurement, String> {
    let res = state.engine.start_packet_loss_monitor(config)?;
    let _ = app.emit("quality_packet_loss_update", &res);
    Ok(res)
}

#[tauri::command]
fn stop_packet_loss_monitor(
    app: AppHandle,
    state: State<'_, AppState>,
) -> PacketLossMeasurement {
    let res = state.engine.stop_packet_loss_monitor();
    let _ = app.emit("quality_packet_loss_update", &res);
    res
}

#[tauri::command]
fn get_packet_loss_status(state: State<'_, AppState>) -> PacketLossMeasurement {
    state.engine.get_packet_loss_status()
}

#[tauri::command]
fn get_network_stability_status(state: State<'_, AppState>) -> NetworkStabilityStatus {
    state.engine.get_network_stability_status()
}

#[tauri::command]
async fn get_network_quality_history(
    period: Option<String>,
    state: State<'_, AppState>,
) -> Result<NetworkQualityHistory, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_network_quality_history(period))
        .await
        .map_err(|e| format!("Failed to load network quality history: {}", e))
}

#[tauri::command]
fn get_network_quality_settings(state: State<'_, AppState>) -> NetworkMonitoringSettings {
    state.engine.get_network_quality_settings()
}

#[tauri::command]
fn update_network_quality_settings(
    settings: NetworkMonitoringSettings,
    state: State<'_, AppState>,
) -> NetworkMonitoringSettings {
    state.engine.update_network_quality_settings(settings)
}

#[tauri::command]
async fn clear_network_quality_history(
    state: State<'_, AppState>,
) -> Result<NetworkQualityHistory, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.clear_network_quality_history())
        .await
        .map_err(|e| format!("Failed to clear network quality history: {}", e))
}

#[tauri::command]
async fn export_network_quality_history(
    file_path: String,
    format: String,
    state: State<'_, AppState>,
) -> Result<SpeedTestExportResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.export_network_quality_history(file_path, format))
        .await
        .map_err(|e| format!("Failed to export network quality history: {}", e))
}

// =========================================================================
// Phase 9: Network Device Discovery Commands
// =========================================================================

async fn execute_device_discovery_and_emit(
    app: AppHandle,
    engine: Arc<MonitorEngine>,
    interface_name: Option<String>,
    method: Option<DiscoveryMethod>,
    tcp_ports: Option<Vec<u16>>,
) -> Result<DeviceDiscoveryDashboard, String> {
    let status_before = engine.get_device_discovery_status();
    let _ = app.emit("device_discovery_started", &status_before);

    let ifaces = {
        let e = engine.clone();
        tokio::task::spawn_blocking(move || e.get_network_interfaces())
            .await
            .map_err(|e| format!("Failed collecting interfaces: {}", e))?
    };

    let progress_app = app.clone();
    let scan_res = engine
        .device_discovery
        .run_discovery(ifaces, interface_name.clone(), method, tcp_ports, move |prog| {
            let _ = progress_app.emit("device_discovery_progress", &prog);
        })
        .await;

    match scan_res {
        Ok(res) => {
            for dev in &res.newly_discovered {
                let _ = app.emit("device_discovered", dev);
            }
            for dev in &res.updated_devices {
                let _ = app.emit("device_updated", dev);
            }
            for ev in &res.new_events {
                let _ = app.emit("device_status_changed", ev);
            }
            if !res.security_candidates.is_empty() {
                let sec_cands = res.security_candidates;
                let sec_engine = engine.clone();
                if let Ok((new_alerts, upd_alerts, sec_events, notifs)) =
                    tokio::task::spawn_blocking(move || {
                        sec_engine.ingest_device_security_candidates(sec_cands)
                    })
                    .await
                {
                    for a in &new_alerts {
                        let _ = app.emit("security_alert_created", a);
                    }
                    for a in &upd_alerts {
                        let _ = app.emit("security_alert_updated", a);
                    }
                    if !sec_events.is_empty() {
                        let _ = app.emit("security_event_stream", &sec_events);
                    }
                    for n in &notifs {
                        let _ = app.emit("security_notification_dispatch", n);
                    }
                }
            }

            let hist = engine.get_device_discovery_history(Some("24h".to_string()), None);
            let _ = app.emit("device_discovery_history_updated", &hist);

            let dash = {
                let e = engine.clone();
                let iface_c = interface_name.clone();
                tokio::task::spawn_blocking(move || e.get_device_discovery_dashboard(iface_c))
                    .await
                    .map_err(|e| format!("Failed reading discovery dashboard: {}", e))?
            };
            let _ = app.emit("device_discovery_completed", &dash);
            Ok(dash)
        }
        Err(err) => {
            let _ = app.emit("device_discovery_error", &err);
            Err(err)
        }
    }
}

#[tauri::command]
async fn get_device_discovery_dashboard(
    interface_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<DeviceDiscoveryDashboard, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_device_discovery_dashboard(interface_name))
        .await
        .map_err(|e| format!("Failed loading device discovery dashboard: {}", e))
}

#[tauri::command]
async fn get_device_discovery_interfaces(
    state: State<'_, AppState>,
) -> Result<Vec<DeviceDiscoveryInterface>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_device_discovery_interfaces())
        .await
        .map_err(|e| format!("Failed listing discovery interfaces: {}", e))
}

#[tauri::command]
fn get_device_discovery_status(state: State<'_, AppState>) -> DeviceDiscoveryStatus {
    state.engine.get_device_discovery_status()
}

#[tauri::command]
fn get_device_discovery_permissions(state: State<'_, AppState>) -> DeviceDiscoveryPermissions {
    state.engine.get_device_discovery_permissions()
}

#[tauri::command]
async fn start_device_discovery(
    app: AppHandle,
    interface_name: Option<String>,
    method: Option<DiscoveryMethod>,
    tcp_ports: Option<Vec<u16>>,
    state: State<'_, AppState>,
) -> Result<DeviceDiscoveryDashboard, String> {
    execute_device_discovery_and_emit(
        app,
        state.engine.clone(),
        interface_name,
        method,
        tcp_ports,
    )
    .await
}

#[tauri::command]
fn stop_device_discovery(state: State<'_, AppState>) -> DeviceDiscoveryStatus {
    state.engine.stop_device_discovery()
}

#[tauri::command]
async fn refresh_discovered_devices(
    app: AppHandle,
    interface_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<DeviceDiscoveryDashboard, String> {
    execute_device_discovery_and_emit(app, state.engine.clone(), interface_name, None, None).await
}

#[tauri::command]
async fn get_discovered_devices(
    filter: Option<DeviceFilter>,
    state: State<'_, AppState>,
) -> Result<Vec<NetworkDevice>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_discovered_devices(filter))
        .await
        .map_err(|e| format!("Failed loading discovered devices: {}", e))
}

#[tauri::command]
async fn get_unknown_devices(state: State<'_, AppState>) -> Result<Vec<NetworkDevice>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_unknown_devices())
        .await
        .map_err(|e| format!("Failed loading unknown devices: {}", e))
}

#[tauri::command]
async fn get_device_details(
    device_id: String,
    state: State<'_, AppState>,
) -> Result<Option<DeviceDetails>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_device_details(device_id))
        .await
        .map_err(|e| format!("Failed reading device details: {}", e))
}

#[tauri::command]
async fn update_discovered_device(
    app: AppHandle,
    input: DeviceUpdateInput,
    state: State<'_, AppState>,
) -> Result<NetworkDevice, String> {
    let engine = state.engine.clone();
    let dev = tokio::task::spawn_blocking(move || engine.update_discovered_device(input))
        .await
        .map_err(|e| format!("Failed updating device: {}", e))??;
    let _ = app.emit("device_updated", &dev);
    Ok(dev)
}

#[tauri::command]
async fn probe_single_device(
    app: AppHandle,
    device_id: String,
    include_tcp_ports: Option<bool>,
    tcp_ports: Option<Vec<u16>>,
    state: State<'_, AppState>,
) -> Result<NetworkDevice, String> {
    let dev = state
        .engine
        .device_discovery
        .probe_single_device(&device_id, include_tcp_ports.unwrap_or(false), tcp_ports)
        .await?;
    let _ = app.emit("device_updated", &dev);
    Ok(dev)
}

#[tauri::command]
async fn get_device_discovery_history(
    period: Option<String>,
    device_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<DeviceHistory, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_device_discovery_history(period, device_id))
        .await
        .map_err(|e| format!("Failed reading device history: {}", e))
}

#[tauri::command]
fn get_device_discovery_statistics(state: State<'_, AppState>) -> DeviceDiscoveryStatistics {
    state.engine.get_device_discovery_statistics()
}

#[tauri::command]
fn get_device_discovery_settings(state: State<'_, AppState>) -> DeviceDiscoverySettings {
    state.engine.get_device_discovery_settings()
}

#[tauri::command]
fn update_device_discovery_settings(
    settings: DeviceDiscoverySettings,
    state: State<'_, AppState>,
) -> DeviceDiscoverySettings {
    state.engine.update_device_discovery_settings(settings)
}

#[tauri::command]
fn set_auto_discovery_config(
    enabled: bool,
    interval_secs: Option<u64>,
    state: State<'_, AppState>,
) -> DeviceDiscoverySettings {
    state
        .engine
        .set_auto_discovery_config(enabled, interval_secs)
}

#[tauri::command]
async fn clear_device_discovery_history(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<DeviceHistory, String> {
    let engine = state.engine.clone();
    let hist = tokio::task::spawn_blocking(move || engine.clear_device_discovery_history())
        .await
        .map_err(|e| format!("Failed clearing discovery history: {}", e))?;
    let _ = app.emit("device_discovery_history_updated", &hist);
    Ok(hist)
}

#[tauri::command]
async fn import_oui_vendor_database(
    file_path: String,
    state: State<'_, AppState>,
) -> Result<OuiImportResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.import_oui_vendor_database(file_path))
        .await
        .map_err(|e| format!("Failed importing OUI database: {}", e))
}

#[tauri::command]
async fn export_discovered_devices(
    file_path: String,
    format: String,
    scope: DeviceExportScope,
    selected_ids: Option<Vec<String>>,
    state: State<'_, AppState>,
) -> Result<DeviceExportResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || {
        engine.export_discovered_devices(file_path, format, scope, selected_ids)
    })
    .await
    .map_err(|e| format!("Failed exporting discovered devices: {}", e))
}

#[tauri::command]
fn set_device_discovery_interface(
    interface_name: String,
    state: State<'_, AppState>,
) -> String {
    state.engine.set_device_discovery_interface(interface_name)
}

// ============================================================================
// Phase 10: Network Analytics & PCAP Analysis Commands
// ============================================================================

#[tauri::command]
async fn get_network_analytics_overview(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkAnalyticsOverview, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_overview(filter))
        .await
        .map_err(|e| format!("Failed computing analytics overview: {}", e))
}

#[tauri::command]
async fn get_network_analytics_traffic(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkTrafficAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_traffic(filter))
        .await
        .map_err(|e| format!("Failed computing traffic analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_traffic_series(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkTrafficSeries, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_traffic_series(filter))
        .await
        .map_err(|e| format!("Failed computing traffic series: {}", e))
}

#[tauri::command]
async fn get_network_analytics_protocols(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkProtocolStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_protocols(filter))
        .await
        .map_err(|e| format!("Failed computing protocol analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_applications(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkApplicationAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_applications(filter))
        .await
        .map_err(|e| format!("Failed computing application analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_endpoints(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkEndpointAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_endpoints(filter))
        .await
        .map_err(|e| format!("Failed computing endpoint analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_dns(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkDnsAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_dns(filter))
        .await
        .map_err(|e| format!("Failed computing DNS analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_devices(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkDeviceAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_devices(filter))
        .await
        .map_err(|e| format!("Failed computing device analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_wifi(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkWifiAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_wifi(filter))
        .await
        .map_err(|e| format!("Failed computing Wi-Fi analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_quality(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkQualityAnalytics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_quality(filter))
        .await
        .map_err(|e| format!("Failed computing quality analytics: {}", e))
}

#[tauri::command]
async fn get_network_analytics_conversations(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<Vec<NetworkConversation>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_conversations(filter))
        .await
        .map_err(|e| format!("Failed computing network conversations: {}", e))
}

#[tauri::command]
async fn get_network_analytics_timeline(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<Vec<NetworkTimelinePoint>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_timeline(filter))
        .await
        .map_err(|e| format!("Failed computing analytics timeline: {}", e))
}

#[tauri::command]
async fn get_network_analytics_coverage(
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkAnalyticsCoverage, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_analytics_coverage(filter))
        .await
        .map_err(|e| format!("Failed computing monitoring coverage: {}", e))
}

#[tauri::command]
async fn generate_network_analytics_report(
    app: AppHandle,
    request: NetworkAnalyticsReportRequest,
    state: State<'_, AppState>,
) -> Result<NetworkAnalyticsReport, String> {
    let engine = state.engine.clone();
    let report = tokio::task::spawn_blocking(move || engine.generate_analytics_report(request))
        .await
        .map_err(|e| format!("Failed generating analytics report: {}", e))??;
    let _ = app.emit("network_analytics_report_ready", &report);
    Ok(report)
}

#[tauri::command]
fn list_network_analytics_reports(state: State<'_, AppState>) -> Vec<NetworkAnalyticsReport> {
    state.engine.list_analytics_reports()
}

#[tauri::command]
async fn export_network_analytics_section(
    section: String,
    format: String,
    file_path: Option<String>,
    filter: Option<AnalyticsFilterQuery>,
    state: State<'_, AppState>,
) -> Result<NetworkAnalyticsExportResult, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || {
        engine.export_analytics_section(section, format, file_path, filter)
    })
    .await
    .map_err(|e| format!("Failed exporting analytics section: {}", e))?
}

#[tauri::command]
fn get_network_analytics_settings(state: State<'_, AppState>) -> NetworkAnalyticsSettings {
    state.engine.get_analytics_settings()
}

#[tauri::command]
fn update_network_analytics_settings(
    settings: NetworkAnalyticsSettings,
    state: State<'_, AppState>,
) -> NetworkAnalyticsSettings {
    state.engine.update_analytics_settings(settings)
}

#[tauri::command]
fn list_saved_network_filters(
    scope: Option<String>,
    state: State<'_, AppState>,
) -> Vec<SavedNetworkFilter> {
    state.engine.list_saved_filters(scope)
}

#[tauri::command]
fn save_network_filter(
    name: String,
    scope: String,
    description: String,
    filter: SavedFilterPayload,
    state: State<'_, AppState>,
) -> SavedNetworkFilter {
    state
        .engine
        .save_network_filter(name, scope, description, filter)
}

#[tauri::command]
fn delete_saved_network_filter(id: String, state: State<'_, AppState>) -> bool {
    state.engine.delete_saved_filter(id)
}

#[tauri::command]
fn clear_network_analytics_history(app: AppHandle, state: State<'_, AppState>) {
    state.engine.clear_analytics_history();
    let _ = app.emit("network_analytics_updated", serde_json::json!({ "cleared": true }));
}

#[tauri::command]
async fn load_pcap_file(
    app: AppHandle,
    file_path: String,
    state: State<'_, AppState>,
) -> Result<PcapFileMetadata, String> {
    let engine = state.engine.clone();
    let app_handle = app.clone();
    let _ = app.emit(
        "pcap_analysis_started",
        serde_json::json!({ "filePath": file_path }),
    );
    let result = tokio::task::spawn_blocking(move || {
        let emit_app = app_handle.clone();
        engine.load_pcap_file(file_path, move |progress: PcapAnalysisProgress| {
            let _ = emit_app.emit("pcap_analysis_progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Failed joining PCAP parser task: {}", e))?;

    match result {
        Ok(meta) => {
            let _ = app.emit("pcap_analysis_completed", &meta);
            Ok(meta)
        }
        Err(err) => {
            if err.to_ascii_lowercase().contains("cancel") {
                let _ = app.emit("pcap_analysis_cancelled", &err);
            } else {
                let _ = app.emit("pcap_analysis_error", &err);
            }
            Err(err)
        }
    }
}

#[tauri::command]
fn cancel_pcap_analysis(app: AppHandle, state: State<'_, AppState>) {
    state.engine.cancel_pcap_analysis();
    let _ = app.emit("pcap_analysis_cancelled", "Cancellation requested by user");
}

#[tauri::command]
fn get_pcap_analysis_status(
    capture_id: Option<String>,
    state: State<'_, AppState>,
) -> PcapAnalysisStatus {
    state.engine.get_pcap_status(capture_id)
}

#[tauri::command]
fn get_pcap_file_metadata(
    capture_id: Option<String>,
    state: State<'_, AppState>,
) -> Option<PcapFileMetadata> {
    state.engine.get_pcap_metadata(capture_id)
}

#[tauri::command]
fn get_recent_pcap_files(state: State<'_, AppState>) -> Vec<serde_json::Value> {
    state.engine.get_recent_pcaps()
}

#[tauri::command]
fn validate_pcap_filter(
    capture_id: Option<String>,
    filter: PcapFilter,
    state: State<'_, AppState>,
) -> PcapFilterValidationResult {
    state.engine.validate_pcap_filter(capture_id, filter)
}

#[tauri::command]
async fn get_pcap_packets(
    capture_id: Option<String>,
    filter: Option<PcapFilter>,
    offset: Option<usize>,
    limit: Option<usize>,
    sort_by: Option<String>,
    sort_order: Option<String>,
    state: State<'_, AppState>,
) -> Result<PcapPacketPage, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || {
        engine.get_pcap_packets(
            capture_id,
            filter,
            offset.unwrap_or(0),
            limit.unwrap_or(200).clamp(1, 2000),
            sort_by,
            sort_order,
        )
    })
    .await
    .map_err(|e| format!("Failed reading PCAP packets: {}", e))?
}

#[tauri::command]
async fn get_pcap_packet_details(
    capture_id: Option<String>,
    packet_id: u64,
    state: State<'_, AppState>,
) -> Result<PcapPacketDetails, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_pcap_packet_details(capture_id, packet_id))
        .await
        .map_err(|e| format!("Failed decoding PCAP packet details: {}", e))?
}

#[tauri::command]
async fn get_pcap_conversations(
    capture_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<PcapConversation>, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_pcap_conversations(capture_id))
        .await
        .map_err(|e| format!("Failed computing PCAP conversations: {}", e))
}

#[tauri::command]
async fn get_pcap_statistics(
    capture_id: Option<String>,
    filter: Option<PcapFilter>,
    state: State<'_, AppState>,
) -> Result<PcapStatistics, String> {
    let engine = state.engine.clone();
    tokio::task::spawn_blocking(move || engine.get_pcap_statistics(capture_id, filter))
        .await
        .map_err(|e| format!("Failed computing PCAP statistics: {}", e))?
}

#[tauri::command]
async fn export_pcap_subset(
    app: AppHandle,
    options: PcapExportOptions,
    filter: Option<PcapFilter>,
    state: State<'_, AppState>,
) -> Result<PcapExportResult, String> {
    let engine = state.engine.clone();
    let app_handle = app.clone();
    tokio::task::spawn_blocking(move || {
        let emit_app = app_handle.clone();
        engine.export_pcap_subset(options, filter, move |progress: PacketExportProgress| {
            let _ = emit_app.emit("pcap_export_progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Failed exporting PCAP subset: {}", e))?
}

#[tauri::command]
fn close_pcap_capture(capture_id: Option<String>, state: State<'_, AppState>) {
    state.engine.close_pcap_capture(capture_id);
}

#[tauri::command]
async fn get_desktop_state(state: State<'_, AppState>) -> Result<DesktopTelemetryPayload, String> {
    let engine = state.engine.clone();
    let desktop = state.desktop.clone();
    let gaming = state.gaming.clone();
    let manual_only = state.manual_gaming_only_startup.load(Ordering::Relaxed);

    tokio::task::spawn_blocking(move || {
        let cfg = desktop.get_config();
        let overview = engine.get_overview();
        let battery = desktop::platform::collect_battery_stats();
        let (gaming_status, fps, latency_ms) =
            engine.evaluate_gaming(&gaming, &cfg.gaming, manual_only, true);
        DesktopTelemetryPayload {
            overview,
            battery,
            fps,
            gaming: gaming_status,
            latency_ms,
            config: cfg,
            capabilities: desktop.capabilities.clone(),
        }
    })
    .await
    .map_err(|e| format!("Failed to gather desktop telemetry: {}", e))
}

#[tauri::command]
fn get_desktop_config(state: State<'_, AppState>) -> DesktopConfig {
    state.desktop.get_config()
}

#[tauri::command]
fn update_desktop_config(
    app: AppHandle,
    config: DesktopConfig,
    state: State<'_, AppState>,
) -> DesktopConfig {
    if config.gaming.enabled != state.gaming.is_active() {
        state.gaming.set_manual(config.gaming.enabled);
    }
    let gaming_active = state.gaming.is_active();
    let updated = state.desktop.update_config(&app, config, gaming_active);
    state.desktop.tray.sync_labels(
        &updated,
        gaming_active,
        state.monitoring_enabled.load(Ordering::Relaxed),
    );
    updated
}

#[tauri::command]
fn toggle_floating_widget(
    app: AppHandle,
    visible: Option<bool>,
    state: State<'_, AppState>,
) -> DesktopConfig {
    let gaming_active = state.gaming.is_active();
    let cfg = state
        .desktop
        .toggle_floating_widget(&app, visible, gaming_active);
    state.desktop.tray.sync_labels(
        &cfg,
        gaming_active,
        state.monitoring_enabled.load(Ordering::Relaxed),
    );
    cfg
}

#[tauri::command]
fn toggle_desktop_overlay(
    app: AppHandle,
    visible: Option<bool>,
    state: State<'_, AppState>,
) -> DesktopConfig {
    let gaming_active = state.gaming.is_active();
    let cfg = state
        .desktop
        .toggle_desktop_overlay(&app, visible, gaming_active);
    state.desktop.tray.sync_labels(
        &cfg,
        gaming_active,
        state.monitoring_enabled.load(Ordering::Relaxed),
    );
    cfg
}

#[tauri::command]
fn toggle_gaming_mode(
    app: AppHandle,
    enabled: Option<bool>,
    use_auto: Option<bool>,
    state: State<'_, AppState>,
) -> DesktopConfig {
    let active = if use_auto.unwrap_or(false) {
        state.gaming.clear_manual_to_auto();
        let mut cfg = state.desktop.get_config();
        cfg.gaming.enabled = false;
        state.desktop.update_config(&app, cfg, false);
        return state.desktop.get_config();
    } else if let Some(val) = enabled {
        state.gaming.set_manual(val)
    } else {
        state.gaming.toggle_manual()
    };

    let mut cfg = state.desktop.get_config();
    cfg.gaming.enabled = active;
    let updated = state.desktop.update_config(&app, cfg, active);
    state.desktop.tray.sync_labels(
        &updated,
        active,
        state.monitoring_enabled.load(Ordering::Relaxed),
    );
    updated
}

#[tauri::command]
fn set_window_click_through(
    app: AppHandle,
    target: String,
    enabled: Option<bool>,
    state: State<'_, AppState>,
) -> DesktopConfig {
    let gaming_active = state.gaming.is_active();
    state
        .desktop
        .set_click_through(&app, &target, enabled, gaming_active)
}

#[tauri::command]
fn update_shortcuts(
    app: AppHandle,
    shortcuts: ShortcutConfig,
    state: State<'_, AppState>,
) -> Result<ShortcutStatus, String> {
    let status = state.shortcuts.apply(&app, &shortcuts)?;
    let mut cfg = state.desktop.get_config();
    cfg.shortcuts = shortcuts;
    state
        .desktop
        .update_config(&app, cfg, state.gaming.is_active());
    Ok(status)
}

#[tauri::command]
fn get_shortcut_status(state: State<'_, AppState>) -> ShortcutStatus {
    state.shortcuts.get_status()
}

#[tauri::command]
fn apply_startup_settings(
    app: AppHandle,
    startup_cfg: StartupConfig,
    state: State<'_, AppState>,
) -> Result<StartupStatus, String> {
    let status = startup::apply_startup_config(&startup_cfg)?;
    let mut cfg = state.desktop.get_config();
    cfg.startup = startup_cfg;
    state
        .desktop
        .update_config(&app, cfg, state.gaming.is_active());
    Ok(status)
}

#[tauri::command]
fn get_startup_status() -> StartupStatus {
    startup::get_startup_status()
}

#[tauri::command]
fn start_window_drag(window: tauri::WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    desktop::windows::show_main_dashboard(&app);
}

#[tauri::command]
fn set_background_monitoring(
    app: AppHandle,
    enabled: bool,
    interval_ms: Option<u64>,
    state: State<'_, AppState>,
) -> DesktopConfig {
    let mut cfg = state.desktop.get_config();
    cfg.background.enabled = enabled;
    if let Some(ms) = interval_ms {
        cfg.background.interval_ms = ms.clamp(250, 10_000);
    }
    state
        .desktop
        .update_config(&app, cfg, state.gaming.is_active())
}

#[tauri::command]
fn set_monitoring_enabled(
    app: AppHandle,
    enabled: bool,
    state: State<'_, AppState>,
) -> bool {
    state.monitoring_enabled.store(enabled, Ordering::Relaxed);
    let cfg = state.desktop.get_config();
    state
        .desktop
        .tray
        .sync_labels(&cfg, state.gaming.is_active(), enabled);
    let _ = app.emit("monitoring_state_changed", enabled);
    enabled
}

#[tauri::command]
fn add_game_exclusion(app: AppHandle, name: String, state: State<'_, AppState>) -> DesktopConfig {
    let trimmed = name.trim().to_string();
    let mut cfg = state.desktop.get_config();
    if !trimmed.is_empty()
        && !cfg
            .gaming
            .exclusions
            .iter()
            .any(|e| e.eq_ignore_ascii_case(&trimmed))
    {
        cfg.gaming.exclusions.push(trimmed);
    }
    state
        .desktop
        .update_config(&app, cfg, state.gaming.is_active())
}

#[tauri::command]
fn remove_game_exclusion(app: AppHandle, name: String, state: State<'_, AppState>) -> DesktopConfig {
    let mut cfg = state.desktop.get_config();
    cfg.gaming
        .exclusions
        .retain(|e| !e.eq_ignore_ascii_case(name.trim()));
    state
        .desktop
        .update_config(&app, cfg, state.gaming.is_active())
}

#[tauri::command]
fn add_custom_game(app: AppHandle, name: String, state: State<'_, AppState>) -> DesktopConfig {
    let trimmed = name.trim().to_string();
    let mut cfg = state.desktop.get_config();
    if !trimmed.is_empty()
        && !cfg
            .gaming
            .custom_games
            .iter()
            .any(|g| g.eq_ignore_ascii_case(&trimmed))
    {
        cfg.gaming.custom_games.push(trimmed);
    }
    state
        .desktop
        .update_config(&app, cfg, state.gaming.is_active())
}

#[tauri::command]
fn remove_custom_game(app: AppHandle, name: String, state: State<'_, AppState>) -> DesktopConfig {
    let mut cfg = state.desktop.get_config();
    cfg.gaming
        .custom_games
        .retain(|g| !g.eq_ignore_ascii_case(name.trim()));
    state
        .desktop
        .update_config(&app, cfg, state.gaming.is_active())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let start_minimized_flag = args.iter().any(|a| a == "--minimized");
    let start_widget_flag = args.iter().any(|a| a == "--widget");
    let no_background_flag = args.iter().any(|a| a == "--no-background");

    let engine = Arc::new(MonitorEngine::new());
    let desktop = Arc::new(DesktopManager::new(
        start_widget_flag,
        start_minimized_flag,
        no_background_flag,
    ));
    let initial_cfg = desktop.get_config();
    let gaming = Arc::new(GamingManager::new(initial_cfg.gaming.enabled));
    let shortcuts = Arc::new(GlobalShortcutManager::new());

    let poll_interval_ms = Arc::new(AtomicU64::new(
        initial_cfg.background.interval_ms.clamp(250, 10_000),
    ));
    let network_active = Arc::new(AtomicBool::new(false));
    let network_interval_ms = Arc::new(AtomicU64::new(1000));
    let wifi_active = Arc::new(AtomicBool::new(false));
    let monitoring_enabled = Arc::new(AtomicBool::new(true));
    let manual_gaming_only_startup = Arc::new(AtomicBool::new(
        initial_cfg.startup.manual_gaming_mode_only,
    ));
    let force_quit = Arc::new(AtomicBool::new(false));
    let shutdown = Arc::new(AtomicBool::new(false));
    let loop_started = Arc::new(AtomicBool::new(false));

    let state_engine = engine.clone();
    let state_desktop = desktop.clone();
    let state_gaming = gaming.clone();
    let state_shortcuts = shortcuts.clone();
    let state_interval = poll_interval_ms.clone();
    let state_net_active = network_active.clone();
    let state_net_interval = network_interval_ms.clone();
    let state_wifi_active = wifi_active.clone();
    let state_monitoring = monitoring_enabled.clone();
    let state_manual_gaming = manual_gaming_only_startup.clone();
    let state_force_quit = force_quit.clone();
    let state_shutdown = shutdown.clone();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(AppState {
            engine: state_engine,
            desktop: state_desktop,
            gaming: state_gaming,
            shortcuts: state_shortcuts,
            poll_interval_ms: state_interval,
            network_active: state_net_active,
            network_interval_ms: state_net_interval,
            wifi_active: state_wifi_active,
            monitoring_enabled: state_monitoring,
            manual_gaming_only_startup: state_manual_gaming,
            force_quit: state_force_quit,
            shutdown: state_shutdown,
        })
        .setup(move |app| {
            let app_handle = app.handle().clone();
            let cfg = desktop.get_config();

            // Initialize persistent System Tray
            if let Err(err) = desktop.tray.init(&app_handle, &cfg, gaming.is_active()) {
                eprintln!("[SysMon Tray] {}", err);
            }

            // Initialize global shortcuts
            let _ = shortcuts.apply(&app_handle, &cfg.shortcuts);

            // Handle start-minimized & floating windows
            if let Some(main_win) = app_handle.get_webview_window(desktop::windows::MAIN_WINDOW_LABEL) {
                if start_minimized_flag || (cfg.tray.enabled && cfg.tray.start_minimized) {
                    let _ = main_win.hide();
                }

                let app_close = app_handle.clone();
                let desktop_close = desktop.clone();
                let fq_close = force_quit.clone();
                let shutdown_close = shutdown.clone();
                let shortcuts_close = shortcuts.clone();
                let engine_close = engine.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        if !fq_close.load(Ordering::SeqCst)
                            && desktop_close.should_minimize_to_tray_on_close()
                        {
                            api.prevent_close();
                            desktop_close.hide_main_window(&app_close);
                        } else if !fq_close.swap(true, Ordering::SeqCst) {
                            shutdown_close.store(true, Ordering::SeqCst);
                            shortcuts_close.shutdown();
                            engine_close.shutdown_analytics_and_pcap();
                            engine_close.flush_network_history();
                            desktop::windows::close_all_auxiliary_windows(&app_close);
                            app_close.exit(0);
                        }
                    }
                });
            }

            desktop.sync_windows(&app_handle, gaming.is_active());

            if !loop_started.swap(true, Ordering::SeqCst) {
                // Single shared telemetry loop powering main dashboard, tray tooltip, floating widget, desktop overlay, and gaming HUD
                let bg_app = app_handle.clone();
                let bg_engine = engine.clone();
                let bg_desktop = desktop.clone();
                let bg_gaming = gaming.clone();
                let bg_interval = poll_interval_ms.clone();
                let bg_monitoring = monitoring_enabled.clone();
                let bg_manual_gaming = manual_gaming_only_startup.clone();
                let bg_shutdown = shutdown.clone();

                tauri::async_runtime::spawn(async move {
                    let mut tick_count: u64 = 0;
                    let mut prev_gaming_active = bg_gaming.is_active();

                    while !bg_shutdown.load(Ordering::Relaxed) {
                        let cfg_now = bg_desktop.get_config();
                        let any_visible = desktop::windows::any_window_visible(&bg_app);
                        let is_gaming = bg_gaming.is_active();

                        let base_ms = if any_visible {
                            bg_interval.load(Ordering::Relaxed).clamp(250, 10_000)
                        } else {
                            cfg_now.background.interval_ms.clamp(500, 10_000)
                        };
                        let interval = if is_gaming {
                            cfg_now.gaming.refresh_interval_ms.clamp(250, 5_000).min(base_ms)
                        } else {
                            base_ms
                        };

                        tokio::time::sleep(tokio::time::Duration::from_millis(interval)).await;

                        if bg_shutdown.load(Ordering::Relaxed) {
                            break;
                        }

                        if !bg_monitoring.load(Ordering::Relaxed) {
                            continue;
                        }

                        let cfg_tick = bg_desktop.get_config();
                        let visible_now = desktop::windows::any_window_visible(&bg_app);
                        if !visible_now
                            && (!cfg_tick.background.enabled || cfg_tick.background.pause_when_all_hidden)
                        {
                            continue;
                        }

                        tick_count = tick_count.wrapping_add(1);
                        let should_scan_games = cfg_tick.gaming.auto_detect
                            || is_gaming
                            || tick_count % 3 == 0;

                        let engine_ref = bg_engine.clone();
                        let desktop_ref = bg_desktop.clone();
                        let gaming_ref = bg_gaming.clone();
                        let manual_only = bg_manual_gaming.load(Ordering::Relaxed);

                        if let Ok(payload) = tokio::task::spawn_blocking(move || {
                            let overview = engine_ref.get_overview();
                            let battery = desktop::platform::collect_battery_stats();
                            let (gaming_status, fps, latency_ms) = if should_scan_games {
                                engine_ref.evaluate_gaming(
                                    &gaming_ref,
                                    &cfg_tick.gaming,
                                    manual_only,
                                    true,
                                )
                            } else {
                                (
                                    desktop::models::GamingStatus {
                                        active: gaming_ref.is_active(),
                                        auto_activated: false,
                                        detected_games: Vec::new(),
                                        active_game: None,
                                    },
                                    gaming::fps::collect_real_fps(None),
                                    None,
                                )
                            };

                            DesktopTelemetryPayload {
                                overview,
                                battery,
                                fps,
                                gaming: gaming_status,
                                latency_ms,
                                config: cfg_tick,
                                capabilities: desktop_ref.capabilities.clone(),
                            }
                        })
                        .await
                        {
                            // Sync Gaming HUD window when auto-detection transitions state
                            if payload.gaming.active != prev_gaming_active {
                                prev_gaming_active = payload.gaming.active;
                                bg_desktop.sync_windows(&bg_app, payload.gaming.active);
                            }

                            let primary_gpu_pct = payload
                                .overview
                                .gpus
                                .first()
                                .and_then(|g| g.utilization_percent);
                            bg_desktop.tray.update_tooltip(
                                &payload.config,
                                payload.overview.cpu.usage_percent,
                                payload.overview.memory.usage_percent,
                                primary_gpu_pct,
                            );

                            let _ = bg_app.emit("system_metrics_stream", &payload.overview);
                            let _ = bg_app.emit("desktop_telemetry_stream", &payload);
                        }
                    }
                });

                // Dedicated deep network telemetry loop (runs full socket/process attribution only while Network page is active)
                let net_app_handle = app.handle().clone();
                let net_engine = engine.clone();
                let net_active = network_active.clone();
                let net_interval = network_interval_ms.clone();
                let net_shutdown = shutdown.clone();

                tauri::async_runtime::spawn(async move {
                    while !net_shutdown.load(Ordering::Relaxed) {
                        if !net_active.load(Ordering::Relaxed) {
                            tokio::time::sleep(tokio::time::Duration::from_millis(500)).await;
                            continue;
                        }

                        let interval = net_interval.load(Ordering::Relaxed).clamp(500, 10_000);
                        tokio::time::sleep(tokio::time::Duration::from_millis(interval)).await;

                        if net_shutdown.load(Ordering::Relaxed) || !net_active.load(Ordering::Relaxed) {
                            continue;
                        }

                        let engine_ref = net_engine.clone();
                        if let Ok(((stream_payload, process_payload, conn_payload), sec_payload)) =
                            tokio::task::spawn_blocking(move || {
                                let streams = engine_ref.collect_network_streams();
                                let sec = engine_ref.evaluate_security_from_cached_snapshots();
                                (streams, sec)
                            })
                            .await
                        {
                            let _ = net_app_handle.emit("network_metrics_stream", &stream_payload);
                            let _ = net_app_handle
                                .emit("process_network_metrics_stream", &process_payload);
                            let _ = net_app_handle
                                .emit("network_connections_stream", &conn_payload);
                            if !conn_payload.new_events.is_empty() {
                                let _ = net_app_handle
                                    .emit("network_connection_event", &conn_payload.new_events);
                            }
                            let _ = net_app_handle
                                .emit("security_overview_stream", &sec_payload.overview);
                            let _ = net_app_handle
                                .emit("security_monitor_status", &sec_payload.overview.status);
                            let _ = net_app_handle
                                .emit("security_statistics_stream", &sec_payload.overview.statistics);
                            for alert in &sec_payload.new_alerts {
                                let _ = net_app_handle.emit("security_alert_created", alert);
                            }
                            for alert in &sec_payload.updated_alerts {
                                let _ = net_app_handle.emit("security_alert_updated", alert);
                            }
                            if !sec_payload.new_events.is_empty() {
                                let _ = net_app_handle
                                    .emit("security_event_stream", &sec_payload.new_events);
                            }
                            for notif in &sec_payload.notifications {
                                let _ = net_app_handle
                                    .emit("security_notification_dispatch", notif);
                            }
                        }
                    }
                });

                // Dedicated packet monitor stream dispatcher (emits only while a user-initiated capture is running)
                let pkt_app_handle = app.handle().clone();
                let pkt_engine = engine.clone();
                let pkt_shutdown = shutdown.clone();
                tauri::async_runtime::spawn(async move {
                    let mut stats_tick = 0u64;
                    while !pkt_shutdown.load(Ordering::Relaxed) {
                        tokio::time::sleep(tokio::time::Duration::from_millis(250)).await;
                        if pkt_shutdown.load(Ordering::Relaxed) {
                            break;
                        }
                        stats_tick += 1;
                        let engine_ref = pkt_engine.clone();
                        if let Ok(Some((batch_opt, status, stats))) =
                            tokio::task::spawn_blocking(move || {
                                engine_ref.drain_packet_capture_tick(300)
                            })
                            .await
                        {
                            if let Some(batch) = batch_opt {
                                if !batch.packets.is_empty() || batch.dropped_from_ui_stream > 0 {
                                    let _ = pkt_app_handle.emit("packet_stream", &batch);
                                }
                            }
                            if let Some(ref err) = status.last_error {
                                let _ = pkt_app_handle.emit("packet_capture_error", err);
                            }
                            if stats_tick % 4 == 0 || !status.capturing {
                                let _ = pkt_app_handle.emit("packet_capture_status", &status);
                                let _ = pkt_app_handle.emit("packet_statistics_stream", &stats);
                            }
                        }
                    }
                });

                // Dedicated passive Wi-Fi connection/signal stream & opt-in auto-scan timer
                let wifi_app_handle = app.handle().clone();
                let wifi_engine = engine.clone();
                let wifi_active_flag = wifi_active.clone();
                let wifi_shutdown = shutdown.clone();
                tauri::async_runtime::spawn(async move {
                    while !wifi_shutdown.load(Ordering::Relaxed) {
                        if !wifi_active_flag.load(Ordering::Relaxed) {
                            tokio::time::sleep(tokio::time::Duration::from_millis(600)).await;
                            continue;
                        }

                        tokio::time::sleep(tokio::time::Duration::from_millis(1250)).await;
                        if wifi_shutdown.load(Ordering::Relaxed) || !wifi_active_flag.load(Ordering::Relaxed) {
                            continue;
                        }

                        let engine_ref = wifi_engine.clone();
                        if let Ok(Some((conn, sig_opt, scan_status))) =
                            tokio::task::spawn_blocking(move || engine_ref.tick_wifi_stream()).await
                        {
                            let _ = wifi_app_handle.emit("wifi_connection_stream", &conn);
                            if let Some(sig) = sig_opt {
                                let _ = wifi_app_handle.emit("wifi_signal_stream", &sig);
                            }

                            if scan_status.auto_scan_enabled && !scan_status.scanning {
                                let now_ms = network::wifi::now_epoch_ms();
                                let interval_ms = scan_status.auto_scan_interval_secs.max(15) * 1000;
                                let due = scan_status
                                    .last_scan_completed_ms
                                    .map(|prev| now_ms.saturating_sub(prev) >= interval_ms)
                                    .unwrap_or(true);
                                if due {
                                    let _ = wifi_app_handle.emit("wifi_scan_started", &scan_status);
                                    let scan_engine = wifi_engine.clone();
                                    if let Ok(res) = tokio::task::spawn_blocking(move || {
                                        scan_engine.scan_wifi_networks(None, Some(true))
                                    })
                                    .await
                                    {
                                        if let Some(ref err) = res.status.last_error {
                                            let _ = wifi_app_handle.emit("wifi_scan_error", err);
                                        } else {
                                            let _ = wifi_app_handle.emit("wifi_scan_completed", &res);
                                            let _ = wifi_app_handle.emit("wifi_networks_updated", &res.networks);
                                        }
                                    }
                                }
                            }
                        }
                    }
                });

                // Dedicated opt-in DNS Monitor batched stream dispatcher (inactive unless explicitly enabled by user)
                let dns_app_handle = app.handle().clone();
                let dns_engine = engine.clone();
                let dns_shutdown = shutdown.clone();
                tauri::async_runtime::spawn(async move {
                    let mut stats_tick = 0u64;
                    while !dns_shutdown.load(Ordering::Relaxed) {
                        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;
                        if dns_shutdown.load(Ordering::Relaxed) {
                            break;
                        }
                        stats_tick += 1;
                        let engine_ref = dns_engine.clone();
                        if let Ok((batch_opt, err_opt)) =
                            tokio::task::spawn_blocking(move || engine_ref.drain_dns_tick()).await
                        {
                            if let Some(err) = err_opt {
                                let _ = dns_app_handle.emit("dns_monitor_error", &err);
                            }
                            if let Some(batch) = batch_opt {
                                let _ = dns_app_handle.emit("dns_query_stream", &batch);
                                let _ = dns_app_handle.emit("dns_statistics_stream", &batch.statistics);
                                let _ = dns_app_handle.emit("dns_monitor_status", &batch.status);
                                if stats_tick % 4 == 0 {
                                    let perf_engine = dns_engine.clone();
                                    if let Ok(perf) = tokio::task::spawn_blocking(move || {
                                        perf_engine.get_dns_performance(Some("15m".to_string()), None, None)
                                    })
                                    .await
                                    {
                                        let _ = dns_app_handle.emit("dns_performance_stream", &perf);
                                    }
                                }
                            }
                        }
                    }
                });

                // Lightweight background Network Quality & Stability probe scheduler (never auto-runs full speed tests)
                let q_app_handle = app.handle().clone();
                let q_engine = engine.clone();
                let q_shutdown = shutdown.clone();
                tauri::async_runtime::spawn(async move {
                    while !q_shutdown.load(Ordering::Relaxed) {
                        let settings = q_engine.get_network_quality_settings();
                        if !settings.monitoring_enabled {
                            tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
                            continue;
                        }
                        let sleep_secs = settings.probe_interval_secs.clamp(2, 300);
                        tokio::time::sleep(tokio::time::Duration::from_secs(sleep_secs)).await;
                        if q_shutdown.load(Ordering::Relaxed) {
                            break;
                        }
                        if !q_engine.get_network_quality_settings().monitoring_enabled {
                            continue;
                        }
                        let (samples, notifs) = q_engine.run_quality_probe_tick().await;
                        for s in &samples {
                            let _ = q_app_handle.emit("quality_latency_sample", s);
                        }
                        for n in &notifs {
                            let _ = q_app_handle.emit("quality_notification_dispatch", n);
                        }
                        let stab = q_engine.get_network_stability_status();
                        let _ = q_app_handle.emit("quality_stability_status", &stab);
                        let pkt = q_engine.get_packet_loss_status();
                        let _ = q_app_handle.emit("quality_packet_loss_update", &pkt);
                    }
                });

                // Opt-in automatic local device discovery scheduler (strictly disabled by default; pauses under high CPU load)
                let dev_app_handle = app.handle().clone();
                let dev_engine = engine.clone();
                let dev_shutdown = shutdown.clone();
                tauri::async_runtime::spawn(async move {
                    while !dev_shutdown.load(Ordering::Relaxed) {
                        tokio::time::sleep(tokio::time::Duration::from_secs(5)).await;
                        if dev_shutdown.load(Ordering::Relaxed) {
                            break;
                        }
                        let cpu_pct = {
                            let e = dev_engine.clone();
                            tokio::task::spawn_blocking(move || e.current_cpu_usage_percent())
                                .await
                                .unwrap_or(0.0)
                        };
                        if let Some((_interval_secs, iface, method)) =
                            dev_engine.device_discovery.should_auto_run_now(cpu_pct)
                        {
                            let _ = execute_device_discovery_and_emit(
                                dev_app_handle.clone(),
                                dev_engine.clone(),
                                Some(iface),
                                Some(method),
                                None,
                            )
                            .await;
                        }
                    }
                });

                // Phase 10 periodic Network Analytics historical snapshot collector
                let an_app_handle = app.handle().clone();
                let an_engine = engine.clone();
                let an_shutdown = shutdown.clone();
                tauri::async_runtime::spawn(async move {
                    while !an_shutdown.load(Ordering::Relaxed) {
                        let settings = an_engine.get_analytics_settings();
                        let sleep_secs = settings.snapshot_interval_secs.clamp(15, 3600);
                        tokio::time::sleep(tokio::time::Duration::from_secs(sleep_secs)).await;
                        if an_shutdown.load(Ordering::Relaxed) {
                            break;
                        }
                        if !an_engine.get_analytics_settings().enable_periodic_snapshots {
                            continue;
                        }
                        let engine_ref = an_engine.clone();
                        if let Ok(true) = tokio::task::spawn_blocking(move || {
                            engine_ref.maybe_record_analytics_snapshot()
                        })
                        .await
                        {
                            let _ = an_app_handle.emit(
                                "network_analytics_updated",
                                serde_json::json!({ "recorded": true }),
                            );
                        }
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ping,
            get_system_overview,
            get_processes,
            kill_process,
            set_polling_interval,
            set_network_monitoring_active,
            get_network_interfaces,
            get_network_overview,
            get_network_processes,
            get_process_network_usage,
            get_network_connections,
            get_connection_details,
            get_connection_history,
            get_listening_sockets,
            get_connection_statistics,
            get_connection_monitoring_status,
            get_process_network_details,
            get_process_network_history,
            get_top_network_processes,
            get_network_attribution_status,
            set_network_interface,
            set_include_virtual_interfaces,
            get_network_statistics,
            get_network_interface_details,
            get_network_history,
            get_packet_capture_interfaces,
            get_packet_capture_permissions,
            get_packet_capture_status,
            start_packet_capture,
            stop_packet_capture,
            pause_packet_display,
            resume_packet_display,
            clear_packet_capture,
            get_captured_packets,
            get_packet_details,
            apply_packet_display_filter,
            apply_packet_capture_filter,
            get_packet_statistics,
            export_packet_capture,
            ping_target,
            set_wifi_monitoring_active,
            get_wifi_interfaces,
            set_wifi_interface,
            get_wifi_capabilities,
            get_wifi_connection,
            get_wifi_scan_status,
            scan_wifi_networks,
            stop_wifi_scan,
            set_wifi_auto_scan_config,
            get_wifi_networks,
            get_wifi_network_details,
            get_wifi_signal,
            get_wifi_signal_history,
            get_wifi_channel_analysis,
            get_wifi_band_statistics,
            get_wifi_history,
            set_wifi_retention_days,
            clear_wifi_history,
            get_wifi_security_guide,
            get_dns_monitor_status,
            start_dns_monitoring,
            stop_dns_monitoring,
            get_dns_queries,
            get_dns_query_details,
            get_dns_servers,
            get_dns_statistics,
            get_dns_domain_analytics,
            get_dns_domain_details,
            get_dns_performance,
            get_dns_history,
            set_dns_retention_days,
            set_dns_privacy_config,
            clear_dns_history,
            export_dns_history,
            get_dns_diagnostics,
            run_dns_diagnostic,
            get_dns_cache_information,
            get_security_overview,
            get_security_status,
            get_security_statistics,
            get_security_alerts,
            get_security_alert_details,
            update_security_alert_status,
            add_security_alert_note,
            get_security_events,
            get_security_rules,
            update_security_rule,
            get_security_settings,
            update_security_settings,
            set_security_monitoring_enabled,
            get_security_allowlist,
            add_security_allowlist_rule,
            remove_security_allowlist_rule,
            toggle_security_allowlist_rule,
            get_security_listening_ports,
            classify_security_listening_port,
            get_security_endpoints,
            get_security_endpoint_details,
            get_security_baseline,
            reset_security_baseline,
            get_security_anomalies,
            clear_security_history,
            export_security_alerts,
            get_network_quality_dashboard,
            start_network_speed_test,
            cancel_network_speed_test,
            get_speed_test_progress,
            refresh_speed_test_servers,
            add_speed_test_server,
            remove_speed_test_server,
            select_speed_test_server,
            measure_latency_now,
            get_latency_statistics,
            get_jitter_metrics,
            start_packet_loss_monitor,
            stop_packet_loss_monitor,
            get_packet_loss_status,
            get_network_stability_status,
            get_network_quality_history,
            get_network_quality_settings,
            update_network_quality_settings,
            clear_network_quality_history,
            export_network_quality_history,
            get_device_discovery_dashboard,
            get_device_discovery_interfaces,
            get_device_discovery_status,
            get_device_discovery_permissions,
            start_device_discovery,
            stop_device_discovery,
            refresh_discovered_devices,
            get_discovered_devices,
            get_unknown_devices,
            get_device_details,
            update_discovered_device,
            probe_single_device,
            get_device_discovery_history,
            get_device_discovery_statistics,
            get_device_discovery_settings,
            update_device_discovery_settings,
            set_auto_discovery_config,
            clear_device_discovery_history,
            import_oui_vendor_database,
            export_discovered_devices,
            set_device_discovery_interface,
            get_network_analytics_overview,
            get_network_analytics_traffic,
            get_network_analytics_traffic_series,
            get_network_analytics_protocols,
            get_network_analytics_applications,
            get_network_analytics_endpoints,
            get_network_analytics_dns,
            get_network_analytics_devices,
            get_network_analytics_wifi,
            get_network_analytics_quality,
            get_network_analytics_conversations,
            get_network_analytics_timeline,
            get_network_analytics_coverage,
            generate_network_analytics_report,
            list_network_analytics_reports,
            export_network_analytics_section,
            get_network_analytics_settings,
            update_network_analytics_settings,
            list_saved_network_filters,
            save_network_filter,
            delete_saved_network_filter,
            clear_network_analytics_history,
            load_pcap_file,
            cancel_pcap_analysis,
            get_pcap_analysis_status,
            get_pcap_file_metadata,
            get_recent_pcap_files,
            validate_pcap_filter,
            get_pcap_packets,
            get_pcap_packet_details,
            get_pcap_conversations,
            get_pcap_statistics,
            export_pcap_subset,
            close_pcap_capture,
            get_desktop_state,
            get_desktop_config,
            update_desktop_config,
            toggle_floating_widget,
            toggle_desktop_overlay,
            toggle_gaming_mode,
            set_window_click_through,
            update_shortcuts,
            get_shortcut_status,
            apply_startup_settings,
            get_startup_status,
            start_window_drag,
            show_main_window,
            set_background_monitoring,
            set_monitoring_enabled,
            add_game_exclusion,
            remove_game_exclusion,
            add_custom_game,
            remove_custom_game
        ])
        .build(tauri::generate_context!())
        .expect("error while building SysMon Tauri application");

    app.run(|app_handle, event| match event {
        tauri::RunEvent::ExitRequested { code, api, .. } => {
            if let Some(state) = app_handle.try_state::<AppState>() {
                let is_explicit_exit = state.force_quit.load(Ordering::SeqCst) || code.is_some();
                if !is_explicit_exit && state.desktop.should_minimize_to_tray_on_close() {
                    api.prevent_exit();
                    return;
                }
                state.force_quit.store(true, Ordering::SeqCst);
                state.shutdown.store(true, Ordering::SeqCst);
                state.shortcuts.shutdown();
                let _ = state.engine.cancel_speed_test();
                let _ = state.engine.stop_packet_loss_monitor();
                let _ = state.engine.stop_dns_monitoring();
                let _ = state.engine.stop_packet_capture();
                state.engine.shutdown_analytics_and_pcap();
                state.engine.flush_network_history();
            }
        }
        tauri::RunEvent::Exit => {
            if let Some(state) = app_handle.try_state::<AppState>() {
                state.force_quit.store(true, Ordering::SeqCst);
                state.shutdown.store(true, Ordering::SeqCst);
                state.shortcuts.shutdown();
                let _ = state.engine.cancel_speed_test();
                let _ = state.engine.stop_packet_loss_monitor();
                let _ = state.engine.stop_dns_monitoring();
                let _ = state.engine.stop_packet_capture();
                state.engine.shutdown_analytics_and_pcap();
                state.engine.flush_network_history();
                desktop::windows::close_all_auxiliary_windows(app_handle);
                state.desktop.tray.shutdown();
            }
        }
        _ => {}
    });
}
