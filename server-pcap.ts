import fs from 'fs';
import path from 'path';
import type {
  PcapAnalysisStatus,
  PcapByteRange,
  PcapConversation,
  PcapDnsAnalytics,
  PcapEndpointStatistics,
  PcapExportOptions,
  PcapExportResult,
  PcapFileMetadata,
  PcapFilter,
  PcapFilterValidationResult,
  PcapInterfaceInfo,
  PcapPacket,
  PcapPacketDetails,
  PcapPacketPage,
  PcapProtocolField,
  PcapProtocolLayer,
  PcapProtocolStatistics,
  PcapStatistics,
  PcapTcpAnalytics,
  PcapTimelinePoint,
} from './src/types/pcap';

const PRIVACY_NOTE =
  'Offline analysis runs locally in memory without network transmission; protocol classification is structural and encrypted TLS/QUIC payloads are never decrypted.';

const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;
const DEFAULT_MAX_PACKETS = 100_000;
const DEFAULT_MAX_MEMORY_MB = 128;

export function validateSafePath(rawPath: string): string {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) throw new Error('File path cannot be empty.');
  if (trimmed.includes('\0')) throw new Error('Invalid null byte in file path.');
  const parts = trimmed.split(/[\\/]/);
  if (parts.includes('..')) {
    throw new Error('Parent directory traversal (..) is not allowed in file paths.');
  }
  return path.resolve(trimmed);
}

