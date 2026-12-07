import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import type { NetworkInterface } from './src/types/network';
import type {
  ApplicationMetadataInfo,
  ArpHeaderInfo,
  BpfValidationResult,
  EthernetHeaderInfo,
  IcmpHeaderInfo,
  Ipv4HeaderInfo,
  Ipv6HeaderInfo,
  PacketByteRange,
  PacketCaptureConfig,
  PacketCaptureError,
  PacketCaptureInterface,
  PacketCapturePermissions,
  PacketCaptureState,
  PacketCaptureStatus,
  PacketDetails,
  PacketDirection,
  PacketFilter,
  PacketMetadata,
  PacketProtocol,
  PacketRatePoint,
  PacketStatistics,
  TcpHeaderInfo,
  UdpHeaderInfo,
} from './src/types/packet';

const DLT_NULL = 0;
const DLT_EN10MB = 1;
const DLT_RAW = 12;
const DLT_RAW_ALT = 101;
const DLT_LOOP = 108;
const DLT_LINUX_SLL = 113;
const DLT_LINUX_SLL2 = 276;

interface StoredCapturedPacket {
  metadata: PacketMetadata;
  dlt: number;
  rawBytes: Buffer;
}

interface ParsedPacketResult {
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
}

interface SecondBucket {
  sec: number;
  totalPackets: number;
  incomingPackets: number;
  outgoingPackets: number;
  bytes: number;
}

const PYTHON_AF_PACKET_WORKER = `
import os, socket, struct, sys, time, signal

iface = sys.argv[1]
snaplen = max(64, min(65535, int(sys.argv[2])))
promisc = sys.argv[3] == "1"
duration_limit = int(sys.argv[4])

running = True
def stop_handler(_sig, _frame):
    global running
    running = False

signal.signal(signal.SIGTERM, stop_handler)
signal.signal(signal.SIGINT, stop_handler)

try:
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.ntohs(0x0003))
    s.bind((iface, 0))
    s.settimeout(0.15)
except PermissionError as e:
    msg = ("permission_required|" + str(e)).encode("utf-8", "replace")
    sys.stdout.buffer.write(struct.pack("<BI", 3, len(msg)) + msg)
    sys.stdout.buffer.flush()
    sys.exit(1)
except OSError as e:
    msg = ("interface_unavailable|" + str(e)).encode("utf-8", "replace")
    sys.stdout.buffer.write(struct.pack("<BI", 3, len(msg)) + msg)
    sys.stdout.buffer.flush()
    sys.exit(1)

if promisc:
    try:
        import fcntl
        # PACKET_ADD_MEMBERSHIP = 1, SOL_PACKET = 263, PACKET_MR_PROMISC = 1
        ifidx = socket.if_nametoindex(iface)
        mreq = struct.pack("IHH8s", ifidx, 1, 0, b"")
        s.setsockopt(263, 1, mreq)
    except Exception:
        pass

start_ts = time.monotonic()
last_stat_ts = start_ts

try:
    while running:
        if duration_limit > 0 and (time.monotonic() - start_ts) >= duration_limit:
            break
        try:
            data, addr = s.recvfrom(65535)
        except socket.timeout:
            data = None
            addr = None
        except OSError as e:
            msg = ("interface_disconnected|" + str(e)).encode("utf-8", "replace")
            sys.stdout.buffer.write(struct.pack("<BI", 3, len(msg)) + msg)
            sys.stdout.buffer.flush()
            break

        if data is not None and addr is not None:
            ts_us = time.time_ns() // 1000
            orig_len = len(data)
            cap = data[:snaplen]
            cap_len = len(cap)
            pkttype = addr[2] if len(addr) > 2 else 255
            hatype = addr[3] if len(addr) > 3 else 1
            direction = 1 if pkttype == 4 else (0 if pkttype in (0, 1, 2, 3) else 2)
            dlt = 12 if hatype == 65534 else 1
            header = struct.pack("<BQIIBH", 1, ts_us, orig_len, cap_len, direction, dlt)
            sys.stdout.buffer.write(header + cap)
            sys.stdout.buffer.flush()

        now_m = time.monotonic()
        if now_m - last_stat_ts >= 1.0:
            last_stat_ts = now_m
            try:
                # SOL_PACKET = 263, PACKET_STATISTICS = 6
                raw_st = s.getsockopt(263, 6, 8)
                _pkts, drops = struct.unpack("II", raw_st)
                sys.stdout.buffer.write(struct.pack("<BQ", 2, drops))
                sys.stdout.buffer.flush()
            except Exception:
                pass
finally:
    try:
        s.close()
    except Exception:
        pass
`;

