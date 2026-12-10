export type PcapFileFormat = 'pcap' | 'pcapng';

export type PcapAnalysisState =
  | 'idle'
  | 'parsing'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface PcapInterfaceInfo {
  interfaceId: number;
  name: string | null;
  description: string | null;
  linkType: number;
  linkTypeName: string;
  snaplen: number;
  tsResolPower: number;
  tsResolIsBinary: boolean;
}

export interface PcapFileMetadata {
  captureId: string;
  fileName: string;
  filePath: string;
  fileSizeBytes: number;
  format: PcapFileFormat;
  endianness: 'little' | 'big' | 'mixed';
  timestampPrecision: 'microseconds' | 'nanoseconds' | 'custom';
  versionMajor: number | null;
  versionMinor: number | null;
  snaplen: number;
  linkLayer: string;
  linkLayerType: number;
  interfaces: PcapInterfaceInfo[];
  totalPacketsParsed: number;
  truncatedPacketsCount: number;
  malformedPacketsCount: number;
  captureStartMs: number | null;
  captureEndMs: number | null;
  durationMs: number | null;
  packetLimitReached: boolean;
  memoryLimitReached: boolean;
  loadedAtMs: number;
  warnings: string[];
  privacyNote: string;
}

export interface PcapAnalysisStatus {
  captureId: string | null;
  state: PcapAnalysisState;
  progressPercent: number;
  packetsProcessed: number;
  bytesProcessed: number;
  totalFileBytes: number;
  filteredPacketsCount: number;
  conversationsCount: number;
  errorMessage: string | null;
  activeFilterSummary: string | null;
}

export interface PcapAnalysisProgress {
  captureId: string;
  state: PcapAnalysisState;
  percent: number;
  packetsProcessed: number;
  bytesProcessed: number;
  totalBytes: number;
  message: string;
}

export interface PcapPacket {
  id: number;
  timestampMs: number;
  timestampUs: number;
  relativeTimeMs: number;
  deltaTimeUs: number | null;
  interfaceId: number;
  interfaceName: string | null;
  linkLayer: string;
  networkLayer: string | null;
  transportLayer: string | null;
  protocol: string;
  protocolLabel: string;
  protocolHint: string | null;
  identificationBasis: string;
  addressFamily: 'IPv4' | 'IPv6' | null;
  sourceAddress: string;
  destinationAddress: string;
  sourcePort: number | null;
  destinationPort: number | null;
  length: number;
  capturedLength: number;
  tcpFlags: string | null;
  direction: 'incoming' | 'outgoing' | 'unknown';
  info: string;
  truncated: boolean;
  malformed: boolean;
  conversationId: string | null;
  dnsQueryName: string | null;
  tlsSni: string | null;
}

export interface PcapProtocolField {
  name: string;
  value: string;
  start: number;
  end: number;
  note?: string | null;
}

export interface PcapProtocolLayer {
  id: string;
  name: string;
  summary: string;
  start: number;
  end: number;
  color: string;
  fields: PcapProtocolField[];
}

export interface PcapByteRange {
  label: string;
  start: number;
  end: number;
  color: string;
}

export interface PcapPacketDetails {
  captureId: string;
  packet: PcapPacket;
  layers: PcapProtocolLayer[];
  byteRanges: PcapByteRange[];
  rawHex: string;
  rawBytes: number[];
  asciiPreview: string;
  checksumStatus: {
    ipv4Valid: boolean | null;
    tcpValid: boolean | null;
    udpValid: boolean | null;
    note: string;
  };
  privacyNote: string;
}

export interface PcapConversation {
  id: string;
  protocol: string;
  endpointA: string;
  portA: number | null;
  endpointB: string;
  portB: number | null;
  packetsAtoB: number;
  packetsBtoA: number;
  bytesAtoB: number;
  bytesBtoA: number;
  totalPackets: number;
  totalBytes: number;
  firstPacketId: number;
  lastPacketId: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  synCount: number;
  finCount: number;
  rstCount: number;
  retransmissionCandidates: number;
  reconstructionNote: string;
}

export interface PcapProtocolStatistics {
  protocol: string;
  packetCount: number;
  byteCount: number;
  packetSharePercent: number;
  byteSharePercent: number;
  encrypted: boolean | null;
}

export interface PcapEndpointStatistics {
  address: string;
  addressFamily: string | null;
  packetsSent: number;
  packetsReceived: number;
  bytesSent: number;
  bytesReceived: number;
  totalPackets: number;
  totalBytes: number;
  uniquePeers: number;
  protocols: string[];
}

