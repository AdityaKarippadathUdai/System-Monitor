import React, { useEffect } from 'react';
import {
  RefreshCw,
  Network as NetworkIcon,
  SlidersHorizontal,
  AlertCircle,
  Pause,
  Play,
  Eye,
  EyeOff,
  LayoutGrid,
  Layers,
  Cable,
  Radio,
  Wifi,
  Globe,
  Shield,
  Gauge,
  Radar,
  BarChart3,
} from 'lucide-react';
import { useNetworkStore } from '../stores/network-store';
import { useApplicationNetworkStore } from '../stores/application-network-store';
import { useConnectionStore } from '../stores/connection-store';
import { usePacketStore } from '../stores/packet-store';
import { useWifiStore } from '../stores/wifi-store';
import { useDnsStore } from '../stores/dns-store';
import { useSecurityStore } from '../stores/security-store';
import { useSpeedTestStore } from '../stores/speed-test-store';
import { useDeviceDiscoveryStore } from '../stores/device-discovery-store';
import { useNetworkAnalyticsStore } from '../stores/analytics-store';
import { systemMonitorService } from '../services/systemMonitor';
import { NetworkOverviewCards } from '../components/network/NetworkOverviewCards';
import { NetworkTrafficChart } from '../components/network/NetworkTrafficChart';
import { NetworkStatistics } from '../components/network/NetworkStatistics';
import { ApplicationNetworkTable } from '../components/network/ApplicationNetworkTable';
import { NetworkConnectionsTable } from '../components/network/NetworkConnectionsTable';
import { NetworkInterfacesPanel } from '../components/network/NetworkInterfacesPanel';
import { NetworkInterfaceDetails } from '../components/network/NetworkInterfaceDetails';
import { NetworkHistoryAnalytics } from '../components/network/NetworkHistoryAnalytics';
import { ApplicationNetworkMonitor } from '../components/network/applications/ApplicationNetworkMonitor';
import { ApplicationDetails } from '../components/network/applications/ApplicationDetails';
import { NetworkConnections } from '../components/network/connections/NetworkConnections';
import { PacketMonitorPage } from '../components/network/packets/PacketMonitorPage';
import { WifiAnalyzerPage } from '../components/network/wifi/WifiAnalyzerPage';
import { DnsMonitorPage } from '../components/network/dns/DnsMonitorPage';
import { SecurityPage } from '../components/network/security/SecurityPage';
import { SpeedTestPage } from '../components/network/speed-test/SpeedTestPage';
import { DevicesPage } from '../components/network/devices/DevicesPage';
import { AnalyticsPage } from '../components/network/analytics/AnalyticsPage';

const INTERVAL_OPTIONS = [
  { label: '500 ms', value: 500 },
  { label: '1s', value: 1000 },
  { label: '2s', value: 2000 },
  { label: '5s', value: 5000 },
  { label: '10s', value: 10000 },
];

