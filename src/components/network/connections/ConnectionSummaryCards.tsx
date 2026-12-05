import React from 'react';
import { Cable, Activity, Layers, Server } from 'lucide-react';
import { ConnectionStatistics } from '../../../types/network';

interface ConnectionSummaryCardsProps {
  statistics: ConnectionStatistics | null;
  onSelectAppFilter?: (appName: string) => void;
}

export const ConnectionSummaryCards: React.FC<ConnectionSummaryCardsProps> = ({
  statistics,
  onSelectAppFilter,
}) => {
  const stats = statistics ?? {
    totalConnections: 0,
    tcpTotal: 0,
    tcpEstablished: 0,
    listeningSockets: 0,
    udpEndpoints: 0,
    otherProtocols: 0,
    ipv4Count: 0,
    ipv6Count: 0,
    newlyEstablishedCount: 0,
    recentlyClosedCount: 0,
    currentActivityCount: 0,
    activeApplicationsCount: 0,
    topApplication: null,
    topRemoteEndpoints: [],
    stateDistribution: {},
    timestamp: 0,
  };

  const protoTotal = Math.max(1, stats.tcpTotal + stats.udpEndpoints + stats.otherProtocols);
  const tcpPct = Math.round((stats.tcpTotal / protoTotal) * 100);
  const udpPct = Math.round((stats.udpEndpoints / protoTotal) * 100);
  const topRemote = stats.topRemoteEndpoints[0];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 font-mono-num">
      {/* Card 1: Active Connections */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider">
            Active Connections
          </span>
          <Cable className="w-4 h-4 text-emerald-400 shrink-0" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span className="text-2xl font-bold text-emerald-400">{stats.tcpEstablished}</span>
            <span className="text-[11px] text-slate-400 ml-1.5">TCP Established</span>
          </div>
          <span className="text-[11px] text-slate-400">{stats.totalConnections} total</span>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#141E28] text-[11px]">
          <div>
            <div className="text-slate-500 text-[10px]">TCP</div>
            <div className="text-slate-200 font-semibold">{stats.tcpTotal}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[10px]">Listening</div>
            <div className="text-sky-400 font-semibold">{stats.listeningSockets}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[10px]">UDP Ep.</div>
            <div className="text-amber-300 font-semibold">{stats.udpEndpoints}</div>
          </div>
        </div>
      </div>

      {/* Card 2: Network Activity */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider">
            Connection Activity
          </span>
          <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span className="text-2xl font-bold text-cyan-300">{stats.currentActivityCount}</span>
            <span className="text-[11px] text-slate-400 ml-1.5">Active TCP</span>
          </div>
          <span className="text-[11px] text-emerald-400">+{stats.newlyEstablishedCount} new</span>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#141E28] text-[11px]">
          <div>
            <div className="text-slate-500 text-[10px]">Newly Observed</div>
            <div className="text-emerald-400 font-semibold">{stats.newlyEstablishedCount}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[10px]">Recently Closed (60s)</div>
            <div className="text-rose-300 font-semibold">{stats.recentlyClosedCount}</div>
          </div>
        </div>
      </div>

      {/* Card 3: Protocol Distribution */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider">
            Protocol Distribution
          </span>
          <Layers className="w-4 h-4 text-sky-400 shrink-0" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-cyan-300 font-semibold">TCP {tcpPct}%</span>
            <span className="text-amber-300 font-semibold">UDP {udpPct}%</span>
          </div>
          <div className="w-full h-1.5 rounded bg-[#080B10] overflow-hidden flex border border-[#1A2633]">
            <div
              className="h-full bg-cyan-400 transition-all duration-300"
              style={{ width: `${tcpPct}%` }}
            />
            <div
              className="h-full bg-amber-400 transition-all duration-300"
              style={{ width: `${udpPct}%` }}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#141E28] text-[11px]">
          <div>
            <div className="text-slate-500 text-[10px]">IPv4 Sockets</div>
            <div className="text-slate-200 font-semibold">{stats.ipv4Count}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[10px]">IPv6 Sockets</div>
            <div className="text-slate-200 font-semibold">{stats.ipv6Count}</div>
          </div>
        </div>
      </div>

      {/* Card 4: Application & Remote Summary */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider">
            Application Summary
          </span>
          <Server className="w-4 h-4 text-violet-400 shrink-0" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span className="text-2xl font-bold text-slate-100">
              {stats.activeApplicationsCount}
            </span>
            <span className="text-[11px] text-slate-400 ml-1.5">Apps Communicating</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#141E28] text-[11px]">
          <div className="min-w-0">
            <div className="text-slate-500 text-[10px]">Top App</div>
            {stats.topApplication ? (
              <button
                type="button"
                onClick={() => onSelectAppFilter?.(stats.topApplication!.name)}
                className="text-cyan-300 hover:underline font-semibold truncate block w-full text-left cursor-pointer"
                title={`${stats.topApplication.name} (${stats.topApplication.totalSockets} sockets)`}
              >
                {stats.topApplication.name} ({stats.topApplication.totalSockets})
              </button>
            ) : (
              <div className="text-slate-500">—</div>
            )}
          </div>
          <div className="min-w-0">
            <div className="text-slate-500 text-[10px]">Top Remote Host</div>
            <div
              className="text-slate-200 truncate"
              title={
                topRemote
                  ? `${topRemote.remoteAddress}${topRemote.remotePort ? `:${topRemote.remotePort}` : ''} (${topRemote.connectionsCount} connections)`
                  : 'No active remote peers'
              }
            >
              {topRemote
                ? `${topRemote.remoteAddress} (${topRemote.connectionsCount})`
                : '—'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
