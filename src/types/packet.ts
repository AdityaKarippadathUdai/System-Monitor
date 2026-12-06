export type PacketProtocol =
  | 'ETHERNET'
  | 'ARP'
  | 'IPV4'
  | 'IPV6'
  | 'TCP'
  | 'UDP'
  | 'ICMP'
  | 'ICMPV6'
  | 'DNS'
  | 'HTTP'
  | 'TLS'
  | 'OTHER';

export type PacketDirection = 'incoming' | 'outgoing' | 'unknown';

export type PacketCaptureState =
  | 'stopped'
  | 'running'
  | 'paused_display'
  | 'permission_required'
  | 'backend_missing'
  | 'interface_unavailable'
  | 'unavailable'
  | 'failed';

export interface PacketCaptureConfig {
  interfaceName: string;
  maxPackets: number;
  snaplen: number;
  bufferSizeKb: number;
  promiscuous: boolean;
  bpfFilter: string | null;
  durationLimitSecs: number | null;
  maxMemoryMb: number;
}

export interface PacketCaptureInterface {
  name: string;
  displayName: string;
  description: string;
  type: string;
  ip4: string | null;
  ip6: string | null;
  mac: string | null;
  isUp: boolean;
  captureSupported: boolean;
  unavailableReason: string | null;
  linkType: string | null;
}

export interface PacketCapturePermissions {
  available: boolean;
  status: PacketCaptureState;
  backend: string;
  libraryLoaded: boolean;
  isElevated: boolean;
  hasCaptureCapability: boolean;
  bpfFilterSupported: boolean;
  pcapngExportSupported: boolean;
  npcapInstalled: boolean | null;
  dumpcapAvailable: boolean | null;
  explanation: string;
  setupInstructions: string[];
  guidanceUrl: string | null;
}

export interface PacketCaptureError {
  code: string;
  message: string;
  remediation: string | null;
  timestampMs: number;
}

export interface PacketCaptureStatus {
  state: PacketCaptureState;
  capturing: boolean;
  displayPaused: boolean;
  activeInterface: string | null;
  activeBpfFilter: string | null;
  pendingBpfRestartRequired: boolean;
  startedAtMs: number | null;
  durationLimitSecs: number | null;
  backend: string;
  linkLayer: string | null;
  promiscuous: boolean;
  snaplen: number;
  maxPackets: number;
  maxMemoryBytes: number;
  memoryUsedBytes: number;
  retainedPackets: number;
  totalCaptured: number;
  backendDropped: number | null;
  appDropped: number;
  bpfFilterSupported: boolean;
  lastError: PacketCaptureError | null;
  warning: string | null;
}

export interface EthernetHeaderInfo {
  sourceMac: string;
  destinationMac: string;
  etherType: number;
  etherTypeName: string;
  vlanId: number | null;
  headerOffset: number;
  headerLength: number;
}

export interface Ipv4HeaderInfo {
  sourceIp: string;
  destinationIp: string;
  headerLength: number;
  ttl: number;
  protocol: number;
  protocolName: string;
  totalLength: number;
  identification: number;
  dontFragment: boolean;
  moreFragments: boolean;
  fragmentOffset: number;
  headerOffset: number;
}

export interface Ipv6HeaderInfo {
  sourceIp: string;
  destinationIp: string;
  hopLimit: number;
  trafficClass: number;
  flowLabel: number;
  nextHeader: number;
  nextHeaderName: string;
  payloadLength: number;
  extensionHeaders: string[];
  headerOffset: number;
  headerLength: number;
}

export interface ArpHeaderInfo {
  hardwareType: number;
  protocolType: number;
  opcode: number;
  operation: string;
  senderMac: string;
  senderIp: string;
  targetMac: string;
  targetIp: string;
  headerOffset: number;
  headerLength: number;
}

export interface TcpHeaderInfo {
  sourcePort: number;
  destinationPort: number;
  sequenceNumber: number;
  acknowledgmentNumber: number;
  headerLength: number;
  windowSize: number;
  flagsSyn: boolean;
  flagsAck: boolean;
  flagsFin: boolean;
  flagsRst: boolean;
  flagsPsh: boolean;
  flagsUrg: boolean;
  payloadLength: number;
  headerOffset: number;
}

