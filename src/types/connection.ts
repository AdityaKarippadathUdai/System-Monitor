export type ConnectionAddressFamily = 'IPv4' | 'IPv6' | string;

export type ConnectionLifecycleStatus = 'current' | 'new' | 'recently_closed';

export type ConnectionSecurityIndicatorKind =
  | 'new_outbound'
  | 'new_listening_port'
  | 'unfamiliar_remote'
  | 'high_connection_count'
  | 'repeated_attempts';

export interface ConnectionEndpoint {
  address: string;
  port: number | null;
  addressFamily: ConnectionAddressFamily;
}

export interface ConnectionProcess {
  pid: number | null;
  ppid: number | null;
  name: string;
  executablePath: string | null;
  user: string | null;
  startTimeSecs: number | null;
  startTimeLabel: string | null;
  uptimeSeconds: number | null;
  iconDataUrl: string | null;
  applicationKey: string;
  instanceKey: string;
}

export interface ConnectionSecurityIndicator {
  kind: ConnectionSecurityIndicatorKind | string;
  severity: 'info' | 'notice' | string;
  title: string;
  description: string;
}

export type ConnectionEventType =
  | 'tcp_established'
  | 'tcp_state_changed'
  | 'connection_closed'
  | 'listening_socket_opened'
  | 'udp_endpoint_appeared'
  | 'udp_endpoint_disappeared'
  | 'process_changed'
  | 'process_terminated';

export interface ConnectionEvent {
  id: string;
  timestampMs: number;
  eventType: ConnectionEventType | string;
  connectionId: string;
  protocol: string;
  addressFamily: ConnectionAddressFamily;
  localAddress: string;
  localPort: number;
  remoteAddress: string;
  remotePort: number | null;
  previousState: string | null;
  state: string;
  pid: number | null;
  processName: string;
  executablePath: string | null;
  interfaceName: string | null;
  durationSeconds: number;
}

export interface TopAppConnectionsSummary {
  applicationKey: string;
  name: string;
  pid: number | null;
  executablePath: string | null;
  activeConnections: number;
  totalSockets: number;
}

export interface TopRemoteEndpointSummary {
  remoteAddress: string;
  remotePort: number | null;
  connectionsCount: number;
  applications: string[];
}

export interface ConnectionStatistics {
  totalConnections: number;
  tcpTotal: number;
  tcpEstablished: number;
  listeningSockets: number;
  udpEndpoints: number;
  otherProtocols: number;
  ipv4Count: number;
  ipv6Count: number;
  newlyEstablishedCount: number;
  recentlyClosedCount: number;
  currentActivityCount: number;
  activeApplicationsCount: number;
  topApplication: TopAppConnectionsSummary | null;
  topRemoteEndpoints: TopRemoteEndpointSummary[];
  stateDistribution: Record<string, number>;
  timestamp: number;
}

export interface ConnectionMonitoringStatus {
  active: boolean;
  platformMethod: string;
  perConnectionBytesSupported: boolean;
  packetCountsSupported: boolean;
  interfaceResolutionSupported: boolean;
  isElevated: boolean;
  unreadableProcessCount: number;
  limitationReason: string | null;
  osNotes: string[];
  pollingIntervalMs: number;
}

export type ConnectionTimePeriod = '5m' | '30m' | '1h' | '24h' | '7d';

export type ConnectionSortField =
  | 'application'
  | 'pid'
  | 'protocol'
  | 'localPort'
  | 'remotePort'
  | 'state'
  | 'duration'
  | 'createdAt';

export type ConnectionProtocolFilter = 'ALL' | 'TCP' | 'UDP';
export type ConnectionAddressFamilyFilter = 'ALL' | 'IPv4' | 'IPv6';
export type ConnectionStatePreset =
  | 'ALL'
  | 'ESTABLISHED'
  | 'LISTEN'
  | 'NEW'
  | 'RECENTLY_CLOSED';

export interface ConnectionFilterState {
  search: string;
  protocol: ConnectionProtocolFilter;
  addressFamily: ConnectionAddressFamilyFilter;
  statePreset: ConnectionStatePreset;
  application: string;
  localPort: string;
  remotePort: string;
  localAddress: string;
  remoteAddress: string;
}

export interface ConnectionHistoryFilterState {
  protocol: ConnectionProtocolFilter;
  eventType: string;
  application: string;
  remoteIp: string;
  port: string;
}
