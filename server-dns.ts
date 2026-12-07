import { ChildProcessWithoutNullStreams, execFile, spawn } from 'child_process';
import dgram from 'dgram';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import type { NetworkInterface } from './src/types/network';
import type {
  DnsCacheEntry,
  DnsCacheInfo,
  DnsDiagnosticItem,
  DnsDiagnosticsReport,
  DnsDomainAnalytics,
  DnsDomainCount,
  DnsDomainDetails,
  DnsExportResult,
  DnsHistoryResponse,
  DnsMessageSummary,
  DnsMonitoringState,
  DnsMonitoringStatus,
  DnsObservationSource,
  DnsPerformanceMetrics,
  DnsPrivacySettings,
  DnsQueryFilter,
  DnsQuestionRecord,
  DnsResourceRecord,
  DnsResponseTimePoint,
  DnsServer,
  DnsServerConfiguration,
  DnsServerLatency,
  DnsServerRole,
  DnsStatistics,
  DnsTransaction,
  DnsTransactionDetails,
  DnsTransactionStatus,
  DnsTransport,
} from './src/types/dns';
import type { HostPacketMonitor } from './server-packet';

const MAX_DNS_COMPRESSION_JUMPS = 16;
const MAX_DNS_NAME_LEN = 255;
const SLOW_QUERY_THRESHOLD_MS = 200;
const PENDING_TIMEOUT_MS = 5000;

const PYTHON_DNS_AF_PACKET_WORKER = `
import socket, struct, sys, time, signal

iface = sys.argv[1]
running = True
def stop_handler(_sig, _frame):
    global running
    running = False

signal.signal(signal.SIGTERM, stop_handler)
signal.signal(signal.SIGINT, stop_handler)

try:
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.ntohs(0x0003))
    s.bind((iface, 0))
    s.settimeout(0.2)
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

try:
    while running:
        try:
            data, addr = s.recvfrom(4096)
        except socket.timeout:
            continue
        except OSError as e:
            msg = ("interface_disconnected|" + str(e)).encode("utf-8", "replace")
            sys.stdout.buffer.write(struct.pack("<BI", 3, len(msg)) + msg)
            sys.stdout.buffer.flush()
            break
        ts_us = time.time_ns() // 1000
        hatype = addr[3] if len(addr) > 3 else 1
        dlt = 12 if hatype == 65534 else 1
        cap = data[:2048]
        header = struct.pack("<BQIH", 1, ts_us, len(cap), dlt)
        sys.stdout.buffer.write(header + cap)
        sys.stdout.buffer.flush()
finally:
    try:
        s.close()
    except Exception:
        pass
`;

export function dnsTypeName(qtype: number): string {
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
    case 41:
      return 'OPT';
    case 43:
      return 'DS';
    case 46:
      return 'RRSIG';
    case 47:
      return 'NSEC';
    case 48:
      return 'DNSKEY';
    case 52:
      return 'TLSA';
    case 64:
      return 'SVCB';
    case 65:
      return 'HTTPS';
    case 255:
      return 'ANY';
    case 257:
      return 'CAA';
    default:
      return `TYPE${qtype}`;
  }
}

export function dnsClassName(qclass: number): string {
  switch (qclass) {
    case 1:
      return 'IN';
    case 3:
      return 'CH';
    case 4:
      return 'HS';
    case 254:
      return 'NONE';
    case 255:
      return 'ANY';
    default:
      return `CLASS${qclass}`;
  }
}

export function dnsRcodeName(code: number): string {
  switch (code) {
    case 0:
      return 'NOERROR';
    case 1:
      return 'FORMERR';
    case 2:
      return 'SERVFAIL';
    case 3:
      return 'NXDOMAIN';
    case 4:
      return 'NOTIMP';
    case 5:
      return 'REFUSED';
    case 6:
      return 'YXDOMAIN';
    case 7:
      return 'YXRRSET';
    case 8:
      return 'NXRRSET';
    case 9:
      return 'NOTAUTH';
    case 10:
      return 'NOTZONE';
    case 16:
      return 'BADVERS';
    default:
      return `RCODE${code}`;
  }
}

export function dnsOpcodeName(code: number): string {
  switch (code) {
    case 0:
      return 'QUERY';
    case 1:
      return 'IQUERY';
    case 2:
      return 'STATUS';
    case 4:
      return 'NOTIFY';
    case 5:
      return 'UPDATE';
    default:
      return `OPCODE${code}`;
  }
}

export function extractTld(domain: string): string {
  const trimmed = domain.trim().replace(/\.+$/, '');
  if (!trimmed || trimmed === '.') return 'root';
  const idx = trimmed.lastIndexOf('.');
  if (idx < 0 || idx === trimmed.length - 1) return trimmed.toLowerCase();
  return trimmed.slice(idx + 1).toLowerCase();
}

function sanitizeLabel(buf: Buffer): string {
  let out = '';
  for (let i = 0; i < buf.length; i += 1) {
    const b = buf[i];
    if (b >= 0x21 && b <= 0x7e) out += String.fromCharCode(b);
    else if (b === 0x20) out += '_';
    else out += `\\${String(b).padStart(3, '0')}`;
  }
  return out;
}

function sanitizeTxt(buf: Buffer): string {
  let out = '';
  for (let i = 0; i < buf.length; i += 1) {
    const b = buf[i];
    out += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
  }
  return out;
}

export function readDnsName(msg: Buffer, start: number): { name: string; nextOffset: number } | null {
  if (start < 0 || start >= msg.length) return null;

  const labels: string[] = [];
  let pos = start;
  let nextOffsetAfterName: number | null = null;
  let jumps = 0;
  let totalLen = 0;
  const visited = new Set<number>();

  while (true) {
    if (pos >= msg.length) return null;
    const lenByte = msg[pos];

    if ((lenByte & 0xc0) === 0xc0) {
      if (pos + 1 >= msg.length) return null;
      const ptr = ((lenByte & 0x3f) << 8) | msg[pos + 1];
      if (ptr >= msg.length) return null;
      if (visited.has(ptr) || ptr === pos) return null;
      visited.add(pos);
      jumps += 1;
      if (jumps > MAX_DNS_COMPRESSION_JUMPS) return null;
      if (nextOffsetAfterName === null) {
        nextOffsetAfterName = pos + 2;
      }
      pos = ptr;
      continue;
    }

    if ((lenByte & 0xc0) !== 0) return null;

    if (lenByte === 0) {
      if (nextOffsetAfterName === null) {
        nextOffsetAfterName = pos + 1;
      }
      break;
    }

    const labelLen = lenByte;
    if (labelLen > 63 || pos + 1 + labelLen > msg.length) return null;
    totalLen += labelLen + 1;
    if (totalLen > MAX_DNS_NAME_LEN) return null;

    labels.push(sanitizeLabel(msg.subarray(pos + 1, pos + 1 + labelLen)));
    pos += 1 + labelLen;
  }

  return {
    name: labels.length === 0 ? '.' : labels.join('.').toLowerCase(),
    nextOffset: nextOffsetAfterName ?? pos + 1,
  };
}

function hexPreview(buf: Buffer, limit = 24): string {
  const slice = buf.subarray(0, limit);
  const parts: string[] = [];
  for (let i = 0; i < slice.length; i += 1) {
    parts.push(slice[i].toString(16).padStart(2, '0'));
  }
  return buf.length > limit ? `${parts.join(' ')} ...` : parts.join(' ');
}

function formatIpv6Bytes(buf: Buffer): string {
  const groups: string[] = [];
  for (let i = 0; i < 16; i += 2) {
    groups.push(buf.readUInt16BE(i).toString(16));
  }
  return groups.join(':').replace(/(^|:)0(:0)+(:|$)/, '::');
}

function decodeRdata(
  msg: Buffer,
  rtype: number,
  rdataStart: number,
  rdlength: number
): { summary: string; rawHex: string | null } {
  const end = rdataStart + rdlength;
  if (end > msg.length) return { summary: '<truncated RDATA>', rawHex: null };
  const rdata = msg.subarray(rdataStart, end);

  if (rtype === 1 && rdlength === 4) {
    return { summary: `${rdata[0]}.${rdata[1]}.${rdata[2]}.${rdata[3]}`, rawHex: null };
  }
  if (rtype === 28 && rdlength === 16) {
    return { summary: formatIpv6Bytes(rdata), rawHex: null };
  }
  if (rtype === 2 || rtype === 5 || rtype === 12) {
    const parsed = readDnsName(msg, rdataStart);
    return parsed
      ? { summary: parsed.name, rawHex: null }
      : { summary: `<malformed name (${rdlength} B)>`, rawHex: hexPreview(rdata) };
  }
  if (rtype === 15 && rdlength >= 3) {
    const pref = rdata.readUInt16BE(0);
    const exch = readDnsName(msg, rdataStart + 2);
    return exch
      ? { summary: `${pref} ${exch.name}`, rawHex: null }
      : { summary: `pref ${pref} <malformed>`, rawHex: hexPreview(rdata) };
  }
  if (rtype === 16) {
    let idx = 0;
    const parts: string[] = [];
    while (idx < rdata.length) {
      const slen = rdata[idx];
      idx += 1;
      if (idx + slen > rdata.length) break;
      parts.push(sanitizeTxt(rdata.subarray(idx, idx + slen)));
      idx += slen;
    }
    if (parts.length > 0) {
      const joined = parts.join(' ');
      return {
        summary: `"${joined.length > 160 ? `${joined.slice(0, 160)}...` : joined}"`,
        rawHex: null,
      };
    }
  }
  if (rtype === 6) {
    const mname = readDnsName(msg, rdataStart);
    const rname = mname ? readDnsName(msg, mname.nextOffset) : null;
    if (mname && rname && rname.nextOffset + 20 <= end) {
      const serial = msg.readUInt32BE(rname.nextOffset);
      return { summary: `${mname.name} ${rname.name} (serial ${serial})`, rawHex: null };
    }
  }
  if (rtype === 33 && rdlength >= 7) {
    const prio = rdata.readUInt16BE(0);
    const weight = rdata.readUInt16BE(2);
    const port = rdata.readUInt16BE(4);
    const target = readDnsName(msg, rdataStart + 6);
    if (target) return { summary: `${prio} ${weight} ${port} ${target.name}`, rawHex: null };
  }
  if (rtype === 257 && rdlength >= 2) {
    const flags = rdata[0];
    const tagLen = rdata[1];
    if (2 + tagLen <= rdata.length) {
      const tag = sanitizeTxt(rdata.subarray(2, 2 + tagLen));
      const val = sanitizeTxt(rdata.subarray(2 + tagLen));
      return { summary: `${flags} ${tag} "${val}"`, rawHex: null };
    }
  }
  if ((rtype === 64 || rtype === 65) && rdlength >= 3) {
    const prio = rdata.readUInt16BE(0);
    const target = readDnsName(msg, rdataStart + 2);
    if (target) {
      return {
        summary: `priority=${prio} target=${target.name}`,
        rawHex: end > target.nextOffset ? hexPreview(msg.subarray(target.nextOffset, end)) : null,
      };
    }
  }
  return {
    summary: `${dnsTypeName(rtype)} (${rdlength} B)`,
    rawHex: hexPreview(rdata, 32),
  };
}