export interface UdpHeaderInfo {
  sourcePort: number;
  destinationPort: number;
  length: number;
  checksum: number;
  payloadLength: number;
  headerOffset: number;
}

export interface IcmpHeaderInfo {
  isV6: boolean;
  icmpType: number;
  code: number;
  typeName: string;
  checksum: number;
  identifier: number | null;
  sequence: number | null;
  headerOffset: number;
  headerLength: number;
}

export interface ApplicationMetadataInfo {
  protocol: string;
  identificationBasis: string;
  encrypted: boolean;
  dnsTransactionId: number | null;
  dnsIsResponse: boolean | null;
  dnsQueryNames: string[];
  dnsRecordTypes: string[];
  httpMethod: string | null;
  httpPath: string | null;
  httpHost: string | null;
  httpStatusCode: number | null;
  tlsRecordType: string | null;
  tlsVersion: string | null;
  tlsHandshakeType: string | null;
  tlsSni: string | null;
  portHint: string | null;
}

export interface PacketMetadata {
  id: number;
  timestampMs: number;
  timestampUs: number;
  interfaceName: string;
  linkLayer: string;
  networkLayer: string | null;
  transportLayer: string | null;
  protocol: PacketProtocol;
  protocolLabel: string;
  protocolHint: string | null;
  identificationBasis: string;
  addressFamily: string | null;
  sourceAddress: string;
  destinationAddress: string;
  sourcePort: number | null;
  destinationPort: number | null;
  length: number;
  capturedLength: number;
  direction: PacketDirection;
  info: string;
  truncated: boolean;
  malformed: boolean;
}

export interface PacketByteRange {
  label: string;
  start: number;
  end: number;
  color: string;
}

export interface PacketDetails {
  metadata: PacketMetadata;
  ethernet: EthernetHeaderInfo | null;
  arp: ArpHeaderInfo | null;
  ipv4: Ipv4HeaderInfo | null;
  ipv6: Ipv6HeaderInfo | null;
  tcp: TcpHeaderInfo | null;
  udp: UdpHeaderInfo | null;
  icmp: IcmpHeaderInfo | null;
  application: ApplicationMetadataInfo | null;
  byteRanges: PacketByteRange[];
  rawHex: string;
  rawBytes: number[];
  privacyNote: string;
}

export interface PacketFilter {
  search?: string | null;
  protocol?: string | null;
  direction?: string | null;
  addressFamily?: string | null;
  sourceIp?: string | null;
  destinationIp?: string | null;
  sourcePort?: number | null;
  destinationPort?: number | null;
}

export interface PacketRatePoint {
  timestampMs: number;
  timeLabel: string;
  packetsPerSec: number;
  incomingPerSec: number;
  outgoingPerSec: number;
  bytesPerSec: number;
}

export interface PacketStatistics {
  totalPackets: number;
  packetsPerSec: number;
  incomingPackets: number;
  outgoingPackets: number;
  unknownDirectionPackets: number;
  totalBytes: number;
  bytesPerSec: number;
  averagePacketSize: number;
  tcpPackets: number;
  udpPackets: number;
  icmpPackets: number;
  otherPackets: number;
  retainedPackets: number;
  displayedPackets: number;
  backendDropped: number | null;
  appDropped: number;
  memoryUsedBytes: number;
  protocolBreakdown: Record<string, number>;
  timeline: PacketRatePoint[];
  timestampMs: number;
}

export interface PacketStreamBatch {
  packets: PacketMetadata[];
  droppedFromUiStream: number;
  totalCaptured: number;
  retainedPackets: number;
  memoryUsedBytes: number;
  timestampMs: number;
}

export interface PacketExportProgress {
  format: string;
  totalPackets: number;
  exportedPackets: number;
  percent: number;
  completed: boolean;
  filePath: string;
}

export interface PacketExportResult {
  success: boolean;
  format: string;
  filePath: string;
  exportedPackets: number;
  fileSizeBytes: number;
  message: string;
}

export interface BpfValidationResult {
  valid: boolean;
  normalized: string;
  error: string | null;
}

export type PacketSortField = 'timestamp' | 'length' | 'protocol';
export type PacketTimeRange = 30 | 60 | 300 | 900;