export const NetworkPage: React.FC = () => {
  const {
    overview,
    processes,
    connections,
    history,
    selectedInterface,
    includeVirtual,
    selectedPeriod,
    analyticsPeriod,
    trackingPeriod,
    bandwidthUnit,
    monitorIntervalMs,
    autoRefresh,
    selectedPid,
    selectedAppDetails,
    inspectedInterfaceName,
    selectedInterfaceDetails,
    interfaceDetailsPeriod,
    isLoading,
    isRefreshingProcesses,
    isRefreshingConnections,
    isLoadingDetails,
    isLoadingInterfaceDetails,
    error,
    lastUpdated,
    setSelectedInterface,
    setIncludeVirtual,
    setSelectedPeriod,
    setAnalyticsPeriod,
    setTrackingPeriod,
    setBandwidthUnit,
    setMonitorIntervalMs,
    setAutoRefresh,
    selectApplication,
    inspectInterface,
    setInterfaceDetailsPeriod,
    applyStreamPayload,
    refreshAll,
    refreshProcesses,
    refreshConnections,
    refreshHistory,
    refreshSelectedAppDetails,
    refreshSelectedInterfaceDetails,
  } = useNetworkStore();

  const {
    activeTab,
    setActiveTab,
    applyProcessStreamPayload,
    refreshApplicationSummary,
    evaluateAlerts,
    alerts,
  } = useApplicationNetworkStore();

  const {
    connections: inspectedConnections,
    pollingIntervalMs: connPollingMs,
    selectedConnectionId,
    selectConnection,
    refreshSnapshot: refreshConnectionSnapshot,
    applyConnectionsStream,
    pushConnectionEvents,
  } = useConnectionStore();

  const {
    status: packetStatus,
    applyStreamBatch: applyPacketStreamBatch,
    applyStatusUpdate: applyPacketStatusUpdate,
    applyStatisticsUpdate: applyPacketStatisticsUpdate,
    applyErrorMessage: applyPacketErrorMessage,
    setExportProgress: setPacketExportProgress,
    pollExpressTick: pollPacketExpressTick,
  } = usePacketStore();

  const {
    scanStatus: wifiScanStatus,
    networks: wifiNetworks,
    initialize: initializeWifi,
    refreshPassiveTelemetry: refreshWifiPassive,
    applyConnectionUpdate: applyWifiConnectionUpdate,
    applySignalSample: applyWifiSignalSample,
    applyScanStarted: applyWifiScanStarted,
    applyScanCompleted: applyWifiScanCompleted,
    applyScanError: applyWifiScanError,
    applyNetworksUpdated: applyWifiNetworksUpdated,
    scanNow: triggerWifiScanNow,
  } = useWifiStore();

  const {
    status: dnsStatus,
    statistics: dnsStatistics,
    initialize: initializeDns,
    refreshPassiveData: refreshDnsPassive,
    applyStreamBatch: applyDnsStreamBatch,
    applyStatusUpdate: applyDnsStatusUpdate,
    applyStatisticsUpdate: applyDnsStatisticsUpdate,
    applyPerformanceUpdate: applyDnsPerformanceUpdate,
    applyDiagnosticReport: applyDnsDiagnosticReport,
    setError: setDnsError,
  } = useDnsStore();

  const {
    overview: securityOverview,
    initialize: initializeSecurity,
    refreshAll: refreshSecurityAll,
    applyOverviewUpdate: applySecurityOverview,
    applyStatusUpdate: applySecurityStatus,
    applyStatisticsUpdate: applySecurityStats,
    applyAlertCreated: applySecurityAlertCreated,
    applyAlertUpdated: applySecurityAlertUpdated,
    applyEventsStream: applySecurityEventsStream,
    dispatchNotification: dispatchSecurityNotification,
  } = useSecurityStore();

  const {
    dashboard: speedDashboard,
    isTesting: isSpeedTesting,
    initialize: initializeSpeedTest,
    refreshDashboard: refreshSpeedDashboard,
    refreshProgress: refreshSpeedProgress,
    refreshPacketLossStatus: refreshLossStatus,
    applyProgressUpdate: applySpeedProgress,
    applyCompletedResult: applySpeedCompleted,
    applyErrorMessage: applySpeedError,
    applyLatencySample: applyQualityLatencySample,
    applyStabilityUpdate: applyQualityStabilityUpdate,
    applyPacketLossUpdate: applyQualityPacketLossUpdate,
    handleNotificationDispatch: handleQualityNotificationDispatch,
  } = useSpeedTestStore();

  const {
    dashboard: deviceDashboard,
    isScanning: isDeviceScanning,
    initialize: initializeDeviceDiscovery,
    refreshDashboard: refreshDeviceDashboard,
    refreshStatus: refreshDeviceStatus,
    applyDiscoveryStarted: applyDeviceDiscoveryStarted,
    applyDiscoveryProgress: applyDeviceDiscoveryProgress,
    applyDiscoveryCompleted: applyDeviceDiscoveryCompleted,
    applyDiscoveryError: applyDeviceDiscoveryError,
    applyDeviceDiscovered: applyDeviceDiscoveredEvent,
    applyDeviceUpdated: applyDeviceUpdatedEvent,
    applyDeviceEvent: applyDeviceStatusEvent,
    applyHistoryUpdated: applyDeviceHistoryUpdated,
  } = useDeviceDiscoveryStore();

  const {
    refreshActiveSection: refreshAnalyticsSection,
    setPcapProgress: setAnalyticsPcapProgress,
  } = useNetworkAnalyticsStore();

  useEffect(() => {
    let unlistenNet: (() => void) | null = null;
    let unlistenProcNet: (() => void) | null = null;
    let unlistenConnStream: (() => void) | null = null;
    let unlistenConnEvents: (() => void) | null = null;
    let cancelled = false;
    let pollTimer: number | null = null;
    let historyTimer: number | null = null;

    const effectiveIntervalMs = activeTab === 'connections' ? connPollingMs : monitorIntervalMs;

    const startMonitoring = async () => {
      if (!useNetworkStore.getState().overview) {
        await refreshAll();
      }
      if (activeTab === 'connections' && useConnectionStore.getState().connections.length === 0) {
        await refreshConnectionSnapshot();
      } else if (activeTab === 'connections' && !systemMonitorService.isTauriAvailable()) {
        void refreshConnectionSnapshot();
      }
      if (cancelled) return;

      await systemMonitorService.setNetworkMonitoringActive(autoRefresh, effectiveIntervalMs);
      if (cancelled || !autoRefresh) return;

      if (systemMonitorService.isTauriAvailable()) {
        unlistenNet = await systemMonitorService.subscribeToNetworkStream((payload) => {
          if (!cancelled) {
            applyStreamPayload(payload);
          }
        });
        unlistenProcNet = await systemMonitorService.subscribeToProcessNetworkStream((payload) => {
          if (!cancelled) {
            applyProcessStreamPayload(payload);
          }
        });
        unlistenConnStream = await systemMonitorService.subscribeToConnectionsStream((payload) => {
          if (!cancelled) {
            applyConnectionsStream(payload);
          }
        });
        unlistenConnEvents = await systemMonitorService.subscribeToConnectionEvents((events) => {
          if (!cancelled) {
            pushConnectionEvents(events);
          }
        });
        historyTimer = window.setInterval(() => {
          void refreshHistory();
          void refreshApplicationSummary();
        }, 10000);
      } else {
        void refreshApplicationSummary();
        pollTimer = window.setInterval(() => {
          void (async () => {
            await refreshAll();
            if (activeTab === 'connections') {
              await refreshConnectionSnapshot();
            }
            const currentProcs = useNetworkStore.getState().processes;
            evaluateAlerts(currentProcs);
          })();
        }, effectiveIntervalMs);
        historyTimer = window.setInterval(() => {
          void refreshApplicationSummary();
        }, 10000);
      }
    };

    void startMonitoring();

    return () => {
      cancelled = true;
      if (unlistenNet) unlistenNet();
      if (unlistenProcNet) unlistenProcNet();
      if (unlistenConnStream) unlistenConnStream();
      if (unlistenConnEvents) unlistenConnEvents();
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (historyTimer !== null) window.clearInterval(historyTimer);
      void systemMonitorService.setNetworkMonitoringActive(false);
    };
  }, [
    autoRefresh,
    monitorIntervalMs,
    activeTab,
    connPollingMs,
    applyStreamPayload,
    applyProcessStreamPayload,
    applyConnectionsStream,
    pushConnectionEvents,
    refreshAll,
    refreshHistory,
    refreshApplicationSummary,
    refreshConnectionSnapshot,
    evaluateAlerts,
  ]);

  // Phase 4: Packet Capture event streaming (Tauri) / polling (Express Web preview) while active or viewing Packet Monitor tab
  useEffect(() => {
    const isCapturing = Boolean(packetStatus?.capturing);
    if (activeTab !== 'packets' && !isCapturing) {
      return;
    }

    let cancelled = false;
    let unlistenStream: (() => void) | null = null;
    let unlistenStatus: (() => void) | null = null;
    let unlistenStats: (() => void) | null = null;
    let unlistenErr: (() => void) | null = null;
    let unlistenExport: (() => void) | null = null;
    let packetPollTimer: number | null = null;

    const attach = async () => {
      if (systemMonitorService.isTauriAvailable()) {
        unlistenStream = await systemMonitorService.subscribeToPacketStream((batch) => {
          if (!cancelled) applyPacketStreamBatch(batch);
        });
        unlistenStatus = await systemMonitorService.subscribeToPacketCaptureStatus((st) => {
          if (!cancelled) applyPacketStatusUpdate(st);
        });
        unlistenStats = await systemMonitorService.subscribeToPacketStatisticsStream((stats) => {
          if (!cancelled) applyPacketStatisticsUpdate(stats);
        });
        unlistenErr = await systemMonitorService.subscribeToPacketCaptureError((msg) => {
          if (!cancelled) applyPacketErrorMessage(msg);
        });
        unlistenExport = await systemMonitorService.subscribeToPacketExportProgress((prog) => {
          if (!cancelled) setPacketExportProgress(prog);
        });
      } else {
        packetPollTimer = window.setInterval(() => {
          if (!cancelled && (usePacketStore.getState().status?.capturing || activeTab === 'packets')) {
            void pollPacketExpressTick();
          }
        }, isCapturing ? 500 : 2000);
      }
    };

    void attach();

    return () => {
      cancelled = true;
      if (unlistenStream) unlistenStream();
      if (unlistenStatus) unlistenStatus();
      if (unlistenStats) unlistenStats();
      if (unlistenErr) unlistenErr();
      if (unlistenExport) unlistenExport();
      if (packetPollTimer !== null) window.clearInterval(packetPollTimer);
    };
  }, [
    activeTab,
    packetStatus?.capturing,
    applyPacketStreamBatch,
    applyPacketStatusUpdate,
    applyPacketStatisticsUpdate,
    applyPacketErrorMessage,
    setPacketExportProgress,
    pollPacketExpressTick,
  ]);

  // Phase 5: Passive Wi-Fi connection/signal telemetry & opt-in auto-scan when viewing Wi-Fi Analyzer tab
  useEffect(() => {
    if (activeTab !== 'wifi') {
      return;
    }

    let cancelled = false;
    let unlistenConn: (() => void) | null = null;
    let unlistenSig: (() => void) | null = null;
    let unlistenScanStart: (() => void) | null = null;
    let unlistenScanDone: (() => void) | null = null;
    let unlistenScanErr: (() => void) | null = null;
    let unlistenNets: (() => void) | null = null;
    let passiveTimer: number | null = null;
    let autoScanTimer: number | null = null;

    const attachWifi = async () => {
      if (!useWifiStore.getState().capabilities) {
        await initializeWifi();
      } else {
        await refreshWifiPassive();
      }
      if (cancelled) return;

      await systemMonitorService.setWifiMonitoringActive(true);
      if (cancelled) return;

      if (systemMonitorService.isTauriAvailable()) {
        unlistenConn = await systemMonitorService.subscribeToWifiConnectionStream((conn) => {
          if (!cancelled) applyWifiConnectionUpdate(conn);
        });
        unlistenSig = await systemMonitorService.subscribeToWifiSignalStream((sig) => {
          if (!cancelled) applyWifiSignalSample(sig);
        });
        unlistenScanStart = await systemMonitorService.subscribeToWifiScanStarted((st) => {
          if (!cancelled) applyWifiScanStarted(st);
        });
        unlistenScanDone = await systemMonitorService.subscribeToWifiScanCompleted((res) => {
          if (!cancelled) applyWifiScanCompleted(res);
        });
        unlistenScanErr = await systemMonitorService.subscribeToWifiScanError((err) => {
          if (!cancelled) applyWifiScanError(err);
        });
        unlistenNets = await systemMonitorService.subscribeToWifiNetworksUpdated((nets) => {
          if (!cancelled) applyWifiNetworksUpdated(nets);
        });
      } else {
        passiveTimer = window.setInterval(() => {
          if (!cancelled) {
            void refreshWifiPassive();
          }
        }, 1500);

        if (wifiScanStatus?.autoScanEnabled) {
          const ivMs = Math.max(15000, (wifiScanStatus.autoScanIntervalSecs || 30) * 1000);
          autoScanTimer = window.setInterval(() => {
            if (!cancelled && !useWifiStore.getState().isScanning) {
              void triggerWifiScanNow();
            }
          }, ivMs);
        }
      }
    };

    void attachWifi();

    return () => {
      cancelled = true;
      if (unlistenConn) unlistenConn();
      if (unlistenSig) unlistenSig();
      if (unlistenScanStart) unlistenScanStart();
      if (unlistenScanDone) unlistenScanDone();
      if (unlistenScanErr) unlistenScanErr();
      if (unlistenNets) unlistenNets();
      if (passiveTimer !== null) window.clearInterval(passiveTimer);
      if (autoScanTimer !== null) window.clearInterval(autoScanTimer);
      void systemMonitorService.setWifiMonitoringActive(false);
    };
  }, [
    activeTab,
    wifiScanStatus?.autoScanEnabled,
    wifiScanStatus?.autoScanIntervalSecs,
    initializeWifi,
    refreshWifiPassive,
    applyWifiConnectionUpdate,
    applyWifiSignalSample,
    applyWifiScanStarted,
    applyWifiScanCompleted,
    applyWifiScanError,
    applyWifiNetworksUpdated,
    triggerWifiScanNow,
  ]);

  // Phase 6: DNS Monitor Tauri event streaming / Express polling when viewing DNS tab or opt-in monitoring is active
  useEffect(() => {
    const dnsEnabled = Boolean(dnsStatus?.enabled);
    if (activeTab !== 'dns' && !dnsEnabled) {
      return;
    }

    let cancelled = false;
    let unlistenStream: (() => void) | null = null;
    let unlistenStats: (() => void) | null = null;
    let unlistenPerf: (() => void) | null = null;
    let unlistenStatus: (() => void) | null = null;
    let unlistenErr: (() => void) | null = null;
    let unlistenDiag: (() => void) | null = null;
    let dnsPollTimer: number | null = null;

    const attachDns = async () => {
      if (!useDnsStore.getState().status) {
        await initializeDns();
      } else {
        await refreshDnsPassive();
      }
      if (cancelled) return;

      if (systemMonitorService.isTauriAvailable()) {
        unlistenStream = await systemMonitorService.subscribeToDnsQueryStream((batch) => {
          if (!cancelled) applyDnsStreamBatch(batch);
        });
        unlistenStats = await systemMonitorService.subscribeToDnsStatisticsStream((stats) => {
          if (!cancelled) applyDnsStatisticsUpdate(stats);
        });
        unlistenPerf = await systemMonitorService.subscribeToDnsPerformanceStream((perf) => {
          if (!cancelled) applyDnsPerformanceUpdate(perf);
        });
        unlistenStatus = await systemMonitorService.subscribeToDnsMonitorStatus((st) => {
          if (!cancelled) applyDnsStatusUpdate(st);
        });
        unlistenErr = await systemMonitorService.subscribeToDnsMonitorError((msg) => {
          if (!cancelled) setDnsError(msg);
        });
        unlistenDiag = await systemMonitorService.subscribeToDnsDiagnosticCompleted((rep) => {
          if (!cancelled) applyDnsDiagnosticReport(rep);
        });
      } else {
        dnsPollTimer = window.setInterval(() => {
          if (!cancelled && (useDnsStore.getState().status?.enabled || activeTab === 'dns')) {
            void refreshDnsPassive();
          }
        }, dnsEnabled ? 1000 : 3000);
      }
    };

    void attachDns();

    return () => {
      cancelled = true;
      if (unlistenStream) unlistenStream();
      if (unlistenStats) unlistenStats();
      if (unlistenPerf) unlistenPerf();
      if (unlistenStatus) unlistenStatus();
      if (unlistenErr) unlistenErr();
      if (unlistenDiag) unlistenDiag();
      if (dnsPollTimer !== null) window.clearInterval(dnsPollTimer);
    };
  }, [
    activeTab,
    dnsStatus?.enabled,
    initializeDns,
    refreshDnsPassive,
    applyDnsStreamBatch,
    applyDnsStatusUpdate,
    applyDnsStatisticsUpdate,
    applyDnsPerformanceUpdate,
    applyDnsDiagnosticReport,
    setDnsError,
  ]);

  // Phase 7: Network Security Monitor streaming (Tauri) / polling (Express)
  useEffect(() => {
    const secEnabled = Boolean(securityOverview?.status?.enabled);
    if (activeTab !== 'security' && !secEnabled) {
      return;
    }

    let cancelled = false;
    let unlistenOverview: (() => void) | null = null;
    let unlistenStatus: (() => void) | null = null;
    let unlistenStats: (() => void) | null = null;
    let unlistenCreated: (() => void) | null = null;
    let unlistenUpdated: (() => void) | null = null;
    let unlistenEvents: (() => void) | null = null;
    let unlistenNotif: (() => void) | null = null;
    let secPollTimer: number | null = null;

    const attachSecurity = async () => {
      if (!useSecurityStore.getState().overview) {
        await initializeSecurity();
      } else {
        await refreshSecurityAll();
      }
      if (cancelled) return;

      if (systemMonitorService.isTauriAvailable()) {
        unlistenOverview = await systemMonitorService.subscribeToSecurityOverviewStream((ov) => {
          if (!cancelled) applySecurityOverview(ov);
        });
        unlistenStatus = await systemMonitorService.subscribeToSecurityMonitorStatus((st) => {
          if (!cancelled) applySecurityStatus(st);
        });
        unlistenStats = await systemMonitorService.subscribeToSecurityStatisticsStream((stats) => {
          if (!cancelled) applySecurityStats(stats);
        });
        unlistenCreated = await systemMonitorService.subscribeToSecurityAlertCreated((alert) => {
          if (!cancelled) applySecurityAlertCreated(alert);
        });
        unlistenUpdated = await systemMonitorService.subscribeToSecurityAlertUpdated((alert) => {
          if (!cancelled) applySecurityAlertUpdated(alert);
        });
        unlistenEvents = await systemMonitorService.subscribeToSecurityEventStream((evts) => {
          if (!cancelled) applySecurityEventsStream(evts);
        });
        unlistenNotif = await systemMonitorService.subscribeToSecurityNotificationDispatch((n) => {
          if (!cancelled) dispatchSecurityNotification(n);
        });
      } else {
        secPollTimer = window.setInterval(() => {
          if (
            !cancelled &&
            (useSecurityStore.getState().overview?.status?.enabled || activeTab === 'security')
          ) {
            void refreshSecurityAll();
          }
        }, activeTab === 'security' ? 2500 : 5000);
      }
    };

    void attachSecurity();

    return () => {
      cancelled = true;
      if (unlistenOverview) unlistenOverview();
      if (unlistenStatus) unlistenStatus();
      if (unlistenStats) unlistenStats();
      if (unlistenCreated) unlistenCreated();
      if (unlistenUpdated) unlistenUpdated();
      if (unlistenEvents) unlistenEvents();
      if (unlistenNotif) unlistenNotif();
      if (secPollTimer !== null) window.clearInterval(secPollTimer);
    };
  }, [
    activeTab,
    securityOverview?.status?.enabled,
    initializeSecurity,
    refreshSecurityAll,
    applySecurityOverview,
    applySecurityStatus,
    applySecurityStats,
    applySecurityAlertCreated,
    applySecurityAlertUpdated,
    applySecurityEventsStream,
    dispatchSecurityNotification,
  ]);

  // Phase 8: Network Speed & Quality streaming (Tauri) / polling (Express)
  useEffect(() => {
    const bgEnabled = Boolean(speedDashboard?.settings?.monitoringEnabled);
    const lossRunning = Boolean(speedDashboard?.packetLoss?.running);
    if (activeTab !== 'speed-test' && !isSpeedTesting && !lossRunning && !bgEnabled) {
      return;
    }

    let cancelled = false;
    let unlistenProgress: (() => void) | null = null;
    let unlistenCompleted: (() => void) | null = null;
    let unlistenErr: (() => void) | null = null;
    let unlistenLatency: (() => void) | null = null;
    let unlistenStability: (() => void) | null = null;
    let unlistenLoss: (() => void) | null = null;
    let unlistenNotif: (() => void) | null = null;
    let speedTimer: number | null = null;

    const attachSpeedQuality = async () => {
      if (!useSpeedTestStore.getState().dashboard) {
        await initializeSpeedTest();
      }
      if (cancelled) return;

      if (systemMonitorService.isTauriAvailable()) {
        unlistenProgress = await systemMonitorService.subscribeToSpeedTestProgress((p) => {
          if (!cancelled) applySpeedProgress(p);
        });
        unlistenCompleted = await systemMonitorService.subscribeToSpeedTestCompleted((res) => {
          if (!cancelled) applySpeedCompleted(res);
        });
        unlistenErr = await systemMonitorService.subscribeToSpeedTestError((msg) => {
          if (!cancelled) applySpeedError(msg);
        });
        unlistenLatency = await systemMonitorService.subscribeToQualityLatencySample((s) => {
          if (!cancelled) applyQualityLatencySample(s);
        });
        unlistenStability = await systemMonitorService.subscribeToQualityStabilityStatus((st) => {
          if (!cancelled) applyQualityStabilityUpdate(st);
        });
        unlistenLoss = await systemMonitorService.subscribeToQualityPacketLossUpdate((pl) => {
          if (!cancelled) applyQualityPacketLossUpdate(pl);
        });
        unlistenNotif = await systemMonitorService.subscribeToQualityNotificationDispatch((n) => {
          if (!cancelled) handleQualityNotificationDispatch(n);
        });
      } else {
        const pollMs = isSpeedTesting ? 300 : lossRunning ? 1000 : 3000;
        speedTimer = window.setInterval(() => {
          if (cancelled) return;
          if (isSpeedTesting) {
            void refreshSpeedProgress();
          } else if (lossRunning) {
            void refreshLossStatus();
          } else if (activeTab === 'speed-test' || bgEnabled) {
            void refreshSpeedDashboard();
          }
        }, pollMs);
      }
    };

    void attachSpeedQuality();

    return () => {
      cancelled = true;
      if (unlistenProgress) unlistenProgress();
      if (unlistenCompleted) unlistenCompleted();
      if (unlistenErr) unlistenErr();
      if (unlistenLatency) unlistenLatency();
      if (unlistenStability) unlistenStability();
      if (unlistenLoss) unlistenLoss();
      if (unlistenNotif) unlistenNotif();
      if (speedTimer !== null) window.clearInterval(speedTimer);
    };
  }, [
    activeTab,
    isSpeedTesting,
    speedDashboard?.packetLoss?.running,
    speedDashboard?.settings?.monitoringEnabled,
    initializeSpeedTest,
    refreshSpeedDashboard,
    refreshSpeedProgress,
    refreshLossStatus,
    applySpeedProgress,
    applySpeedCompleted,
    applySpeedError,
    applyQualityLatencySample,
    applyQualityStabilityUpdate,
    applyQualityPacketLossUpdate,
    handleQualityNotificationDispatch,
  ]);

  // Phase 9: Network Device Discovery streaming (Tauri) / polling (Express)
  useEffect(() => {
    const autoEnabled = Boolean(deviceDashboard?.status?.autoDiscoveryEnabled);
    if (activeTab !== 'devices' && !isDeviceScanning && !autoEnabled) {
      return;
    }

    let cancelled = false;
    let unlistenStarted: (() => void) | null = null;
    let unlistenProgress: (() => void) | null = null;
    let unlistenCompleted: (() => void) | null = null;
    let unlistenErr: (() => void) | null = null;
    let unlistenDiscovered: (() => void) | null = null;
    let unlistenUpdated: (() => void) | null = null;
    let unlistenChanged: (() => void) | null = null;
    let unlistenHistory: (() => void) | null = null;
    let devTimer: number | null = null;

    const attachDevices = async () => {
      if (!useDeviceDiscoveryStore.getState().dashboard) {
        await initializeDeviceDiscovery();
      }
      if (cancelled) return;

      if (systemMonitorService.isTauriAvailable()) {
        unlistenStarted = await systemMonitorService.subscribeToDeviceDiscoveryStarted((st) => {
          if (!cancelled) applyDeviceDiscoveryStarted(st);
        });
        unlistenProgress = await systemMonitorService.subscribeToDeviceDiscoveryProgress((p) => {
          if (!cancelled) applyDeviceDiscoveryProgress(p);
        });
        unlistenCompleted = await systemMonitorService.subscribeToDeviceDiscoveryCompleted((d) => {
          if (!cancelled) applyDeviceDiscoveryCompleted(d);
        });
        unlistenErr = await systemMonitorService.subscribeToDeviceDiscoveryError((msg) => {
          if (!cancelled) applyDeviceDiscoveryError(msg);
        });
        unlistenDiscovered = await systemMonitorService.subscribeToDeviceDiscovered((dev) => {
          if (!cancelled) applyDeviceDiscoveredEvent(dev);
        });
        unlistenUpdated = await systemMonitorService.subscribeToDeviceUpdated((dev) => {
          if (!cancelled) applyDeviceUpdatedEvent(dev);
        });
        unlistenChanged = await systemMonitorService.subscribeToDeviceStatusChanged((ev) => {
          if (!cancelled) applyDeviceStatusEvent(ev);
        });
        unlistenHistory = await systemMonitorService.subscribeToDeviceHistoryUpdated((hist) => {
          if (!cancelled) applyDeviceHistoryUpdated(hist);
        });
      } else {
        const pollMs = isDeviceScanning ? 500 : autoEnabled ? 5000 : 10000;
        devTimer = window.setInterval(() => {
          if (cancelled) return;
          if (isDeviceScanning) {
            void refreshDeviceStatus();
          } else {
            void refreshDeviceDashboard();
          }
        }, pollMs);
      }
    };

    void attachDevices();

    return () => {
      cancelled = true;
      if (unlistenStarted) unlistenStarted();
      if (unlistenProgress) unlistenProgress();
      if (unlistenCompleted) unlistenCompleted();
      if (unlistenErr) unlistenErr();
      if (unlistenDiscovered) unlistenDiscovered();
      if (unlistenUpdated) unlistenUpdated();
      if (unlistenChanged) unlistenChanged();
      if (unlistenHistory) unlistenHistory();
      if (devTimer !== null) window.clearInterval(devTimer);
    };
  }, [
    activeTab,
    isDeviceScanning,
    deviceDashboard?.status?.autoDiscoveryEnabled,
    initializeDeviceDiscovery,
    refreshDeviceDashboard,
    refreshDeviceStatus,
    applyDeviceDiscoveryStarted,
    applyDeviceDiscoveryProgress,
    applyDeviceDiscoveryCompleted,
    applyDeviceDiscoveryError,
    applyDeviceDiscoveredEvent,
    applyDeviceUpdatedEvent,
    applyDeviceStatusEvent,
    applyDeviceHistoryUpdated,
  ]);

  // Phase 10: Network Analytics & PCAP event subscriptions
  useEffect(() => {
    if (!systemMonitorService.isTauriAvailable()) return;
    let cancelled = false;
    let unlistenPcapProgress: (() => void) | null = null;
    let unlistenAnalyticsUpdated: (() => void) | null = null;

    const attachAnalytics = async () => {
      unlistenPcapProgress = await systemMonitorService.subscribeToPcapAnalysisProgress((p) => {
        if (!cancelled) setAnalyticsPcapProgress(p);
      });
      unlistenAnalyticsUpdated = await systemMonitorService.subscribeToNetworkAnalyticsUpdated(() => {
        if (!cancelled && activeTab === 'analytics') {
          void refreshAnalyticsSection();
        }
      });
    };

    void attachAnalytics();

    return () => {
      cancelled = true;
      if (unlistenPcapProgress) unlistenPcapProgress();
      if (unlistenAnalyticsUpdated) unlistenAnalyticsUpdated();
    };
  }, [activeTab, refreshAnalyticsSection, setAnalyticsPcapProgress]);

  const lastUpdatedText = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Initializing...';

  return (
    <div className="space-y-4 p-4 max-w-[1600px] mx-auto select-none">
      {/* Top Toolbar */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0">
            <NetworkIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-100 tracking-wide">
              Network Monitor &amp; Bandwidth Diagnostics
            </h1>
            <p className="text-[11px] font-mono-num text-slate-400 truncate">
              {autoRefresh ? 'Live' : 'Paused'} · Updated {lastUpdatedText}
              {overview
                ? ` · Scope: ${
                    overview.selectedInterface === 'all'
                      ? 'All Interfaces'
                      : overview.selectedInterface
                  } · ${overview.capabilities.platformMethod}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sub-section Tabs: Overview | Applications | Connections */}
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                if (selectedPid !== null) void selectApplication(null);
                if (inspectedInterfaceName !== null) void inspectInterface(null);
                if (selectedConnectionId !== null) void selectConnection(null);
              }}
              className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'overview'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              <span>Overview</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('applications');
                if (inspectedInterfaceName !== null) void inspectInterface(null);
                if (selectedConnectionId !== null) void selectConnection(null);
              }}
              className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'applications'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>
                Applications
                {alerts.length > 0 ? ` (${alerts.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('connections');
                if (selectedPid !== null) void selectApplication(null);
                if (inspectedInterfaceName !== null) void inspectInterface(null);
              }}
              className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'connections'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Cable className="w-3 h-3" />
              <span>
                Connections
                {inspectedConnections.length > 0 ? ` (${inspectedConnections.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('packets');
                if (selectedPid !== null) void selectApplication(null);
                if (inspectedInterfaceName !== null) void inspectInterface(null);
                if (selectedConnectionId !== null) void selectConnection(null);
              }}
              className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'packets'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio className="w-3 h-3" />
                <span>
                  Packet Monitor
                  {packetStatus && packetStatus.retainedPackets > 0
                    ? ` (${packetStatus.retainedPackets})`
                    : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('wifi');
                  if (selectedPid !== null) void selectApplication(null);
                  if (inspectedInterfaceName !== null) void inspectInterface(null);
                  if (selectedConnectionId !== null) void selectConnection(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'wifi'
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Wifi className="w-3 h-3" />
                <span>
                  Wi-Fi Analyzer
                  {wifiNetworks.length > 0 ? ` (${wifiNetworks.length})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('dns');
                  if (selectedPid !== null) void selectApplication(null);
                  if (inspectedInterfaceName !== null) void inspectInterface(null);
                  if (selectedConnectionId !== null) void selectConnection(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'dns'
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>
                  DNS Monitor
                  {dnsStatistics && dnsStatistics.totalQueriesObserved > 0
                    ? ` (${dnsStatistics.totalQueriesObserved})`
                    : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('security');
                  if (selectedPid !== null) void selectApplication(null);
                  if (inspectedInterfaceName !== null) void inspectInterface(null);
                  if (selectedConnectionId !== null) void selectConnection(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'security'
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Shield className="w-3 h-3" />
                <span>
                  Security
                  {securityOverview && securityOverview.statistics.activeAlerts > 0
                    ? ` (${securityOverview.statistics.activeAlerts})`
                    : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('speed-test');
                  if (selectedPid !== null) void selectApplication(null);
                  if (inspectedInterfaceName !== null) void inspectInterface(null);
                  if (selectedConnectionId !== null) void selectConnection(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'speed-test'
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Gauge className="w-3 h-3" />
                <span>Speed &amp; Quality</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('devices');
                  if (selectedPid !== null) void selectApplication(null);
                  if (inspectedInterfaceName !== null) void inspectInterface(null);
                  if (selectedConnectionId !== null) void selectConnection(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'devices'
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Radar className="w-3 h-3" />
                <span>
                  Devices
                  {deviceDashboard && deviceDashboard.statistics.totalDiscovered > 0
                    ? ` (${deviceDashboard.statistics.totalDiscovered})`
                    : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('analytics');
                  if (selectedPid !== null) void selectApplication(null);
                  if (inspectedInterfaceName !== null) void inspectInterface(null);
                  if (selectedConnectionId !== null) void selectConnection(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono-num rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'analytics'
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BarChart3 className="w-3 h-3" />
                <span>Analytics &amp; PCAP</span>
              </button>
            </div>

          {/* Interface Quick Selector */}
          {overview && overview.interfaces.length > 0 && (
            <select
              value={selectedInterface}
              onChange={(e) => void setSelectedInterface(e.target.value)}
              aria-label="Select network interface"
              className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
            >
              <option value="all">Interface: All Interfaces</option>
              {overview.interfaces
                .filter((i) => includeVirtual || i.type !== 'virtual')
                .map((iface) => (
                  <option key={iface.name} value={iface.name}>
                    {iface.name} ({iface.isUp ? 'UP' : 'DOWN'}
                    {iface.ip4 ? ` · ${iface.ip4}` : ''})
                  </option>
                ))}
            </select>
          )}

          {/* Virtual Interfaces Toggle */}
          <button
            type="button"
            onClick={() => void setIncludeVirtual(!includeVirtual)}
            className={`px-2.5 py-1.5 rounded border text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              includeVirtual
                ? 'bg-[#101720] border-[#1A2633] text-slate-200 hover:border-cyan-500/40'
                : 'bg-[#162230] border-cyan-500/40 text-cyan-300'
            }`}
            title="Include or exclude virtual interfaces from aggregated totals"
          >
            {includeVirtual ? (
              <Eye className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>{includeVirtual ? 'Virtual: On' : 'Virtual: Off'}</span>
          </button>

          {/* Sampling Interval Control (500ms, 1s, 2s, 5s, 10s) */}
          <div className="inline-flex items-center gap-1 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1">
            <SlidersHorizontal className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="text-[10px] font-mono-num text-slate-400 uppercase mr-0.5">Rate</span>
            {INTERVAL_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => void setMonitorIntervalMs(opt.value)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono-num cursor-pointer whitespace-nowrap shrink-0 ${
                  monitorIntervalMs === opt.value
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Pause / Resume Auto-Refresh Toggle */}
          <button
            type="button"
            onClick={() => void setAutoRefresh(!autoRefresh)}
            className={`px-2.5 py-1.5 rounded border text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              autoRefresh
                ? 'bg-[#101720] hover:bg-[#16202C] border-[#1A2633] text-slate-200'
                : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300'
            }`}
          >
            {autoRefresh ? (
              <>
                <Pause className="w-3.5 h-3.5 text-amber-400" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>Resume</span>
              </>
            )}
          </button>

          {/* Manual Refresh Button */}
          <button
            type="button"
            onClick={() => {
              void refreshAll();
              void refreshApplicationSummary();
              if (activeTab === 'connections') {
                void refreshConnectionSnapshot();
              }
              if (activeTab === 'wifi') {
                void refreshWifiPassive();
              }
              if (activeTab === 'dns') {
                void refreshDnsPassive();
              }
              if (activeTab === 'security') {
                void refreshSecurityAll();
              }
              if (activeTab === 'speed-test') {
                void refreshSpeedDashboard();
              }
              if (activeTab === 'devices') {
                void refreshDeviceDashboard();
              }
              if (activeTab === 'analytics') {
                void refreshAnalyticsSection();
              }
            }}
            className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Error State Banner */}
      {error && (
        <div className="bg-[#0B1118] border border-red-500/40 rounded-lg px-4 py-3 text-xs text-red-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 font-mono-num cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {isLoading && !overview ? (
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-12 text-center text-xs font-mono-num text-slate-400">
          Initializing network telemetry, interface counters, and socket inspection...
        </div>
      ) : inspectedInterfaceName !== null ? (
        /* Dedicated Interface Details View */
        <NetworkInterfaceDetails
          details={selectedInterfaceDetails}
          isLoading={isLoadingInterfaceDetails}
          unit={bandwidthUnit}
          period={interfaceDetailsPeriod}
          onPeriodChange={(p) => void setInterfaceDetailsPeriod(p)}
          onBack={() => void inspectInterface(null)}
          onRefresh={() => void refreshSelectedInterfaceDetails()}
          onUseAsScope={(ifaceName) => {
            void setSelectedInterface(ifaceName);
            void inspectInterface(null);
          }}
        />
      ) : selectedPid !== null ? (
        /* Dedicated Application Details View */
        <ApplicationDetails
          details={selectedAppDetails}
          isLoading={isLoadingDetails}
          unit={bandwidthUnit}
          onBack={() => void selectApplication(null)}
          onRefresh={() => void refreshSelectedAppDetails()}
        />
      ) : activeTab === 'applications' ? (
        /* Phase 2: Dedicated Application Network Monitor Tab */
        <ApplicationNetworkMonitor
          processes={processes}
          capabilities={overview?.capabilities}
          unit={bandwidthUnit}
          isRefreshing={isRefreshingProcesses}
          onRefresh={() => {
            void refreshProcesses();
            void refreshApplicationSummary();
          }}
          onSelectApp={(pid) => void selectApplication(pid)}
        />
      ) : activeTab === 'connections' ? (
        /* Phase 3: Dedicated Network Connection Inspector Tab */
        <NetworkConnections
          unit={bandwidthUnit}
          onInspectProcess={(pid) => {
            setActiveTab('applications');
            void selectConnection(null);
            void selectApplication(pid);
          }}
        />
      ) : activeTab === 'packets' ? (
        /* Phase 4: Dedicated Live Packet Monitor Tab */
        <PacketMonitorPage />
      ) : activeTab === 'wifi' ? (
        /* Phase 5: Dedicated Wi-Fi Analyzer Tab */
        <WifiAnalyzerPage />
      ) : activeTab === 'dns' ? (
        /* Phase 6: Dedicated DNS Monitor Tab */
        <DnsMonitorPage />
      ) : activeTab === 'security' ? (
        /* Phase 7: Dedicated Network Security Monitor Tab */
        <SecurityPage />
      ) : activeTab === 'speed-test' ? (
        /* Phase 8: Dedicated Network Speed & Quality Tab */
        <SpeedTestPage />
      ) : activeTab === 'devices' ? (
        /* Phase 9: Dedicated Network Device Discovery Tab */
        <DevicesPage />
      ) : activeTab === 'analytics' ? (
        /* Phase 10: Network Analytics & Offline PCAP Analyzer Tab */
        <AnalyticsPage />
      ) : (
        overview && (
          <>
            {/* 6 Network Overview Summary Cards */}
            <NetworkOverviewCards
              overview={overview}
              unit={bandwidthUnit}
              trackingPeriod={trackingPeriod}
              onTrackingPeriodChange={setTrackingPeriod}
            />

            {/* Real-Time Traffic Graph */}
            <NetworkTrafficChart
              history={history}
              selectedPeriod={selectedPeriod}
              unit={bandwidthUnit}
              selectedInterface={selectedInterface}
              onPeriodChange={(period) => void setSelectedPeriod(period)}
              onUnitChange={setBandwidthUnit}
            />

            {/* Dedicated Network Statistics Section */}
            <NetworkStatistics
              statistics={overview.statistics}
              unit={bandwidthUnit}
              selectedInterface={selectedInterface}
            />

            {/* Application Network Usage Quick View */}
            <ApplicationNetworkTable
              processes={processes}
              capabilities={overview.capabilities}
              unit={bandwidthUnit}
              isRefreshing={isRefreshingProcesses}
              onRefresh={() => void refreshProcesses()}
              onSelectApp={(pid) => void selectApplication(pid)}
            />

            {/* Network Hosts and Connections */}
            <NetworkConnectionsTable
              connections={connections}
              unit={bandwidthUnit}
              isRefreshing={isRefreshingConnections}
              onRefresh={() => void refreshConnections()}
              onSelectApp={(pid) => void selectApplication(pid)}
            />

            {/* Network Interface Manager & Ping Target Monitor */}
            <NetworkInterfacesPanel
              interfaces={overview.interfaces}
              selectedInterface={selectedInterface}
              activeInterface={overview.activeInterface}
              includeVirtual={includeVirtual}
              unit={bandwidthUnit}
              onSelectInterface={(iface) => void setSelectedInterface(iface)}
              onToggleIncludeVirtual={(include) => void setIncludeVirtual(include)}
              onInspectInterface={(iface) => void inspectInterface(iface)}
            />

            {/* Historical Bandwidth Analytics */}
            <NetworkHistoryAnalytics
              history={history}
              analyticsPeriod={analyticsPeriod}
              unit={bandwidthUnit}
              capabilities={overview.capabilities}
              onPeriodChange={(period) => void setAnalyticsPeriod(period)}
              onSelectApp={(pid) => void selectApplication(pid)}
            />
          </>
        )
      )}
    </div>
  );
};