export function parseDnsPayload(payload: Buffer): DnsMessageSummary | null {
  if (!payload || payload.length < 12) return null;

  const transactionId = payload.readUInt16BE(0);
  const flags = payload.readUInt16BE(2);
  const qdCount = payload.readUInt16BE(4);
  const anCount = payload.readUInt16BE(6);
  const nsCount = payload.readUInt16BE(8);
  const arCount = payload.readUInt16BE(10);

  if (qdCount > 256 || anCount > 256 || nsCount > 256 || arCount > 256) {
    return null;
  }

  const isResponse = (flags & 0x8000) !== 0;
  const opcode = dnsOpcodeName((flags >> 11) & 0x0f);
  const authoritativeAnswer = (flags & 0x0400) !== 0;
  const truncated = (flags & 0x0200) !== 0;
  const recursionDesired = (flags & 0x0100) !== 0;
  const recursionAvailable = (flags & 0x0080) !== 0;
  let rcodeValue = flags & 0x000f;

  let offset = 12;
  const questions: DnsQuestionRecord[] = [];
  for (let i = 0; i < qdCount; i += 1) {
    if (offset >= payload.length) {
      if (truncated) break;
      return null;
    }
    const qname = readDnsName(payload, offset);
    if (!qname || qname.nextOffset + 4 > payload.length) {
      if (truncated) break;
      return null;
    }
    const qtypeCode = payload.readUInt16BE(qname.nextOffset);
    const qclassCode = payload.readUInt16BE(qname.nextOffset + 2);
    questions.push({
      name: qname.name,
      qtype: dnsTypeName(qtypeCode),
      qtypeCode,
      qclass: dnsClassName(qclassCode),
      qclassCode,
    });
    offset = qname.nextOffset + 4;
  }

  const parseSection = (count: number): DnsResourceRecord[] | null => {
    const out: DnsResourceRecord[] = [];
    for (let i = 0; i < count; i += 1) {
      if (offset >= payload.length) {
        if (truncated) break;
        return null;
      }
      const rname = readDnsName(payload, offset);
      if (!rname || rname.nextOffset + 10 > payload.length) {
        if (truncated) break;
        return null;
      }
      const rtypeCode = payload.readUInt16BE(rname.nextOffset);
      const rclassCode = payload.readUInt16BE(rname.nextOffset + 2);
      const ttl = payload.readUInt32BE(rname.nextOffset + 4);
      const rdlength = payload.readUInt16BE(rname.nextOffset + 8);
      const rdataStart = rname.nextOffset + 10;
      const rdataEnd = rdataStart + rdlength;
      if (rdataEnd > payload.length) {
        if (truncated) break;
        return null;
      }
      const decoded =
        rtypeCode === 41
          ? {
              summary: `EDNS0 UDP payload=${rclassCode}, ext=0x${ttl.toString(16)}`,
              rawHex: null,
            }
          : decodeRdata(payload, rtypeCode, rdataStart, rdlength);

      out.push({
        name: rname.name,
        rtype: dnsTypeName(rtypeCode),
        rtypeCode,
        rclass: rtypeCode === 41 ? 'EDNS' : dnsClassName(rclassCode),
        rclassCode,
        ttl,
        rdlength,
        summary: decoded.summary,
        rawHex: decoded.rawHex,
      });
      offset = rdataEnd;
    }
    return out;
  };

  const answers = parseSection(anCount);
  if (!answers) return null;
  const authority = parseSection(nsCount);
  if (!authority) return null;
  const additional = parseSection(arCount);
  if (!additional) return null;

  const opt = additional.find((a) => a.rtypeCode === 41);
  if (opt) {
    rcodeValue |= ((opt.ttl >>> 24) & 0xff) << 4;
  }

  return {
    transactionId,
    isResponse,
    opcode,
    authoritativeAnswer,
    truncated,
    recursionDesired,
    recursionAvailable,
    rcode: dnsRcodeName(rcodeValue),
    rcodeValue,
    qdCount,
    anCount,
    nsCount,
    arCount,
    packetSizeBytes: payload.length,
    questions,
    answers,
    authority,
    additional,
  };
}

export interface ExtractedWireDns {
  srcIp: string;
  dstIp: string;
  srcPort: number;
  dstPort: number;
  transport: DnsTransport;
  message: DnsMessageSummary;
}

export function extractDnsMessagesFromFrame(
  dlt: number,
  frame: Buffer,
  knownPorts: number[] = [53]
): ExtractedWireDns[] {
  let l3Offset = 0;
  let etherType: number | null = null;

  if (dlt === 1) {
    if (frame.length < 14) return [];
    etherType = frame.readUInt16BE(12);
    l3Offset = 14;
    for (let i = 0; i < 2; i += 1) {
      if (etherType === 0x8100 || etherType === 0x88a8) {
        if (frame.length < l3Offset + 4) return [];
        etherType = frame.readUInt16BE(l3Offset + 2);
        l3Offset += 4;
      } else {
        break;
      }
    }
  } else if (dlt === 12 || dlt === 101) {
    if (frame.length < 1) return [];
    const ver = frame[0] >> 4;
    etherType = ver === 4 ? 0x0800 : ver === 6 ? 0x86dd : null;
  } else if (dlt === 0 || dlt === 108) {
    if (frame.length < 4) return [];
    const le = frame.readUInt32LE(0);
    const fam = le <= 64 ? le : frame.readUInt32BE(0);
    etherType = fam === 2 ? 0x0800 : fam === 10 || fam === 24 || fam === 28 || fam === 30 ? 0x86dd : null;
    l3Offset = 4;
  } else if (dlt === 113) {
    if (frame.length < 16) return [];
    etherType = frame.readUInt16BE(14);
    l3Offset = 16;
  } else if (dlt === 276) {
    if (frame.length < 20) return [];
    etherType = frame.readUInt16BE(0);
    l3Offset = 20;
  }

  if (etherType === null || l3Offset >= frame.length) return [];

  let srcIp = '';
  let dstIp = '';
  let proto = 0;
  let l4Offset = 0;
  let l3End = frame.length;

  if (etherType === 0x0800) {
    if (frame.length < l3Offset + 20) return [];
    const ver = frame[l3Offset] >> 4;
    const ihl = (frame[l3Offset] & 0x0f) * 4;
    if (ver !== 4 || ihl < 20 || frame.length < l3Offset + ihl) return [];
    const totalLen = frame.readUInt16BE(l3Offset + 2);
    const frag = frame.readUInt16BE(l3Offset + 6) & 0x1fff;
    if (frag !== 0) return [];
    proto = frame[l3Offset + 9];
    srcIp = `${frame[l3Offset + 12]}.${frame[l3Offset + 13]}.${frame[l3Offset + 14]}.${frame[l3Offset + 15]}`;
    dstIp = `${frame[l3Offset + 16]}.${frame[l3Offset + 17]}.${frame[l3Offset + 18]}.${frame[l3Offset + 19]}`;
    l4Offset = l3Offset + ihl;
    l3End = Math.min(frame.length, l3Offset + totalLen);
  } else if (etherType === 0x86dd) {
    if (frame.length < l3Offset + 40) return [];
    const ver = frame[l3Offset] >> 4;
    if (ver !== 6) return [];
    const payloadLen = frame.readUInt16BE(l3Offset + 4);
    proto = frame[l3Offset + 6];
    srcIp = formatIpv6Bytes(frame.subarray(l3Offset + 8, l3Offset + 24));
    dstIp = formatIpv6Bytes(frame.subarray(l3Offset + 24, l3Offset + 40));
    l4Offset = l3Offset + 40;
    l3End = Math.min(frame.length, l4Offset + payloadLen);
    for (let i = 0; i < 8; i += 1) {
      if (![0, 43, 44, 51, 60, 135, 139, 140].includes(proto)) break;
      if (proto === 44) {
        if (l4Offset + 8 > l3End) return [];
        const fragOff = frame.readUInt16BE(l4Offset + 2) >> 3;
        if (fragOff !== 0) return [];
        proto = frame[l4Offset];
        l4Offset += 8;
      } else {
        if (l4Offset + 2 > l3End) return [];
        const nh = frame[l4Offset];
        const extLen = (frame[l4Offset + 1] + 1) * 8;
        if (l4Offset + extLen > l3End) return [];
        proto = nh;
        l4Offset += extLen;
      }
    }
  } else {
    return [];
  }

  const isDnsPort = (p: number) => p === 53 || knownPorts.includes(p);

  if (proto === 17) {
    if (l4Offset + 8 > l3End) return [];
    const srcPort = frame.readUInt16BE(l4Offset);
    const dstPort = frame.readUInt16BE(l4Offset + 2);
    if (!isDnsPort(srcPort) && !isDnsPort(dstPort)) return [];
    const udpLen = frame.readUInt16BE(l4Offset + 4);
    const start = l4Offset + 8;
    const end = udpLen >= 8 ? Math.min(l3End, l4Offset + udpLen) : l3End;
    if (start >= end) return [];
    const msg = parseDnsPayload(frame.subarray(start, end));
    if (msg && (msg.qdCount > 0 || msg.answers.length > 0)) {
      return [{ srcIp, dstIp, srcPort, dstPort, transport: 'UDP', message: msg }];
    }
    return [];
  }

  if (proto === 6) {
    if (l4Offset + 20 > l3End) return [];
    const srcPort = frame.readUInt16BE(l4Offset);
    const dstPort = frame.readUInt16BE(l4Offset + 2);
    if (!isDnsPort(srcPort) && !isDnsPort(dstPort)) return [];
    const dataOff = (frame[l4Offset + 12] >> 4) * 4;
    if (dataOff < 20 || l4Offset + dataOff >= l3End) return [];
    const tcpPayload = frame.subarray(l4Offset + dataOff, l3End);
    const out: ExtractedWireDns[] = [];
    let pos = 0;
    while (pos + 2 < tcpPayload.length) {
      const mlen = tcpPayload.readUInt16BE(pos);
      if (mlen < 12 || pos + 2 + mlen > tcpPayload.length) break;
      const msg = parseDnsPayload(tcpPayload.subarray(pos + 2, pos + 2 + mlen));
      if (msg && (msg.qdCount > 0 || msg.answers.length > 0)) {
        out.push({ srcIp, dstIp, srcPort, dstPort, transport: 'TCP', message: msg });
      }
      pos += 2 + mlen;
    }
    return out;
  }

  return [];
}

export function buildDnsQueryPacket(txId: number, domain: string, qtype: number): Buffer {
  const parts: Buffer[] = [];
  const hdr = Buffer.alloc(12);
  hdr.writeUInt16BE(txId & 0xffff, 0);
  hdr.writeUInt16BE(0x0100, 2); // RD=1
  hdr.writeUInt16BE(1, 4); // QD=1
  parts.push(hdr);

  for (const label of domain.split('.').filter(Boolean)) {
    const b = Buffer.from(label, 'ascii');
    const len = Math.min(63, b.length);
    parts.push(Buffer.from([len]), b.subarray(0, len));
  }
  const tail = Buffer.alloc(5);
  tail[0] = 0;
  tail.writeUInt16BE(qtype, 1);
  tail.writeUInt16BE(1, 3); // IN
  parts.push(tail);
  return Buffer.concat(parts);
}