export function validateBpfExpression(raw: string): BpfValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: '', error: null };
  }
  if (trimmed.length > 512) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Capture filter exceeds maximum length of 512 characters.',
    };
  }
  if (/[\x00-\x1f\x7f;`$]/.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Capture filter contains unsupported control or shell characters.',
    };
  }

  let depth = 0;
  for (const ch of trimmed) {
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth < 0) {
        return {
          valid: false,
          normalized: trimmed,
          error: "Unmatched closing parenthesis ')' in BPF filter.",
        };
      }
    }
  }
  if (depth !== 0) {
    return {
      valid: false,
      normalized: trimmed,
      error: "Unclosed opening parenthesis '(' in BPF filter.",
    };
  }

  const tokens = trimmed.replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { valid: true, normalized: '', error: null };
  }
  const first = tokens[0].toLowerCase();
  const last = tokens[tokens.length - 1].toLowerCase();
  if (first === 'and' || first === '&&' || first === 'or' || first === '||') {
    return {
      valid: false,
      normalized: trimmed,
      error: 'BPF expression cannot begin with a binary logical operator.',
    };
  }
  if (['and', '&&', 'or', '||', 'not', '!'].includes(last)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'BPF expression ends abruptly after an operator.',
    };
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i].toLowerCase();
    if (['port', 'host', 'net', 'portrange', 'vlan', 'ether', 'proto'].includes(tok)) {
      const next = tokens[i + 1];
      if (!next || ['and', 'or', '&&', '||', ')'].includes(next.toLowerCase())) {
        return {
          valid: false,
          normalized: trimmed,
          error: `Missing value after BPF keyword '${tokens[i]}'.`,
        };
      }
      if (tok === 'port') {
        const p = Number(next);
        if (!Number.isInteger(p) || p < 0 || p > 65535) {
          return {
            valid: false,
            normalized: trimmed,
            error: `Invalid port number '${next}' in BPF filter.`,
          };
        }
        i += 1;
      } else if (tok === 'net') {
        if (!/^[\da-fA-F.:]+(\/\d{1,3})?$/.test(next)) {
          return {
            valid: false,
            normalized: trimmed,
            error: `Invalid network/CIDR '${next}' in BPF filter.`,
          };
        }
        i += 1;
      } else if (tok === 'host') {
        if (!/^[a-zA-Z0-9.:-]+$/.test(next)) {
          return {
            valid: false,
            normalized: trimmed,
            error: `Invalid host value '${next}' in BPF filter.`,
          };
        }
        i += 1;
      }
    }
  }

  return { valid: true, normalized: trimmed, error: null };
}

function formatMac(buf: Buffer, offset: number): string {
  const parts: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    parts.push(buf[offset + i].toString(16).padStart(2, '0'));
  }
  return parts.join(':');
}

function formatIpv4(buf: Buffer, offset: number): string {
  return `${buf[offset]}.${buf[offset + 1]}.${buf[offset + 2]}.${buf[offset + 3]}`;
}

function formatIpv6(buf: Buffer, offset: number): string {
  const groups: string[] = [];
  for (let i = 0; i < 16; i += 2) {
    groups.push(((buf[offset + i] << 8) | buf[offset + i + 1]).toString(16));
  }
  // Standard compact notation for readability
  const raw = groups.join(':');
  return raw.replace(/(^|:)0(:0)+(:|$)/, '::');
}

function etherTypeName(et: number): string {
  switch (et) {
    case 0x0800:
      return 'IPv4';
    case 0x0806:
      return 'ARP';
    case 0x86dd:
      return 'IPv6';
    case 0x8100:
      return '802.1Q VLAN';
    case 0x88cc:
      return 'LLDP';
    default:
      return `0x${et.toString(16).toUpperCase().padStart(4, '0')}`;
  }
}

function ipProtoName(proto: number): string {
  switch (proto) {
    case 1:
      return 'ICMP';
    case 2:
      return 'IGMP';
    case 6:
      return 'TCP';
    case 17:
      return 'UDP';
    case 41:
      return 'IPv6-in-IPv4';
    case 47:
      return 'GRE';
    case 50:
      return 'ESP';
    case 51:
      return 'AH';
    case 58:
      return 'ICMPv6';
    case 89:
      return 'OSPF';
    case 132:
      return 'SCTP';
    default:
      return `IP-${proto}`;
  }
}

function icmpTypeName(isV6: boolean, t: number): string {
  if (isV6) {
    switch (t) {
      case 1:
        return 'Destination Unreachable';
      case 2:
        return 'Packet Too Big';
      case 3:
        return 'Time Exceeded';
      case 4:
        return 'Parameter Problem';
      case 128:
        return 'Echo Request';
      case 129:
        return 'Echo Reply';
      case 133:
        return 'Router Solicitation';
      case 134:
        return 'Router Advertisement';
      case 135:
        return 'Neighbor Solicitation';
      case 136:
        return 'Neighbor Advertisement';
      default:
        return 'ICMPv6 Message';
    }
  }
  switch (t) {
    case 0:
      return 'Echo Reply';
    case 3:
      return 'Destination Unreachable';
    case 5:
      return 'Redirect';
    case 8:
      return 'Echo Request';
    case 11:
      return 'Time Exceeded';
    default:
      return 'ICMP Message';
  }
}

function dnsQtypeName(qtype: number): string {
  switch (qtype) {
    case 1:
      return 'A';
    case 2:
      return 'NS';
    case 5:
      return 'CNAME';
    case 6:
      return 'SOA';
    case 12:
      return 'PTR';
    case 15:
      return 'MX';
    case 16:
      return 'TXT';
    case 28:
      return 'AAAA';
    case 33:
      return 'SRV';
    case 64:
      return 'SVCB';
    case 65:
      return 'HTTPS';
    case 255:
      return 'ANY';
    default:
      return `TYPE${qtype}`;
  }
}

function wellKnownPortHint(sport: number, dport: number, isUdp: boolean): string | null {
  if (sport === 443 || dport === 443) {
    return isUdp ? 'QUIC/HTTP3 (port 443 hint)' : 'HTTPS/TLS (port 443 hint)';
  }
  if (sport === 80 || dport === 80) return 'HTTP (port 80 hint)';
  if (sport === 53 || dport === 53) return 'DNS (port 53 hint)';
  if (sport === 22 || dport === 22) return 'SSH (port 22 hint)';
  if (sport === 123 || dport === 123) return 'NTP (port 123 hint)';
  if (sport === 5353 || dport === 5353) return 'mDNS (port 5353 hint)';
  return null;
}

function parseDnsMetadata(payload: Buffer): ApplicationMetadataInfo | null {
  if (payload.length < 12) return null;
  const txId = payload.readUInt16BE(0);
  const flags = payload.readUInt16BE(2);
  const isResponse = (flags & 0x8000) !== 0;
  const qdcount = payload.readUInt16BE(4);
  if (qdcount === 0 || qdcount > 8) return null;

  let offset = 12;
  const queryNames: string[] = [];
  const recordTypes: string[] = [];

  for (let q = 0; q < qdcount; q += 1) {
    const labels: string[] = [];
    let idx = offset;
    let nextAfter: number | null = null;
    let jumps = 0;
    let valid = false;

    while (idx < payload.length && jumps < 10) {
      const len = payload[idx];
      if (len === 0) {
        if (nextAfter === null) nextAfter = idx + 1;
        valid = true;
        break;
      }
      if ((len & 0xc0) === 0xc0) {
        if (idx + 1 >= payload.length) break;
        if (nextAfter === null) nextAfter = idx + 2;
        const ptr = ((len & 0x3f) << 8) | payload[idx + 1];
        if (ptr >= payload.length) break;
        idx = ptr;
        jumps += 1;
        continue;
      }
      if (len > 63 || idx + 1 + len > payload.length) break;
      labels.push(payload.subarray(idx + 1, idx + 1 + len).toString('utf8'));
      idx += 1 + len;
      if (labels.length > 32) break;
    }

    if (!valid || nextAfter === null || nextAfter + 4 > payload.length) break;
    const qtype = payload.readUInt16BE(nextAfter);
    offset = nextAfter + 4;
    const qname = labels.join('.');
    if (qname) {
      queryNames.push(qname);
      recordTypes.push(dnsQtypeName(qtype));
    }
  }

  if (queryNames.length === 0) return null;

  return {
    protocol: 'DNS',
    identificationBasis: 'dns_header',
    encrypted: false,
    dnsTransactionId: txId,
    dnsIsResponse: isResponse,
    dnsQueryNames: queryNames,
    dnsRecordTypes: recordTypes,
    httpMethod: null,
    httpPath: null,
    httpHost: null,
    httpStatusCode: null,
    tlsRecordType: null,
    tlsVersion: null,
    tlsHandshakeType: null,
    tlsSni: null,
    portHint: null,
  };
}

function extractTlsSni(hs: Buffer): string | null {
  if (hs.length < 39) return null;
  let idx = 38;
  const sessLen = hs[idx];
  idx += 1 + sessLen;
  if (idx + 2 > hs.length) return null;
  const csLen = hs.readUInt16BE(idx);
  idx += 2 + csLen;
  if (idx + 1 > hs.length) return null;
  const compLen = hs[idx];
  idx += 1 + compLen;
  if (idx + 2 > hs.length) return null;
  const extTotal = hs.readUInt16BE(idx);
  idx += 2;
  const extEnd = Math.min(hs.length, idx + extTotal);
  while (idx + 4 <= extEnd) {
    const extType = hs.readUInt16BE(idx);
    const extLen = hs.readUInt16BE(idx + 2);
    idx += 4;
    if (idx + extLen > extEnd) break;
    if (extType === 0 && extLen >= 5) {
      const listLen = hs.readUInt16BE(idx);
      if (2 + listLen <= extLen && hs[idx + 2] === 0) {
        const nameLen = hs.readUInt16BE(idx + 3);
        if (5 + nameLen <= extLen) {
          const sni = hs.subarray(idx + 5, idx + 5 + nameLen).toString('ascii');
          if (sni && /^[\x20-\x7e]+$/.test(sni)) return sni;
        }
      }
    }
    idx += extLen;
  }
  return null;
}

function parseTlsMetadata(payload: Buffer): ApplicationMetadataInfo | null {
  if (payload.length < 5) return null;
  const ct = payload[0];
  const major = payload[1];
  const minor = payload[2];
  if (ct < 20 || ct > 23 || major !== 0x03 || minor > 0x04) return null;
  const recLen = payload.readUInt16BE(3);
  if (recLen === 0 || recLen > 18432) return null;

  const recordType =
    ct === 20
      ? 'ChangeCipherSpec'
      : ct === 21
      ? 'Alert'
      : ct === 22
      ? 'Handshake'
      : 'Application Data (Encrypted)';
  const tlsVersion =
    minor === 0
      ? 'SSL 3.0'
      : minor === 1
      ? 'TLS 1.0'
      : minor === 2
      ? 'TLS 1.1'
      : minor === 3
      ? 'TLS 1.2 / 1.3'
      : 'TLS 1.3';

  let handshakeType: string | null = null;
  let tlsSni: string | null = null;
  if (ct === 22 && payload.length >= 9) {
    const hs = payload[5];
    handshakeType =
      hs === 1
        ? 'ClientHello'
        : hs === 2
        ? 'ServerHello'
        : hs === 11
        ? 'Certificate'
        : hs === 16
        ? 'ClientKeyExchange'
        : hs === 20
        ? 'Finished'
        : 'Handshake';
    if (hs === 1) {
      tlsSni = extractTlsSni(payload.subarray(5));
    }
  }

  return {
    protocol: 'TLS',
    identificationBasis: 'tls_record_header',
    encrypted: true,
    dnsTransactionId: null,
    dnsIsResponse: null,
    dnsQueryNames: [],
    dnsRecordTypes: [],
    httpMethod: null,
    httpPath: null,
    httpHost: null,
    httpStatusCode: null,
    tlsRecordType: recordType,
    tlsVersion,
    tlsHandshakeType: handshakeType,
    tlsSni,
    portHint: null,
  };
}

function parseHttpPlaintextMetadata(payload: Buffer): ApplicationMetadataInfo | null {
  const head = payload.subarray(0, Math.min(payload.length, 512)).toString('utf8');
  const lines = head.split(/\r?\n/);
  const firstLine = lines[0] || '';
  const methods = ['GET ', 'POST ', 'HEAD ', 'PUT ', 'DELETE ', 'OPTIONS ', 'PATCH '];

  let method: string | null = null;
  let reqPath: string | null = null;
  let statusCode: number | null = null;

  if (methods.some((m) => firstLine.startsWith(m)) && firstLine.includes(' HTTP/1.')) {
    const parts = firstLine.split(/\s+/);
    method = parts[0] || null;
    reqPath = parts[1] ? parts[1].split('?')[0] : null;
  } else if (firstLine.startsWith('HTTP/1.')) {
    const parts = firstLine.split(/\s+/);
    const code = Number(parts[1]);
    if (Number.isInteger(code)) statusCode = code;
  } else {
    return null;
  }

  let host: string | null = null;
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) break;
    const colon = line.indexOf(':');
    if (colon > 0 && line.slice(0, colon).trim().toLowerCase() === 'host') {
      host = line.slice(colon + 1).trim();
      break;
    }
  }

  return {
    protocol: 'HTTP',
    identificationBasis: 'http_plaintext_header',
    encrypted: false,
    dnsTransactionId: null,
    dnsIsResponse: null,
    dnsQueryNames: [],
    dnsRecordTypes: [],
    httpMethod: method,
    httpPath: reqPath,
    httpHost: host,
    httpStatusCode: statusCode,
    tlsRecordType: null,
    tlsVersion: null,
    tlsHandshakeType: null,
    tlsSni: null,
    portHint: null,
  };
}

export function parsePacketBuffer(
  id: number,
  timestampUs: number,
  interfaceName: string,
  dlt: number,
  direction: PacketDirection,
  originalLength: number,
  data: Buffer
): ParsedPacketResult {
  const timestampMs = Math.floor(timestampUs / 1000);
  const capturedLength = data.length;
  const linkLayer =
    dlt === DLT_EN10MB
      ? 'Ethernet'
      : dlt === DLT_LINUX_SLL
      ? 'Linux SLL'
      : dlt === DLT_LINUX_SLL2
      ? 'Linux SLL2'
      : dlt === DLT_NULL || dlt === DLT_LOOP
      ? 'Loopback'
      : dlt === DLT_RAW || dlt === DLT_RAW_ALT
      ? 'Raw IP'
      : 'Unknown Link';

  const metadata: PacketMetadata = {
    id,
    timestampMs,
    timestampUs,
    interfaceName,
    linkLayer,
    networkLayer: null,
    transportLayer: null,
    protocol: 'OTHER',
    protocolLabel: 'OTHER',
    protocolHint: null,
    identificationBasis: 'link_layer',
    addressFamily: null,
    sourceAddress: 'Unknown',
    destinationAddress: 'Unknown',
    sourcePort: null,
    destinationPort: null,
    length: originalLength,
    capturedLength,
    direction,
    info: `Frame ${originalLength} bytes`,
    truncated: capturedLength < originalLength,
    malformed: false,
  };

  const result: ParsedPacketResult = {
    metadata,
    ethernet: null,
    arp: null,
    ipv4: null,
    ipv6: null,
    tcp: null,
    udp: null,
    icmp: null,
    application: null,
    byteRanges: [],
  };

  if (data.length === 0) {
    metadata.malformed = true;
    metadata.info = 'Empty packet payload';
    return result;
  }

  let etherType: number | null = null;
  let l3Offset = 0;

  if (dlt === DLT_EN10MB) {
    if (data.length < 14) {
      metadata.malformed = true;
      metadata.info = 'Truncated Ethernet frame';
      return result;
    }
    const dstMac = formatMac(data, 0);
    const srcMac = formatMac(data, 6);
    etherType = data.readUInt16BE(12);
    l3Offset = 14;
    let vlanId: number | null = null;
    let hops = 0;
    while ((etherType === 0x8100 || etherType === 0x88a8) && hops < 2) {
      if (data.length < l3Offset + 4) {
        metadata.malformed = true;
        break;
      }
      vlanId = data.readUInt16BE(l3Offset) & 0x0fff;
      etherType = data.readUInt16BE(l3Offset + 2);
      l3Offset += 4;
      hops += 1;
    }
    metadata.protocol = 'ETHERNET';
    metadata.protocolLabel = 'ETHERNET';
    metadata.sourceAddress = srcMac;
    metadata.destinationAddress = dstMac;
    result.ethernet = {
      sourceMac: srcMac,
      destinationMac: dstMac,
      etherType,
      etherTypeName: etherTypeName(etherType),
      vlanId,
      headerOffset: 0,
      headerLength: l3Offset,
    };
    result.byteRanges.push({ label: 'Ethernet II', start: 0, end: l3Offset, color: '#06b6d4' });
  } else if (dlt === DLT_RAW || dlt === DLT_RAW_ALT) {
    const ver = data[0] >> 4;
    etherType = ver === 4 ? 0x0800 : ver === 6 ? 0x86dd : null;
    l3Offset = 0;
  } else if (dlt === DLT_NULL || dlt === DLT_LOOP) {
    if (data.length < 4) {
      metadata.malformed = true;
      return result;
    }
    const le = data.readUInt32LE(0);
    const fam = le <= 64 ? le : data.readUInt32BE(0);
    etherType = fam === 2 ? 0x0800 : fam === 10 || fam === 24 || fam === 28 || fam === 30 ? 0x86dd : null;
    l3Offset = 4;
  } else if (dlt === DLT_LINUX_SLL) {
    if (data.length < 16) {
      metadata.malformed = true;
      return result;
    }
    etherType = data.readUInt16BE(14);
    l3Offset = 16;
  } else if (dlt === DLT_LINUX_SLL2) {
    if (data.length < 20) {
      metadata.malformed = true;
      return result;
    }
    etherType = data.readUInt16BE(0);
    l3Offset = 20;
  }

  if (etherType === null || l3Offset >= data.length) {
    return result;
  }

  if (etherType === 0x0806) {
    if (data.length < l3Offset + 28) {
      metadata.malformed = true;
      metadata.protocol = 'ARP';
      metadata.protocolLabel = 'ARP';
      metadata.info = 'Truncated ARP packet';
      return result;
    }
    const hwType = data.readUInt16BE(l3Offset);
    const protoType = data.readUInt16BE(l3Offset + 2);
    const opcode = data.readUInt16BE(l3Offset + 6);
    const sMac = formatMac(data, l3Offset + 8);
    const sIp = formatIpv4(data, l3Offset + 14);
    const tMac = formatMac(data, l3Offset + 18);
    const tIp = formatIpv4(data, l3Offset + 24);
    const opName = opcode === 1 ? 'Request' : opcode === 2 ? 'Reply' : `Opcode ${opcode}`;
    metadata.networkLayer = 'ARP';
    metadata.protocol = 'ARP';
    metadata.protocolLabel = 'ARP';
    metadata.identificationBasis = 'header_parsed';
    metadata.sourceAddress = sIp;
    metadata.destinationAddress = tIp;
    metadata.info =
      opcode === 1 ? `Who has ${tIp}? Tell ${sIp}` : opcode === 2 ? `${sIp} is at ${sMac}` : `ARP ${opName}`;
    result.arp = {
      hardwareType: hwType,
      protocolType: protoType,
      opcode,
      operation: opName,
      senderMac: sMac,
      senderIp: sIp,
      targetMac: tMac,
      targetIp: tIp,
      headerOffset: l3Offset,
      headerLength: 28,
    };
    result.byteRanges.push({ label: 'ARP', start: l3Offset, end: l3Offset + 28, color: '#f59e0b' });
    return result;
  }

  let l4Proto: number | null = null;
  let l4Offset = 0;
  let totalEnd = data.length;
  let isV6 = false;

  if (etherType === 0x0800) {
    metadata.networkLayer = 'IPv4';
    metadata.addressFamily = 'IPv4';
    if (data.length < l3Offset + 20) {
      metadata.malformed = true;
      metadata.protocol = 'IPV4';
      metadata.protocolLabel = 'IPv4';
      metadata.info = 'Truncated IPv4 header';
      return result;
    }
    const ver = data[l3Offset] >> 4;
    const ihl = (data[l3Offset] & 0x0f) * 4;
    if (ver !== 4 || ihl < 20 || data.length < l3Offset + ihl) {
      metadata.malformed = true;
      metadata.protocol = 'IPV4';
      metadata.protocolLabel = 'IPv4';
      metadata.info = 'Malformed IPv4 header';
      return result;
    }
    const totalLen = data.readUInt16BE(l3Offset + 2);
    const ident = data.readUInt16BE(l3Offset + 4);
    const flagsFrag = data.readUInt16BE(l3Offset + 6);
    const fragOffset = (flagsFrag & 0x1fff) * 8;
    const ttl = data[l3Offset + 8];
    const proto = data[l3Offset + 9];
    const srcIp = formatIpv4(data, l3Offset + 12);
    const dstIp = formatIpv4(data, l3Offset + 16);

    metadata.sourceAddress = srcIp;
    metadata.destinationAddress = dstIp;
    metadata.protocol = 'IPV4';
    metadata.protocolLabel = ipProtoName(proto);
    metadata.identificationBasis = 'header_parsed';

    result.ipv4 = {
      sourceIp: srcIp,
      destinationIp: dstIp,
      headerLength: ihl,
      ttl,
      protocol: proto,
      protocolName: ipProtoName(proto),
      totalLength: totalLen,
      identification: ident,
      dontFragment: (flagsFrag & 0x4000) !== 0,
      moreFragments: (flagsFrag & 0x2000) !== 0,
      fragmentOffset: fragOffset,
      headerOffset: l3Offset,
    };
    result.byteRanges.push({ label: 'IPv4', start: l3Offset, end: l3Offset + ihl, color: '#3b82f6' });

    totalEnd = totalLen >= ihl ? Math.min(data.length, l3Offset + totalLen) : data.length;
    if (fragOffset > 0) {
      metadata.info = `IPv4 fragment offset=${fragOffset} proto=${ipProtoName(proto)}`;
      return result;
    }
    l4Proto = proto;
    l4Offset = l3Offset + ihl;
  } else if (etherType === 0x86dd) {
    isV6 = true;
    metadata.networkLayer = 'IPv6';
    metadata.addressFamily = 'IPv6';
    if (data.length < l3Offset + 40) {
      metadata.malformed = true;
      metadata.protocol = 'IPV6';
      metadata.protocolLabel = 'IPv6';
      metadata.info = 'Truncated IPv6 header';
      return result;
    }
    const tc = ((data[l3Offset] & 0x0f) << 4) | (data[l3Offset + 1] >> 4);
    const flowLabel =
      ((data[l3Offset + 1] & 0x0f) << 16) | (data[l3Offset + 2] << 8) | data[l3Offset + 3];
    const payloadLen = data.readUInt16BE(l3Offset + 4);
    let nextHdr = data[l3Offset + 6];
    const hopLimit = data[l3Offset + 7];
    const srcIp = formatIpv6(data, l3Offset + 8);
    const dstIp = formatIpv6(data, l3Offset + 24);
    let cursor = l3Offset + 40;
    totalEnd = Math.min(data.length, l3Offset + 40 + payloadLen);
    const extHeaders: string[] = [];
    let hops = 0;
    while ([0, 43, 44, 60].includes(nextHdr) && hops < 8) {
      if (nextHdr === 44) {
        if (cursor + 8 > totalEnd) {
          metadata.malformed = true;
          break;
        }
        extHeaders.push('Fragment');
        nextHdr = data[cursor];
        cursor += 8;
      } else {
        if (cursor + 2 > totalEnd) {
          metadata.malformed = true;
          break;
        }
        const extLen = (data[cursor + 1] + 1) * 8;
        if (cursor + extLen > totalEnd) {
          metadata.malformed = true;
          break;
        }
        extHeaders.push(nextHdr === 0 ? 'Hop-by-Hop' : nextHdr === 43 ? 'Routing' : 'Destination Options');
        nextHdr = data[cursor];
        cursor += extLen;
      }
      hops += 1;
    }

    metadata.sourceAddress = srcIp;
    metadata.destinationAddress = dstIp;
    metadata.protocol = 'IPV6';
    metadata.protocolLabel = ipProtoName(nextHdr);
    metadata.identificationBasis = 'header_parsed';

    result.ipv6 = {
      sourceIp: srcIp,
      destinationIp: dstIp,
      hopLimit,
      trafficClass: tc,
      flowLabel,
      nextHeader: nextHdr,
      nextHeaderName: ipProtoName(nextHdr),
      payloadLength: payloadLen,
      extensionHeaders: extHeaders,
      headerOffset: l3Offset,
      headerLength: cursor - l3Offset,
    };
    result.byteRanges.push({ label: 'IPv6', start: l3Offset, end: cursor, color: '#6366f1' });
    l4Proto = nextHdr;
    l4Offset = cursor;
  }

  if (l4Proto === null) return result;

  if (l4Proto === 6) {
    metadata.transportLayer = 'TCP';
    metadata.protocol = 'TCP';
    metadata.protocolLabel = 'TCP';
    if (l4Offset + 20 > data.length) {
      metadata.malformed = true;
      metadata.info = 'Truncated TCP header';
      return result;
    }
    const sport = data.readUInt16BE(l4Offset);
    const dport = data.readUInt16BE(l4Offset + 2);
    const seq = data.readUInt32BE(l4Offset + 4);
    const ack = data.readUInt32BE(l4Offset + 8);
    const hdrLen = (data[l4Offset + 12] >> 4) * 4;
    if (hdrLen < 20 || l4Offset + hdrLen > data.length) {
      metadata.malformed = true;
      metadata.sourcePort = sport;
      metadata.destinationPort = dport;
      metadata.info = `${sport} -> ${dport} [Malformed TCP hdr=${hdrLen}]`;
      return result;
    }
    const flags = data[l4Offset + 13];
    const fin = (flags & 0x01) !== 0;
    const syn = (flags & 0x02) !== 0;
    const rst = (flags & 0x04) !== 0;
    const psh = (flags & 0x08) !== 0;
    const ackF = (flags & 0x10) !== 0;
    const urg = (flags & 0x20) !== 0;
    const win = data.readUInt16BE(l4Offset + 14);
    const payloadStart = l4Offset + hdrLen;
    const payloadEnd = Math.min(data.length, Math.max(payloadStart, totalEnd));
    const payload = data.subarray(payloadStart, payloadEnd);

    metadata.sourcePort = sport;
    metadata.destinationPort = dport;
    result.tcp = {
      sourcePort: sport,
      destinationPort: dport,
      sequenceNumber: seq,
      acknowledgmentNumber: ack,
      headerLength: hdrLen,
      windowSize: win,
      flagsSyn: syn,
      flagsAck: ackF,
      flagsFin: fin,
      flagsRst: rst,
      flagsPsh: psh,
      flagsUrg: urg,
      payloadLength: payload.length,
      headerOffset: l4Offset,
    };
    result.byteRanges.push({ label: 'TCP', start: l4Offset, end: payloadStart, color: '#10b981' });
    if (payload.length > 0) {
      result.byteRanges.push({ label: 'Payload', start: payloadStart, end: payloadEnd, color: '#64748b' });
      const tls = parseTlsMetadata(payload);
      if (tls) {
        metadata.protocol = 'TLS';
        metadata.protocolLabel = 'TLS';
        metadata.identificationBasis = tls.identificationBasis;
        metadata.info = `${sport} -> ${dport} ${tls.tlsVersion || 'TLS'} ${
          tls.tlsHandshakeType || tls.tlsRecordType || 'Record'
        } (${payload.length} B)${tls.tlsSni ? ` SNI=${tls.tlsSni}` : ''}`;
        result.application = tls;
        return result;
      }
      const http = parseHttpPlaintextMetadata(payload);
      if (http) {
        metadata.protocol = 'HTTP';
        metadata.protocolLabel = 'HTTP';
        metadata.identificationBasis = http.identificationBasis;
        metadata.info =
          http.httpMethod && http.httpPath
            ? `HTTP ${http.httpMethod} ${http.httpPath} (${sport} -> ${dport})`
            : `HTTP Response ${http.httpStatusCode || ''} (${sport} -> ${dport})`;
        result.application = http;
        return result;
      }
    }

    metadata.protocolHint = wellKnownPortHint(sport, dport, false);
    const activeFlags = [
      syn ? 'SYN' : '',
      ackF ? 'ACK' : '',
      psh ? 'PSH' : '',
      fin ? 'FIN' : '',
      rst ? 'RST' : '',
      urg ? 'URG' : '',
    ].filter(Boolean);
    metadata.info = `${sport} -> ${dport} [${activeFlags.join(',') || 'NONE'}] Seq=${seq} Len=${payload.length}`;
  } else if (l4Proto === 17) {
    metadata.transportLayer = 'UDP';
    metadata.protocol = 'UDP';
    metadata.protocolLabel = 'UDP';
    if (l4Offset + 8 > data.length) {
      metadata.malformed = true;
      metadata.info = 'Truncated UDP header';
      return result;
    }
    const sport = data.readUInt16BE(l4Offset);
    const dport = data.readUInt16BE(l4Offset + 2);
    const udpLen = data.readUInt16BE(l4Offset + 4);
    const checksum = data.readUInt16BE(l4Offset + 6);
    const payloadStart = l4Offset + 8;
    const payloadEnd = Math.min(data.length, udpLen >= 8 ? Math.min(totalEnd, l4Offset + udpLen) : totalEnd);
    const payload = payloadEnd >= payloadStart ? data.subarray(payloadStart, payloadEnd) : Buffer.alloc(0);

    metadata.sourcePort = sport;
    metadata.destinationPort = dport;
    result.udp = {
      sourcePort: sport,
      destinationPort: dport,
      length: udpLen,
      checksum,
      payloadLength: payload.length,
      headerOffset: l4Offset,
    };
    result.byteRanges.push({ label: 'UDP', start: l4Offset, end: payloadStart, color: '#0ea5e9' });
    if (payload.length > 0) {
      result.byteRanges.push({ label: 'Payload', start: payloadStart, end: payloadEnd, color: '#64748b' });
    }

    if ((sport === 53 || dport === 53 || sport === 5353 || dport === 5353) && payload.length >= 12) {
      const dns = parseDnsMetadata(payload);
      if (dns) {
        metadata.protocol = 'DNS';
        metadata.protocolLabel = sport === 5353 || dport === 5353 ? 'mDNS' : 'DNS';
        metadata.identificationBasis = dns.identificationBasis;
        metadata.info = `${metadata.protocolLabel} ${dns.dnsIsResponse ? 'Response' : 'Query'} ${
          dns.dnsRecordTypes[0] || ''
        } ${dns.dnsQueryNames[0] || ''}`.trim();
        result.application = dns;
        return result;
      }
    }

    metadata.protocolHint = wellKnownPortHint(sport, dport, true);
    metadata.info = `${sport} -> ${dport} Len=${payload.length}`;
  } else if (l4Proto === 1 || l4Proto === 58) {
    const v6Icmp = l4Proto === 58 || isV6;
    metadata.transportLayer = v6Icmp ? 'ICMPv6' : 'ICMP';
    metadata.protocol = v6Icmp ? 'ICMPV6' : 'ICMP';
    metadata.protocolLabel = v6Icmp ? 'ICMPv6' : 'ICMP';
    if (l4Offset + 4 > data.length) {
      metadata.malformed = true;
      metadata.info = 'Truncated ICMP header';
      return result;
    }
    const icmpType = data[l4Offset];
    const code = data[l4Offset + 1];
    const checksum = data.readUInt16BE(l4Offset + 2);
    const hdrLen = l4Offset + 8 <= Math.min(data.length, totalEnd) ? 8 : 4;
    const hasEcho = hdrLen === 8 && ((!v6Icmp && (icmpType === 0 || icmpType === 8)) || (v6Icmp && (icmpType === 128 || icmpType === 129)));
    const identifier = hasEcho ? data.readUInt16BE(l4Offset + 4) : null;
    const sequence = hasEcho ? data.readUInt16BE(l4Offset + 6) : null;
    const typeName = icmpTypeName(v6Icmp, icmpType);
    metadata.info =
      identifier !== null && sequence !== null
        ? `${typeName} id=${identifier} seq=${sequence}`
        : `${typeName} (type=${icmpType}, code=${code})`;
    result.icmp = {
      isV6: v6Icmp,
      icmpType,
      code,
      typeName,
      checksum,
      identifier,
      sequence,
      headerOffset: l4Offset,
      headerLength: hdrLen,
    };
    result.byteRanges.push({
      label: v6Icmp ? 'ICMPv6' : 'ICMP',
      start: l4Offset,
      end: l4Offset + hdrLen,
      color: '#ec4899',
    });
  } else {
    metadata.transportLayer = ipProtoName(l4Proto);
    metadata.protocol = 'OTHER';
    metadata.protocolLabel = ipProtoName(l4Proto);
    metadata.info = `${isV6 ? 'IPv6' : 'IPv4'} protocol ${ipProtoName(l4Proto)} (${originalLength} bytes)`;
  }

  return result;
}

export function matchesDisplayFilter(pkt: PacketMetadata, filter: PacketFilter): boolean {
  if (filter.protocol && filter.protocol.trim() && filter.protocol.toUpperCase() !== 'ALL') {
    const pf = filter.protocol.trim().toUpperCase();
    const labelUp = pkt.protocolLabel.toUpperCase();
    const hintUp = (pkt.protocolHint || '').toUpperCase();
    let ok = false;
    if (pf === 'TCP') ok = pkt.transportLayer === 'TCP' || pkt.protocol === 'TCP';
    else if (pf === 'UDP') ok = pkt.transportLayer === 'UDP' || pkt.protocol === 'UDP';
    else if (pf === 'ICMP') ok = pkt.protocol === 'ICMP';
    else if (pf === 'ICMPV6') ok = pkt.protocol === 'ICMPV6';
    else if (pf === 'ARP') ok = pkt.protocol === 'ARP';
    else if (pf === 'DNS') ok = pkt.protocol === 'DNS' || labelUp === 'MDNS';
    else if (pf === 'HTTP') ok = pkt.protocol === 'HTTP';
    else if (pf === 'HTTPS') ok = pkt.protocol === 'TLS' || hintUp.includes('HTTPS');
    else if (pf === 'TLS') ok = pkt.protocol === 'TLS';
    else if (pf === 'OTHER') {
      ok = ['OTHER', 'ETHERNET', 'IPV4', 'IPV6'].includes(pkt.protocol);
    } else {
      ok = pkt.protocol === pf || labelUp === pf;
    }
    if (!ok) return false;
  }

  if (filter.direction && filter.direction.trim() && filter.direction.toLowerCase() !== 'all') {
    if (pkt.direction !== filter.direction.toLowerCase()) return false;
  }

  if (filter.addressFamily && filter.addressFamily.trim() && filter.addressFamily.toUpperCase() !== 'ALL') {
    if ((pkt.addressFamily || '').toUpperCase() !== filter.addressFamily.toUpperCase()) return false;
  }

  if (filter.sourceIp && filter.sourceIp.trim()) {
    if (!pkt.sourceAddress.toLowerCase().includes(filter.sourceIp.trim().toLowerCase())) return false;
  }

  if (filter.destinationIp && filter.destinationIp.trim()) {
    if (!pkt.destinationAddress.toLowerCase().includes(filter.destinationIp.trim().toLowerCase())) return false;
  }

  if (filter.sourcePort != null && pkt.sourcePort !== filter.sourcePort) return false;
  if (filter.destinationPort != null && pkt.destinationPort !== filter.destinationPort) return false;

  if (filter.search && filter.search.trim()) {
    const q = filter.search.trim().toLowerCase();
    const hit =
      pkt.sourceAddress.toLowerCase().includes(q) ||
      pkt.destinationAddress.toLowerCase().includes(q) ||
      pkt.protocolLabel.toLowerCase().includes(q) ||
      pkt.info.toLowerCase().includes(q) ||
      String(pkt.sourcePort ?? '').includes(q) ||
      String(pkt.destinationPort ?? '').includes(q);
    if (!hit) return false;
  }

  return true;
}

export function encodePcapBuffer(packets: StoredCapturedPacket[], snaplen: number): Buffer {
  const firstDlt = packets.length > 0 ? packets[0].dlt : DLT_EN10MB;
  const chunks: Buffer[] = [];
  const gh = Buffer.alloc(24);
  gh.writeUInt32LE(0xa1b2c3d4, 0);
  gh.writeUInt16LE(2, 4);
  gh.writeUInt16LE(4, 6);
  gh.writeInt32LE(0, 8);
  gh.writeUInt32LE(0, 12);
  gh.writeUInt32LE(Math.max(64, snaplen), 16);
  gh.writeUInt32LE(firstDlt, 20);
  chunks.push(gh);

  for (const pkt of packets) {
    const tsSec = Math.floor(pkt.metadata.timestampUs / 1_000_000) >>> 0;
    const tsUsec = Math.floor(pkt.metadata.timestampUs % 1_000_000) >>> 0;
    const inclLen = pkt.rawBytes.length >>> 0;
    const origLen = Math.max(inclLen, pkt.metadata.length) >>> 0;
    const rh = Buffer.alloc(16);
    rh.writeUInt32LE(tsSec, 0);
    rh.writeUInt32LE(tsUsec, 4);
    rh.writeUInt32LE(inclLen, 8);
    rh.writeUInt32LE(origLen, 12);
    chunks.push(rh, pkt.rawBytes);
  }
  return Buffer.concat(chunks);
}

function encodePcapngOptions(opts: Array<[number, Buffer]>): Buffer {
  const parts: Buffer[] = [];
  for (const [code, val] of opts) {
    const pad = (4 - (val.length % 4)) % 4;
    const hdr = Buffer.alloc(4);
    hdr.writeUInt16LE(code, 0);
    hdr.writeUInt16LE(val.length, 2);
    parts.push(hdr, val);
    if (pad > 0) parts.push(Buffer.alloc(pad));
  }
  parts.push(Buffer.alloc(4)); // opt_endofopt
  return Buffer.concat(parts);
}

export function encodePcapngBuffer(
  packets: StoredCapturedPacket[],
  snaplen: number,
  interfaceName: string
): Buffer {
  const firstDlt = packets.length > 0 ? packets[0].dlt : DLT_EN10MB;
  const chunks: Buffer[] = [];

  // SHB
  const shbOpts = encodePcapngOptions([[4, Buffer.from('SysMon Pro 1.3.0', 'utf8')]]);
  const shbLen = 28 + shbOpts.length;
  const shbHead = Buffer.alloc(24);
  shbHead.writeUInt32LE(0x0a0d0d0a, 0);
  shbHead.writeUInt32LE(shbLen, 4);
  shbHead.writeUInt32LE(0x1a2b3c4d, 8);
  shbHead.writeUInt16LE(1, 12);
  shbHead.writeUInt16LE(0, 14);
  shbHead.writeBigInt64LE(-1n, 16);
  const shbTail = Buffer.alloc(4);
  shbTail.writeUInt32LE(shbLen, 0);
  chunks.push(shbHead, shbOpts, shbTail);

  // IDB
  const idbOpts = encodePcapngOptions([
    [2, Buffer.from(interfaceName || 'unknown', 'utf8')],
    [9, Buffer.from([6])],
  ]);
  const idbLen = 20 + idbOpts.length;
  const idbHead = Buffer.alloc(16);
  idbHead.writeUInt32LE(0x00000001, 0);
  idbHead.writeUInt32LE(idbLen, 4);
  idbHead.writeUInt16LE(firstDlt, 8);
  idbHead.writeUInt16LE(0, 10);
  idbHead.writeUInt32LE(Math.max(64, snaplen), 12);
  const idbTail = Buffer.alloc(4);
  idbTail.writeUInt32LE(idbLen, 0);
  chunks.push(idbHead, idbOpts, idbTail);

  for (const pkt of packets) {
    const capLen = pkt.rawBytes.length;
    const origLen = Math.max(capLen, pkt.metadata.length);
    const padLen = (4 - (capLen % 4)) % 4;
    const tsUs = BigInt(pkt.metadata.timestampUs);
    const tsHigh = Number((tsUs >> 32n) & 0xffffffffn) >>> 0;
    const tsLow = Number(tsUs & 0xffffffffn) >>> 0;
    const epbLen = 32 + capLen + padLen;

    const epbHead = Buffer.alloc(28);
    epbHead.writeUInt32LE(0x00000006, 0);
    epbHead.writeUInt32LE(epbLen, 4);
    epbHead.writeUInt32LE(0, 8);
    epbHead.writeUInt32LE(tsHigh, 12);
    epbHead.writeUInt32LE(tsLow, 16);
    epbHead.writeUInt32LE(capLen, 20);
    epbHead.writeUInt32LE(origLen, 24);
    const epbTail = Buffer.alloc(padLen + 4);
    epbTail.writeUInt32LE(epbLen, padLen);
    chunks.push(epbHead, pkt.rawBytes, epbTail);
  }

  return Buffer.concat(chunks);
}

export class HostPacketMonitor {
  private config: PacketCaptureConfig = {
    interfaceName: '',
    maxPackets: 5000,
    snaplen: 2048,
    bufferSizeKb: 4096,
    promiscuous: false,
    bpfFilter: null,
    durationLimitSecs: null,
    maxMemoryMb: 32,
  };
  private displayFilter: PacketFilter = {};
  private state: PacketCaptureState = 'stopped';
  private displayPaused = false;
  private startedAtMs: number | null = null;
  private activeBpfFilter: string | null = null;
  private pendingBpfRestartRequired = false;
  private nextPacketId = 1;
  private packets: StoredCapturedPacket[] = [];
  private memoryUsedBytes = 0;
  private backendDropped: number | null = null;
  private appDropped = 0;
  private lastError: PacketCaptureError | null = null;
  private warning: string | null = null;
  private child: ChildProcessWithoutNullStreams | null = null;
  private streamBuffer = Buffer.alloc(0);
  private dnsFrameTap: ((dlt: number, tsUs: number, payload: Buffer) => void) | null = null;

  // Monotonic statistics independent of buffer eviction
  private totalPackets = 0;
  private incomingPackets = 0;
  private outgoingPackets = 0;
  private unknownDirectionPackets = 0;
  private totalBytes = 0;
  private tcpPackets = 0;
  private udpPackets = 0;
  private icmpPackets = 0;
  private otherPackets = 0;
  private protocolBreakdown: Record<string, number> = {};
  private buckets: SecondBucket[] = [];

  public setDnsTap(cb: ((dlt: number, tsUs: number, payload: Buffer) => void) | null) {
    this.dnsFrameTap = cb;
  }

  private readLinuxCapEff(): bigint {
    try {
      const txt = fs.readFileSync('/proc/self/status', 'utf8');
      for (const line of txt.split('\n')) {
        if (line.startsWith('CapEff:')) {
          return BigInt('0x' + line.slice(7).trim());
        }
      }
    } catch {
      // ignore
    }
    return 0n;
  }

  public getPermissions(): PacketCapturePermissions {
    const plat = os.platform();
    if (plat === 'linux') {
      const uid = typeof process.getuid === 'function' ? process.getuid() : 1000;
      const isElevated = uid === 0;
      const capEff = this.readLinuxCapEff();
      const hasCapNetRaw = isElevated || (capEff & (1n << 13n)) !== 0n;
      const hasCapNetAdmin = isElevated || (capEff & (1n << 12n)) !== 0n;
      const dumpcapAvailable =
        fs.existsSync('/usr/bin/dumpcap') ||
        fs.existsSync('/usr/sbin/dumpcap') ||
        fs.existsSync('/usr/local/bin/dumpcap');
      const setupInstructions = [
        'Web Host mode captures via Linux AF_PACKET raw sockets when CAP_NET_RAW is granted, and native Tauri builds also load libpcap.so dynamically.',
        'For restricted non-root desktop capture on Linux: sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-pro',
        'Install libpcap (Ubuntu: sudo apt install libpcap0.8 | Arch: sudo pacman -S libpcap) for kernel BPF capture filters.',
      ];

      if (hasCapNetRaw) {
        return {
          available: true,
          status: 'stopped',
          backend: 'Linux AF_PACKET (Host Worker)',
          libraryLoaded: false,
          isElevated,
          hasCaptureCapability: true,
          bpfFilterSupported: false,
          pcapngExportSupported: true,
          npcapInstalled: null,
          dumpcapAvailable,
          explanation: hasCapNetAdmin
            ? 'Linux AF_PACKET raw socket capture available with CAP_NET_RAW + CAP_NET_ADMIN. Kernel BPF capture filters require libpcap in the native desktop build; live display filters are active.'
            : 'Linux AF_PACKET raw socket capture available with CAP_NET_RAW.',
          setupInstructions,
          guidanceUrl: null,
        };
      }
      return {
        available: false,
        status: 'permission_required',
        backend: 'Linux AF_PACKET (permission required)',
        libraryLoaded: false,
        isElevated,
        hasCaptureCapability: false,
        bpfFilterSupported: false,
        pcapngExportSupported: true,
        npcapInstalled: null,
        dumpcapAvailable,
        explanation:
          'CAP_NET_RAW permission is required to capture packets on Linux interfaces. SysMon Pro does not elevate permissions automatically.',
        setupInstructions,
        guidanceUrl: null,
      };
    }

    return {
      available: false,
      status: 'unavailable',
      backend: 'Native Tauri Desktop Required',
      libraryLoaded: false,
      isElevated: false,
      hasCaptureCapability: false,
      bpfFilterSupported: false,
      pcapngExportSupported: true,
      npcapInstalled: plat === 'win32' ? fs.existsSync('C:\\Windows\\System32\\Npcap\\wpcap.dll') : null,
      dumpcapAvailable: null,
      explanation:
        'Express Web Host packet capture runs on Linux with CAP_NET_RAW. On Windows, launch the native SysMon Pro Tauri desktop app with Npcap installed.',
      setupInstructions: [
        'Download Npcap from https://npcap.com/ and run the native SysMon Pro desktop build.',
      ],
      guidanceUrl: plat === 'win32' ? 'https://npcap.com/' : null,
    };
  }

  public listInterfaces(hostIfaces: NetworkInterface[]): PacketCaptureInterface[] {
    const perms = this.getPermissions();
    return hostIfaces.map((iface) => {
      const supported = perms.available && iface.isUp;
      const unavailableReason = !perms.available
        ? perms.explanation
        : !iface.isUp
        ? `Interface '${iface.name}' is currently DOWN.`
        : null;
      return {
        name: iface.name,
        displayName: iface.displayName,
        description:
          iface.displayName !== iface.name ? `${iface.displayName} (${iface.type})` : iface.type,
        type: iface.type,
        ip4: iface.ip4,
        ip6: iface.ip6,
        mac: iface.mac,
        isUp: iface.isUp,
        captureSupported: supported,
        unavailableReason,
        linkType: null,
      };
    });
  }

  public startCapture(
    config: PacketCaptureConfig,
    hostIfaces: NetworkInterface[]
  ): { ok: true; status: PacketCaptureStatus } | { ok: false; error: string } {
    if (this.state === 'running' || this.state === 'paused_display') {
      return {
        ok: false,
        error: 'A packet capture session is already active. Stop it before starting a new one.',
      };
    }
    const ifaceName = String(config.interfaceName || '').trim();
    if (!ifaceName) {
      return { ok: false, error: 'Select a network interface before starting capture.' };
    }
    const target = hostIfaces.find((i) => i.name === ifaceName);
    if (!target) {
      this.state = 'interface_unavailable';
      return { ok: false, error: `Selected interface '${ifaceName}' was not found.` };
    }
    if (!target.isUp) {
      this.state = 'interface_unavailable';
      return {
        ok: false,
        error: `Interface '${ifaceName}' is DOWN. SysMon Pro will not switch interfaces silently.`,
      };
    }

    const bpf = config.bpfFilter ? config.bpfFilter.trim() : '';
    if (bpf) {
      const check = validateBpfExpression(bpf);
      if (!check.valid) {
        return { ok: false, error: check.error || 'Invalid BPF capture filter.' };
      }
      return {
        ok: false,
        error:
          'Kernel BPF capture filters require libpcap in the native Tauri desktop build. Clear the capture filter to run AF_PACKET with live display filters.',
      };
    }

    const perms = this.getPermissions();
    if (!perms.available) {
      this.state = perms.status;
      this.lastError = {
        code: 'capture_unavailable',
        message: perms.explanation,
        remediation: perms.setupInstructions[0] || null,
        timestampMs: Date.now(),
      };
      return { ok: false, error: perms.explanation };
    }

    this.config = {
      interfaceName: ifaceName,
      maxPackets: Math.max(100, Math.min(50000, Number(config.maxPackets || 5000))),
      snaplen: Math.max(64, Math.min(65535, Number(config.snaplen || 2048))),
      bufferSizeKb: Math.max(512, Math.min(65536, Number(config.bufferSizeKb || 4096))),
      promiscuous: Boolean(config.promiscuous),
      bpfFilter: null,
      durationLimitSecs:
        config.durationLimitSecs && config.durationLimitSecs > 0
          ? Number(config.durationLimitSecs)
          : null,
      maxMemoryMb: Math.max(4, Math.min(256, Number(config.maxMemoryMb || 32))),
    };
    this.displayPaused = false;
    this.pendingBpfRestartRequired = false;
    this.startedAtMs = Date.now();
    this.activeBpfFilter = null;
    this.lastError = null;
    this.warning = this.config.promiscuous
      ? 'Promiscuous mode enabled on AF_PACKET socket; virtual/switched links may still deliver only host-scoped frames.'
      : perms.explanation;
    this.state = 'running';
    this.streamBuffer = Buffer.alloc(0);

    const child = spawn(
      'python3',
      [
        '-u',
        '-c',
        PYTHON_AF_PACKET_WORKER,
        this.config.interfaceName,
        String(this.config.snaplen),
        this.config.promiscuous ? '1' : '0',
        String(this.config.durationLimitSecs || 0),
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    this.child = child;

    child.stdout.on('data', (chunk: Buffer) => {
      this.handleWorkerChunk(chunk);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const msg = chunk.toString('utf8').trim();
      if (msg) {
        this.lastError = {
          code: 'worker_stderr',
          message: msg,
          remediation: null,
          timestampMs: Date.now(),
        };
      }
    });

    child.on('exit', () => {
      if (this.child === child) {
        this.child = null;
        this.displayPaused = false;
        this.pendingBpfRestartRequired = false;
        if (this.state === 'running' || this.state === 'paused_display') {
          this.state = 'stopped';
        }
      }
    });

    return { ok: true, status: this.getStatus() };
  }

  private handleWorkerChunk(chunk: Buffer) {
    this.streamBuffer = Buffer.concat([this.streamBuffer, chunk]);
    let offset = 0;

    while (offset < this.streamBuffer.length) {
      const msgType = this.streamBuffer[offset];
      if (msgType === 1) {
        if (offset + 20 > this.streamBuffer.length) break;
        const tsUs = Number(this.streamBuffer.readBigUInt64LE(offset + 1));
        const origLen = this.streamBuffer.readUInt32LE(offset + 9);
        const capLen = this.streamBuffer.readUInt32LE(offset + 13);
        const dirCode = this.streamBuffer[offset + 17];
        const dlt = this.streamBuffer.readUInt16LE(offset + 18);
        if (offset + 20 + capLen > this.streamBuffer.length) break;

        const payload = Buffer.from(this.streamBuffer.subarray(offset + 20, offset + 20 + capLen));
        offset += 20 + capLen;
        const direction: PacketDirection =
          dirCode === 1 ? 'outgoing' : dirCode === 0 ? 'incoming' : 'unknown';

        const pktId = this.nextPacketId;
        this.nextPacketId += 1;
        const parsed = parsePacketBuffer(
          pktId,
          tsUs,
          this.config.interfaceName,
          dlt,
          direction,
          origLen,
          payload
        );
        this.recordStats(parsed.metadata);
        if (
          this.dnsFrameTap &&
          (parsed.metadata.protocolLabel === 'DNS' ||
            parsed.metadata.sourcePort === 53 ||
            parsed.metadata.destinationPort === 53)
        ) {
          this.dnsFrameTap(dlt, tsUs, payload);
        }

        const approxBytes = payload.length + 192;
        this.packets.push({
          metadata: parsed.metadata,
          dlt,
          rawBytes: payload,
        });
        this.memoryUsedBytes += approxBytes;
        this.enforceLimits();
      } else if (msgType === 2) {
        if (offset + 9 > this.streamBuffer.length) break;
        const drops = Number(this.streamBuffer.readBigUInt64LE(offset + 1));
        this.backendDropped = (this.backendDropped ?? 0) + drops;
        offset += 9;
      } else if (msgType === 3) {
        if (offset + 5 > this.streamBuffer.length) break;
        const msgLen = this.streamBuffer.readUInt32LE(offset + 1);
        if (offset + 5 + msgLen > this.streamBuffer.length) break;
        const text = this.streamBuffer.subarray(offset + 5, offset + 5 + msgLen).toString('utf8');
        offset += 5 + msgLen;
        const [code, ...rest] = text.split('|');
        const message = rest.join('|') || text;
        this.state =
          code === 'permission_required'
            ? 'permission_required'
            : code === 'interface_unavailable' || code === 'interface_disconnected'
            ? 'interface_unavailable'
            : 'failed';
        this.lastError = {
          code: code || 'capture_failed',
          message,
          remediation:
            code === 'permission_required'
              ? 'Grant CAP_NET_RAW packet capture permission or run native desktop build with restricted capabilities.'
              : null,
          timestampMs: Date.now(),
        };
      } else {
        offset += 1;
      }
    }

    if (offset > 0) {
      this.streamBuffer = this.streamBuffer.subarray(offset);
    }
  }

  private enforceLimits() {
    const maxPackets = Math.max(100, this.config.maxPackets);
    const maxBytes = Math.max(4, this.config.maxMemoryMb) * 1024 * 1024;
    while (this.packets.length > maxPackets || this.memoryUsedBytes > maxBytes) {
      const evicted = this.packets.shift();
      if (!evicted) {
        this.memoryUsedBytes = 0;
        break;
      }
      this.memoryUsedBytes = Math.max(0, this.memoryUsedBytes - (evicted.rawBytes.length + 192));
    }
  }

  private recordStats(meta: PacketMetadata) {
    this.totalPackets += 1;
    this.totalBytes += meta.length;
    if (meta.direction === 'incoming') this.incomingPackets += 1;
    else if (meta.direction === 'outgoing') this.outgoingPackets += 1;
    else this.unknownDirectionPackets += 1;

    if (meta.transportLayer === 'TCP' || meta.protocol === 'TCP') this.tcpPackets += 1;
    else if (meta.transportLayer === 'UDP' || meta.protocol === 'UDP') this.udpPackets += 1;
    else if (meta.protocol === 'ICMP' || meta.protocol === 'ICMPV6') this.icmpPackets += 1;
    else this.otherPackets += 1;

    this.protocolBreakdown[meta.protocolLabel] = (this.protocolBreakdown[meta.protocolLabel] || 0) + 1;

    const sec = Math.floor(meta.timestampMs / 1000);
    const last = this.buckets[this.buckets.length - 1];
    if (last && last.sec === sec) {
      last.totalPackets += 1;
      if (meta.direction === 'incoming') last.incomingPackets += 1;
      else if (meta.direction === 'outgoing') last.outgoingPackets += 1;
      last.bytes += meta.length;
      return;
    }

    this.buckets.push({
      sec,
      totalPackets: 1,
      incomingPackets: meta.direction === 'incoming' ? 1 : 0,
      outgoingPackets: meta.direction === 'outgoing' ? 1 : 0,
      bytes: meta.length,
    });
    if (this.buckets.length > 900) {
      this.buckets.shift();
    }
  }

  public stopCapture(): PacketCaptureStatus {
    if (this.child) {
      try {
        this.child.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.child = null;
    }
    this.displayPaused = false;
    this.pendingBpfRestartRequired = false;
    if (this.state === 'running' || this.state === 'paused_display') {
      this.state = 'stopped';
    }
    return this.getStatus();
  }

  public pauseDisplay(): PacketCaptureStatus {
    this.displayPaused = true;
    if (this.state === 'running') this.state = 'paused_display';
    return this.getStatus();
  }

  public resumeDisplay(): PacketCaptureStatus {
    this.displayPaused = false;
    if (this.state === 'paused_display') this.state = 'running';
    return this.getStatus();
  }

  public clearCapture(): PacketCaptureStatus {
    this.packets = [];
    this.memoryUsedBytes = 0;
    this.totalPackets = 0;
    this.incomingPackets = 0;
    this.outgoingPackets = 0;
    this.unknownDirectionPackets = 0;
    this.totalBytes = 0;
    this.tcpPackets = 0;
    this.udpPackets = 0;
    this.icmpPackets = 0;
    this.otherPackets = 0;
    this.protocolBreakdown = {};
    this.buckets = [];
    this.backendDropped = null;
    this.appDropped = 0;
    this.lastError = null;
    return this.getStatus();
  }

  public applyDisplayFilter(filter: PacketFilter): PacketMetadata[] {
    this.displayFilter = filter || {};
    return this.getPackets();
  }

  public applyCaptureFilter(expr: string): BpfValidationResult {
    const check = validateBpfExpression(expr);
    if (!check.valid) return check;
    if (check.normalized && !this.getPermissions().bpfFilterSupported) {
      return {
        valid: false,
        normalized: check.normalized,
        error:
          'Kernel BPF capture filters require libpcap in the native desktop build; use Display Filters in Web Host mode.',
      };
    }
    if ((this.state === 'running' || this.state === 'paused_display') && check.normalized !== (this.activeBpfFilter || '')) {
      this.pendingBpfRestartRequired = true;
    }
    this.config.bpfFilter = check.normalized || null;
    return check;
  }

  public getPackets(limit?: number): PacketMetadata[] {
    const maxOut = Math.max(1, Math.min(50000, limit ?? this.config.maxPackets));
    const filtered = this.packets
      .filter((p) => matchesDisplayFilter(p.metadata, this.displayFilter))
      .map((p) => p.metadata);
    return filtered.length > maxOut ? filtered.slice(filtered.length - maxOut) : filtered;
  }

  public getPacketDetails(packetId: number): PacketDetails | null {
    const found = this.packets.find((p) => p.metadata.id === packetId);
    if (!found) return null;
    const parsed = parsePacketBuffer(
      found.metadata.id,
      found.metadata.timestampUs,
      found.metadata.interfaceName,
      found.dlt,
      found.metadata.direction,
      found.metadata.length,
      found.rawBytes
    );
    const hexParts: string[] = [];
    for (let i = 0; i < found.rawBytes.length; i += 1) {
      hexParts.push(found.rawBytes[i].toString(16).padStart(2, '0'));
    }
    return {
      metadata: parsed.metadata,
      ethernet: parsed.ethernet,
      arp: parsed.arp,
      ipv4: parsed.ipv4,
      ipv6: parsed.ipv6,
      tcp: parsed.tcp,
      udp: parsed.udp,
      icmp: parsed.icmp,
      application: parsed.application,
      byteRanges: parsed.byteRanges,
      rawHex: hexParts.join(' '),
      rawBytes: Array.from(found.rawBytes),
      privacyNote:
        'Encrypted TLS payloads are never decrypted. HTTP cookies, authorization headers, and credentials are never extracted or retained.',
    };
  }

  public getStatus(): PacketCaptureStatus {
    return {
      state: this.state,
      capturing: this.state === 'running' || this.state === 'paused_display',
      displayPaused: this.displayPaused,
      activeInterface: this.config.interfaceName || null,
      activeBpfFilter: this.activeBpfFilter,
      pendingBpfRestartRequired: this.pendingBpfRestartRequired,
      startedAtMs: this.startedAtMs,
      durationLimitSecs: this.config.durationLimitSecs,
      backend: 'Linux AF_PACKET (Host Worker)',
      linkLayer: this.packets[0]?.metadata.linkLayer || null,
      promiscuous: this.config.promiscuous,
      snaplen: this.config.snaplen,
      maxPackets: this.config.maxPackets,
      maxMemoryBytes: this.config.maxMemoryMb * 1024 * 1024,
      memoryUsedBytes: this.memoryUsedBytes,
      retainedPackets: this.packets.length,
      totalCaptured: this.totalPackets,
      backendDropped: this.backendDropped,
      appDropped: this.appDropped,
      bpfFilterSupported: false,
      lastError: this.lastError,
      warning: this.warning,
    };
  }

  public getStatistics(rangeSecs = 60): PacketStatistics {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const curBucket = [...this.buckets].reverse().find((b) => b.sec === nowSec || b.sec + 1 === nowSec);
    const clampedRange = Math.max(30, Math.min(900, rangeSecs));
    const cutoffSec = nowSec - clampedRange;

    const bySec = new Map<number, SecondBucket>();
    for (const b of this.buckets) {
      if (b.sec >= cutoffSec) bySec.set(b.sec, b);
    }

    const timeline: PacketRatePoint[] = [];
    for (let sec = cutoffSec; sec <= nowSec; sec += 1) {
      const b = bySec.get(sec);
      const dt = new Date(sec * 1000);
      const timeLabel = dt.toTimeString().slice(0, 8);
      timeline.push({
        timestampMs: sec * 1000,
        timeLabel,
        packetsPerSec: b ? b.totalPackets : 0,
        incomingPerSec: b ? b.incomingPackets : 0,
        outgoingPerSec: b ? b.outgoingPackets : 0,
        bytesPerSec: b ? b.bytes : 0,
      });
    }

    const displayedPackets = this.packets.filter((p) =>
      matchesDisplayFilter(p.metadata, this.displayFilter)
    ).length;

    return {
      totalPackets: this.totalPackets,
      packetsPerSec: curBucket ? curBucket.totalPackets : 0,
      incomingPackets: this.incomingPackets,
      outgoingPackets: this.outgoingPackets,
      unknownDirectionPackets: this.unknownDirectionPackets,
      totalBytes: this.totalBytes,
      bytesPerSec: curBucket ? curBucket.bytes : 0,
      averagePacketSize: this.totalPackets > 0 ? Math.floor(this.totalBytes / this.totalPackets) : 0,
      tcpPackets: this.tcpPackets,
      udpPackets: this.udpPackets,
      icmpPackets: this.icmpPackets,
      otherPackets: this.otherPackets,
      retainedPackets: this.packets.length,
      displayedPackets,
      backendDropped: this.backendDropped,
      appDropped: this.appDropped,
      memoryUsedBytes: this.memoryUsedBytes,
      protocolBreakdown: { ...this.protocolBreakdown },
      timeline,
      timestampMs: nowMs,
    };
  }

  public exportBuffer(format: 'pcap' | 'pcapng'): { buffer: Buffer; count: number; mime: string } | null {
    if (this.packets.length === 0) return null;
    const snap = this.config.snaplen || 2048;
    const iface = this.config.interfaceName || 'eth0';
    const buffer =
      format === 'pcapng'
        ? encodePcapngBuffer(this.packets, snap, iface)
        : encodePcapBuffer(this.packets, snap);
    return {
      buffer,
      count: this.packets.length,
      mime: 'application/vnd.tcpdump.pcap',
    };
  }
}
