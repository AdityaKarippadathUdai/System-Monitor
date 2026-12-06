import React from 'react';
import { Activity, ArrowDownUp, Database, Layers, Shield, Cpu } from 'lucide-react';
import { PacketStatistics, PacketCaptureStatus } from '../../../types/packet';
import { formatBytes, formatSpeed } from '../../../utils/formatters';

interface PacketStatisticsCardsProps {
  statistics: PacketStatistics;
  status: PacketCaptureStatus | null;
}

export const PacketStatisticsCards: React.FC<PacketStatisticsCardsProps> = ({
  statistics,
  status,
}) => {
  const totalPkts = statistics.totalPackets;
  const tcpPct = totalPkts > 0 ? ((statistics.tcpPackets / totalPkts) * 100).toFixed(1) : '0.0';
  const udpPct = totalPkts > 0 ? ((statistics.udpPackets / totalPkts) * 100).toFixed(1) : '0.0';
  const backendDroppedText =
    statistics.backendDropped === null || statistics.backendDropped === undefined
      ? 'N/A'
      : statistics.backendDropped.toLocaleString();

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
      {/* 1. Total Packets & Rate */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Captured Packets</span>
          <Activity className="w-3.5 h-3.5 text-emerald-400" />
        </div>
        <div className="text-xl font-bold font-mono-num text-slate-100">
          {totalPkts.toLocaleString()}
        </div>
        <div className="text-[11px] font-mono-num text-emerald-400">
          {statistics.packetsPerSec.toLocaleString()} pkt/s live
        </div>
      </div>

      {/* 2. Incoming / Outgoing */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Direction Split</span>
          <ArrowDownUp className="w-3.5 h-3.5 text-cyan-400" />
        </div>
        <div className="text-sm font-bold font-mono-num text-slate-100 flex items-baseline gap-2">
          <span className="text-emerald-400">{statistics.incomingPackets.toLocaleString()} In</span>
          <span className="text-slate-500">/</span>
          <span className="text-sky-400">{statistics.outgoingPackets.toLocaleString()} Out</span>
        </div>
        <div className="text-[11px] font-mono-num text-slate-400">
          Unknown: {statistics.unknownDirectionPackets.toLocaleString()}
        </div>
      </div>

      {/* 3. Total Bytes & Average Size */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Captured Volume</span>
          <Database className="w-3.5 h-3.5 text-sky-400" />
        </div>
        <div className="text-xl font-bold font-mono-num text-slate-100">
          {formatBytes(statistics.totalBytes)}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400">
          {formatSpeed(statistics.bytesPerSec)} · Avg {statistics.averagePacketSize} B
        </div>
      </div>

      {/* 4. TCP / UDP Breakdown */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>TCP / UDP</span>
          <Layers className="w-3.5 h-3.5 text-indigo-400" />
        </div>
        <div className="text-sm font-bold font-mono-num text-slate-100 flex items-baseline gap-2">
          <span className="text-cyan-300">{statistics.tcpPackets.toLocaleString()} TCP</span>
          <span className="text-slate-500">/</span>
          <span className="text-indigo-300">{statistics.udpPackets.toLocaleString()} UDP</span>
        </div>
        <div className="text-[11px] font-mono-num text-slate-400">
          {tcpPct}% TCP · {udpPct}% UDP
        </div>
      </div>

      {/* 5. ICMP & Other */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>ICMP &amp; Other</span>
          <Shield className="w-3.5 h-3.5 text-amber-400" />
        </div>
        <div className="text-sm font-bold font-mono-num text-slate-100 flex items-baseline gap-2">
          <span className="text-amber-300">{statistics.icmpPackets.toLocaleString()} ICMP</span>
          <span className="text-slate-500">/</span>
          <span className="text-slate-200">{statistics.otherPackets.toLocaleString()} Other</span>
        </div>
        <div className="text-[11px] font-mono-num text-slate-400">
          Displayed: {statistics.displayedPackets.toLocaleString()} packets
        </div>
      </div>

      {/* 6. Buffer & Drops */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Buffer &amp; Drops</span>
          <Cpu className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <div className="text-sm font-bold font-mono-num text-slate-100">
          {statistics.retainedPackets.toLocaleString()} /{' '}
          {(status?.maxPackets ?? 5000).toLocaleString()} kept
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          OS Drops: {backendDroppedText} · Queue: {statistics.appDropped.toLocaleString()}
        </div>
      </div>
    </div>
  );
};