interface StoredRecord {
  transaction: DnsTransaction;
  queryMessage: DnsMessageSummary | null;
  responseMessage: DnsMessageSummary | null;
  correlationNote: string;
}

interface PendingQuery {
  recordId: number;
  sentPerfMs: number;
  domain: string;
  queryType: string;
}

export class DnsHostCorrelator {
  private nextId = 1;
  private maxRecords: number;
  private pending = new Map<string, PendingQuery>();
  private records: StoredRecord[] = [];
  private byId = new Map<number, StoredRecord>();

  constructor(maxRecords = 5000) {
    this.maxRecords = Math.max(200, maxRecords);
  }

  public setMaxRecords(max: number) {
    this.maxRecords = Math.max(200, Math.min(50000, max));
    this.trim();
  }

  public setNextIdAtLeast(id: number) {
    if (this.nextId < id) this.nextId = id;
  }

  public clear() {
    this.pending.clear();
    this.records = [];
    this.byId.clear();
  }

  public len(): number {
    return this.records.length;
  }

  private key(
    txId: number,
    clientIp: string,
    clientPort: number,
    serverIp: string,
    serverPort: number,
    transport: DnsTransport
  ): string {
    return `${txId}|${clientIp}|${clientPort}|${serverIp}|${serverPort}|${transport}`;
  }

  public processWireMessage(
    wire: ExtractedWireDns,
    wallMs: number,
    perfNowMs: number,
    interfaceName: string | null,
    source: DnsObservationSource
  ): DnsTransaction | null {
    this.sweepTimeouts(perfNowMs, wallMs);

    if (!wire.message.isResponse) {
      const q = wire.message.questions[0];
      const domain = q?.name || '<unknown>';
      const queryType = q?.qtype || 'UNKNOWN';
      const queryClass = q?.qclass || 'IN';
      const k = this.key(
        wire.message.transactionId,
        wire.srcIp,
        wire.srcPort,
        wire.dstIp,
        wire.dstPort,
        wire.transport
      );

      const existing = this.pending.get(k);
      if (existing) {
        if (existing.domain === domain && existing.queryType === queryType) {
          const rec = this.byId.get(existing.recordId);
          if (rec) {
            rec.transaction.retransmissionCount += 1;
            rec.transaction.timestampMs = wallMs;
            rec.correlationNote = `Query retransmitted (${rec.transaction.retransmissionCount}x) before a matching response was observed.`;
            return { ...rec.transaction };
          }
        } else {
          this.pending.delete(k);
          const old = this.byId.get(existing.recordId);
          if (old && old.transaction.status === 'pending') {
            old.transaction.status = 'timeout';
            old.transaction.answerSummary = 'No response observed before transaction ID reuse';
            old.correlationNote = 'Transaction ID reused before response was captured.';
          }
        }
      }

      const id = this.nextId++;
      const tx: DnsTransaction = {
        id,
        timestampMs: wallMs,
        responseTimestampMs: null,
        transactionId: wire.message.transactionId,
        domain,
        tld: extractTld(domain),
        queryType,
        queryClass,
        clientIp: wire.srcIp,
        clientPort: wire.srcPort,
        dnsServer: wire.dstIp,
        serverPort: wire.dstPort,
        transport: wire.transport,
        status: 'pending',
        responseCode: null,
        responseTimeMs: null,
        answerSummary: 'Pending response',
        resolvedIps: [],
        retransmissionCount: 0,
        truncated: wire.message.truncated,
        observationSource: source,
        interfaceName,
        querySizeBytes: wire.message.packetSizeBytes,
        responseSizeBytes: null,
        minTtl: null,
        processName: null,
      };

      this.pending.set(k, {
        recordId: id,
        sentPerfMs: perfNowMs,
        domain,
        queryType,
      });

      const stored: StoredRecord = {
        transaction: tx,
        queryMessage: wire.message,
        responseMessage: null,
        correlationNote: 'Query observed on wire; waiting for matching response.',
      };
      this.push(stored);
      return { ...tx };
    }

    // Response
    const k = this.key(
      wire.message.transactionId,
      wire.dstIp,
      wire.dstPort,
      wire.srcIp,
      wire.srcPort,
      wire.transport
    );
    const ansSummary =
      wire.message.answers.length > 0
        ? wire.message.answers
            .slice(0, 3)
            .map((a) => `${a.rtype} ${a.summary}`)
            .join(', ') +
          (wire.message.answers.length > 3 ? ` (+${wire.message.answers.length - 3} more)` : '')
        : wire.message.truncated
        ? `Truncated (${wire.message.rcode}, TC=1)`
        : `${wire.message.rcode} (0 answers)`;

    const resolvedIps = Array.from(
      new Set(
        wire.message.answers
          .filter((a) => (a.rtype === 'A' || a.rtype === 'AAAA') && !a.summary.startsWith('<'))
          .map((a) => a.summary)
      )
    );
    const minTtl =
      wire.message.answers.length > 0
        ? Math.min(...wire.message.answers.map((a) => a.ttl))
        : null;
    const status: DnsTransactionStatus = wire.message.truncated ? 'truncated' : 'completed';

    const pend = this.pending.get(k);
    if (pend) {
      const qMatches =
        wire.message.questions.length === 0 ||
        wire.message.questions.some((q) => q.name.toLowerCase() === pend.domain.toLowerCase());
      if (qMatches) {
        this.pending.delete(k);
        const rec = this.byId.get(pend.recordId);
        if (rec) {
          const rtt = Math.round(Math.max(0, perfNowMs - pend.sentPerfMs) * 100) / 100;
          rec.transaction.responseTimestampMs = wallMs;
          rec.transaction.status = status;
          rec.transaction.responseCode = wire.message.rcode;
          rec.transaction.responseTimeMs = rtt;
          rec.transaction.answerSummary = ansSummary;
          rec.transaction.resolvedIps = resolvedIps;
          rec.transaction.truncated = rec.transaction.truncated || wire.message.truncated;
          rec.transaction.responseSizeBytes = wire.message.packetSizeBytes;
          rec.transaction.minTtl = minTtl;
          rec.responseMessage = wire.message;
          rec.correlationNote =
            'Correlated query & response using transaction ID, 4-tuple endpoints, transport, and monotonic clock.';
          return { ...rec.transaction };
        }
      }
    }

    const q = wire.message.questions[0];
    const domain = q?.name || wire.message.answers[0]?.name || '<unknown>';
    const id = this.nextId++;
    const tx: DnsTransaction = {
      id,
      timestampMs: wallMs,
      responseTimestampMs: wallMs,
      transactionId: wire.message.transactionId,
      domain,
      tld: extractTld(domain),
      queryType: q?.qtype || wire.message.answers[0]?.rtype || 'UNKNOWN',
      queryClass: q?.qclass || 'IN',
      clientIp: wire.dstIp,
      clientPort: wire.dstPort,
      dnsServer: wire.srcIp,
      serverPort: wire.srcPort,
      transport: wire.transport,
      status,
      responseCode: wire.message.rcode,
      responseTimeMs: null,
      answerSummary: ansSummary,
      resolvedIps,
      retransmissionCount: 0,
      truncated: wire.message.truncated,
      observationSource: source,
      interfaceName,
      querySizeBytes: 0,
      responseSizeBytes: wire.message.packetSizeBytes,
      minTtl,
      processName: null,
    };
    this.push({
      transaction: tx,
      queryMessage: null,
      responseMessage: wire.message,
      correlationNote:
        'Response captured without preceding query in this session; response time is omitted.',
    });
    return { ...tx };
  }

  public sweepTimeouts(perfNowMs: number, wallMs: number): DnsTransaction[] {
    const expired: string[] = [];
    for (const [k, v] of this.pending.entries()) {
      if (perfNowMs - v.sentPerfMs >= PENDING_TIMEOUT_MS) {
        expired.push(k);
      }
    }
    const updated: DnsTransaction[] = [];
    for (const k of expired) {
      const entry = this.pending.get(k);
      this.pending.delete(k);
      if (entry) {
        const rec = this.byId.get(entry.recordId);
        if (rec && rec.transaction.status === 'pending') {
          rec.transaction.status = 'timeout';
          rec.transaction.responseTimestampMs = wallMs;
          rec.transaction.answerSummary =
            'No response observed within timeout window (not necessarily a DNS error)';
          rec.correlationNote =
            'No response packet observed within 5s (may have switched to TCP, DoH, or another interface).';
          updated.push({ ...rec.transaction });
        }
      }
    }
    return updated;
  }

  private push(rec: StoredRecord) {
    this.records.push(rec);
    this.byId.set(rec.transaction.id, rec);
    this.trim();
  }

  private trim() {
    while (this.records.length > this.maxRecords) {
      const rem = this.records.shift();
      if (rem) this.byId.delete(rem.transaction.id);
    }
  }

  public getTransactions(): DnsTransaction[] {
    return this.records.map((r) => r.transaction);
  }

  public getDetails(id: number): DnsTransactionDetails | null {
    const rec = this.byId.get(id);
    if (!rec) return null;
    return {
      transaction: rec.transaction,
      queryMessage: rec.queryMessage,
      responseMessage: rec.responseMessage,
      correlationNote: rec.correlationNote,
      visibilityNote:
        'Observed via plaintext packet capture (encrypted DoH/DoT/DoQ payloads cannot be decrypted or inspected).',
    };
  }
}

function windowDurationMs(win: string): number {
  switch (win) {
    case '1m':
      return 60_000;
    case '5m':
      return 5 * 60_000;
    case '15m':
      return 15 * 60_000;
    case '30m':
      return 30 * 60_000;
    case '1h':
      return 60 * 60_000;
    case '24h':
    case '1d':
      return 24 * 60 * 60_000;
    case '7d':
      return 7 * 24 * 60 * 60_000;
    case '30d':
      return 30 * 24 * 60 * 60_000;
    default:
      return 15 * 60_000;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function execFileSafe(cmd: string, args: string[], timeoutMs = 2500): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      resolve(String(stdout));
    });
  });
}

function isLocalStubIp(addr: string): boolean {
  const t = addr.trim();
  return t === '127.0.0.53' || t === '127.0.0.54' || t === '127.0.0.1' || t === '::1' || t.startsWith('127.0.0.');
}

function resolveHistoryPath(): string {
  if (os.platform() === 'win32') {
    const base = process.env.APPDATA || process.env.LOCALAPPDATA || os.tmpdir();
    return path.join(base, 'sysmon-pro', 'dns_history.json');
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'sysmon-pro', 'dns_history.json');
}