export interface PcapTcpAnalytics {
  totalTcpPackets: number;
  tcpConversations: number;
  synPackets: number;
  synAckPackets: number;
  finPackets: number;
  rstPackets: number;
  retransmissionCandidates: number;
  duplicateAckCandidates: number;
  outOfOrderCandidates: number;
  zeroWindowEvents: number;
  minWindowSize: number | null;
  avgWindowSize: number | null;
  maxWindowSize: number | null;
  heuristicDisclaimer: string;
  flaggedFlows: Array<{
    conversationId: string;
    endpointA: string;
    endpointB: string;
    retransmissionCandidates: number;
    duplicateAckCandidates: number;
    outOfOrderCandidates: number;
    rstCount: number;
  }>;
}

export interface PcapDnsAnalytics {
  totalDnsPackets: number;
  queriesCount: number;
  responsesCount: number;
  matchedPairsCount: number;
  unmatchedQueriesCount: number;
  nxdomainCount: number;
  servfailCount: number;
  minRttMs: number | null;
  medianRttMs: number | null;
  avgRttMs: number | null;
  maxRttMs: number | null;
  topDomains: Array<{
    domain: string;
    queryCount: number;
    responseCount: number;
    nxdomainCount: number;
    failureCount: number;
  }>;
  queryTypes: Array<{ qtype: string; count: number }>;
  transactions: Array<{
    packetId: number;
    responsePacketId: number | null;
    transactionId: number;
    domain: string;
    queryType: string;
    responseCode: string | null;
    rttMs: number | null;
    sourceAddress: string;
    destinationAddress: string;
    timestampMs: number;
  }>;
}

export interface PcapTimelinePoint {
  timestampMs: number;
  relativeSec: number;
  label: string;
  packetsCount: number;
  bytesCount: number;
  tcpPackets: number;
  udpPackets: number;
  dnsPackets: number;
  otherPackets: number;
}

export interface PcapStatistics {
  captureId: string;
  totalPackets: number;
  filteredPackets: number;
  totalBytes: number;
  filteredBytes: number;
  averagePacketSize: number;
  minPacketSize: number | null;
  maxPacketSize: number | null;
  durationMs: number;
  packetsPerSec: number | null;
  bytesPerSec: number | null;
  truncatedPackets: number;
  malformedPackets: number;
  conversationsCount: number;
  uniqueEndpointsCount: number;
  protocols: PcapProtocolStatistics[];
  topTalkers: PcapEndpointStatistics[];
  timeline: PcapTimelinePoint[];
  tcpAnalytics: PcapTcpAnalytics;
  dnsAnalytics: PcapDnsAnalytics;
}

export interface PcapFilter {
  search?: string | null;
  expression?: string | null;
  protocol?: string | null;
  sourceIp?: string | null;
  destinationIp?: string | null;
  sourcePort?: number | null;
  destinationPort?: number | null;
  tcpFlag?: string | null;
  minSize?: number | null;
  maxSize?: number | null;
  startMs?: number | null;
  endMs?: number | null;
  direction?: 'all' | 'incoming' | 'outgoing' | 'unknown' | null;
  dnsDomain?: string | null;
  conversationId?: string | null;
  malformedOnly?: boolean | null;
}

export interface PcapFilterValidationResult {
  valid: boolean;
  error: string | null;
  matchedCount: number;
  totalCount: number;
}

export interface PcapPacketPage {
  captureId: string;
  totalPackets: number;
  filteredPackets: number;
  offset: number;
  limit: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  packets: PcapPacket[];
}

export interface SavedNetworkFilter {
  id: string;
  name: string;
  scope: 'analytics' | 'pcap';
  description: string;
  filter: PcapFilter;
  createdAtMs: number;
  updatedAtMs: number;
}

export type PcapExportScope = 'all' | 'filtered' | 'selected' | 'conversation';
export type PcapExportFormat = 'pcap' | 'pcapng' | 'csv' | 'json';

export interface PcapExportOptions {
  captureId: string;
  format: PcapExportFormat;
  scope: PcapExportScope;
  selectedPacketIds?: number[];
  conversationId?: string | null;
  filePath?: string | null;
}

export interface PcapExportResult {
  success: boolean;
  format: PcapExportFormat;
  scope: PcapExportScope;
  filePath: string | null;
  exportedCount: number;
  bytesWritten: number;
  error: string | null;
}