function csvEscape(val: string | number | null | undefined): string {
  const s = val == null ? '' : String(val);
  const needsQuote = /[",\r\n]/.test(s);
  let safe = s;
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (needsQuote || safe !== s) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function readU16(buf: Buffer, off: number, le: boolean): number {
  return le ? buf.readUInt16LE(off) : buf.readUInt16BE(off);
}

function readU32(buf: Buffer, off: number, le: boolean): number {
  return le ? buf.readUInt32LE(off) : buf.readUInt32BE(off);
}

function writeU16(buf: Buffer, val: number, off: number, le: boolean): void {
  if (le) buf.writeUInt16LE(val & 0xffff, off);
  else buf.writeUInt16BE(val & 0xffff, off);
}

function writeU32(buf: Buffer, val: number, off: number, le: boolean): void {
  if (le) buf.writeUInt32LE(val >>> 0, off);
  else buf.writeUInt32BE(val >>> 0, off);
}

function linkTypeName(dlt: number): string {
  switch (dlt) {
    case 0:
      return 'BSD Loopback (NULL)';
    case 1:
      return 'Ethernet (DLT_EN10MB)';
    case 12:
    case 101:
      return 'Raw IP (DLT_RAW)';
    case 105:
      return 'IEEE 802.11 Wireless';
    case 108:
      return 'OpenBSD Loopback';
    case 113:
      return 'Linux Cooked Capture (SLL)';
    case 127:
      return 'IEEE 802.11 Radiotap';
    case 276:
      return 'Linux Cooked Capture v2 (SLL2)';
    default:
      return `LinkType-${dlt}`;
  }
}

function formatMac(buf: Buffer): string {
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(':');
}

function formatIpv4(buf: Buffer, off: number): string {
  return `${buf[off]}.${buf[off + 1]}.${buf[off + 2]}.${buf[off + 3]}`;
}

function formatIpv6(buf: Buffer, off: number): string {
  const groups: string[] = [];
  for (let i = 0; i < 8; i++) {
    groups.push(buf.readUInt16BE(off + i * 2).toString(16));
  }
  // Simple :: compression on longest run of 0s
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let i = 0; i < 8; i++) {
    if (groups[i] === '0') {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen += 1;
      }
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }
  if (bestLen < 2) return groups.join(':');
  const left = groups.slice(0, bestStart).join(':');
  const right = groups.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

function onesComplementSum(buf: Buffer, init = 0): number {
  let sum = init;
  for (let i = 0; i + 1 < buf.length; i += 2) {
    sum += buf.readUInt16BE(i);
  }
  if (buf.length % 2 === 1) {
    sum += buf[buf.length - 1] << 8;
  }
  while (sum >>> 16) {
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  return sum;
}

function verifyIpv4Checksum(hdr: Buffer): boolean {
  if (hdr.length < 20) return false;
  return (~onesComplementSum(hdr) & 0xffff) === 0;
}

function verifyTransportChecksum(
  proto: number,
  srcAddrBytes: Buffer,
  dstAddrBytes: Buffer,
  segment: Buffer
): boolean | null {
  if (srcAddrBytes.length !== dstAddrBytes.length) return null;
  let pseudo: Buffer;
  if (srcAddrBytes.length === 4) {
    pseudo = Buffer.alloc(12);
    srcAddrBytes.copy(pseudo, 0);
    dstAddrBytes.copy(pseudo, 4);
    pseudo[8] = 0;
    pseudo[9] = proto;
    pseudo.writeUInt16BE(segment.length, 10);
  } else if (srcAddrBytes.length === 16) {
    pseudo = Buffer.alloc(40);
    srcAddrBytes.copy(pseudo, 0);
    dstAddrBytes.copy(pseudo, 16);
    pseudo.writeUInt32BE(segment.length, 32);
    pseudo[39] = proto;
  } else {
    return null;
  }
  const s1 = onesComplementSum(pseudo, 0);
  const s2 = onesComplementSum(segment, s1);
  return (~s2 & 0xffff) === 0;
}

function serviceHint(port: number | null | undefined, proto: string): string | null {
  if (!port) return null;
  switch (port) {
    case 53:
      return 'DNS';
    case 67:
    case 68:
      return 'DHCP';
    case 80:
    case 8080:
      return 'HTTP';
    case 123:
      return 'NTP';
    case 443:
      return proto === 'UDP' ? 'QUIC' : 'HTTPS/TLS';
    case 853:
      return proto === 'UDP' ? 'DoQ' : 'DoT';
    case 5353:
      return 'mDNS';
    case 5355:
      return 'LLMNR';
    case 22:
      return 'SSH';
    case 3389:
      return 'RDP';
    case 5432:
      return 'PostgreSQL';
    default:
      return null;
  }
}

interface ParsedDnsSummary {
  isResponse: boolean;
  transactionId: number;
  qname: string;
  qtype: string;
  rcode: string;
  answerCount: number;
}

function qtypeLabel(qt: number): string {
  const map: Record<number, string> = {
    1: 'A',
    2: 'NS',
    5: 'CNAME',
    6: 'SOA',
    12: 'PTR',
    15: 'MX',
    16: 'TXT',
    28: 'AAAA',
    33: 'SRV',
    65: 'HTTPS',
    255: 'ANY',
  };
  return map[qt] || `TYPE${qt}`;
}

function rcodeLabel(rc: number): string {
  const map: Record<number, string> = {
    0: 'NOERROR',
    1: 'FORMERR',
    2: 'SERVFAIL',
    3: 'NXDOMAIN',
    4: 'NOTIMP',
    5: 'REFUSED',
  };
  return map[rc] || `RCODE${rc}`;
}

function readDnsName(buf: Buffer, offset: number): { name: string; next: number } | null {
  const labels: string[] = [];
  let pos = offset;
  let jumped = false;
  let jumpReturn = 0;
  let steps = 0;
  while (pos < buf.length && steps < 64) {
    steps += 1;
    const len = buf[pos];
    if (len === 0) {
      pos += 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (pos + 1 >= buf.length) return null;
      const ptr = ((len & 0x3f) << 8) | buf[pos + 1];
      if (!jumped) jumpReturn = pos + 2;
      jumped = true;
      pos = ptr;
      continue;
    }
    if (len > 63 || pos + 1 + len > buf.length) return null;
    labels.push(buf.subarray(pos + 1, pos + 1 + len).toString('utf8'));
    pos += 1 + len;
  }
  return {
    name: labels.join('.') || '.',
    next: jumped ? jumpReturn : pos,
  };
}

function parseDnsPayload(payload: Buffer): ParsedDnsSummary | null {
  if (payload.length < 12) return null;
  const txId = payload.readUInt16BE(0);
  const flags = payload.readUInt16BE(2);
  const qdCount = payload.readUInt16BE(4);
  const anCount = payload.readUInt16BE(6);
  if (qdCount === 0 || qdCount > 32) return null;
  const qr = (flags & 0x8000) !== 0;
  const rc = flags & 0x0f;
  const parsedName = readDnsName(payload, 12);
  if (!parsedName) return null;
  let qtype = 'A';
  if (parsedName.next + 4 <= payload.length) {
    qtype = qtypeLabel(payload.readUInt16BE(parsedName.next));
  }
  return {
    isResponse: qr,
    transactionId: txId,
    qname: parsedName.name,
    qtype,
    rcode: rcodeLabel(rc),
    answerCount: anCount,
  };
}

function extractTlsSni(payload: Buffer): string | null {
  // TLS Record (22 Handshake) -> ClientHello (1) -> Extensions -> SNI (0x0000)
  if (payload.length < 44 || payload[0] !== 0x16 || payload[5] !== 0x01) return null;
  try {
    let pos = 5 + 4 + 2 + 32; // record(5)+hs_hdr(4)+ver(2)+random(32)
    if (pos >= payload.length) return null;
    const sessLen = payload[pos];
    pos += 1 + sessLen;
    if (pos + 2 > payload.length) return null;
    const cipherLen = payload.readUInt16BE(pos);
    pos += 2 + cipherLen;
    if (pos >= payload.length) return null;
    const compLen = payload[pos];
    pos += 1 + compLen;
    if (pos + 2 > payload.length) return null;
    const extLen = payload.readUInt16BE(pos);
    pos += 2;
    const extEnd = Math.min(payload.length, pos + extLen);
    while (pos + 4 <= extEnd) {
      const etype = payload.readUInt16BE(pos);
      const elen = payload.readUInt16BE(pos + 2);
      pos += 4;
      if (pos + elen > extEnd) break;
      if (etype === 0x0000 && elen >= 5) {
        const nameLen = payload.readUInt16BE(pos + 3);
        if (pos + 5 + nameLen <= extEnd) {
          return payload.subarray(pos + 5, pos + 5 + nameLen).toString('utf8');
        }
      }
      pos += elen;
    }
  } catch {
    return null;
  }
  return null;
}

interface InternalPacketRecord {
  packet: PcapPacket;
  rawBytes: Buffer;
  tcpSeq: number | null;
  tcpAck: number | null;
  tcpWindow: number | null;
  tcpPayloadLen: number;
  tcpFlagsBits: number;
  dnsSummary: ParsedDnsSummary | null;
}

function decodePacketBytes(
  id: number,
  tsUs: number,
  firstTsUs: number,
  prevTsUs: number | null,
  origLen: number,
  raw: Buffer,
  interfaceId: number,
  interfaceName: string | null,
  linkType: number
): {
  record: InternalPacketRecord;
  layers: PcapProtocolLayer[];
  byteRanges: PcapByteRange[];
  checksumStatus: PcapPacketDetails['checksumStatus'];
} {
  const truncated = raw.length < origLen;
  let malformed = false;
  const layers: PcapProtocolLayer[] = [];
  const byteRanges: PcapByteRange[] = [];

  let linkLayer = linkTypeName(linkType);
  let networkLayer: string | null = null;
  let transportLayer: string | null = null;
  let protocol = 'RAW';
  let protocolLabel = 'Raw Frame';
  let protocolHint: string | null = null;
  let identificationBasis = 'link_layer';
  let addressFamily: 'IPv4' | 'IPv6' | null = null;
  let sourceAddress = 'unknown';
  let destinationAddress = 'unknown';
  let sourcePort: number | null = null;
  let destinationPort: number | null = null;
  let tcpFlags: string | null = null;
  let info = `${raw.length} bytes`;
  let dnsQueryName: string | null = null;
  let tlsSni: string | null = null;
  let dnsSummary: ParsedDnsSummary | null = null;

  let tcpSeq: number | null = null;
  let tcpAck: number | null = null;
  let tcpWindow: number | null = null;
  let tcpPayloadLen = 0;
  let tcpFlagsBits = 0;

  let ipv4Valid: boolean | null = null;
  let tcpValid: boolean | null = null;
  let udpValid: boolean | null = null;
  let checksumNote = 'No IPv4/TCP/UDP checksums evaluated.';

  let offset = 0;
  let etherType: number | null = null;

  if (linkType === 1) {
    // Ethernet
    if (raw.length < 14) {
      malformed = true;
      info = 'Truncated Ethernet frame (< 14 bytes)';
    } else {
      const dstMac = formatMac(raw.subarray(0, 6));
      const srcMac = formatMac(raw.subarray(6, 12));
      sourceAddress = srcMac;
      destinationAddress = dstMac;
      etherType = raw.readUInt16BE(12);
      const ethFields: PcapProtocolField[] = [
        { name: 'Destination MAC', value: dstMac, start: 0, end: 6 },
        { name: 'Source MAC', value: srcMac, start: 6, end: 12 },
        {
          name: 'EtherType',
          value: `0x${etherType.toString(16).padStart(4, '0')}`,
          start: 12,
          end: 14,
        },
      ];
      offset = 14;
      while ((etherType === 0x8100 || etherType === 0x88a8) && offset + 4 <= raw.length) {
        const tci = raw.readUInt16BE(offset);
        const vlanId = tci & 0x0fff;
        etherType = raw.readUInt16BE(offset + 2);
        ethFields.push({
          name: '802.1Q VLAN Tag',
          value: `VID=${vlanId}`,
          start: offset,
          end: offset + 4,
        });
        offset += 4;
      }
      layers.push({
        id: 'link',
        name: 'Ethernet II',
        summary: `${srcMac} -> ${dstMac}`,
        start: 0,
        end: offset,
        color: '#64748b',
        fields: ethFields,
      });
      byteRanges.push({ label: 'Link (Ethernet)', start: 0, end: offset, color: '#64748b' });
    }
  } else if (linkType === 101 || linkType === 12) {
    // Raw IP
    if (raw.length > 0) {
      const ver = raw[0] >> 4;
      etherType = ver === 6 ? 0x86dd : 0x0800;
    }
  } else if (linkType === 0 || linkType === 108) {
    if (raw.length >= 4) {
      const fam = raw.readUInt32LE(0);
      const famBe = raw.readUInt32BE(0);
      const f = fam === 2 || fam === 24 || fam === 28 || fam === 30 ? fam : famBe;
      etherType = f === 2 ? 0x0800 : 0x86dd;
      layers.push({
        id: 'link',
        name: 'Loopback Frame',
        summary: `Family ${f}`,
        start: 0,
        end: 4,
        color: '#64748b',
        fields: [{ name: 'Address Family', value: String(f), start: 0, end: 4 }],
      });
      byteRanges.push({ label: 'Loopback Header', start: 0, end: 4, color: '#64748b' });
      offset = 4;
    } else {
      malformed = true;
    }
  } else if (linkType === 113 && raw.length >= 16) {
    etherType = raw.readUInt16BE(14);
    layers.push({
      id: 'link',
      name: 'Linux SLL',
      summary: `Proto 0x${etherType.toString(16).padStart(4, '0')}`,
      start: 0,
      end: 16,
      color: '#64748b',
      fields: [{ name: 'Protocol', value: `0x${etherType.toString(16).padStart(4, '0')}`, start: 14, end: 16 }],
    });
    byteRanges.push({ label: 'Linux SLL', start: 0, end: 16, color: '#64748b' });
    offset = 16;
  } else if (linkType === 276 && raw.length >= 20) {
    etherType = raw.readUInt16BE(0);
    layers.push({
      id: 'link',
      name: 'Linux SLL2',
      summary: `Proto 0x${etherType.toString(16).padStart(4, '0')}`,
      start: 0,
      end: 20,
      color: '#64748b',
      fields: [{ name: 'Protocol', value: `0x${etherType.toString(16).padStart(4, '0')}`, start: 0, end: 2 }],
    });
    byteRanges.push({ label: 'Linux SLL2', start: 0, end: 20, color: '#64748b' });
    offset = 20;
  }

  let l4Proto: number | null = null;
  let l4Offset = offset;
  let l4End = raw.length;
  let srcIpBytes: Buffer | null = null;
  let dstIpBytes: Buffer | null = null;

  if (etherType === 0x0806) {
    protocol = 'ARP';
    protocolLabel = 'ARP';
    networkLayer = 'ARP';
    identificationBasis = 'ethertype_0x0806';
    if (offset + 28 <= raw.length) {
      const oper = raw.readUInt16BE(offset + 6);
      const spa = formatIpv4(raw, offset + 14);
      const tpa = formatIpv4(raw, offset + 24);
      const sha = formatMac(raw.subarray(offset + 8, offset + 14));
      sourceAddress = spa;
      destinationAddress = tpa;
      info = oper === 1 ? `Who has ${tpa}? Tell ${spa}` : `${spa} is at ${sha}`;
      layers.push({
        id: 'network',
        name: 'Address Resolution Protocol (ARP)',
        summary: info,
        start: offset,
        end: Math.min(raw.length, offset + 28),
        color: '#f59e0b',
        fields: [
          { name: 'Opcode', value: oper === 1 ? 'Request (1)' : oper === 2 ? 'Reply (2)' : String(oper), start: offset + 6, end: offset + 8 },
          { name: 'Sender MAC', value: sha, start: offset + 8, end: offset + 14 },
          { name: 'Sender IP', value: spa, start: offset + 14, end: offset + 18 },
          { name: 'Target IP', value: tpa, start: offset + 24, end: offset + 28 },
        ],
      });
      byteRanges.push({ label: 'ARP', start: offset, end: Math.min(raw.length, offset + 28), color: '#f59e0b' });
    } else {
      malformed = true;
    }
  } else if (etherType === 0x0800) {
    networkLayer = 'IPv4';
    addressFamily = 'IPv4';
    protocol = 'IPv4';
    protocolLabel = 'IPv4';
    identificationBasis = 'ipv4_header';
    if (offset + 20 > raw.length) {
      malformed = true;
      info = 'Truncated IPv4 header';
    } else {
      const ihl = (raw[offset] & 0x0f) * 4;
      const totalLen = raw.readUInt16BE(offset + 2);
      const ttl = raw[offset + 8];
      const ipProto = raw[offset + 9];
      srcIpBytes = raw.subarray(offset + 12, offset + 16);
      dstIpBytes = raw.subarray(offset + 16, offset + 20);
      sourceAddress = formatIpv4(raw, offset + 12);
      destinationAddress = formatIpv4(raw, offset + 16);
      const ipEnd = offset + Math.max(20, ihl);
      if (ihl < 20 || ipEnd > raw.length) {
        malformed = true;
      } else {
        ipv4Valid = truncated ? null : verifyIpv4Checksum(raw.subarray(offset, ipEnd));
        l4Proto = ipProto;
        l4Offset = ipEnd;
        l4End = Math.min(raw.length, offset + Math.max(ihl, totalLen));
        layers.push({
          id: 'network',
          name: 'Internet Protocol Version 4 (IPv4)',
          summary: `${sourceAddress} -> ${destinationAddress} (TTL=${ttl}, Proto=${ipProto})`,
          start: offset,
          end: ipEnd,
          color: '#3b82f6',
          fields: [
            { name: 'Version / IHL', value: `4 / ${ihl} bytes`, start: offset, end: offset + 1 },
            { name: 'Total Length', value: String(totalLen), start: offset + 2, end: offset + 4 },
            { name: 'TTL', value: String(ttl), start: offset + 8, end: offset + 9 },
            { name: 'Protocol', value: String(ipProto), start: offset + 9, end: offset + 10 },
            {
              name: 'Header Checksum',
              value: `0x${raw.readUInt16BE(offset + 10).toString(16).padStart(4, '0')} (${ipv4Valid === true ? 'valid' : ipv4Valid === false ? 'invalid' : 'truncated'})`,
              start: offset + 10,
              end: offset + 12,
            },
            { name: 'Source Address', value: sourceAddress, start: offset + 12, end: offset + 16 },
            { name: 'Destination Address', value: destinationAddress, start: offset + 16, end: offset + 20 },
          ],
        });
        byteRanges.push({ label: 'IPv4', start: offset, end: ipEnd, color: '#3b82f6' });
      }
    }
  } else if (etherType === 0x86dd) {
    networkLayer = 'IPv6';
    addressFamily = 'IPv6';
    protocol = 'IPv6';
    protocolLabel = 'IPv6';
    identificationBasis = 'ipv6_header';
    if (offset + 40 > raw.length) {
      malformed = true;
      info = 'Truncated IPv6 header';
    } else {
      const payloadLen = raw.readUInt16BE(offset + 4);
      const nextHdr = raw[offset + 6];
      const hopLimit = raw[offset + 7];
      srcIpBytes = raw.subarray(offset + 8, offset + 24);
      dstIpBytes = raw.subarray(offset + 24, offset + 40);
      sourceAddress = formatIpv6(raw, offset + 8);
      destinationAddress = formatIpv6(raw, offset + 24);
      l4Proto = nextHdr;
      l4Offset = offset + 40;
      l4End = Math.min(raw.length, l4Offset + payloadLen);
      layers.push({
        id: 'network',
        name: 'Internet Protocol Version 6 (IPv6)',
        summary: `${sourceAddress} -> ${destinationAddress} (NextHdr=${nextHdr}, Hop=${hopLimit})`,
        start: offset,
        end: offset + 40,
        color: '#3b82f6',
        fields: [
          { name: 'Payload Length', value: String(payloadLen), start: offset + 4, end: offset + 6 },
          { name: 'Next Header', value: String(nextHdr), start: offset + 6, end: offset + 7 },
          { name: 'Hop Limit', value: String(hopLimit), start: offset + 7, end: offset + 8 },
          { name: 'Source Address', value: sourceAddress, start: offset + 8, end: offset + 24 },
          { name: 'Destination Address', value: destinationAddress, start: offset + 24, end: offset + 40 },
        ],
      });
      byteRanges.push({ label: 'IPv6', start: offset, end: offset + 40, color: '#3b82f6' });
    }
  }

  if (l4Proto === 1 || l4Proto === 58) {
    protocol = l4Proto === 1 ? 'ICMP' : 'ICMPv6';
    protocolLabel = protocol;
    transportLayer = protocol;
    identificationBasis = l4Proto === 1 ? 'ip_proto_1' : 'ip_proto_58';
    if (l4Offset + 4 <= l4End) {
      const icType = raw[l4Offset];
      const icCode = raw[l4Offset + 1];
      info = `${protocol} Type=${icType} Code=${icCode}`;
      if (l4Proto === 1 && (icType === 8 || icType === 0)) {
        info = icType === 8 ? `Echo (ping) request` : `Echo (ping) reply`;
      }
      layers.push({
        id: 'transport',
        name: protocol,
        summary: info,
        start: l4Offset,
        end: Math.min(l4End, l4Offset + 8),
        color: '#8b5cf6',
        fields: [
          { name: 'Type', value: String(icType), start: l4Offset, end: l4Offset + 1 },
          { name: 'Code', value: String(icCode), start: l4Offset + 1, end: l4Offset + 2 },
        ],
      });
      byteRanges.push({ label: protocol, start: l4Offset, end: Math.min(l4End, l4Offset + 8), color: '#8b5cf6' });
    } else {
      malformed = true;
    }
  } else if (l4Proto === 6) {
    transportLayer = 'TCP';
    protocol = 'TCP';
    protocolLabel = 'TCP';
    identificationBasis = 'ip_proto_6';
    if (l4Offset + 20 > l4End) {
      malformed = true;
      info = 'Truncated TCP header';
    } else {
      sourcePort = raw.readUInt16BE(l4Offset);
      destinationPort = raw.readUInt16BE(l4Offset + 2);
      tcpSeq = raw.readUInt32BE(l4Offset + 4);
      tcpAck = raw.readUInt32BE(l4Offset + 8);
      const dataOff = ((raw[l4Offset + 12] >> 4) & 0x0f) * 4;
      tcpFlagsBits = raw[l4Offset + 13];
      tcpWindow = raw.readUInt16BE(l4Offset + 14);
      const flagNames: string[] = [];
      if (tcpFlagsBits & 0x02) flagNames.push('SYN');
      if (tcpFlagsBits & 0x10) flagNames.push('ACK');
      if (tcpFlagsBits & 0x01) flagNames.push('FIN');
      if (tcpFlagsBits & 0x04) flagNames.push('RST');
      if (tcpFlagsBits & 0x08) flagNames.push('PSH');
      if (tcpFlagsBits & 0x20) flagNames.push('URG');
      tcpFlags = flagNames.join(',') || 'NONE';

      const tcpHdrEnd = Math.min(l4End, l4Offset + Math.max(20, dataOff));
      if (dataOff < 20 || l4Offset + dataOff > l4End) {
        malformed = true;
      }
      tcpPayloadLen = Math.max(0, l4End - tcpHdrEnd);
      if (!truncated && srcIpBytes && dstIpBytes && l4End > l4Offset) {
        tcpValid = verifyTransportChecksum(6, srcIpBytes, dstIpBytes, raw.subarray(l4Offset, l4End));
      }

      const payload = raw.subarray(tcpHdrEnd, l4End);
      protocolHint = serviceHint(destinationPort, 'TCP') || serviceHint(sourcePort, 'TCP');
      if ((sourcePort === 53 || destinationPort === 53) && payload.length >= 14) {
        const d = parseDnsPayload(payload.subarray(2));
        if (d) {
          dnsSummary = d;
          dnsQueryName = d.qname;
          protocol = 'DNS';
          protocolLabel = 'DNS/TCP';
          identificationBasis = 'dns_tcp_payload';
        }
      } else if (payload.length > 0) {
        const sni = extractTlsSni(payload);
        if (sni) {
          tlsSni = sni;
          protocol = 'TLS';
          protocolLabel = 'TLS ClientHello';
          identificationBasis = 'tls_handshake_sni';
        } else if (payload[0] >= 0x14 && payload[0] <= 0x17 && payload.length >= 5 && payload[1] === 0x03) {
          protocol = 'TLS';
          protocolLabel = 'TLS';
          identificationBasis = 'tls_record_header';
        } else if (
          sourcePort === 80 ||
          destinationPort === 80 ||
          sourcePort === 8080 ||
          destinationPort === 8080
        ) {
          const text = payload.subarray(0, 64).toString('utf8');
          if (/^(GET|POST|PUT|DELETE|HEAD|OPTIONS|HTTP\/1\.)/.test(text)) {
            protocol = 'HTTP';
            protocolLabel = 'HTTP';
            identificationBasis = 'http_plaintext_method';
          }
        } else if (sourcePort === 443 || destinationPort === 443) {
          protocolHint = 'HTTPS/TLS';
        }
      }

      info = `${sourcePort} -> ${destinationPort} [${tcpFlags}] Seq=${tcpSeq} Ack=${tcpAck} Win=${tcpWindow} Len=${tcpPayloadLen}`;
      if (tlsSni) info += ` SNI=${tlsSni}`;
      if (dnsSummary) {
        info = `${dnsSummary.isResponse ? 'Response' : 'Query'} ${dnsSummary.qtype} ${dnsSummary.qname} (${dnsSummary.rcode})`;
      }

      layers.push({
        id: 'transport',
        name: 'Transmission Control Protocol (TCP)',
        summary: `${sourcePort} -> ${destinationPort} [${tcpFlags}]`,
        start: l4Offset,
        end: tcpHdrEnd,
        color: '#10b981',
        fields: [
          { name: 'Source Port', value: String(sourcePort), start: l4Offset, end: l4Offset + 2 },
          { name: 'Destination Port', value: String(destinationPort), start: l4Offset + 2, end: l4Offset + 4 },
          { name: 'Sequence Number', value: String(tcpSeq), start: l4Offset + 4, end: l4Offset + 8 },
          { name: 'Acknowledgment Number', value: String(tcpAck), start: l4Offset + 8, end: l4Offset + 12 },
          { name: 'Flags', value: tcpFlags, start: l4Offset + 13, end: l4Offset + 14 },
          { name: 'Window Size', value: String(tcpWindow), start: l4Offset + 14, end: l4Offset + 16 },
          {
            name: 'Checksum',
            value: `0x${raw.readUInt16BE(l4Offset + 16).toString(16).padStart(4, '0')} (${tcpValid === true ? 'valid' : tcpValid === false ? 'invalid' : 'unchecked'})`,
            start: l4Offset + 16,
            end: l4Offset + 18,
          },
        ],
      });
      byteRanges.push({ label: 'TCP', start: l4Offset, end: tcpHdrEnd, color: '#10b981' });

      if (tcpHdrEnd < l4End) {
        const appFields: PcapProtocolField[] = [];
        if (tlsSni) appFields.push({ name: 'TLS SNI', value: tlsSni, start: tcpHdrEnd, end: l4End });
        if (dnsSummary) {
          appFields.push({ name: 'DNS Query', value: `${dnsSummary.qtype} ${dnsSummary.qname}`, start: tcpHdrEnd, end: l4End });
        }
        layers.push({
          id: 'application',
          name: protocol !== 'TCP' ? `${protocol} Payload` : 'Application Payload',
          summary: `${tcpPayloadLen} bytes${protocol === 'TLS' ? ' (encrypted payload not decrypted)' : ''}`,
          start: tcpHdrEnd,
          end: l4End,
          color: '#ec4899',
          fields: appFields,
        });
        byteRanges.push({ label: 'Payload', start: tcpHdrEnd, end: l4End, color: '#ec4899' });
      }
    }
  } else if (l4Proto === 17) {
    transportLayer = 'UDP';
    protocol = 'UDP';
    protocolLabel = 'UDP';
    identificationBasis = 'ip_proto_17';
    if (l4Offset + 8 > l4End) {
      malformed = true;
      info = 'Truncated UDP header';
    } else {
      sourcePort = raw.readUInt16BE(l4Offset);
      destinationPort = raw.readUInt16BE(l4Offset + 2);
      const udpLen = raw.readUInt16BE(l4Offset + 4);
      const udpEnd = Math.min(l4End, l4Offset + Math.max(8, udpLen));
      const payloadStart = l4Offset + 8;
      if (!truncated && srcIpBytes && dstIpBytes && udpEnd > l4Offset) {
        const rawCsum = raw.readUInt16BE(l4Offset + 6);
        if (rawCsum !== 0 || addressFamily === 'IPv6') {
          udpValid = verifyTransportChecksum(17, srcIpBytes, dstIpBytes, raw.subarray(l4Offset, udpEnd));
        }
      }
      const payload = raw.subarray(payloadStart, udpEnd);
      protocolHint = serviceHint(destinationPort, 'UDP') || serviceHint(sourcePort, 'UDP');

      if (sourcePort === 53 || destinationPort === 53 || sourcePort === 5353 || destinationPort === 5353) {
        const d = parseDnsPayload(payload);
        if (d) {
          dnsSummary = d;
          dnsQueryName = d.qname;
          protocol = sourcePort === 5353 || destinationPort === 5353 ? 'mDNS' : 'DNS';
          protocolLabel = protocol;
          identificationBasis = 'dns_udp_payload';
        }
      } else if (sourcePort === 67 || destinationPort === 67 || sourcePort === 68 || destinationPort === 68) {
        protocol = 'DHCP';
        protocolLabel = 'DHCP';
        identificationBasis = 'udp_port_67_68';
      } else if (sourcePort === 123 || destinationPort === 123) {
        protocol = 'NTP';
        protocolLabel = 'NTP';
        identificationBasis = 'udp_port_123';
      } else if (
        (sourcePort === 443 || destinationPort === 443) &&
        payload.length >= 5 &&
        (payload[0] & 0x80) !== 0
      ) {
        protocol = 'QUIC';
        protocolLabel = 'QUIC';
        identificationBasis = 'quic_long_header';
      }

      info = dnsSummary
        ? `${dnsSummary.isResponse ? 'Response' : 'Query'} #${dnsSummary.transactionId} ${dnsSummary.qtype} ${dnsSummary.qname} [${dnsSummary.rcode}]`
        : `${sourcePort} -> ${destinationPort} Len=${Math.max(0, udpEnd - payloadStart)}`;

      layers.push({
        id: 'transport',
        name: 'User Datagram Protocol (UDP)',
        summary: `${sourcePort} -> ${destinationPort} Len=${udpLen}`,
        start: l4Offset,
        end: payloadStart,
        color: '#10b981',
        fields: [
          { name: 'Source Port', value: String(sourcePort), start: l4Offset, end: l4Offset + 2 },
          { name: 'Destination Port', value: String(destinationPort), start: l4Offset + 2, end: l4Offset + 4 },
          { name: 'Length', value: String(udpLen), start: l4Offset + 4, end: l4Offset + 6 },
          {
            name: 'Checksum',
            value: `0x${raw.readUInt16BE(l4Offset + 6).toString(16).padStart(4, '0')} (${udpValid === true ? 'valid' : udpValid === false ? 'invalid' : 'zero/unchecked'})`,
            start: l4Offset + 6,
            end: payloadStart,
          },
        ],
      });
      byteRanges.push({ label: 'UDP', start: l4Offset, end: payloadStart, color: '#10b981' });

      if (payloadStart < udpEnd) {
        const appFields: PcapProtocolField[] = [];
        if (dnsSummary) {
          appFields.push({ name: 'Transaction ID', value: `0x${dnsSummary.transactionId.toString(16)}`, start: payloadStart, end: payloadStart + 2 });
          appFields.push({ name: 'Question', value: `${dnsSummary.qtype} ${dnsSummary.qname}`, start: payloadStart + 12, end: udpEnd });
        }
        layers.push({
          id: 'application',
          name: `${protocol} Payload`,
          summary: `${udpEnd - payloadStart} bytes`,
          start: payloadStart,
          end: udpEnd,
          color: '#ec4899',
          fields: appFields,
        });
        byteRanges.push({ label: 'Payload', start: payloadStart, end: udpEnd, color: '#ec4899' });
      }
    }
  }

  if (ipv4Valid !== null || tcpValid !== null || udpValid !== null) {
    checksumNote = truncated
      ? 'Packet truncated at capture snaplen; transport checksum omitted when truncated.'
      : 'Evaluated from captured frame bytes (NIC checksum offload can yield invalid values on local TX captures).';
  }

  let conversationId: string | null = null;
  if (addressFamily && sourceAddress !== 'unknown' && destinationAddress !== 'unknown') {
    const aKey = `${sourceAddress}:${sourcePort ?? 0}`;
    const bKey = `${destinationAddress}:${destinationPort ?? 0}`;
    const protoKey = transportLayer || networkLayer || protocol;
    conversationId = aKey <= bKey ? `${protoKey}|${aKey}|${bKey}` : `${protoKey}|${bKey}|${aKey}`;
  }

  const pkt: PcapPacket = {
    id,
    timestampMs: Math.floor(tsUs / 1000),
    timestampUs: tsUs,
    relativeTimeMs: Number(((tsUs - firstTsUs) / 1000).toFixed(3)),
    deltaTimeUs: prevTsUs !== null && tsUs >= prevTsUs ? tsUs - prevTsUs : null,
    interfaceId,
    interfaceName,
    linkLayer,
    networkLayer,
    transportLayer,
    protocol,
    protocolLabel,
    protocolHint,
    identificationBasis,
    addressFamily,
    sourceAddress,
    destinationAddress,
    sourcePort,
    destinationPort,
    length: origLen,
    capturedLength: raw.length,
    tcpFlags,
    direction: 'unknown',
    info,
    truncated,
    malformed,
    conversationId,
    dnsQueryName,
    tlsSni,
  };

  return {
    record: {
      packet: pkt,
      rawBytes: raw,
      tcpSeq,
      tcpAck,
      tcpWindow,
      tcpPayloadLen,
      tcpFlagsBits,
      dnsSummary,
    },
    layers,
    byteRanges,
    checksumStatus: {
      ipv4Valid,
      tcpValid,
      udpValid,
      note: checksumNote,
    },
  };
}

// Display Filter Expression Engine
export function validateFilterExpression(expr: string): { valid: boolean; error: string | null } {
  const s = expr.trim();
  if (!s) return { valid: true, error: null };
  try {
    compileFilterExpression(s);
    return { valid: true, error: null };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Invalid filter expression' };
  }
}

type ExprToken =
  | { type: 'LP' }
  | { type: 'RP' }
  | { type: 'AND' }
  | { type: 'OR' }
  | { type: 'NOT' }
  | { type: 'OP'; op: string }
  | { type: 'WORD'; value: string };

function tokenizeExpr(expr: string): ExprToken[] {
  const tokens: ExprToken[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LP' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RP' });
      i += 1;
      continue;
    }
    if (expr.startsWith('&&', i)) {
      tokens.push({ type: 'AND' });
      i += 2;
      continue;
    }
    if (expr.startsWith('||', i)) {
      tokens.push({ type: 'OR' });
      i += 2;
      continue;
    }
    if (expr.startsWith('==', i) || expr.startsWith('!=', i) || expr.startsWith('>=', i) || expr.startsWith('<=', i)) {
      tokens.push({ type: 'OP', op: expr.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if (ch === '>' || ch === '<' || ch === '=') {
      tokens.push({ type: 'OP', op: ch === '=' ? '==' : ch });
      i += 1;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'NOT' });
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i += 1;
      let val = '';
      while (i < expr.length && expr[i] !== q) {
        val += expr[i];
        i += 1;
      }
      if (i >= expr.length) throw new Error('Unterminated quoted string in filter expression.');
      i += 1;
      tokens.push({ type: 'WORD', value: val });
      continue;
    }
    let word = '';
    while (i < expr.length && !/[\s()!&|=<>]/.test(expr[i])) {
      word += expr[i];
      i += 1;
    }
    const low = word.toLowerCase();
    if (low === 'and') tokens.push({ type: 'AND' });
    else if (low === 'or') tokens.push({ type: 'OR' });
    else if (low === 'not') tokens.push({ type: 'NOT' });
    else if (low === 'contains' || low === 'matches') tokens.push({ type: 'OP', op: low });
    else tokens.push({ type: 'WORD', value: word });
  }
  return tokens;
}

function compileFilterExpression(expr: string): (pkt: PcapPacket) => boolean {
  const tokens = tokenizeExpr(expr);
  let idx = 0;

  function peek(): ExprToken | undefined {
    return tokens[idx];
  }
  function next(): ExprToken {
    return tokens[idx++];
  }

  function parseOr(): (pkt: PcapPacket) => boolean {
    let left = parseAnd();
    while (peek()?.type === 'OR') {
      next();
      const right = parseAnd();
      const l = left;
      left = (p) => l(p) || right(p);
    }
    return left;
  }

  function parseAnd(): (pkt: PcapPacket) => boolean {
    let left = parseNot();
    while (peek()?.type === 'AND') {
      next();
      const right = parseNot();
      const l = left;
      left = (p) => l(p) && right(p);
    }
    return left;
  }

  function parseNot(): (pkt: PcapPacket) => boolean {
    if (peek()?.type === 'NOT') {
      next();
      const inner = parseNot();
      return (p) => !inner(p);
    }
    return parsePrimary();
  }

  function evalField(fieldRaw: string, op: string, rhsRaw: string, p: PcapPacket): boolean {
    const field = fieldRaw.toLowerCase();
    const rhs = rhsRaw.toLowerCase();
    if (field === 'proto' || field === 'protocol') {
      const candidates = [p.protocol, p.protocolLabel, p.transportLayer || '', p.networkLayer || '']
        .map((x) => x.toLowerCase())
        .filter(Boolean);
      if (op === '!=') return !candidates.includes(rhs);
      if (op === 'contains' || op === 'matches') return candidates.some((c) => c.includes(rhs));
      return candidates.includes(rhs);
    }
    if (field === 'ip' || field === 'addr') {
      const s = p.sourceAddress.toLowerCase();
      const d = p.destinationAddress.toLowerCase();
      if (op === '!=') return s !== rhs && d !== rhs;
      if (op === 'contains') return s.includes(rhs) || d.includes(rhs);
      return s === rhs || d === rhs;
    }
    if (field === 'src' || field === 'src_ip' || field === 'ip.src') {
      const s = p.sourceAddress.toLowerCase();
      return op === '!=' ? s !== rhs : op === 'contains' ? s.includes(rhs) : s === rhs;
    }
    if (field === 'dst' || field === 'dst_ip' || field === 'ip.dst') {
      const d = p.destinationAddress.toLowerCase();
      return op === '!=' ? d !== rhs : op === 'contains' ? d.includes(rhs) : d === rhs;
    }
    if (field === 'port' || field === 'src_port' || field === 'dst_port' || field === 'len' || field === 'length') {
      const num = Number(rhsRaw);
      if (!Number.isFinite(num)) return false;
      const cmp = (val: number | null) => {
        if (val == null) return false;
        if (op === '==') return val === num;
        if (op === '!=') return val !== num;
        if (op === '>') return val > num;
        if (op === '>=') return val >= num;
        if (op === '<') return val < num;
        if (op === '<=') return val <= num;
        return val === num;
      };
      if (field === 'port') return cmp(p.sourcePort) || cmp(p.destinationPort);
      if (field === 'src_port') return cmp(p.sourcePort);
      if (field === 'dst_port') return cmp(p.destinationPort);
      return cmp(p.length);
    }
    if (field === 'tcp.flags' || field === 'flags') {
      const fl = (p.tcpFlags || '').toLowerCase();
      return op === '!=' ? !fl.includes(rhs) : fl.includes(rhs);
    }
    if (field === 'dns.domain' || field === 'dns' || field === 'domain') {
      const q = (p.dnsQueryName || '').toLowerCase();
      if (op === '!=') return q !== rhs;
      if (op === 'contains' || op === 'matches') return q.includes(rhs);
      return q === rhs || q.includes(rhs);
    }
    if (field === 'tls.sni' || field === 'sni') {
      const sni = (p.tlsSni || '').toLowerCase();
      return op === 'contains' ? sni.includes(rhs) : sni === rhs;
    }
    if (field === 'info') {
      const inf = p.info.toLowerCase();
      return op === '!=' ? !inf.includes(rhs) : inf.includes(rhs);
    }
    throw new Error(`Unsupported filter field "${fieldRaw}". Supported: proto, ip, src, dst, port, src_port, dst_port, len, tcp.flags, dns.domain, tls.sni, info.`);
  }

  function parsePrimary(): (pkt: PcapPacket) => boolean {
    const t = peek();
    if (!t) throw new Error('Unexpected end of filter expression.');
    if (t.type === 'LP') {
      next();
      const inner = parseOr();
      if (peek()?.type !== 'RP') throw new Error('Missing closing parenthesis ")" in filter.');
      next();
      return inner;
    }
    if (t.type === 'WORD') {
      const lhs = next() as { type: 'WORD'; value: string };
      const nextTok = peek();
      if (nextTok && nextTok.type === 'OP') {
        next();
        const rhs = peek();
        if (!rhs || rhs.type !== 'WORD') throw new Error(`Expected value after operator "${nextTok.op}".`);
        next();
        // validate field name immediately during compile
        evalField(lhs.value, nextTok.op, rhs.value, {
          id: 0,
          timestampMs: 0,
          timestampUs: 0,
          relativeTimeMs: 0,
          deltaTimeUs: null,
          interfaceId: 0,
          interfaceName: null,
          linkLayer: '',
          networkLayer: null,
          transportLayer: null,
          protocol: '',
          protocolLabel: '',
          protocolHint: null,
          identificationBasis: '',
          addressFamily: null,
          sourceAddress: '',
          destinationAddress: '',
          sourcePort: null,
          destinationPort: null,
          length: 0,
          capturedLength: 0,
          tcpFlags: null,
          direction: 'unknown',
          info: '',
          truncated: false,
          malformed: false,
          conversationId: null,
          dnsQueryName: null,
          tlsSni: null,
        });
        return (p) => evalField(lhs.value, nextTok.op, rhs.value, p);
      }
      // Bare protocol keyword like `tcp`, `udp`, `dns`, `tls`, `arp`, `icmp`, `malformed`, `truncated`
      const kw = lhs.value.toLowerCase();
      if (kw === 'malformed') return (p) => p.malformed;
      if (kw === 'truncated') return (p) => p.truncated;
      return (p) =>
        p.protocol.toLowerCase() === kw ||
        (p.transportLayer || '').toLowerCase() === kw ||
        (p.networkLayer || '').toLowerCase() === kw ||
        p.info.toLowerCase().includes(kw);
    }
    throw new Error('Unexpected token in filter expression.');
  }

  const fn = parseOr();
  if (idx < tokens.length) {
    throw new Error('Unexpected trailing tokens in filter expression.');
  }
  return fn;
}

interface StoredCapture {
  metadata: PcapFileMetadata;
  endiannessLe: boolean;
  linkType: number;
  records: InternalPacketRecord[];
  conversations: PcapConversation[];
  status: PcapAnalysisStatus;
}

export class HostPcapAnalyzer {
  private captures = new Map<string, StoredCapture>();
  private recent: PcapFileMetadata[] = [];
  private activeCaptureId: string | null = null;
  private cancelRequested = false;

  public requestCancel(): void {
    this.cancelRequested = true;
  }

  public getStatus(captureId?: string | null): PcapAnalysisStatus {
    const id = captureId || this.activeCaptureId;
    if (id && this.captures.has(id)) {
      return this.captures.get(id)!.status;
    }
    return {
      captureId: null,
      state: 'idle',
      progressPercent: 0,
      packetsProcessed: 0,
      bytesProcessed: 0,
      totalFileBytes: 0,
      filteredPacketsCount: 0,
      conversationsCount: 0,
      errorMessage: null,
      activeFilterSummary: null,
    };
  }

  public getMetadata(captureId?: string | null): PcapFileMetadata | null {
    const id = captureId || this.activeCaptureId;
    return id ? this.captures.get(id)?.metadata || null : null;
  }

  public getRecent(): PcapFileMetadata[] {
    return [...this.recent];
  }

  public closeCapture(captureId?: string | null): void {
    const id = captureId || this.activeCaptureId;
    if (!id) return;
    this.captures.delete(id);
    if (this.activeCaptureId === id) {
      const remaining = Array.from(this.captures.keys());
      this.activeCaptureId = remaining.length > 0 ? remaining[remaining.length - 1] : null;
    }
  }

  public loadFile(
    rawPath: string,
    maxFileSizeMb = 256,
    maxPackets = DEFAULT_MAX_PACKETS,
    maxMemoryMb = DEFAULT_MAX_MEMORY_MB
  ): PcapFileMetadata {
    const resolved = validateSafePath(rawPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`PCAP file not found: ${resolved}`);
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      throw new Error(`Target path is not a regular file: ${resolved}`);
    }
    const limitBytes = Math.max(1, maxFileSizeMb) * 1024 * 1024;
    if (stat.size > limitBytes) {
      throw new Error(`File size (${(stat.size / (1024 * 1024)).toFixed(1)} MB) exceeds configured limit (${maxFileSizeMb} MB).`);
    }
    const buf = fs.readFileSync(resolved);
    return this.loadFromBuffer(path.basename(resolved), resolved, buf, maxPackets, maxMemoryMb);
  }

  public loadFromBuffer(
    fileName: string,
    filePath: string,
    buf: Buffer,
    maxPackets = DEFAULT_MAX_PACKETS,
    maxMemoryMb = DEFAULT_MAX_MEMORY_MB
  ): PcapFileMetadata {
    this.cancelRequested = false;
    if (buf.length < 24) {
      throw new Error('File is too small to be a valid PCAP or PCAPNG capture.');
    }

    const captureId = `pcap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const magic = buf.readUInt32BE(0);
    const warnings: string[] = [];
    const records: InternalPacketRecord[] = [];
    const memoryLimitBytes = Math.max(16, maxMemoryMb) * 1024 * 1024;
    let allocatedBytes = 0;
    let packetLimitReached = false;
    let memoryLimitReached = false;
    let truncatedCount = 0;
    let malformedCount = 0;
    let firstTsUs: number | null = null;
    let lastTsUs: number | null = null;

    let format: 'pcap' | 'pcapng' = 'pcap';
    let endianness: 'little' | 'big' | 'mixed' = 'little';
    let precision: 'microseconds' | 'nanoseconds' | 'custom' = 'microseconds';
    let versionMajor: number | null = 2;
    let versionMinor: number | null = 4;
    let snaplen = 65535;
    let linkType = 1;
    let interfaces: PcapInterfaceInfo[] = [];
    let endiannessLe = true;

    if (magic === 0x0a0d0d0a) {
      // PCAPNG
      format = 'pcapng';
      let pos = 0;
      let secLe = true;
      let secCount = 0;
      let hasMixedEndian = false;

      while (pos + 12 <= buf.length) {
        if (this.cancelRequested) {
          throw new Error('PCAP parsing cancelled by user.');
        }
        const blockType = buf.readUInt32LE(pos);
        if (blockType === 0x0a0d0d0a) {
          // Determine section endianness via BOM at pos + 8
          if (pos + 28 > buf.length) break;
          const bomLe = buf.readUInt32LE(pos + 8);
          secLe = bomLe === 0x1a2b3c4d;
          if (secCount > 0 && secLe !== endiannessLe) hasMixedEndian = true;
          endiannessLe = secLe;
          secCount += 1;
          versionMajor = readU16(buf, pos + 12, secLe);
          versionMinor = readU16(buf, pos + 14, secLe);
          const blkLen = readU32(buf, pos + 4, secLe);
          if (blkLen < 28 || pos + blkLen > buf.length) {
            warnings.push(`Truncated PCAPNG Section Header Block at offset ${pos}.`);
            break;
          }
          pos += blkLen;
          continue;
        }

        const blkLen = readU32(buf, pos + 4, secLe);
        if (blkLen < 12 || pos + blkLen > buf.length) {
          warnings.push(`Truncated PCAPNG block type 0x${blockType.toString(16)} at offset ${pos}.`);
          break;
        }
        const tailLen = readU32(buf, pos + blkLen - 4, secLe);
        if (tailLen !== blkLen) {
          warnings.push(`PCAPNG block length mismatch at offset ${pos} (${blkLen} vs ${tailLen}); stopping safely.`);
          break;
        }

        if (blockType === 0x00000001 && blkLen >= 20) {
          // Interface Description Block
          const lt = readU16(buf, pos + 8, secLe);
          const idbSnap = readU32(buf, pos + 12, secLe);
          let ifName: string | null = null;
          let ifDesc: string | null = null;
          let tsPower = 6;
          let tsBinary = false;

          let optPos = pos + 16;
          const optEnd = pos + blkLen - 4;
          while (optPos + 4 <= optEnd) {
            const code = readU16(buf, optPos, secLe);
            const olen = readU16(buf, optPos + 2, secLe);
            optPos += 4;
            if (code === 0 || optPos + olen > optEnd) break;
            if (code === 2) ifName = buf.subarray(optPos, optPos + olen).toString('utf8').replace(/\0+$/, '');
            if (code === 3) ifDesc = buf.subarray(optPos, optPos + olen).toString('utf8').replace(/\0+$/, '');
            if (code === 9 && olen >= 1) {
              const rawRes = buf[optPos];
              tsBinary = (rawRes & 0x80) !== 0;
              tsPower = rawRes & 0x7f;
              precision = tsBinary || tsPower !== 6 ? (tsPower === 9 && !tsBinary ? 'nanoseconds' : 'custom') : 'microseconds';
            }
            const padded = (olen + 3) & ~3;
            optPos += padded;
          }

          const ifaceInfo: PcapInterfaceInfo = {
            interfaceId: interfaces.length,
            name: ifName,
            description: ifDesc,
            linkType: lt,
            linkTypeName: linkTypeName(lt),
            snaplen: idbSnap,
            tsResolPower: tsPower,
            tsResolIsBinary: tsBinary,
          };
          if (interfaces.length === 0) {
            linkType = lt;
            snaplen = idbSnap;
          }
          interfaces.push(ifaceInfo);
        } else if (blockType === 0x00000006 && blkLen >= 32) {
          // Enhanced Packet Block
          if (records.length >= maxPackets) {
            packetLimitReached = true;
            break;
          }
          const ifId = readU32(buf, pos + 8, secLe);
          const tsHigh = readU32(buf, pos + 12, secLe);
          const tsLow = readU32(buf, pos + 16, secLe);
          const capLen = readU32(buf, pos + 20, secLe);
          const origLen = readU32(buf, pos + 24, secLe);
          if (pos + 28 + capLen > pos + blkLen - 4) {
            warnings.push(`Corrupt EPB packet payload bounds at offset ${pos}.`);
            break;
          }
          const iface = interfaces[ifId];
          const tsRaw = BigInt(tsHigh) * 4294967296n + BigInt(tsLow);
          let tsUs: number;
          if (!iface || (!iface.tsResolIsBinary && iface.tsResolPower === 6)) {
            tsUs = Number(tsRaw);
          } else if (!iface.tsResolIsBinary) {
            const diff = iface.tsResolPower - 6;
            tsUs = diff >= 0 ? Number(tsRaw / BigInt(10 ** diff)) : Number(tsRaw * BigInt(10 ** -diff));
          } else {
            tsUs = Math.round((Number(tsRaw) * 1_000_000) / 2 ** iface.tsResolPower);
          }

          if (firstTsUs === null) firstTsUs = tsUs;
          const pktData = Buffer.from(buf.subarray(pos + 28, pos + 28 + capLen));
          allocatedBytes += pktData.length + 320;
          if (allocatedBytes > memoryLimitBytes) {
            memoryLimitReached = true;
            break;
          }
          const decoded = decodePacketBytes(
            records.length + 1,
            tsUs,
            firstTsUs,
            lastTsUs,
            origLen,
            pktData,
            ifId,
            iface?.name || `if${ifId}`,
            iface?.linkType ?? linkType
          );
          lastTsUs = tsUs;
          if (decoded.record.packet.truncated) truncatedCount += 1;
          if (decoded.record.packet.malformed) malformedCount += 1;
          records.push(decoded.record);
        } else if (blockType === 0x00000003 && blkLen >= 16) {
          // Simple Packet Block
          if (records.length >= maxPackets) {
            packetLimitReached = true;
            break;
          }
          const origLen = readU32(buf, pos + 8, secLe);
          const iface = interfaces[0];
          const maxPayload = blkLen - 16;
          const capLen = iface && iface.snaplen > 0 ? Math.min(origLen, iface.snaplen, maxPayload) : Math.min(origLen, maxPayload);
          const pktData = Buffer.from(buf.subarray(pos + 12, pos + 12 + capLen));
          const tsUs = lastTsUs ?? 0;
          if (firstTsUs === null) firstTsUs = tsUs;
          allocatedBytes += pktData.length + 320;
          if (allocatedBytes > memoryLimitBytes) {
            memoryLimitReached = true;
            break;
          }
          const decoded = decodePacketBytes(
            records.length + 1,
            tsUs,
            firstTsUs,
            lastTsUs,
            origLen,
            pktData,
            0,
            iface?.name || 'if0',
            iface?.linkType ?? linkType
          );
          if (decoded.record.packet.truncated) truncatedCount += 1;
          if (decoded.record.packet.malformed) malformedCount += 1;
          records.push(decoded.record);
        }

        pos += blkLen;
      }

      endianness = hasMixedEndian ? 'mixed' : secLe ? 'little' : 'big';
    } else {
      // Classic PCAP
      let isNs = false;
      if (magic === 0xa1b2c3d4) {
        endiannessLe = false;
        isNs = false;
      } else if (magic === 0xd4c3b2a1) {
        endiannessLe = true;
        isNs = false;
      } else if (magic === 0xa1b23c4d) {
        endiannessLe = false;
        isNs = true;
      } else if (magic === 0x4d3cb2a1) {
        endiannessLe = true;
        isNs = true;
      } else {
        throw new Error(`Unsupported file magic 0x${magic.toString(16).padStart(8, '0')}. Expected classic .pcap or .pcapng.`);
      }

      endianness = endiannessLe ? 'little' : 'big';
      precision = isNs ? 'nanoseconds' : 'microseconds';
      versionMajor = readU16(buf, 4, endiannessLe);
      versionMinor = readU16(buf, 6, endiannessLe);
      snaplen = readU32(buf, 16, endiannessLe);
      linkType = readU32(buf, 20, endiannessLe) & 0x0fffffff;
      interfaces = [
        {
          interfaceId: 0,
          name: 'capture0',
          description: null,
          linkType,
          linkTypeName: linkTypeName(linkType),
          snaplen,
          tsResolPower: isNs ? 9 : 6,
          tsResolIsBinary: false,
        },
      ];

      let pos = 24;
      while (pos + 16 <= buf.length) {
        if (this.cancelRequested) {
          throw new Error('PCAP parsing cancelled by user.');
        }
        if (records.length >= maxPackets) {
          packetLimitReached = true;
          break;
        }
        const tsSec = readU32(buf, pos, endiannessLe);
        const tsSub = readU32(buf, pos + 4, endiannessLe);
        const inclLen = readU32(buf, pos + 8, endiannessLe);
        const origLen = readU32(buf, pos + 12, endiannessLe);
        pos += 16;
        if (pos + inclLen > buf.length) {
          warnings.push(`Truncated trailing packet record #${records.length + 1} at file EOF.`);
          break;
        }
        const tsUs = tsSec * 1_000_000 + (isNs ? Math.floor(tsSub / 1000) : tsSub);
        if (firstTsUs === null) firstTsUs = tsUs;
        const pktData = Buffer.from(buf.subarray(pos, pos + inclLen));
        allocatedBytes += pktData.length + 320;
        if (allocatedBytes > memoryLimitBytes) {
          memoryLimitReached = true;
          break;
        }
        const decoded = decodePacketBytes(
          records.length + 1,
          tsUs,
          firstTsUs,
          lastTsUs,
          origLen,
          pktData,
          0,
          'capture0',
          linkType
        );
        lastTsUs = tsUs;
        if (decoded.record.packet.truncated) truncatedCount += 1;
        if (decoded.record.packet.malformed) malformedCount += 1;
        records.push(decoded.record);
        pos += inclLen;
      }
    }

    if (packetLimitReached) {
      warnings.push(`Stopped after reaching configured packet limit (${maxPackets.toLocaleString()} packets).`);
    }
    if (memoryLimitReached) {
      warnings.push(`Stopped after reaching configured in-memory buffer limit (${maxMemoryMb} MB).`);
    }

    const conversations = this.buildConversations(records);
    const captureStartMs = firstTsUs !== null ? Math.floor(firstTsUs / 1000) : null;
    const captureEndMs = lastTsUs !== null ? Math.floor(lastTsUs / 1000) : null;
    const durationMs =
      captureStartMs !== null && captureEndMs !== null ? Math.max(0, captureEndMs - captureStartMs) : null;

    const metadata: PcapFileMetadata = {
      captureId,
      fileName,
      filePath,
      fileSizeBytes: buf.length,
      format,
      endianness,
      timestampPrecision: precision,
      versionMajor,
      versionMinor,
      snaplen,
      linkLayer: linkTypeName(linkType),
      linkLayerType: linkType,
      interfaces,
      totalPacketsParsed: records.length,
      truncatedPacketsCount: truncatedCount,
      malformedPacketsCount: malformedCount,
      captureStartMs,
      captureEndMs,
      durationMs,
      packetLimitReached,
      memoryLimitReached,
      loadedAtMs: Date.now(),
      warnings,
      privacyNote: PRIVACY_NOTE,
    };

    const status: PcapAnalysisStatus = {
      captureId,
      state: 'completed',
      progressPercent: 100,
      packetsProcessed: records.length,
      bytesProcessed: buf.length,
      totalFileBytes: buf.length,
      filteredPacketsCount: records.length,
      conversationsCount: conversations.length,
      errorMessage: null,
      activeFilterSummary: null,
    };

    this.captures.set(captureId, {
      metadata,
      endiannessLe,
      linkType,
      records,
      conversations,
      status,
    });
    this.activeCaptureId = captureId;
    this.recent = [metadata, ...this.recent.filter((r) => r.filePath !== filePath)].slice(0, 12);
    // Keep at most 4 loaded captures in memory to stay bounded
    if (this.captures.size > 4) {
      const oldestKey = this.captures.keys().next().value;
      if (oldestKey && oldestKey !== captureId) {
        this.captures.delete(oldestKey);
      }
    }
    return metadata;
  }

  private buildConversations(records: InternalPacketRecord[]): PcapConversation[] {
    const map = new Map<
      string,
      {
        conv: PcapConversation;
        seenSeqs: Set<string>;
      }
    >();

    for (const rec of records) {
      const p = rec.packet;
      if (!p.conversationId || !p.addressFamily) continue;
      let entry = map.get(p.conversationId);
      if (!entry) {
        const aKey = `${p.sourceAddress}:${p.sourcePort ?? 0}`;
        const bKey = `${p.destinationAddress}:${p.destinationPort ?? 0}`;
        const aFirst = aKey <= bKey;
        entry = {
          conv: {
            id: p.conversationId,
            protocol: p.protocol,
            endpointA: aFirst ? p.sourceAddress : p.destinationAddress,
            portA: aFirst ? p.sourcePort : p.destinationPort,
            endpointB: aFirst ? p.destinationAddress : p.sourceAddress,
            portB: aFirst ? p.destinationPort : p.sourcePort,
            packetsAtoB: 0,
            packetsBtoA: 0,
            bytesAtoB: 0,
            bytesBtoA: 0,
            totalPackets: 0,
            totalBytes: 0,
            firstPacketId: p.id,
            lastPacketId: p.id,
            startMs: p.timestampMs,
            endMs: p.timestampMs,
            durationMs: 0,
            synCount: 0,
            finCount: 0,
            rstCount: 0,
            retransmissionCandidates: 0,
            reconstructionNote:
              'Flow direction normalized lexicographically as Endpoint A <-> Endpoint B from packet headers without assuming full OS socket state.',
          },
          seenSeqs: new Set<string>(),
        };
        map.set(p.conversationId, entry);
      }
      const c = entry.conv;
      const fromA =
        p.sourceAddress === c.endpointA && (p.sourcePort ?? null) === (c.portA ?? null);
      if (fromA) {
        c.packetsAtoB += 1;
        c.bytesAtoB += p.length;
      } else {
        c.packetsBtoA += 1;
        c.bytesBtoA += p.length;
      }
      c.totalPackets += 1;
      c.totalBytes += p.length;
      c.lastPacketId = p.id;
      if (p.timestampMs < c.startMs) c.startMs = p.timestampMs;
      if (p.timestampMs > c.endMs) c.endMs = p.timestampMs;
      c.durationMs = Math.max(0, c.endMs - c.startMs);

      if (rec.tcpFlagsBits & 0x02) c.synCount += 1;
      if (rec.tcpFlagsBits & 0x01) c.finCount += 1;
      if (rec.tcpFlagsBits & 0x04) c.rstCount += 1;
      if (rec.tcpSeq !== null && rec.tcpPayloadLen > 0) {
        const key = `${fromA ? 'A' : 'B'}:${rec.tcpSeq}:${rec.tcpPayloadLen}`;
        if (entry.seenSeqs.has(key)) {
          c.retransmissionCandidates += 1;
        } else {
          entry.seenSeqs.add(key);
        }
      }
      if (p.protocol !== c.protocol && c.protocol === 'TCP' && (p.protocol === 'TLS' || p.protocol === 'HTTP' || p.protocol === 'DNS')) {
        c.protocol = p.protocol;
      }
    }

    return Array.from(map.values())
      .map((x) => x.conv)
      .sort((a, b) => b.totalBytes - a.totalBytes);
  }

  private getCaptureOrThrow(captureId?: string | null): StoredCapture {
    const id = captureId || this.activeCaptureId;
    if (!id || !this.captures.has(id)) {
      throw new Error('No active PCAP capture is currently loaded.');
    }
    return this.captures.get(id)!;
  }

  private buildPredicate(filter?: PcapFilter | null): { valid: boolean; error: string | null; match: (pkt: PcapPacket) => boolean } {
    if (!filter) return { valid: true, error: null, match: () => true };

    let exprFn: ((p: PcapPacket) => boolean) | null = null;
    if (filter.expression && filter.expression.trim()) {
      try {
        exprFn = compileFilterExpression(filter.expression.trim());
      } catch (err: any) {
        return { valid: false, error: err?.message || 'Invalid display filter syntax', match: () => false };
      }
    }

    const searchQ = filter.search?.trim().toLowerCase() || '';
    const protoQ = filter.protocol && filter.protocol.toUpperCase() !== 'ALL' ? filter.protocol.toUpperCase() : null;
    const srcIpQ = filter.sourceIp?.trim().toLowerCase() || null;
    const dstIpQ = filter.destinationIp?.trim().toLowerCase() || null;
    const tcpFlagQ = filter.tcpFlag?.trim().toUpperCase() || null;
    const dirQ = filter.direction && filter.direction !== 'all' ? filter.direction : null;
    const dnsQ = filter.dnsDomain?.trim().toLowerCase() || null;
    const convQ = filter.conversationId?.trim() || null;

    const match = (p: PcapPacket): boolean => {
      if (exprFn && !exprFn(p)) return false;
      if (protoQ) {
        const matchesProto =
          p.protocol.toUpperCase() === protoQ ||
          (p.transportLayer || '').toUpperCase() === protoQ ||
          (p.networkLayer || '').toUpperCase() === protoQ;
        if (!matchesProto) return false;
      }
      if (srcIpQ && !p.sourceAddress.toLowerCase().includes(srcIpQ)) return false;
      if (dstIpQ && !p.destinationAddress.toLowerCase().includes(dstIpQ)) return false;
      if (filter.sourcePort != null && p.sourcePort !== filter.sourcePort) return false;
      if (filter.destinationPort != null && p.destinationPort !== filter.destinationPort) return false;
      if (tcpFlagQ && !(p.tcpFlags || '').toUpperCase().includes(tcpFlagQ)) return false;
      if (filter.minSize != null && p.length < filter.minSize) return false;
      if (filter.maxSize != null && p.length > filter.maxSize) return false;
      if (filter.startMs != null && p.timestampMs < filter.startMs) return false;
      if (filter.endMs != null && p.timestampMs > filter.endMs) return false;
      if (dirQ && p.direction !== dirQ) return false;
      if (dnsQ && !(p.dnsQueryName || '').toLowerCase().includes(dnsQ)) return false;
      if (convQ && p.conversationId !== convQ) return false;
      if (filter.malformedOnly && !p.malformed && !p.truncated) return false;
      if (searchQ) {
        const hay = `${p.id} ${p.protocol} ${p.sourceAddress} ${p.destinationAddress} ${p.sourcePort ?? ''} ${p.destinationPort ?? ''} ${p.info} ${p.dnsQueryName ?? ''} ${p.tlsSni ?? ''}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    };

    return { valid: true, error: null, match };
  }

  public validateFilter(captureId: string | null | undefined, filter: PcapFilter): PcapFilterValidationResult {
    const id = captureId || this.activeCaptureId;
    const cap = id ? this.captures.get(id) : undefined;
    const pred = this.buildPredicate(filter);
    if (!pred.valid) {
      return {
        valid: false,
        error: pred.error,
        matchedCount: 0,
        totalCount: cap ? cap.records.length : 0,
      };
    }
    if (!cap) {
      return { valid: true, error: null, matchedCount: 0, totalCount: 0 };
    }
    let matchedCount = 0;
    for (const r of cap.records) {
      if (pred.match(r.packet)) matchedCount += 1;
    }
    return {
      valid: true,
      error: null,
      matchedCount,
      totalCount: cap.records.length,
    };
  }

  public getPackets(
    captureId: string | null | undefined,
    filter: PcapFilter | null | undefined,
    offset = 0,
    limit = 200,
    sortBy = 'id',
    sortOrder: 'asc' | 'desc' = 'asc'
  ): PcapPacketPage {
    const cap = this.getCaptureOrThrow(captureId);
    const pred = this.buildPredicate(filter);
    if (!pred.valid) {
      throw new Error(pred.error || 'Invalid display filter.');
    }

    const matched = cap.records.filter((r) => pred.match(r.packet)).map((r) => r.packet);
    cap.status.filteredPacketsCount = matched.length;
    cap.status.activeFilterSummary = filter?.expression || filter?.protocol || filter?.search || null;

    const asc = sortOrder !== 'desc';
    matched.sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'timestamp':
        case 'time':
          cmp = a.timestampUs - b.timestampUs;
          break;
        case 'source':
          cmp = a.sourceAddress.localeCompare(b.sourceAddress);
          break;
        case 'destination':
          cmp = a.destinationAddress.localeCompare(b.destinationAddress);
          break;
        case 'protocol':
          cmp = a.protocol.localeCompare(b.protocol);
          break;
        case 'length':
          cmp = a.length - b.length;
          break;
        default:
          cmp = a.id - b.id;
          break;
      }
      return asc ? cmp : -cmp;
    });

    const safeOffset = Math.max(0, offset);
    const safeLimit = Math.max(1, Math.min(2000, limit));
    return {
      captureId: cap.metadata.captureId,
      totalPackets: cap.records.length,
      filteredPackets: matched.length,
      offset: safeOffset,
      limit: safeLimit,
      sortBy,
      sortOrder: asc ? 'asc' : 'desc',
      packets: matched.slice(safeOffset, safeOffset + safeLimit),
    };
  }

  public getPacketDetails(captureId: string | null | undefined, packetId: number): PcapPacketDetails {
    const cap = this.getCaptureOrThrow(captureId);
    const rec = cap.records.find((r) => r.packet.id === packetId);
    if (!rec) {
      throw new Error(`Packet #${packetId} not found in capture ${cap.metadata.captureId}.`);
    }
    const iface = cap.metadata.interfaces.find((i) => i.interfaceId === rec.packet.interfaceId);
    const firstTsUs = cap.records[0]?.packet.timestampUs ?? rec.packet.timestampUs;
    const prevRec = cap.records.find((r) => r.packet.id === packetId - 1);
    const decoded = decodePacketBytes(
      rec.packet.id,
      rec.packet.timestampUs,
      firstTsUs,
      prevRec ? prevRec.packet.timestampUs : null,
      rec.packet.length,
      rec.rawBytes,
      rec.packet.interfaceId,
      rec.packet.interfaceName,
      iface?.linkType ?? cap.linkType
    );

    const rawBytes = Array.from(rec.rawBytes);
    const rawHex = rawBytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');
    const asciiPreview = rawBytes
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');

    return {
      captureId: cap.metadata.captureId,
      packet: rec.packet,
      layers: decoded.layers,
      byteRanges: decoded.byteRanges,
      rawHex,
      rawBytes,
      asciiPreview,
      checksumStatus: decoded.checksumStatus,
      privacyNote: PRIVACY_NOTE,
    };
  }

  public getConversations(captureId?: string | null): PcapConversation[] {
    return this.getCaptureOrThrow(captureId).conversations;
  }

  public getStatistics(captureId?: string | null, filter?: PcapFilter | null): PcapStatistics {
    const cap = this.getCaptureOrThrow(captureId);
    const pred = this.buildPredicate(filter);
    if (!pred.valid) {
      throw new Error(pred.error || 'Invalid display filter.');
    }

    const totalPackets = cap.records.length;
    const totalBytes = cap.records.reduce((s, r) => s + r.packet.length, 0);
    const matched = cap.records.filter((r) => pred.match(r.packet));
    const filteredPackets = matched.length;
    const filteredBytes = matched.reduce((s, r) => s + r.packet.length, 0);

    let minSize: number | null = null;
    let maxSize: number | null = null;
    let truncatedPackets = 0;
    let malformedPackets = 0;
    const convIds = new Set<string>();
    const protoMap = new Map<string, { count: number; bytes: number }>();
    const endpointMap = new Map<
      string,
      {
        address: string;
        family: string | null;
        pSent: number;
        pRecv: number;
        bSent: number;
        bRecv: number;
        peers: Set<string>;
        protos: Set<string>;
      }
    >();

    for (const r of matched) {
      const p = r.packet;
      minSize = minSize === null ? p.length : Math.min(minSize, p.length);
      maxSize = maxSize === null ? p.length : Math.max(maxSize, p.length);
      if (p.truncated) truncatedPackets += 1;
      if (p.malformed) malformedPackets += 1;
      if (p.conversationId) convIds.add(p.conversationId);

      const pm = protoMap.get(p.protocol) || { count: 0, bytes: 0 };
      pm.count += 1;
      pm.bytes += p.length;
      protoMap.set(p.protocol, pm);

      if (p.sourceAddress !== 'unknown') {
        const e = endpointMap.get(p.sourceAddress) || {
          address: p.sourceAddress,
          family: p.addressFamily,
          pSent: 0,
          pRecv: 0,
          bSent: 0,
          bRecv: 0,
          peers: new Set<string>(),
          protos: new Set<string>(),
        };
        e.pSent += 1;
        e.bSent += p.length;
        if (p.destinationAddress !== 'unknown') e.peers.add(p.destinationAddress);
        e.protos.add(p.protocol);
        endpointMap.set(p.sourceAddress, e);
      }
      if (p.destinationAddress !== 'unknown') {
        const e = endpointMap.get(p.destinationAddress) || {
          address: p.destinationAddress,
          family: p.addressFamily,
          pSent: 0,
          pRecv: 0,
          bSent: 0,
          bRecv: 0,
          peers: new Set<string>(),
          protos: new Set<string>(),
        };
        e.pRecv += 1;
        e.bRecv += p.length;
        if (p.sourceAddress !== 'unknown') e.peers.add(p.sourceAddress);
        e.protos.add(p.protocol);
        endpointMap.set(p.destinationAddress, e);
      }
    }

    const protocols: PcapProtocolStatistics[] = Array.from(protoMap.entries())
      .map(([protocol, d]) => ({
        protocol,
        packetCount: d.count,
        byteCount: d.bytes,
        packetSharePercent: filteredPackets > 0 ? Number(((d.count / filteredPackets) * 100).toFixed(2)) : 0,
        byteSharePercent: filteredBytes > 0 ? Number(((d.bytes / filteredBytes) * 100).toFixed(2)) : 0,
        encrypted: ['TLS', 'QUIC', 'SSH'].includes(protocol)
          ? true
          : ['DNS', 'HTTP', 'ARP', 'ICMP', 'ICMPv6', 'DHCP', 'mDNS', 'NTP'].includes(protocol)
          ? false
          : null,
      }))
      .sort((a, b) => b.packetCount - a.packetCount);

    const topTalkers: PcapEndpointStatistics[] = Array.from(endpointMap.values())
      .map((e) => ({
        address: e.address,
        addressFamily: e.family,
        packetsSent: e.pSent,
        packetsReceived: e.pRecv,
        bytesSent: e.bSent,
        bytesReceived: e.bRecv,
        totalPackets: e.pSent + e.pRecv,
        totalBytes: e.bSent + e.bRecv,
        uniquePeers: e.peers.size,
        protocols: Array.from(e.protos).sort(),
      }))
      .sort((a, b) => b.totalBytes - a.totalBytes)
      .slice(0, 25);

    const startMs = matched[0]?.packet.timestampMs ?? cap.metadata.captureStartMs ?? 0;
    const endMs = matched[matched.length - 1]?.packet.timestampMs ?? cap.metadata.captureEndMs ?? startMs;
    const durationMs = Math.max(0, endMs - startMs);

    // Timeline (up to 48 buckets)
    const bucketsCount = Math.min(48, Math.max(1, matched.length > 1 ? 24 : 1));
    const bucketSpan = Math.max(1, Math.ceil((durationMs + 1) / bucketsCount));
    const tlMap = new Map<number, PcapTimelinePoint>();
    for (const r of matched) {
      const p = r.packet;
      const bIdx = Math.floor((p.timestampMs - startMs) / bucketSpan);
      const bTs = startMs + bIdx * bucketSpan;
      let pt = tlMap.get(bIdx);
      if (!pt) {
        const rel = Number(((bTs - startMs) / 1000).toFixed(2));
        pt = {
          timestampMs: bTs,
          relativeSec: rel,
          label: `${rel}s`,
          packetsCount: 0,
          bytesCount: 0,
          tcpPackets: 0,
          udpPackets: 0,
          dnsPackets: 0,
          otherPackets: 0,
        };
        tlMap.set(bIdx, pt);
      }
      pt.packetsCount += 1;
      pt.bytesCount += p.length;
      if (p.transportLayer === 'TCP') pt.tcpPackets += 1;
      else if (p.transportLayer === 'UDP') pt.udpPackets += 1;
      else pt.otherPackets += 1;
      if (p.protocol === 'DNS' || p.protocol === 'mDNS') pt.dnsPackets += 1;
    }
    const timeline = Array.from(tlMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1]);

    // TCP heuristic analytics
    let totalTcp = 0;
    let syn = 0;
    let synAck = 0;
    let fin = 0;
    let rst = 0;
    let retrans = 0;
    let dupAck = 0;
    let ooo = 0;
    let zeroWin = 0;
    let minWin: number | null = null;
    let maxWin: number | null = null;
    let sumWin = 0;
    const tcpFlowMap = new Map<
      string,
      {
        convId: string;
        a: string;
        b: string;
        seenSeqs: Set<string>;
        maxSeqDir: Record<string, number>;
        lastAckDir: Record<string, { ack: number; repeat: number }>;
        retrans: number;
        dupAck: number;
        ooo: number;
        rst: number;
      }
    >();

    for (const r of matched) {
      if (r.packet.transportLayer !== 'TCP') continue;
      totalTcp += 1;
      const f = r.tcpFlagsBits;
      if ((f & 0x02) && !(f & 0x10)) syn += 1;
      if ((f & 0x12) === 0x12) synAck += 1;
      if (f & 0x01) fin += 1;
      if (f & 0x04) rst += 1;
      if (r.tcpWindow !== null) {
        if (r.tcpWindow === 0) zeroWin += 1;
        minWin = minWin === null ? r.tcpWindow : Math.min(minWin, r.tcpWindow);
        maxWin = maxWin === null ? r.tcpWindow : Math.max(maxWin, r.tcpWindow);
        sumWin += r.tcpWindow;
      }
      if (r.packet.conversationId) {
        const cid = r.packet.conversationId;
        let flow = tcpFlowMap.get(cid);
        if (!flow) {
          flow = {
            convId: cid,
            a: `${r.packet.sourceAddress}:${r.packet.sourcePort ?? 0}`,
            b: `${r.packet.destinationAddress}:${r.packet.destinationPort ?? 0}`,
            seenSeqs: new Set<string>(),
            maxSeqDir: {},
            lastAckDir: {},
            retrans: 0,
            dupAck: 0,
            ooo: 0,
            rst: 0,
          };
          tcpFlowMap.set(cid, flow);
        }
        if (f & 0x04) flow.rst += 1;
        const dirKey = `${r.packet.sourceAddress}:${r.packet.sourcePort ?? 0}`;
        if (r.tcpSeq !== null && r.tcpPayloadLen > 0) {
          const seqKey = `${dirKey}:${r.tcpSeq}:${r.tcpPayloadLen}`;
          if (flow.seenSeqs.has(seqKey)) {
            retrans += 1;
            flow.retrans += 1;
          } else {
            flow.seenSeqs.add(seqKey);
            const prevMax = flow.maxSeqDir[dirKey];
            if (prevMax !== undefined && r.tcpSeq < prevMax) {
              ooo += 1;
              flow.ooo += 1;
            } else {
              flow.maxSeqDir[dirKey] = r.tcpSeq;
            }
          }
        }
        if ((f & 0x10) && r.tcpPayloadLen === 0 && !(f & 0x02) && !(f & 0x01) && !(f & 0x04) && r.tcpAck !== null) {
          const prevAck = flow.lastAckDir[dirKey];
          if (prevAck && prevAck.ack === r.tcpAck) {
            prevAck.repeat += 1;
            if (prevAck.repeat >= 2) {
              dupAck += 1;
              flow.dupAck += 1;
            }
          } else {
            flow.lastAckDir[dirKey] = { ack: r.tcpAck, repeat: 1 };
          }
        }
      }
    }

    const flaggedFlows = Array.from(tcpFlowMap.values())
      .filter((fl) => fl.retrans > 0 || fl.dupAck > 0 || fl.ooo > 0 || fl.rst > 0)
      .map((fl) => ({
        conversationId: fl.convId,
        endpointA: fl.a,
        endpointB: fl.b,
        retransmissionCandidates: fl.retrans,
        duplicateAckCandidates: fl.dupAck,
        outOfOrderCandidates: fl.ooo,
        rstCount: fl.rst,
      }))
      .sort((a, b) => b.retransmissionCandidates + b.rstCount - (a.retransmissionCandidates + a.rstCount))
      .slice(0, 20);

    const tcpAnalytics: PcapTcpAnalytics = {
      totalTcpPackets: totalTcp,
      tcpConversations: tcpFlowMap.size,
      synPackets: syn,
      synAckPackets: synAck,
      finPackets: fin,
      rstPackets: rst,
      retransmissionCandidates: retrans,
      duplicateAckCandidates: dupAck,
      outOfOrderCandidates: ooo,
      zeroWindowEvents: zeroWin,
      minWindowSize: minWin,
      avgWindowSize: totalTcp > 0 ? Number((sumWin / totalTcp).toFixed(1)) : null,
      maxWindowSize: maxWin,
      heuristicDisclaimer:
        'Retransmission, duplicate-ACK, and out-of-order counts are inferred heuristically from observed sequence/ACK transitions and may reflect asymmetric routing or capture gaps.',
      flaggedFlows,
    };

    // DNS analytics
    let totalDns = 0;
    let dnsQueries = 0;
    let dnsResponses = 0;
    let matchedPairs = 0;
    let nxdomain = 0;
    let servfail = 0;
    const pendingQueries = new Map<string, InternalPacketRecord>();
    const txRows: PcapDnsAnalytics['transactions'] = [];
    const domainAgg = new Map<string, { q: number; r: number; nx: number; fail: number }>();
    const qtypeCounts = new Map<string, number>();
    const rtts: number[] = [];

    for (const r of matched) {
      if (!r.dnsSummary) continue;
      totalDns += 1;
      const d = r.dnsSummary;
      qtypeCounts.set(d.qtype, (qtypeCounts.get(d.qtype) || 0) + 1);
      const dom = domainAgg.get(d.qname) || { q: 0, r: 0, nx: 0, fail: 0 };

      if (!d.isResponse) {
        dnsQueries += 1;
        dom.q += 1;
        const k = `${d.transactionId}:${d.qname.toLowerCase()}`;
        pendingQueries.set(k, r);
        txRows.push({
          packetId: r.packet.id,
          responsePacketId: null,
          transactionId: d.transactionId,
          domain: d.qname,
          queryType: d.qtype,
          responseCode: null,
          rttMs: null,
          sourceAddress: r.packet.sourceAddress,
          destinationAddress: r.packet.destinationAddress,
          timestampMs: r.packet.timestampMs,
        });
      } else {
        dnsResponses += 1;
        dom.r += 1;
        if (d.rcode === 'NXDOMAIN') {
          nxdomain += 1;
          dom.nx += 1;
        } else if (d.rcode !== 'NOERROR') {
          servfail += 1;
          dom.fail += 1;
        }
        const k = `${d.transactionId}:${d.qname.toLowerCase()}`;
        const qRec = pendingQueries.get(k);
        if (qRec) {
          matchedPairs += 1;
          pendingQueries.delete(k);
          const rtt = Number(((r.packet.timestampUs - qRec.packet.timestampUs) / 1000).toFixed(3));
          if (rtt >= 0) rtts.push(rtt);
          const row = txRows.find((t) => t.packetId === qRec.packet.id);
          if (row) {
            row.responsePacketId = r.packet.id;
            row.responseCode = d.rcode;
            row.rttMs = rtt >= 0 ? rtt : null;
          }
        }
      }
      domainAgg.set(d.qname, dom);
    }

    rtts.sort((a, b) => a - b);
    const dnsAnalytics: PcapDnsAnalytics = {
      totalDnsPackets: totalDns,
      queriesCount: dnsQueries,
      responsesCount: dnsResponses,
      matchedPairsCount: matchedPairs,
      unmatchedQueriesCount: Math.max(0, dnsQueries - matchedPairs),
      nxdomainCount: nxdomain,
      servfailCount: servfail,
      minRttMs: rtts.length > 0 ? rtts[0] : null,
      medianRttMs: rtts.length > 0 ? rtts[Math.floor(rtts.length / 2)] : null,
      avgRttMs: rtts.length > 0 ? Number((rtts.reduce((s, v) => s + v, 0) / rtts.length).toFixed(3)) : null,
      maxRttMs: rtts.length > 0 ? rtts[rtts.length - 1] : null,
      topDomains: Array.from(domainAgg.entries())
        .map(([domain, v]) => ({
          domain,
          queryCount: v.q,
          responseCount: v.r,
          nxdomainCount: v.nx,
          failureCount: v.fail,
        }))
        .sort((a, b) => b.queryCount - a.queryCount)
        .slice(0, 20),
      queryTypes: Array.from(qtypeCounts.entries())
        .map(([qtype, count]) => ({ qtype, count }))
        .sort((a, b) => b.count - a.count),
      transactions: txRows.slice(0, 100),
    };

    return {
      captureId: cap.metadata.captureId,
      totalPackets,
      filteredPackets,
      totalBytes,
      filteredBytes,
      averagePacketSize: filteredPackets > 0 ? Number((filteredBytes / filteredPackets).toFixed(1)) : 0,
      minPacketSize: minSize,
      maxPacketSize: maxSize,
      durationMs,
      packetsPerSec: durationMs > 0 ? Number(((filteredPackets * 1000) / durationMs).toFixed(2)) : null,
      bytesPerSec: durationMs > 0 ? Number(((filteredBytes * 1000) / durationMs).toFixed(2)) : null,
      truncatedPackets,
      malformedPackets,
      conversationsCount: convIds.size,
      uniqueEndpointsCount: endpointMap.size,
      protocols,
      topTalkers,
      timeline,
      tcpAnalytics,
      dnsAnalytics,
    };
  }

  public exportSubsetBuffer(
    options: PcapExportOptions,
    filter?: PcapFilter | null
  ): { buffer: Buffer; count: number; mime: string; ext: string } {
    const cap = this.getCaptureOrThrow(options.captureId);
    let selected: InternalPacketRecord[];
    if (options.scope === 'selected') {
      const idSet = new Set(options.selectedPacketIds || []);
      selected = cap.records.filter((r) => idSet.has(r.packet.id));
    } else if (options.scope === 'conversation') {
      if (!options.conversationId) {
        throw new Error('conversationId is required when exporting conversation scope.');
      }
      selected = cap.records.filter((r) => r.packet.conversationId === options.conversationId);
    } else if (options.scope === 'filtered') {
      const pred = this.buildPredicate(filter);
      if (!pred.valid) throw new Error(pred.error || 'Invalid display filter.');
      selected = cap.records.filter((r) => pred.match(r.packet));
    } else {
      selected = cap.records;
    }

    if (options.format === 'csv') {
      const header = 'No,TimestampUs,RelativeMs,Protocol,Source,SourcePort,Destination,DestinationPort,Length,CapturedLength,TcpFlags,Info';
      const rows = selected.map((r) => {
        const p = r.packet;
        return [
          p.id,
          p.timestampUs,
          p.relativeTimeMs,
          csvEscape(p.protocol),
          csvEscape(p.sourceAddress),
          p.sourcePort ?? '',
          csvEscape(p.destinationAddress),
          p.destinationPort ?? '',
          p.length,
          p.capturedLength,
          csvEscape(p.tcpFlags ?? ''),
          csvEscape(p.info),
        ].join(',');
      });
      const buf = Buffer.from([header, ...rows].join('\n'), 'utf8');
      return { buffer: buf, count: selected.length, mime: 'text/csv; charset=utf-8', ext: 'csv' };
    }

    if (options.format === 'json') {
      const payload = {
        capture: cap.metadata,
        scope: options.scope,
        exportedCount: selected.length,
        packets: selected.map((r) => r.packet),
      };
      const buf = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
      return { buffer: buf, count: selected.length, mime: 'application/json; charset=utf-8', ext: 'json' };
    }

    if (options.format === 'pcapng') {
      const parts: Buffer[] = [];
      const shb = Buffer.alloc(28);
      shb.writeUInt32LE(0x0a0d0d0a, 0);
      shb.writeUInt32LE(28, 4);
      shb.writeUInt32LE(0x1a2b3c4d, 8);
      shb.writeUInt16LE(1, 12);
      shb.writeUInt16LE(0, 14);
      shb.writeBigInt64LE(-1n, 16);
      shb.writeUInt32LE(28, 24);
      parts.push(shb);

      const idb = Buffer.alloc(20);
      idb.writeUInt32LE(0x00000001, 0);
      idb.writeUInt32LE(20, 4);
      idb.writeUInt16LE(cap.linkType & 0xffff, 8);
      idb.writeUInt16LE(0, 10);
      idb.writeUInt32LE(cap.metadata.snaplen || 65535, 12);
      idb.writeUInt32LE(20, 16);
      parts.push(idb);

      for (const r of selected) {
        const capLen = r.rawBytes.length;
        const padLen = (4 - (capLen % 4)) % 4;
        const blkLen = 32 + capLen + padLen;
        const epb = Buffer.alloc(blkLen);
        epb.writeUInt32LE(0x00000006, 0);
        epb.writeUInt32LE(blkLen, 4);
        epb.writeUInt32LE(0, 8);
        const tsBig = BigInt(r.packet.timestampUs);
        epb.writeUInt32LE(Number((tsBig >> 32n) & 0xffffffffn), 12);
        epb.writeUInt32LE(Number(tsBig & 0xffffffffn), 16);
        epb.writeUInt32LE(capLen, 20);
        epb.writeUInt32LE(r.packet.length, 24);
        r.rawBytes.copy(epb, 28);
        epb.writeUInt32LE(blkLen, blkLen - 4);
        parts.push(epb);
      }
      return {
        buffer: Buffer.concat(parts),
        count: selected.length,
        mime: 'application/x-pcapng',
        ext: 'pcapng',
      };
    }

    // Classic PCAP LE microsecond export
    const gh = Buffer.alloc(24);
    writeU32(gh, 0xa1b2c3d4, 0, true);
    writeU16(gh, 2, 4, true);
    writeU16(gh, 4, 6, true);
    gh.writeInt32LE(0, 8);
    writeU32(gh, 0, 12, true);
    writeU32(gh, cap.metadata.snaplen || 65535, 16, true);
    writeU32(gh, cap.linkType, 20, true);
    const chunks: Buffer[] = [gh];
    for (const r of selected) {
      const ph = Buffer.alloc(16);
      const sec = Math.floor(r.packet.timestampUs / 1_000_000);
      const usec = r.packet.timestampUs % 1_000_000;
      writeU32(ph, sec, 0, true);
      writeU32(ph, usec, 4, true);
      writeU32(ph, r.rawBytes.length, 8, true);
      writeU32(ph, r.packet.length, 12, true);
      chunks.push(ph, r.rawBytes);
    }
    return {
      buffer: Buffer.concat(chunks),
      count: selected.length,
      mime: 'application/vnd.tcpdump.pcap',
      ext: 'pcap',
    };
  }

  public exportToFile(options: PcapExportOptions, filter?: PcapFilter | null): PcapExportResult {
    try {
      if (!options.filePath) throw new Error('filePath is required.');
      const resolved = validateSafePath(options.filePath);
      const exported = this.exportSubsetBuffer(options, filter);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, exported.buffer);
      return {
        success: true,
        format: options.format,
        scope: options.scope,
        filePath: resolved,
        exportedCount: exported.count,
        bytesWritten: exported.buffer.length,
        error: null,
      };
    } catch (err: any) {
      return {
        success: false,
        format: options.format,
        scope: options.scope,
        filePath: options.filePath ?? null,
        exportedCount: 0,
        bytesWritten: 0,
        error: err?.message || 'Export failed',
      };
    }
  }
}

export const hostPcapAnalyzer = new HostPcapAnalyzer();