function csvEscape(input: string): string {
  const cleaned = input.replace(/[\r\n]+/g, ' ');
  const safe = /^[=+\-@]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (safe.includes(',') || safe.includes('"')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export class HostDnsMonitor {
  private correlator = new DnsHostCorrelator(5000);
  private state: DnsMonitoringState = 'disabled';
  private enabled = false;
  private sharingPacketCapture = false;
  private activeInterface: string | null = null;
  private startedAtMs: number | null = null;
  private totalObserved = 0;
  private droppedFrames = 0;
  private lastError: string | null = null;
  private child: ChildProcessWithoutNullStreams | null = null;
  private streamBuffer = Buffer.alloc(0);
  private packetMonitor: HostPacketMonitor | null = null;

  private persistHistory = false;
  private retentionDays = 7;
  private maxInMemoryQueries = 5000;
  private historyFilePath = resolveHistoryPath();
  private persistedRecords: DnsTransaction[] = [];
  private activeTests: DnsDiagnosticItem[] = [];

  constructor() {
    this.loadHistoryFromDisk();
  }

  public attachPacketMonitor(pm: HostPacketMonitor) {
    this.packetMonitor = pm;
  }

  private loadHistoryFromDisk() {
    try {
      if (!fs.existsSync(this.historyFilePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.historyFilePath, 'utf8'));
      if (typeof raw.persistHistory === 'boolean') this.persistHistory = raw.persistHistory;
      if (typeof raw.retentionDays === 'number') {
        this.retentionDays = Math.max(1, Math.min(30, Math.round(raw.retentionDays)));
      }
      if (typeof raw.maxInMemoryQueries === 'number') {
        this.maxInMemoryQueries = Math.max(200, Math.min(50000, Math.round(raw.maxInMemoryQueries)));
        this.correlator.setMaxRecords(this.maxInMemoryQueries);
      }
      if (Array.isArray(raw.records)) {
        const cutoff = Date.now() - this.retentionDays * 24 * 3600 * 1000;
        this.persistedRecords = (raw.records as DnsTransaction[]).filter((r) => r.timestampMs >= cutoff);
        const maxId = this.persistedRecords.reduce((acc, r) => Math.max(acc, r.id), 0);
        this.correlator.setNextIdAtLeast(maxId + 1);
      }
    } catch {
      // ignore corrupted file safely
    }
  }

  private saveHistoryToDisk() {
    try {
      fs.mkdirSync(path.dirname(this.historyFilePath), { recursive: true });
      const payload = {
        persistHistory: this.persistHistory,
        retentionDays: this.retentionDays,
        maxInMemoryQueries: this.maxInMemoryQueries,
        records: this.persistHistory ? this.persistedRecords : [],
      };
      const tmp = `${this.historyFilePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmp, this.historyFilePath);
    } catch {
      // ignore disk failure in restricted sandboxes
    }
  }

  private recordHistory(tx: DnsTransaction) {
    if (!this.persistHistory) return;
    const idx = this.persistedRecords.findIndex((r) => r.id === tx.id);
    if (idx >= 0) {
      this.persistedRecords[idx] = tx;
    } else {
      this.persistedRecords.push(tx);
      if (this.persistedRecords.length > 25000) {
        this.persistedRecords.shift();
      }
    }
    this.saveHistoryToDisk();
  }

  public getPrivacySettings(): DnsPrivacySettings {
    return {
      monitoringEnabled: this.enabled,
      persistHistory: this.persistHistory,
      retentionDays: this.retentionDays,
      maxInMemoryQueries: this.maxInMemoryQueries,
      historyFilePath: this.historyFilePath,
      localOnlyNotice:
        'DNS monitoring is opt-in and disabled by default. Observed metadata stays strictly on this device and is never uploaded.',
    };
  }

  public setPrivacyConfig(
    persistHistory: boolean,
    retentionDays: number,
    maxInMemoryQueries?: number
  ): DnsPrivacySettings {
    this.persistHistory = Boolean(persistHistory);
    this.retentionDays = Math.max(1, Math.min(30, Math.round(retentionDays || 7)));
    if (typeof maxInMemoryQueries === 'number' && Number.isFinite(maxInMemoryQueries)) {
      this.maxInMemoryQueries = Math.max(200, Math.min(50000, Math.round(maxInMemoryQueries)));
      this.correlator.setMaxRecords(this.maxInMemoryQueries);
    }
    const cutoff = Date.now() - this.retentionDays * 24 * 3600 * 1000;
    this.persistedRecords = this.persistedRecords.filter((r) => r.timestampMs >= cutoff);
    this.saveHistoryToDisk();
    return this.getPrivacySettings();
  }

  public setRetentionDays(days: number): number {
    this.retentionDays = Math.max(1, Math.min(30, Math.round(days || 7)));
    const cutoff = Date.now() - this.retentionDays * 24 * 3600 * 1000;
    this.persistedRecords = this.persistedRecords.filter((r) => r.timestampMs >= cutoff);
    this.saveHistoryToDisk();
    return this.retentionDays;
  }

  public async getStatus(interfaces: NetworkInterface[]): Promise<DnsMonitoringStatus> {
    const perms = this.packetMonitor?.getPermissions() ?? {
      available: false,
      backend: 'Web Host Backend',
      explanation: 'Packet capture permissions unavailable.',
      setupInstructions: [],
    };
    const cfg = await this.getServerConfiguration(interfaces);

    return {
      state: this.state,
      enabled: this.enabled,
      activeInterface: this.activeInterface,
      captureBackend: this.sharingPacketCapture
        ? 'Shared Phase 4 Packet Capture Stream'
        : perms.backend,
      sharingPacketCapture: this.sharingPacketCapture,
      permissionAvailable: perms.available,
      permissionExplanation: perms.explanation,
      setupInstructions: perms.setupInstructions,
      encryptedDnsWarning: cfg.encryptedDnsNote,
      totalObserved: this.totalObserved,
      retainedInMemory: this.correlator.len(),
      historyStoredCount: this.persistedRecords.length,
      droppedFrames: this.droppedFrames,
      lastError: this.lastError,
      startedAtMs: this.startedAtMs,
      privacy: this.getPrivacySettings(),
    };
  }

  public async startMonitoring(
    interfaceName: string | null | undefined,
    interfaces: NetworkInterface[]
  ): Promise<DnsMonitoringStatus> {
    if (this.enabled && this.state === 'running') {
      return this.getStatus(interfaces);
    }

    this.stopMonitoringInternal();

    // If Phase 4 HostPacketMonitor is already running, tap its frames without opening a duplicate socket
    const pktStatus = this.packetMonitor?.getStatus();
    if (pktStatus?.capturing && this.packetMonitor) {
      this.sharingPacketCapture = true;
      this.activeInterface = pktStatus.activeInterface || interfaceName || null;
      this.enabled = true;
      this.state = 'running';
      this.startedAtMs = Date.now();
      this.lastError = null;
      this.packetMonitor.setDnsTap((dlt, tsUs, payload) => {
        this.ingestFrame(dlt, Math.floor(tsUs / 1000), payload);
      });
      return this.getStatus(interfaces);
    }

    const perms = this.packetMonitor?.getPermissions();
    if (!perms?.available) {
      this.enabled = false;
      this.state = 'permission_required';
      this.lastError =
        perms?.explanation ||
        'Packet capture permissions (CAP_NET_RAW on Linux or Npcap in native Windows build) are required for wire DNS capture.';
      throw new Error(this.lastError);
    }

    const target =
      (interfaceName && interfaceName !== 'all'
        ? interfaces.find((i) => i.name === interfaceName && i.isUp)
        : undefined) ||
      interfaces.find((i) => i.isUp && i.type !== 'loopback' && i.type !== 'virtual' && i.ip4) ||
      interfaces.find((i) => i.isUp && i.type !== 'loopback') ||
      interfaces.find((i) => i.isUp);

    if (!target) {
      this.state = 'failed';
      this.lastError = 'No active network interface is available for DNS monitoring.';
      throw new Error(this.lastError);
    }

    if (os.platform() !== 'linux') {
      this.state = 'driver_unavailable';
      this.lastError =
        'Live standalone DNS wire capture in Web Host mode requires Linux AF_PACKET; use the native Tauri desktop app with Npcap on Windows.';
      throw new Error(this.lastError);
    }

    this.activeInterface = target.name;
    this.enabled = true;
    this.state = 'running';
    this.startedAtMs = Date.now();
    this.lastError = null;
    this.streamBuffer = Buffer.alloc(0);

    const child = spawn('python3', ['-c', PYTHON_DNS_AF_PACKET_WORKER, target.name], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stdout.on('data', (chunk: Buffer) => this.handleWorkerChunk(chunk));
    child.on('exit', () => {
      if (this.child === child) {
        this.child = null;
        if (this.state === 'running') {
          this.enabled = false;
          this.state = 'disabled';
        }
      }
    });

    return this.getStatus(interfaces);
  }

  public async stopMonitoring(interfaces: NetworkInterface[]): Promise<DnsMonitoringStatus> {
    this.stopMonitoringInternal();
    return this.getStatus(interfaces);
  }

  private stopMonitoringInternal() {
    if (this.packetMonitor) {
      this.packetMonitor.setDnsTap(null);
    }
    if (this.child) {
      try {
        this.child.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.child = null;
    }
    this.sharingPacketCapture = false;
    this.enabled = false;
    this.state = 'disabled';
  }

  private handleWorkerChunk(chunk: Buffer) {
    this.streamBuffer = Buffer.concat([this.streamBuffer, chunk]);
    let offset = 0;
    while (offset < this.streamBuffer.length) {
      const msgType = this.streamBuffer[offset];
      if (msgType === 1) {
        if (offset + 15 > this.streamBuffer.length) break;
        const tsUs = Number(this.streamBuffer.readBigUInt64LE(offset + 1));
        const capLen = this.streamBuffer.readUInt32LE(offset + 9);
        const dlt = this.streamBuffer.readUInt16LE(offset + 13);
        if (offset + 15 + capLen > this.streamBuffer.length) break;
        const frame = Buffer.from(this.streamBuffer.subarray(offset + 15, offset + 15 + capLen));
        offset += 15 + capLen;
        this.ingestFrame(dlt, Math.floor(tsUs / 1000), frame);
      } else if (msgType === 3) {
        if (offset + 5 > this.streamBuffer.length) break;
        const mlen = this.streamBuffer.readUInt32LE(offset + 1);
        if (offset + 5 + mlen > this.streamBuffer.length) break;
        const text = this.streamBuffer.subarray(offset + 5, offset + 5 + mlen).toString('utf8');
        offset += 5 + mlen;
        const [code, ...rest] = text.split('|');
        this.state = code === 'permission_required' ? 'permission_required' : 'failed';
        this.lastError = rest.join('|') || text;
        this.enabled = false;
      } else {
        offset += 1;
      }
    }
    if (offset > 0) {
      this.streamBuffer = this.streamBuffer.subarray(offset);
    }
  }

  public ingestFrame(dlt: number, wallMs: number, payload: Buffer) {
    const msgs = extractDnsMessagesFromFrame(dlt, payload, [53]);
    const perfNow = performance.now();
    for (const msg of msgs) {
      const tx = this.correlator.processWireMessage(
        msg,
        wallMs || Date.now(),
        perfNow,
        this.activeInterface,
        'packet_capture'
      );
      if (tx) {
        this.totalObserved += 1;
        this.recordHistory(tx);
      }
    }
  }

  public async getServerConfiguration(
    interfaces: NetworkInterface[]
  ): Promise<DnsServerConfiguration> {
    const servers: DnsServer[] = [];
    const searchDomains: string[] = [];
    const warnings: string[] = [];
    const sources: string[] = [];
    let encryptedDnsConfigured = false;
    let encryptedDnsNote =
      'Plaintext DNS (UDP/TCP) can be inspected via packet capture. Browser or OS DoH (HTTPS), DoT (TLS 853), DoQ, or encrypted VPN DNS traffic is not decrypted.';

    const seen = new Set<string>();
    const addServer = (srv: DnsServer) => {
      const k = `${srv.address}|${srv.interfaceName || ''}`;
      if (seen.has(k)) return;
      seen.add(k);
      const diag = this.activeTests.find(
        (d) => d.target === srv.address && d.latencyMs !== null
      );
      if (diag) {
        srv.lastResponseTimeMs = diag.latencyMs;
        srv.isReachable = diag.status === 'passed' || diag.status === 'warning';
      }
      servers.push(srv);
    };

    if (os.platform() === 'linux') {
      const resStatus = await execFileSafe('resolvectl', ['status']);
      if (resStatus) {
        sources.push('resolvectl');
        let currentIface: string | null = null;
        for (const rawLine of resStatus.split('\n')) {
          const line = rawLine.trim();
          if (!line) continue;
          if (rawLine.startsWith('Global')) {
            currentIface = null;
            continue;
          }
          if (rawLine.startsWith('Link ')) {
            const m = rawLine.match(/\(([^)]+)\)/);
            currentIface = m ? m[1] : null;
            continue;
          }
          if (line.startsWith('DNSOverTLS setting:')) {
            const val = line.split(':')[1]?.trim().toLowerCase() || '';
            if (val === 'yes' || val === 'opportunistic') {
              encryptedDnsConfigured = true;
              encryptedDnsNote = `systemd-resolved DNSOverTLS setting is '${val}'. Encrypted DoT traffic cannot be inspected by packet capture.`;
            }
          }
          const srvMatch = line.match(/^(Current DNS Server|DNS Servers|Fallback DNS Servers):\s*(.+)$/);
          if (srvMatch) {
            const isPrimary = srvMatch[1] === 'Current DNS Server';
            const isFallback = srvMatch[1] === 'Fallback DNS Servers';
            for (const tok of srvMatch[2].split(/\s+/)) {
              const addr = tok.split('#')[0].split('%')[0].trim();
              if (!addr || (!net.isIPv4(addr) && !net.isIPv6(addr))) continue;
              const isVpn =
                currentIface != null &&
                (interfaces.find((i) => i.name === currentIface)?.type === 'vpn' ||
                  /^(wg|tun|tap|ppp|vpn|tailscale)/i.test(currentIface));
              const role: DnsServerRole = isLocalStubIp(addr)
                ? 'local_stub'
                : isVpn
                ? 'vpn'
                : currentIface
                ? 'interface'
                : 'upstream';
              addServer({
                address: addr,
                port: encryptedDnsConfigured ? 853 : 53,
                role,
                interfaceName: currentIface,
                protocol: encryptedDnsConfigured ? 'DoT / UDP' : 'UDP/TCP',
                isPrimary,
                isReachable: null,
                lastResponseTimeMs: null,
                source: 'systemd-resolved (resolvectl)',
                dohTemplate: null,
                notes: isFallback
                  ? 'Fallback DNS server'
                  : role === 'vpn'
                  ? 'DNS configured on VPN interface'
                  : null,
              });
            }
          }
          if (line.startsWith('DNS Domain:')) {
            for (const dom of line.replace('DNS Domain:', '').trim().split(/\s+/)) {
              const cleaned = dom.replace(/^~/, '');
              if (cleaned && cleaned !== '.' && !searchDomains.includes(cleaned)) {
                searchDomains.push(cleaned);
              }
            }
          }
        }
      }

      for (const filePath of ['/run/systemd/resolve/resolv.conf', '/etc/resolv.conf']) {
        try {
          if (fs.existsSync(filePath)) {
            const content = fs.readFileSync(filePath, 'utf8');
            sources.push(filePath);
            for (const raw of content.split('\n')) {
              const line = raw.split('#')[0].trim();
              if (!line) continue;
              const parts = line.split(/\s+/);
              if (parts[0] === 'nameserver' && parts[1]) {
                const addr = parts[1].split('%')[0].trim();
                const isStub = isLocalStubIp(addr);
                addServer({
                  address: addr,
                  port: 53,
                  role: isStub ? 'local_stub' : 'upstream',
                  interfaceName: null,
                  protocol: 'UDP/TCP',
                  isPrimary: servers.length === 0,
                  isReachable: null,
                  lastResponseTimeMs: null,
                  source: filePath,
                  dohTemplate: null,
                  notes: isStub ? 'Local stub resolver (forwards to upstream servers)' : null,
                });
              } else if ((parts[0] === 'search' || parts[0] === 'domain') && parts.length > 1) {
                for (const dom of parts.slice(1)) {
                  if (dom && !searchDomains.includes(dom)) searchDomains.push(dom);
                }
              }
            }
          }
        } catch {
          // ignore
        }
      }
    } else if (os.platform() === 'win32') {
      const psOut = await execFileSafe(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          'Get-DnsClientServerAddress | Select-Object InterfaceAlias,ServerAddresses | ConvertTo-Json -Compress',
        ],
        3500
      );
      if (psOut) {
        sources.push('PowerShell Get-DnsClientServerAddress');
        try {
          const parsed = JSON.parse(psOut);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of list) {
            const ifaceAlias = item?.InterfaceAlias ? String(item.InterfaceAlias) : null;
            const addrs: string[] = Array.isArray(item?.ServerAddresses) ? item.ServerAddresses : [];
            const isVpn = Boolean(ifaceAlias && /vpn|wireguard|openvpn|tailscale/i.test(ifaceAlias));
            for (const addr of addrs) {
              addServer({
                address: String(addr),
                port: 53,
                role: isLocalStubIp(String(addr))
                  ? 'local_stub'
                  : isVpn
                  ? 'vpn'
                  : 'interface',
                interfaceName: ifaceAlias,
                protocol: 'UDP/TCP',
                isPrimary: servers.length === 0,
                isReachable: null,
                lastResponseTimeMs: null,
                source: 'Windows DNS Client API',
                dohTemplate: null,
                notes: isVpn ? 'VPN interface DNS' : null,
              });
            }
          }
        } catch {
          // ignore parse failure
        }
      }
    }

    // Merge interface-level DNS servers collected by NetworkInterface discovery
    for (const iface of interfaces) {
      for (const addr of iface.dnsServers || []) {
        addServer({
          address: addr,
          port: 53,
          role: isLocalStubIp(addr)
            ? 'local_stub'
            : iface.type === 'vpn'
            ? 'vpn'
            : 'interface',
          interfaceName: iface.name,
          protocol: 'UDP/TCP',
          isPrimary: servers.length === 0,
          isReachable: null,
          lastResponseTimeMs: null,
          source: 'Interface Config',
          dohTemplate: null,
          notes: null,
        });
      }
    }

    const stubAddresses = Array.from(
      new Set(servers.filter((s) => s.role === 'local_stub').map((s) => s.address))
    );
    const localStubDetected = stubAddresses.length > 0;
    const vpnDnsDetected = servers.some((s) => s.role === 'vpn');

    if (localStubDetected) {
      warnings.push(
        `Local stub resolver detected (${stubAddresses.join(', ')}). Loopback capture alone may not reflect upstream server hops.`
      );
    }

    return {
      servers,
      searchDomains,
      localStubDetected,
      stubAddresses,
      vpnDnsDetected,
      encryptedDnsConfigured,
      encryptedDnsNote,
      osSource: sources.length > 0 ? Array.from(new Set(sources)).join(' + ') : 'unavailable',
      warnings,
      timestampMs: Date.now(),
    };
  }

  public async getCacheInformation(): Promise<DnsCacheInfo> {
    if (os.platform() === 'linux') {
      const out = await execFileSafe('resolvectl', ['statistics']);
      if (out) {
        let hits: number | null = null;
        let misses: number | null = null;
        let size: number | null = null;
        for (const line of out.split('\n')) {
          const lower = line.toLowerCase();
          const numMatch = line.match(/:\s*(\d+)/);
          if (!numMatch) continue;
          const val = Number(numMatch[1]);
          if (lower.includes('current cache size')) size = val;
          else if (lower.includes('cache hits')) hits = val;
          else if (lower.includes('cache misses')) misses = val;
        }
        const supported = hits !== null || misses !== null || size !== null;
        if (supported) {
          return {
            supported: true,
            source: 'systemd-resolved (resolvectl statistics)',
            cacheHits: hits,
            cacheMisses: misses,
            currentCacheSize: size,
            entriesAvailable: false,
            entries: [],
            limitationNote:
              'systemd-resolved exposes aggregate cache size, hits, and misses, but does not expose individual cached domain entries.',
            timestampMs: Date.now(),
          };
        }
      }
      return {
        supported: false,
        source: 'unavailable',
        cacheHits: null,
        cacheMisses: null,
        currentCacheSize: null,
        entriesAvailable: false,
        entries: [],
        limitationNote:
          'This Linux host does not expose OS-level DNS cache statistics (systemd-resolved statistics unavailable).',
        timestampMs: Date.now(),
      };
    }

    if (os.platform() === 'win32') {
      const psOut = await execFileSafe(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          'Get-DnsClientCache | Select-Object -First 200 Entry,RecordName,Type,TimeToLive,Data | ConvertTo-Json -Compress',
        ],
        3500
      );
      if (psOut) {
        try {
          const parsed = JSON.parse(psOut);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          const entries: DnsCacheEntry[] = list
            .filter((e) => e && (e.Entry || e.RecordName))
            .map((e) => ({
              name: String(e.RecordName || e.Entry),
              recordType: e.Type != null ? dnsTypeName(Number(e.Type)) : null,
              flags: e.TimeToLive != null ? Number(e.TimeToLive) : null,
              dataPreview: e.Data ? String(e.Data) : null,
            }));
          return {
            supported: true,
            source: 'Windows DNS Client Cache (Get-DnsClientCache)',
            cacheHits: null,
            cacheMisses: null,
            currentCacheSize: entries.length,
            entriesAvailable: entries.length > 0,
            entries,
            limitationNote:
              'Windows exposes active DNS Client cache entries, though global cache hit/miss counters are not provided by the OS.',
            timestampMs: Date.now(),
          };
        } catch {
          // ignore
        }
      }
    }

    return {
      supported: false,
      source: 'unavailable',
      cacheHits: null,
      cacheMisses: null,
      currentCacheSize: null,
      entriesAvailable: false,
      entries: [],
      limitationNote: 'OS DNS cache metrics are unavailable in the current environment.',
      timestampMs: Date.now(),
    };
  }

  private combinedTransactions(): DnsTransaction[] {
    const live = this.correlator.getTransactions();
    const seen = new Set(live.map((t) => t.id));
    const merged = [...live];
    for (const h of this.persistedRecords) {
      if (!seen.has(h.id)) merged.push(h);
    }
    return merged;
  }

  public getQueries(filter: DnsQueryFilter = {}): DnsTransaction[] {
    const now = Date.now();
    this.correlator.sweepTimeouts(performance.now(), now);
    const cutoff =
      filter.timeRange && filter.timeRange !== 'all'
        ? now - windowDurationMs(filter.timeRange)
        : 0;
    const search = filter.search?.trim().toLowerCase() || '';

    let list = this.combinedTransactions().filter((tx) => {
      if (cutoff > 0 && tx.timestampMs < cutoff) return false;
      if (search) {
        const hay = `${tx.domain} ${tx.tld} ${tx.answerSummary}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (filter.queryType && filter.queryType !== 'all') {
        if (tx.queryType.toLowerCase() !== filter.queryType.toLowerCase()) return false;
      }
      if (filter.status && filter.status !== 'all') {
        const st = filter.status.toLowerCase();
        const ok =
          st === 'successful' || st === 'noerror'
            ? tx.responseCode === 'NOERROR'
            : st === 'nxdomain'
            ? tx.responseCode === 'NXDOMAIN'
            : st === 'servfail'
            ? tx.responseCode === 'SERVFAIL'
            : st === 'refused'
            ? tx.responseCode === 'REFUSED'
            : st === 'timeout'
            ? tx.status === 'timeout'
            : st === 'pending'
            ? tx.status === 'pending'
            : st === 'truncated'
            ? tx.truncated
            : st === 'other'
            ? tx.status === 'completed' &&
              !['NOERROR', 'NXDOMAIN', 'SERVFAIL', 'REFUSED'].includes(tx.responseCode || '')
            : true;
        if (!ok) return false;
      }
      if (filter.transport && filter.transport !== 'all') {
        if (tx.transport.toLowerCase() !== filter.transport.toLowerCase()) return false;
      }
      if (filter.dnsServer && filter.dnsServer !== 'all') {
        if (!tx.dnsServer.includes(filter.dnsServer.trim())) return false;
      }
      if (filter.clientIp && filter.clientIp !== 'all') {
        if (!(tx.clientIp || '').includes(filter.clientIp.trim())) return false;
      }
      if (filter.minResponseMs != null) {
        if (tx.responseTimeMs == null || tx.responseTimeMs < filter.minResponseMs) return false;
      }
      if (filter.maxResponseMs != null) {
        if (tx.responseTimeMs == null || tx.responseTimeMs > filter.maxResponseMs) return false;
      }
      return true;
    });

    list.sort((a, b) => b.timestampMs - a.timestampMs || b.id - a.id);
    if (filter.limit && filter.limit > 0 && list.length > filter.limit) {
      list = list.slice(0, filter.limit);
    }
    return list;
  }

  public getQueryDetails(id: number): DnsTransactionDetails | null {
    const live = this.correlator.getDetails(id);
    if (live) return live;
    const hist = this.persistedRecords.find((r) => r.id === id);
    if (!hist) return null;
    return {
      transaction: hist,
      queryMessage: null,
      responseMessage: null,
      correlationNote:
        'Loaded from retained local DNS history; packet message sections are kept for active session queries.',
      visibilityNote: 'Local persisted summary record.',
    };
  }

  public async getStatistics(interfaces: NetworkInterface[]): Promise<DnsStatistics> {
    const now = Date.now();
    const cfg = await this.getServerConfiguration(interfaces);
    const cache = await this.getCacheInformation();
    const txs = this.combinedTransactions();

    const total = txs.length;
    const qpsCutoff = now - 10_000;
    const queriesPerSec = round2(txs.filter((t) => t.timestampMs >= qpsCutoff).length / 10);

    let successful = 0;
    let failed = 0;
    let nxdomain = 0;
    let servfail = 0;
    let refused = 0;
    let timeout = 0;
    let pending = 0;
    let retrans = 0;
    const rtts: number[] = [];
    const domains = new Set<string>();
    const servers = new Set<string>();
    const rcodes = new Map<string, number>();
    const qtypes = new Map<string, number>();
    const transports = new Map<string, number>();

    for (const tx of txs) {
      domains.add(tx.domain);
      servers.add(tx.dnsServer);
      retrans += tx.retransmissionCount;
      qtypes.set(tx.queryType, (qtypes.get(tx.queryType) || 0) + 1);
      transports.set(tx.transport, (transports.get(tx.transport) || 0) + 1);

      if (tx.status === 'pending') {
        pending += 1;
        rcodes.set('PENDING', (rcodes.get('PENDING') || 0) + 1);
      } else if (tx.status === 'timeout') {
        timeout += 1;
        rcodes.set('TIMEOUT', (rcodes.get('TIMEOUT') || 0) + 1);
      } else {
        const rc = tx.responseCode || 'UNKNOWN';
        rcodes.set(rc, (rcodes.get(rc) || 0) + 1);
        if (rc === 'NOERROR') successful += 1;
        else {
          failed += 1;
          if (rc === 'NXDOMAIN') nxdomain += 1;
          else if (rc === 'SERVFAIL') servfail += 1;
          else if (rc === 'REFUSED') refused += 1;
        }
      }

      if (tx.responseTimeMs != null && Number.isFinite(tx.responseTimeMs)) {
        rtts.push(tx.responseTimeMs);
      }
    }

    const denom = Math.max(1, total);
    const toPct = (c: number) => round2((c / denom) * 100);

    return {
      totalQueriesObserved: total,
      queriesPerSec,
      successfulResponses: successful,
      failedQueries: failed,
      nxdomainCount: nxdomain,
      servfailCount: servfail,
      refusedCount: refused,
      timeoutCount: timeout,
      pendingCount: pending,
      retransmissionCount: retrans,
      avgResponseTimeMs:
        rtts.length > 0 ? round2(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null,
      slowestResponseTimeMs: rtts.length > 0 ? round2(Math.max(...rtts)) : null,
      uniqueDomainsCount: domains.size,
      activeDnsServersCount: Math.max(servers.size, cfg.servers.length),
      rcodeBreakdown: Array.from(rcodes.entries())
        .map(([rcode, count]) => ({ rcode, count, percent: toPct(count) }))
        .sort((a, b) => b.count - a.count),
      queryTypeBreakdown: Array.from(qtypes.entries())
        .map(([queryType, count]) => ({ queryType, count, percent: toPct(count) }))
        .sort((a, b) => b.count - a.count),
      transportBreakdown: Array.from(transports.entries())
        .map(([transport, count]) => ({ transport, count, percent: toPct(count) }))
        .sort((a, b) => b.count - a.count),
      cacheSummaryAvailable:
        cache.supported && (cache.cacheHits != null || cache.currentCacheSize != null),
      cacheHits: cache.cacheHits,
      cacheMisses: cache.cacheMisses,
      cacheCurrentSize: cache.currentCacheSize,
      observationNote:
        'Metrics reflect correlated DNS traffic observed by packet capture. Encrypted DoH/DoT/DoQ or VPN-tunneled queries are not counted unless visible on the selected interface.',
      timestampMs: now,
    };
  }

  public getDomainAnalytics(window = '1h'): DnsDomainAnalytics {
    const now = Date.now();
    const cutoff = now - windowDurationMs(window);
    const scoped = this.combinedTransactions().filter((t) => t.timestampMs >= cutoff);

    const domMap = new Map<
      string,
      {
        count: number;
        success: number;
        failure: number;
        nxdomain: number;
        timeout: number;
        rttSum: number;
        rttCount: number;
        lastSeenMs: number;
        qtypes: Set<string>;
      }
    >();
    const tldMap = new Map<string, number>();

    for (const tx of scoped) {
      tldMap.set(tx.tld, (tldMap.get(tx.tld) || 0) + 1);
      let acc = domMap.get(tx.domain);
      if (!acc) {
        acc = {
          count: 0,
          success: 0,
          failure: 0,
          nxdomain: 0,
          timeout: 0,
          rttSum: 0,
          rttCount: 0,
          lastSeenMs: 0,
          qtypes: new Set(),
        };
        domMap.set(tx.domain, acc);
      }
      acc.count += 1;
      acc.lastSeenMs = Math.max(acc.lastSeenMs, tx.timestampMs);
      acc.qtypes.add(tx.queryType);
      if (tx.status === 'timeout') acc.timeout += 1;
      else if (tx.responseCode === 'NOERROR') acc.success += 1;
      else if (tx.responseCode) {
        acc.failure += 1;
        if (tx.responseCode === 'NXDOMAIN') acc.nxdomain += 1;
      }
      if (tx.responseTimeMs != null && Number.isFinite(tx.responseTimeMs)) {
        acc.rttSum += tx.responseTimeMs;
        acc.rttCount += 1;
      }
    }

    const all: DnsDomainCount[] = Array.from(domMap.entries()).map(([domain, a]) => ({
      domain,
      count: a.count,
      successCount: a.success,
      failureCount: a.failure,
      nxdomainCount: a.nxdomain,
      timeoutCount: a.timeout,
      avgResponseTimeMs: a.rttCount > 0 ? round2(a.rttSum / a.rttCount) : null,
      lastSeenMs: a.lastSeenMs,
      queryTypes: Array.from(a.qtypes).sort(),
    }));

    all.sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
    const denom = Math.max(1, scoped.length);

    return {
      window,
      totalQueries: scoped.length,
      uniqueDomains: all.length,
      topDomains: all.slice(0, 25),
      topTlds: Array.from(tldMap.entries())
        .map(([tld, count]) => ({ tld, count, percent: round2((count / denom) * 100) }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15),
      nxdomainDomains: all
        .filter((d) => d.nxdomainCount > 0)
        .sort((a, b) => b.nxdomainCount - a.nxdomainCount)
        .slice(0, 15),
      slowDomains: all
        .filter((d) => (d.avgResponseTimeMs ?? 0) > 0)
        .sort((a, b) => (b.avgResponseTimeMs ?? 0) - (a.avgResponseTimeMs ?? 0))
        .slice(0, 15),
      failingDomains: all
        .filter((d) => d.failureCount + d.timeoutCount > 0)
        .sort((a, b) => b.failureCount + b.timeoutCount - (a.failureCount + a.timeoutCount))
        .slice(0, 15),
      notice:
        'Counts reflect observed plaintext DNS lookups in the selected window. High frequency or NXDOMAIN responses alone do not imply malicious activity.',
    };
  }

  public getDomainDetails(domain: string): DnsDomainDetails {
    const target = domain.trim().replace(/\.+$/, '').toLowerCase();
    const matches = this.combinedTransactions().filter(
      (t) => t.domain.replace(/\.+$/, '').toLowerCase() === target
    );
    if (matches.length === 0) {
      return {
        domain,
        tld: extractTld(domain),
        totalQueries: 0,
        queryTypes: [],
        firstSeenMs: 0,
        lastSeenMs: 0,
        successCount: 0,
        failureCount: 0,
        timeoutCount: 0,
        avgResponseTimeMs: null,
        dnsServersUsed: [],
        resolvedIps: [],
        recentTransactions: [],
        observationNote: 'No DNS queries for this domain exist in the current retained window.',
      };
    }

    const qtMap = new Map<string, number>();
    let firstSeen = Number.MAX_SAFE_INTEGER;
    let lastSeen = 0;
    let successCount = 0;
    let failureCount = 0;
    let timeoutCount = 0;
    let rttSum = 0;
    let rttCount = 0;
    const servers = new Set<string>();
    const ips = new Set<string>();

    for (const tx of matches) {
      qtMap.set(tx.queryType, (qtMap.get(tx.queryType) || 0) + 1);
      firstSeen = Math.min(firstSeen, tx.timestampMs);
      lastSeen = Math.max(lastSeen, tx.timestampMs);
      if (tx.status === 'timeout') timeoutCount += 1;
      else if (tx.responseCode === 'NOERROR') successCount += 1;
      else if (tx.responseCode) failureCount += 1;
      if (tx.responseTimeMs != null) {
        rttSum += tx.responseTimeMs;
        rttCount += 1;
      }
      servers.add(tx.dnsServer);
      for (const ip of tx.resolvedIps) ips.add(ip);
    }

    const denom = Math.max(1, matches.length);
    return {
      domain: target,
      tld: extractTld(target),
      totalQueries: matches.length,
      queryTypes: Array.from(qtMap.entries())
        .map(([queryType, count]) => ({ queryType, count, percent: round2((count / denom) * 100) }))
        .sort((a, b) => b.count - a.count),
      firstSeenMs: firstSeen,
      lastSeenMs: lastSeen,
      successCount,
      failureCount,
      timeoutCount,
      avgResponseTimeMs: rttCount > 0 ? round2(rttSum / rttCount) : null,
      dnsServersUsed: Array.from(servers),
      resolvedIps: Array.from(ips),
      recentTransactions: matches.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, 50),
      observationNote:
        'Aggregated strictly from observed local DNS transactions in memory and retained history.',
    };
  }

  public getPerformance(
    window = '15m',
    dnsServer?: string,
    queryType?: string
  ): DnsPerformanceMetrics {
    const now = Date.now();
    const winMs = windowDurationMs(window);
    const cutoff = now - winMs;
    const filtered = this.combinedTransactions().filter((tx) => {
      if (tx.timestampMs < cutoff) return false;
      if (dnsServer && dnsServer !== 'all' && tx.dnsServer !== dnsServer) return false;
      if (queryType && queryType !== 'all' && tx.queryType.toLowerCase() !== queryType.toLowerCase()) {
        return false;
      }
      return true;
    });

    const rtts = filtered
      .map((t) => t.responseTimeMs)
      .filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0)
      .sort((a, b) => a - b);

    const pct = (arr: number[], p: number): number | null => {
      if (arr.length === 0) return null;
      const idx = Math.min(arr.length - 1, Math.round((arr.length - 1) * p));
      return round2(arr[idx]);
    };

    const byServer = new Map<string, { qcount: number; rtts: number[]; fcount: number }>();
    for (const tx of filtered) {
      let s = byServer.get(tx.dnsServer);
      if (!s) {
        s = { qcount: 0, rtts: [], fcount: 0 };
        byServer.set(tx.dnsServer, s);
      }
      s.qcount += 1;
      if (tx.responseTimeMs != null && Number.isFinite(tx.responseTimeMs)) s.rtts.push(tx.responseTimeMs);
      if (tx.responseCode && tx.responseCode !== 'NOERROR') s.fcount += 1;
    }

    const serverLatencyBreakdown: DnsServerLatency[] = Array.from(byServer.entries())
      .map(([server, s]) => {
        s.rtts.sort((a, b) => a - b);
        return {
          server,
          queryCount: s.qcount,
          avgMs: s.rtts.length > 0 ? round2(s.rtts.reduce((a, b) => a + b, 0) / s.rtts.length) : null,
          p95Ms: pct(s.rtts, 0.95),
          failureCount: s.fcount,
        };
      })
      .sort((a, b) => b.queryCount - a.queryCount);

    const bucketsCount = 24;
    const bucketSpan = Math.max(1000, Math.floor(winMs / bucketsCount));
    const bMap = new Map<number, { rtts: number[]; q: number; f: number; t: number }>();
    for (const tx of filtered) {
      const bi = Math.floor(tx.timestampMs / bucketSpan);
      let b = bMap.get(bi);
      if (!b) {
        b = { rtts: [], q: 0, f: 0, t: 0 };
        bMap.set(bi, b);
      }
      b.q += 1;
      if (tx.responseTimeMs != null && Number.isFinite(tx.responseTimeMs)) b.rtts.push(tx.responseTimeMs);
      if (tx.status === 'timeout') b.t += 1;
      else if (tx.responseCode && tx.responseCode !== 'NOERROR') b.f += 1;
    }

    const endB = Math.floor(now / bucketSpan);
    const startB = endB - (bucketsCount - 1);
    const series: DnsResponseTimePoint[] = [];
    for (let bi = startB; bi <= endB; bi += 1) {
      const ts = bi * bucketSpan;
      const d = new Date(ts);
      const timeLabel = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
        2,
        '0'
      )}:${String(d.getSeconds()).padStart(2, '0')}`;
      const b = bMap.get(bi);
      if (b) {
        b.rtts.sort((a, x) => a - x);
        series.push({
          timestampMs: ts,
          timeLabel,
          avgResponseTimeMs:
            b.rtts.length > 0 ? round2(b.rtts.reduce((x, y) => x + y, 0) / b.rtts.length) : null,
          p95ResponseTimeMs: pct(b.rtts, 0.95),
          queryCount: b.q,
          failureCount: b.f,
          timeoutCount: b.t,
        });
      } else {
        series.push({
          timestampMs: ts,
          timeLabel,
          avgResponseTimeMs: null,
          p95ResponseTimeMs: null,
          queryCount: 0,
          failureCount: 0,
          timeoutCount: 0,
        });
      }
    }

    return {
      window,
      sampleCount: rtts.length,
      avgMs: rtts.length > 0 ? round2(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null,
      medianMs: pct(rtts, 0.5),
      minMs: rtts.length > 0 ? round2(rtts[0]) : null,
      maxMs: rtts.length > 0 ? round2(rtts[rtts.length - 1]) : null,
      p95Ms: pct(rtts, 0.95),
      slowQueriesCount: rtts.filter((v) => v >= SLOW_QUERY_THRESHOLD_MS).length,
      slowThresholdMs: SLOW_QUERY_THRESHOLD_MS,
      timeoutCount: filtered.filter((t) => t.status === 'timeout').length,
      serverLatencyBreakdown,
      series,
      disclaimer:
        'Wire response time reflects DNS query-to-response packet round-trip time measured monotonically on correlated packets.',
    };
  }

  public getHistory(period = '24h', limit = 500): DnsHistoryResponse {
    const cutoff = Date.now() - windowDurationMs(period);
    const matching = this.persistedRecords
      .filter((r) => r.timestampMs >= cutoff)
      .sort((a, b) => b.timestampMs - a.timestampMs || b.id - a.id);

    return {
      period,
      totalMatching: matching.length,
      totalStored: this.persistedRecords.length,
      retentionDays: this.retentionDays,
      persistHistory: this.persistHistory,
      transactions: limit > 0 ? matching.slice(0, limit) : matching,
      historyFilePath: this.historyFilePath,
    };
  }

  public clearHistory(): DnsHistoryResponse {
    this.correlator.clear();
    this.persistedRecords = [];
    this.totalObserved = 0;
    this.saveHistoryToDisk();
    return this.getHistory('24h', 500);
  }

  public exportHistoryBuffer(format: string): { content: string; mime: string; count: number } {
    const fmt = format.toLowerCase() === 'json' ? 'json' : 'csv';
    const records = this.combinedTransactions().sort((a, b) => b.timestampMs - a.timestampMs);
    if (fmt === 'json') {
      return {
        content: JSON.stringify(records, null, 2),
        mime: 'application/json; charset=utf-8',
        count: records.length,
      };
    }
    const lines = [
      'id,timestampMs,transactionId,domain,tld,queryType,queryClass,clientIp,dnsServer,transport,status,responseCode,responseTimeMs,answerSummary,retransmissionCount,truncated,observationSource',
    ];
    for (const tx of records) {
      lines.push(
        [
          tx.id,
          tx.timestampMs,
          tx.transactionId,
          csvEscape(tx.domain),
          csvEscape(tx.tld),
          csvEscape(tx.queryType),
          csvEscape(tx.queryClass),
          csvEscape(tx.clientIp || ''),
          csvEscape(tx.dnsServer),
          tx.transport,
          tx.status,
          csvEscape(tx.responseCode || ''),
          tx.responseTimeMs != null ? tx.responseTimeMs.toFixed(2) : '',
          csvEscape(tx.answerSummary),
          tx.retransmissionCount,
          tx.truncated,
          tx.observationSource,
        ].join(',')
      );
    }
    return {
      content: `${lines.join('\n')}\n`,
      mime: 'text/csv; charset=utf-8',
      count: records.length,
    };
  }

  public exportHistoryToFile(filePath: string, format: string): DnsExportResult {
    const fmt = format.toLowerCase() === 'json' ? 'json' : 'csv';
    const trimmed = filePath.trim();
    if (!trimmed || trimmed.includes('\0') || trimmed.split(/[\\/]/).includes('..')) {
      return {
        success: false,
        format: fmt,
        path: trimmed,
        recordsExported: 0,
        bytesWritten: 0,
        error: 'Export path is invalid or contains parent traversal (..).',
      };
    }
    if (!trimmed.toLowerCase().endsWith(`.${fmt}`)) {
      return {
        success: false,
        format: fmt,
        path: trimmed,
        recordsExported: 0,
        bytesWritten: 0,
        error: `Filename must end with .${fmt}`,
      };
    }
    try {
      const exported = this.exportHistoryBuffer(fmt);
      fs.mkdirSync(path.dirname(path.resolve(trimmed)), { recursive: true });
      fs.writeFileSync(path.resolve(trimmed), exported.content, 'utf8');
      return {
        success: true,
        format: fmt,
        path: path.resolve(trimmed),
        recordsExported: exported.count,
        bytesWritten: Buffer.byteLength(exported.content, 'utf8'),
        error: null,
      };
    } catch (err: any) {
      return {
        success: false,
        format: fmt,
        path: trimmed,
        recordsExported: 0,
        bytesWritten: 0,
        error: err.message || 'Failed to write DNS export file.',
      };
    }
  }

  public async getDiagnostics(interfaces: NetworkInterface[]): Promise<DnsDiagnosticsReport> {
    const cfg = await this.getServerConfiguration(interfaces);
    const passiveChecks: DnsDiagnosticItem[] = [
      {
        id: 'configured-servers',
        name: 'Configured DNS Servers',
        category: 'Configuration',
        status: cfg.servers.length > 0 ? 'passed' : 'failed',
        summary:
          cfg.servers.length > 0
            ? `${cfg.servers.length} server(s) configured (${cfg.servers
                .slice(0, 4)
                .map((s) => s.address)
                .join(', ')})`
            : 'No DNS servers discovered',
        details: `Discovered via ${cfg.osSource}.`,
        target: cfg.servers[0]?.address ?? null,
        latencyMs: null,
        observationSource: 'os_api',
      },
      {
        id: 'os-config-availability',
        name: 'OS DNS Configuration Access',
        category: 'System',
        status: cfg.osSource !== 'unavailable' ? 'passed' : 'warning',
        summary: `Source: ${cfg.osSource}`,
        details:
          cfg.osSource !== 'unavailable'
            ? 'OS DNS configuration read safely in read-only mode.'
            : 'OS resolver configuration sources unavailable.',
        target: null,
        latencyMs: null,
        observationSource: 'os_api',
      },
      {
        id: 'local-stub-resolver',
        name: 'Local Stub Resolver',
        category: 'Routing',
        status: cfg.localStubDetected ? 'warning' : 'passed',
        summary: cfg.localStubDetected
          ? `Local stub detected (${cfg.stubAddresses.join(', ')})`
          : 'Direct upstream / interface DNS',
        details: cfg.localStubDetected
          ? 'Local stub resolvers forward queries upstream from loopback.'
          : 'Queries route directly to configured resolvers.',
        target: cfg.stubAddresses[0] ?? null,
        latencyMs: null,
        observationSource: 'os_api',
      },
      {
        id: 'vpn-dns',
        name: 'VPN DNS Detection',
        category: 'Tunnel',
        status: cfg.vpnDnsDetected ? 'warning' : 'passed',
        summary: cfg.vpnDnsDetected
          ? 'VPN tunnel DNS server detected'
          : 'No VPN-specific DNS interface detected',
        details: cfg.vpnDnsDetected
          ? 'DNS servers are configured on a VPN interface.'
          : 'DNS servers belong to standard interfaces.',
        target: null,
        latencyMs: null,
        observationSource: 'os_api',
      },
      {
        id: 'encrypted-dns',
        name: 'Encrypted DNS (DoT/DoH/DoQ)',
        category: 'Visibility',
        status: cfg.encryptedDnsConfigured ? 'warning' : 'not_tested',
        summary: cfg.encryptedDnsConfigured
          ? 'OS-level encrypted DNS configured'
          : 'No OS-level DoT/DoH enforcement reported',
        details: cfg.encryptedDnsNote,
        target: null,
        latencyMs: null,
        observationSource: 'os_api',
      },
    ];

    const activeTests: DnsDiagnosticItem[] =
      this.activeTests.length > 0
        ? this.activeTests
        : [
            {
              id: 'active-probe-ready',
              name: 'On-Demand DNS Probe',
              category: 'Active Test',
              status: 'not_tested',
              summary: 'Not tested yet (opt-in on user click)',
              details:
                "Click 'Run Diagnostic Tests' to test UDP/53 & TCP/53 reachability, IPv4/IPv6 resolution, and NXDOMAIN handling.",
              target: null,
              latencyMs: null,
              observationSource: 'diagnostic_probe',
            },
          ];

    return {
      timestampMs: Date.now(),
      passiveChecks,
      activeTests,
      encryptedDnsNotice: cfg.encryptedDnsNote,
    };
  }

  public async runDiagnostics(
    targetServer: string | null | undefined,
    testDomain: string | null | undefined,
    interfaces: NetworkInterface[]
  ): Promise<DnsDiagnosticsReport> {
    const cfg = await this.getServerConfiguration(interfaces);
    const serverIp =
      targetServer?.trim() ||
      cfg.servers.find((s) => s.isPrimary)?.address ||
      cfg.servers[0]?.address;

    if (!serverIp || (!net.isIPv4(serverIp) && !net.isIPv6(serverIp))) {
      throw new Error('No valid DNS server IP address is available or specified to test.');
    }

    const domain = (testDomain || 'example.com').trim().replace(/\.+$/, '').toLowerCase();
    if (!domain || domain.length > 253 || !/^[a-z0-9._-]+$/.test(domain)) {
      throw new Error('Invalid test domain.');
    }

    const [aRes, aaaaRes, tcpRes, nxRes] = await Promise.all([
      this.probeUdp(
        'udp-a-resolution',
        `UDP/53 IPv4 (A) Resolution (${domain})`,
        serverIp,
        domain,
        1
      ),
      this.probeUdp(
        'udp-aaaa-resolution',
        `UDP/53 IPv6 (AAAA) Resolution (${domain})`,
        serverIp,
        domain,
        28
      ),
      this.probeTcp(serverIp, domain),
      this.probeNxdomain(serverIp),
    ]);

    this.activeTests = [aRes, aaaaRes, tcpRes, nxRes];
    return this.getDiagnostics(interfaces);
  }

  private probeUdp(
    id: string,
    name: string,
    serverIp: string,
    domain: string,
    qtype: number
  ): Promise<DnsDiagnosticItem> {
    return new Promise((resolve) => {
      const sock = dgram.createSocket(net.isIPv6(serverIp) ? 'udp6' : 'udp4');
      const txId = Math.floor(Math.random() * 60000) + 1;
      const pkt = buildDnsQueryPacket(txId, domain, qtype);
      const started = performance.now();
      let settled = false;

      const finish = (item: DnsDiagnosticItem) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          sock.close();
        } catch {
          // ignore
        }
        resolve(item);
      };

      const timer = setTimeout(() => {
        finish({
          id,
          name,
          category: 'Resolution',
          status: 'failed',
          summary: 'UDP/53 DNS query timed out (1800ms)',
          details: `No UDP/53 response received from ${serverIp}.`,
          target: serverIp,
          latencyMs: null,
          observationSource: 'diagnostic_probe',
        });
      }, 1800);

      sock.on('error', (err) => {
        finish({
          id,
          name,
          category: 'Resolution',
          status: 'failed',
          summary: `UDP error: ${err.message}`,
          details: `UDP query to ${serverIp}:53 failed.`,
          target: serverIp,
          latencyMs: null,
          observationSource: 'diagnostic_probe',
        });
      });

      sock.on('message', (msgBuf) => {
        const rtt = round2(performance.now() - started);
        const parsed = parseDnsPayload(msgBuf);
        if (!parsed || parsed.transactionId !== txId) {
          finish({
            id,
            name,
            category: 'Resolution',
            status: 'warning',
            summary: 'Unexpected UDP DNS response payload',
            details: `Response from ${serverIp} did not match transaction ID.`,
            target: serverIp,
            latencyMs: rtt,
            observationSource: 'diagnostic_probe',
          });
          return;
        }
        const ans =
          parsed.answers.length > 0
            ? `${parsed.rcode} (${parsed.answers
                .slice(0, 2)
                .map((a) => a.summary)
                .join(', ')})`
            : `${parsed.rcode} (0 answers)`;
        finish({
          id,
          name,
          category: 'Resolution',
          status:
            parsed.rcode === 'NOERROR'
              ? 'passed'
              : parsed.rcode === 'NXDOMAIN'
              ? 'warning'
              : 'failed',
          summary: `${ans} in ${rtt.toFixed(2)} ms`,
          details: `Received valid DNS response from ${serverIp}:53 (AA=${parsed.authoritativeAnswer}, TC=${parsed.truncated}, RA=${parsed.recursionAvailable}).`,
          target: serverIp,
          latencyMs: rtt,
          observationSource: 'diagnostic_probe',
        });
      });

      sock.send(pkt, 53, serverIp);
    });
  }

  private probeTcp(serverIp: string, domain: string): Promise<DnsDiagnosticItem> {
    return new Promise((resolve) => {
      const started = performance.now();
      const socket = net.createConnection({ host: serverIp, port: 53, timeout: 1800 });
      const txId = Math.floor(Math.random() * 60000) + 1;
      const body = buildDnsQueryPacket(txId, domain, 1);
      const lenPref = Buffer.alloc(2);
      lenPref.writeUInt16BE(body.length, 0);
      let buf = Buffer.alloc(0);
      let settled = false;

      const finish = (item: DnsDiagnosticItem) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(item);
      };

      socket.on('connect', () => {
        socket.write(Buffer.concat([lenPref, body]));
      });
      socket.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        if (buf.length >= 2) {
          const expected = buf.readUInt16BE(0);
          if (buf.length >= 2 + expected) {
            const rtt = round2(performance.now() - started);
            const parsed = parseDnsPayload(buf.subarray(2, 2 + expected));
            finish({
              id: 'tcp-53-reachability',
              name: 'TCP/53 DNS Transport Check',
              category: 'Reachability',
              status: parsed ? 'passed' : 'warning',
              summary: parsed
                ? `TCP/53 responded (${parsed.rcode}) in ${rtt.toFixed(2)} ms`
                : 'TCP/53 responded with unparsed frame',
              details: `TCP/53 transport tested against ${serverIp}.`,
              target: serverIp,
              latencyMs: rtt,
              observationSource: 'diagnostic_probe',
            });
          }
        }
      });
      socket.on('timeout', () => {
        finish({
          id: 'tcp-53-reachability',
          name: 'TCP/53 DNS Transport Check',
          category: 'Reachability',
          status: 'warning',
          summary: 'TCP/53 timed out',
          details: `TCP/53 to ${serverIp} timed out (some stubs only allow UDP/53).`,
          target: serverIp,
          latencyMs: null,
          observationSource: 'diagnostic_probe',
        });
      });
      socket.on('error', (err) => {
        finish({
          id: 'tcp-53-reachability',
          name: 'TCP/53 DNS Transport Check',
          category: 'Reachability',
          status: 'warning',
          summary: `TCP/53 unreachable (${err.message})`,
          details: `Could not open TCP/53 to ${serverIp}.`,
          target: serverIp,
          latencyMs: null,
          observationSource: 'diagnostic_probe',
        });
      });
    });
  }

  private async probeNxdomain(serverIp: string): Promise<DnsDiagnosticItem> {
    const res = await this.probeUdp(
      'nxdomain-handling',
      'NXDOMAIN Handling Check (RFC 6761 .invalid)',
      serverIp,
      'sysmon-nxdomain-check.invalid',
      1
    );
    if (res.summary.startsWith('NXDOMAIN')) {
      res.status = 'passed';
      res.details = `Resolver ${serverIp} properly returned NXDOMAIN for reserved .invalid domain.`;
    } else if (res.summary.startsWith('NOERROR')) {
      res.status = 'warning';
      res.details = `Resolver ${serverIp} returned NOERROR for reserved .invalid domain (possible interception).`;
    }
    return res;
  }
}

export const hostDnsMonitor = new HostDnsMonitor();
