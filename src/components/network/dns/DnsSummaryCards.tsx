import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Globe,
  Server,
  Timer,
} from 'lucide-react';
import { DnsCacheInfo, DnsMonitoringStatus, DnsStatistics } from '../../../types/dns';

interface DnsSummaryCardsProps {
  statistics: DnsStatistics | null;
  status: DnsMonitoringStatus | null;
  cacheInfo: DnsCacheInfo | null;
  configuredServersCount: number;
}

export const DnsSummaryCards: React.FC<DnsSummaryCardsProps> = ({
  statistics,
  status,
  cacheInfo,
  configuredServersCount,
}) => {
  const activeServers =
    statistics && statistics.activeDnsServersCount > 0
      ? statistics.activeDnsServersCount
      : configuredServersCount;

  const avgMs = statistics?.avgResponseTimeMs;
  const maxMs = statistics?.slowestResponseTimeMs;

  const showCacheCard = Boolean(
    cacheInfo?.supported &&
      (statistics?.cacheSummaryAvailable ||
        cacheInfo?.currentCacheSize !== null ||
        cacheInfo?.entriesAvailable)
  );

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Observed Queries</span>
          <Activity className="w-3.5 h-3.5 text-cyan-400" />
        </div>
        <div className="text-lg font-bold font-mono-num text-slate-100">
          {(statistics?.totalQueriesObserved ?? 0).toLocaleString()}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          {status?.enabled
            ? `${(statistics?.queriesPerSec ?? 0).toFixed(2)} q/s live`
            : 'Monitoring stopped'}
        </div>
      </div>

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Successful</span>
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
        </div>
        <div className="text-lg font-bold font-mono-num text-emerald-400">
          {(statistics?.successfulResponses ?? 0).toLocaleString()}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          NOERROR responses
        </div>
      </div>

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Failed / Timeout</span>
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
        </div>
        <div className="text-lg font-bold font-mono-num text-amber-300">
          {(statistics?.failedQueries ?? 0).toLocaleString()}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          NX {statistics?.nxdomainCount ?? 0} · SF {statistics?.servfailCount ?? 0} · TO{' '}
          {statistics?.timeoutCount ?? 0}
        </div>
      </div>

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Avg RTT</span>
          <Clock className="w-3.5 h-3.5 text-sky-400" />
        </div>
        <div className="text-lg font-bold font-mono-num text-sky-300">
          {avgMs !== null && avgMs !== undefined ? `${avgMs.toFixed(1)} ms` : '—'}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          Matched wire RTT
        </div>
      </div>

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Slowest RTT</span>
          <Timer className="w-3.5 h-3.5 text-orange-400" />
        </div>
        <div className="text-lg font-bold font-mono-num text-orange-300">
          {maxMs !== null && maxMs !== undefined ? `${maxMs.toFixed(1)} ms` : '—'}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          Retrans: {statistics?.retransmissionCount ?? 0}
        </div>
      </div>

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>Unique Domains</span>
          <Globe className="w-3.5 h-3.5 text-teal-400" />
        </div>
        <div className="text-lg font-bold font-mono-num text-slate-100">
          {(statistics?.uniqueDomainsCount ?? 0).toLocaleString()}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          Observed QNAMEs
        </div>
      </div>

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>DNS Servers</span>
          <Server className="w-3.5 h-3.5 text-indigo-400" />
        </div>
        <div className="text-lg font-bold font-mono-num text-slate-100">
          {activeServers.toLocaleString()}
        </div>
        <div className="text-[11px] font-mono-num text-slate-400 truncate">
          {statistics && statistics.activeDnsServersCount > 0 ? 'Active resolvers' : 'OS configured'}
        </div>
      </div>

      <div
        className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-1"
        title={cacheInfo?.limitationNote || 'OS DNS Cache Availability'}
      >
        <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 uppercase tracking-wider">
          <span>OS DNS Cache</span>
          <Database className="w-3.5 h-3.5 text-slate-400" />
        </div>
        {showCacheCard ? (
          <>
            <div className="text-lg font-bold font-mono-num text-slate-100">
              {cacheInfo?.currentCacheSize !== null && cacheInfo?.currentCacheSize !== undefined
                ? cacheInfo.currentCacheSize.toLocaleString()
                : cacheInfo?.entries.length.toLocaleString() ?? 'Exposed'}
            </div>
            <div className="text-[11px] font-mono-num text-slate-400 truncate">
              {cacheInfo?.cacheHits !== null && cacheInfo?.cacheHits !== undefined
                ? `Hits ${cacheInfo.cacheHits.toLocaleString()} / Miss ${cacheInfo.cacheMisses?.toLocaleString() ?? '0'}`
                : `${cacheInfo?.entries.length ?? 0} cached records`}
            </div>
          </>
        ) : (
          <>
            <div className="text-sm font-semibold font-mono-num text-slate-400 pt-1">
              Not Exposed
            </div>
            <div className="text-[11px] font-mono-num text-slate-500 truncate">
              OS cache metrics unavailable
            </div>
          </>
        )}
      </div>
    </div>
  );
};
