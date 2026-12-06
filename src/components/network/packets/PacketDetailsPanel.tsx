import React, { useState } from 'react';
import { Lock, Maximize2, Minimize2, Shield, X } from 'lucide-react';
import { PacketDetails } from '../../../types/packet';
import { PacketHexViewer } from './PacketHexViewer';

interface PacketDetailsPanelProps {
  details: PacketDetails | null;
  isLoading: boolean;
  onClose: () => void;
}

export const PacketDetailsPanel: React.FC<PacketDetailsPanelProps> = ({
  details,
  isLoading,
  onClose,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!details && !isLoading) return null;

  const meta = details?.metadata;
  const activeFlags = details?.tcp
    ? [
        details.tcp.flagsSyn && 'SYN',
        details.tcp.flagsAck && 'ACK',
        details.tcp.flagsFin && 'FIN',
        details.tcp.flagsRst && 'RST',
        details.tcp.flagsPsh && 'PSH',
        details.tcp.flagsUrg && 'URG',
      ]
        .filter(Boolean)
        .join(' · ') || 'NONE'
    : null;

  return (
    <div
      className={`bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4 font-mono-num ${
        expanded ? 'max-h-[760px] overflow-y-auto' : 'max-h-[520px] overflow-y-auto'
      }`}
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#141E28]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h3 className="text-sm font-bold text-slate-100">
            {meta ? `Packet #${meta.id} Inspector` : 'Inspecting Packet...'}
          </h3>
          {meta && (
            <span className="text-xs text-cyan-300">
              {meta.protocolLabel}
              {meta.protocolHint ? ` (Port Hint: ${meta.protocolHint})` : ''}
              {meta.truncated ? ' · Truncated at Snaplen' : ''}
              {meta.malformed ? ' · Malformed Header' : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-300 cursor-pointer"
            title={expanded ? 'Compact inspector height' : 'Expand inspector height'}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-300 cursor-pointer"
            aria-label="Close packet details"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isLoading && !details ? (
        <div className="py-8 text-center text-xs text-slate-400">
          Decoding link, network, transport, and observable application headers...
        </div>
      ) : details && meta ? (
        <div className="space-y-4">
          {/* Structured Layer Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
            {/* General */}
            <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
              <div className="text-[11px] text-cyan-300 font-semibold uppercase tracking-wider">
                General Frame
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Timestamp:</span>
                <span className="text-slate-200">
                  {new Date(meta.timestampMs).toISOString().replace('T', ' ').replace('Z', '')}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Interface / Link:</span>
                <span className="text-slate-200">
                  {meta.interfaceName} · {meta.linkLayer}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Wire / Captured:</span>
                <span className="text-slate-200">
                  {meta.length} B / {meta.capturedLength} B
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Direction:</span>
                <span className="text-slate-200 capitalize">{meta.direction}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Classification:</span>
                <span className="text-slate-200">{meta.identificationBasis}</span>
              </div>
            </div>

            {/* Ethernet */}
            {details.ethernet && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-cyan-300 font-semibold uppercase tracking-wider">
                  Ethernet II
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Source MAC:</span>
                  <span className="text-slate-200">{details.ethernet.sourceMac}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Destination MAC:</span>
                  <span className="text-slate-200">{details.ethernet.destinationMac}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">EtherType:</span>
                  <span className="text-slate-200">
                    0x{details.ethernet.etherType.toString(16).padStart(4, '0')} (
                    {details.ethernet.etherTypeName})
                  </span>
                </div>
                {details.ethernet.vlanId !== null && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">802.1Q VLAN ID:</span>
                    <span className="text-slate-200">{details.ethernet.vlanId}</span>
                  </div>
                )}
              </div>
            )}

            {/* ARP */}
            {details.arp && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-amber-300 font-semibold uppercase tracking-wider">
                  ARP Header
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Operation:</span>
                  <span className="text-slate-200">{details.arp.operation}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Sender:</span>
                  <span className="text-slate-200">
                    {details.arp.senderIp} ({details.arp.senderMac})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Target:</span>
                  <span className="text-slate-200">
                    {details.arp.targetIp} ({details.arp.targetMac})
                  </span>
                </div>
              </div>
            )}

            {/* IPv4 */}
            {details.ipv4 && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-emerald-300 font-semibold uppercase tracking-wider">
                  IPv4 Header
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Source IP:</span>
                  <span className="text-slate-200">{details.ipv4.sourceIp}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Destination IP:</span>
                  <span className="text-slate-200">{details.ipv4.destinationIp}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">TTL / Protocol:</span>
                  <span className="text-slate-200">
                    {details.ipv4.ttl} · {details.ipv4.protocolName} ({details.ipv4.protocol})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Total Len / IHL:</span>
                  <span className="text-slate-200">
                    {details.ipv4.totalLength} B / {details.ipv4.headerLength} B
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Flags / Frag:</span>
                  <span className="text-slate-200">
                    ID 0x{details.ipv4.identification.toString(16)}
                    {details.ipv4.dontFragment ? ' · DF' : ''}
                    {details.ipv4.moreFragments ? ' · MF' : ''}
                    {details.ipv4.fragmentOffset > 0 ? ` · off=${details.ipv4.fragmentOffset}` : ''}
                  </span>
                </div>
              </div>
            )}

            {/* IPv6 */}
            {details.ipv6 && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-emerald-300 font-semibold uppercase tracking-wider">
                  IPv6 Header
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Source IP:</span>
                  <span className="text-slate-200 break-all text-right">{details.ipv6.sourceIp}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Destination IP:</span>
                  <span className="text-slate-200 break-all text-right">
                    {details.ipv6.destinationIp}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Hop Limit / Next:</span>
                  <span className="text-slate-200">
                    {details.ipv6.hopLimit} · {details.ipv6.nextHeaderName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Flow / Payload:</span>
                  <span className="text-slate-200">
                    0x{details.ipv6.flowLabel.toString(16)} · {details.ipv6.payloadLength} B
                  </span>
                </div>
              </div>
            )}

            {/* TCP */}
            {details.tcp && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-sky-300 font-semibold uppercase tracking-wider">
                  TCP Segment
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Ports:</span>
                  <span className="text-slate-200">
                    {details.tcp.sourcePort} &rarr; {details.tcp.destinationPort}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Flags:</span>
                  <span className="text-cyan-300">{activeFlags}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Seq / Ack:</span>
                  <span className="text-slate-200">
                    {details.tcp.sequenceNumber} / {details.tcp.acknowledgmentNumber}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Win / Hdr / Payload:</span>
                  <span className="text-slate-200">
                    {details.tcp.windowSize} / {details.tcp.headerLength} B /{' '}
                    {details.tcp.payloadLength} B
                  </span>
                </div>
              </div>
            )}

            {/* UDP */}
            {details.udp && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-sky-300 font-semibold uppercase tracking-wider">
                  UDP Datagram
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Ports:</span>
                  <span className="text-slate-200">
                    {details.udp.sourcePort} &rarr; {details.udp.destinationPort}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Length / Payload:</span>
                  <span className="text-slate-200">
                    {details.udp.length} B / {details.udp.payloadLength} B
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Checksum:</span>
                  <span className="text-slate-200">
                    0x{details.udp.checksum.toString(16).padStart(4, '0')}
                  </span>
                </div>
              </div>
            )}

            {/* ICMP */}
            {details.icmp && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-amber-300 font-semibold uppercase tracking-wider">
                  {details.icmp.isV6 ? 'ICMPv6 Header' : 'ICMP Header'}
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Type / Code:</span>
                  <span className="text-slate-200">
                    {details.icmp.typeName} ({details.icmp.icmpType}/{details.icmp.code})
                  </span>
                </div>
                {details.icmp.identifier !== null && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">ID / Seq:</span>
                    <span className="text-slate-200">
                      {details.icmp.identifier} / {details.icmp.sequence ?? 0}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Observable Application Metadata */}
            {details.application && (
              <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
                <div className="text-[11px] text-violet-300 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                  {details.application.encrypted && <Lock className="w-3 h-3 text-emerald-400" />}
                  <span>Observable L7 Metadata ({details.application.protocol})</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Basis:</span>
                  <span className="text-slate-200">{details.application.identificationBasis}</span>
                </div>
                {details.application.dnsQueryNames.length > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">DNS Queries:</span>
                    <span className="text-cyan-300 break-all text-right">
                      {details.application.dnsQueryNames.join(', ')} (
                      {details.application.dnsRecordTypes.join(', ')})
                    </span>
                  </div>
                )}
                {details.application.httpMethod && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">HTTP Request:</span>
                    <span className="text-cyan-300 break-all text-right">
                      {details.application.httpMethod} {details.application.httpPath || '/'}
                    </span>
                  </div>
                )}
                {details.application.httpHost && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">HTTP Host:</span>
                    <span className="text-slate-200">{details.application.httpHost}</span>
                  </div>
                )}
                {details.application.httpStatusCode !== null && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">HTTP Status:</span>
                    <span className="text-slate-200">{details.application.httpStatusCode}</span>
                  </div>
                )}
                {details.application.tlsVersion && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">TLS Record:</span>
                    <span className="text-slate-200">
                      {details.application.tlsVersion} · {details.application.tlsRecordType}
                      {details.application.tlsHandshakeType
                        ? ` (${details.application.tlsHandshakeType})`
                        : ''}
                    </span>
                  </div>
                )}
                {details.application.tlsSni && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">TLS SNI:</span>
                    <span className="text-cyan-300">{details.application.tlsSni}</span>
                  </div>
                )}
                {details.application.portHint && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Port Hint Only:</span>
                    <span className="text-amber-300">{details.application.portHint}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Hex & ASCII Dump */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-slate-300 uppercase tracking-wider font-semibold">
                Raw Packet Bytes (Hex &amp; ASCII)
              </div>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{details.privacyNote}</span>
              </div>
            </div>
            <PacketHexViewer rawBytes={details.rawBytes} byteRanges={details.byteRanges} />
          </div>
        </div>
      ) : null}
    </div>
  );
};
