import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Cpu,
  Globe,
  HardDrive,
  Laptop,
  Network,
  ShieldAlert,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type {
  NetworkAnalyticsOverview,
  NetworkTimelinePoint,
  NetworkTrafficAnalytics,
  PeriodMetricDelta,
} from '../../../types/analytics';
import { formatBytes, formatSpeed } from '../../../utils/formatters';

interface Props {
  overview: NetworkAnalyticsOverview | null;
  traffic: NetworkTrafficAnalytics | null;
  timeline: NetworkTimelinePoint[];
  onNavigateTab: (tab: any) => void;
}

function DeltaTag({ delta, suffix = '' }: { delta?: PeriodMetricDelta | null; suffix?: string }) {
  if (!delta || delta.trend === 'unavailable' || delta.percentChange == null) {
    return <span className="text-[11px] text-slate-500">Prev window: unavailable</span>;
  }
  const positive = delta.trend === 'up';
  const flat = delta.trend === 'flat';
  const sign = delta.percentChange > 0 ? '+' : '';
  return (
    <span
      className={`text-[11px] font-medium font-mono-num ${
        flat ? 'text-slate-400' : positive ? 'text-cyan-400' : 'text-emerald-400'
      }`}
    >
      {sign}
      {delta.percentChange.toFixed(1)}%{suffix} vs prev window
    </span>
  );
}

export const AnalyticsOverviewSection: React.FC<Props> = ({
  overview,
  traffic,
  timeline,
  onNavigateTab,
}) => {
  if (!overview) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Collecting host network analytics across monitored modules...
      </div>
    );
  }

  const seriesPoints = traffic?.series.points || [];
  const cov = overview.coverage;

  return (
    <div className="space-y-4">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Total Downloaded ({overview.windowLabel})</span>
            <ArrowDown className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-xl font-bold text-slate-100 font-mono-num">
            {formatBytes(overview.totalDownloadedBytes)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-mono-num">
              Avg {formatSpeed(overview.averageDownloadBytesSec)} / Peak{' '}
              {formatSpeed(overview.peakDownloadBytesSec)}
            </span>
          </div>
          <div className="mt-1">
            <DeltaTag delta={overview.comparison?.downloadedBytes} />
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Total Uploaded ({overview.windowLabel})</span>
            <ArrowUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-slate-100 font-mono-num">
            {formatBytes(overview.totalUploadedBytes)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono-num">
            Avg {formatSpeed(overview.averageUploadBytesSec)} / Peak{' '}
            {formatSpeed(overview.peakUploadBytesSec)}
          </div>
          <div className="mt-1">
            <DeltaTag delta={overview.comparison?.uploadedBytes} />
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Active Sockets & Apps</span>
            <Network className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-xl font-bold text-slate-100 font-mono-num">
            {overview.activeConnectionsCount}{' '}
            <span className="text-sm font-normal text-slate-400">
              / {overview.totalConnectionsCount} total
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono-num">
            {overview.activeApplicationsCount} active apps · {overview.listeningPortsCount} listening ports
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {overview.perAppBytesSupported
              ? `${overview.measuredApplicationsCount} apps with byte counters`
              : 'Socket ownership mode (no fabricated per-app bytes)'}
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>DNS & Security Signals</span>
            <ShieldAlert className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-slate-100 font-mono-num">
            {overview.dnsTotalQueries.toLocaleString()}{' '}
            <span className="text-sm font-normal text-slate-400">DNS queries</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono-num">
            Median:{' '}
            {overview.dnsMedianLatencyMs != null ? `${overview.dnsMedianLatencyMs.toFixed(1)} ms` : 'Unavailable'}{' '}
            · Alerts: {overview.activeSecurityAlerts} ({overview.criticalSecurityAlerts} critical)
          </div>
          <div className="mt-1">
            <DeltaTag delta={overview.comparison?.dnsQueriesCount} />
          </div>
        </div>
      </div>

      {/* Secondary Cross-Module Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('quality')}
          className="text-left rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5 hover:border-blue-500/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Speed & Quality</span>
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="mt-1 text-base font-semibold text-slate-100 font-mono-num">
            {overview.latestQualityScore != null ? `${overview.latestQualityScore.toFixed(0)}/100` : 'No recent test'}
            <span className="ml-2 text-xs font-normal text-slate-400">{overview.stabilityState}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 font-mono-num">
            Latency: {overview.latestLatencyMs != null ? `${overview.latestLatencyMs.toFixed(1)} ms` : 'Unavailable'}
            {overview.latestSpeedDownloadMbps != null
              ? ` · ${overview.latestSpeedDownloadMbps.toFixed(1)} Mbps down`
              : ''}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('devices')}
          className="text-left rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5 hover:border-blue-500/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>LAN Devices</span>
            <Laptop className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="mt-1 text-base font-semibold text-slate-100 font-mono-num">
            {overview.onlineDevicesCount} online{' '}
            <span className="text-xs font-normal text-slate-400">
              / {overview.discoveredDevicesTotal} discovered
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 font-mono-num">
            Unknown trust: {overview.unknownDevicesCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('wifi')}
          className="text-left rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5 hover:border-blue-500/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Wireless Status</span>
            <Wifi className="w-3.5 h-3.5 text-violet-400" />
          </div>
          <div className="mt-1 text-base font-semibold text-slate-100 truncate">
            {overview.wifiConnected ? overview.wifiSsid || 'Connected' : 'Not Connected'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 font-mono-num">
            {overview.wifiSignalDbm != null ? `${overview.wifiSignalDbm} dBm` : 'RSSI unavailable'}{' '}
            {overview.wifiBand ? `· ${overview.wifiBand}` : ''}
          </div>
        </button>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Top Observed Entities</span>
            <Cpu className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="mt-1 text-xs text-slate-200 truncate">
            App: <span className="font-semibold">{overview.topApplicationName || 'None observed'}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 truncate">
            Proto: {overview.topProtocolLabel || 'N/A'} · IP: {overview.topEndpointIp || 'N/A'}
          </div>
        </div>
      </div>

      {/* Throughput & Synchronized Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                Aggregate Throughput Timeline ({overview.windowLabel})
              </h3>
              <p className="text-xs text-slate-400">
                Interface: {overview.selectedInterface} · Bucket: {traffic?.series.bucketLabel || 'Live'} · Gaps:{' '}
                {traffic?.series.gapCount ?? 0}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('traffic')}
              className="text-xs text-cyan-400 hover:text-cyan-300 font-medium"
            >
              Open Traffic Analytics →
            </button>
          </div>
          <div className="h-60 w-full">
            {seriesPoints.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={seriesPoints}>
                  <defs>
                    <linearGradient id="anDlGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="anUlGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} minTickGap={24} />
                  <YAxis
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickFormatter={(v) => formatSpeed(Number(v), 0)}
                    width={72}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1118',
                      borderColor: '#1E2A36',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(val: any, name: string) => [formatSpeed(Number(val)), name]}
                  />
                  <Area
                    type="monotone"
                    dataKey="downloadBytesSec"
                    name="Download"
                    stroke="#06b6d4"
                    fill="url(#anDlGrad)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="uploadBytesSec"
                    name="Upload"
                    stroke="#10b981"
                    fill="url(#anUlGrad)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Waiting for historical samples inside selected time window.
              </div>
            )}
          </div>
        </div>

        {/* Monitoring Coverage & Honesty Panel */}
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-400" />
                Monitoring Coverage
              </h3>
              <span
                className={`text-xs font-mono-num font-semibold ${
                  cov.overallStatus === 'available'
                    ? 'text-emerald-400'
                    : cov.overallStatus === 'partial'
                    ? 'text-amber-400'
                    : 'text-slate-400'
                }`}
              >
                {cov.overallCoveragePercent.toFixed(0)}% ({cov.overallStatus})
              </span>
            </div>
            <div className="space-y-2 mt-2">
              {cov.modules.map((m) => (
                <div key={m.moduleId} className="rounded-lg border border-[#1E2A36] bg-[#0B1118] px-2.5 py-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{m.label}</span>
                    <span
                      className={`font-mono-num text-[11px] ${
                        m.status === 'available'
                          ? 'text-emerald-400'
                          : m.status === 'partial'
                          ? 'text-amber-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {m.status} ({m.coveragePercent.toFixed(0)}%)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{m.reason}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[#1E2A36] text-[11px] text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-300 font-medium">
              <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
              Retention: {cov.retentionDays} days · Samples: {cov.observedSamples} · Timeline points:{' '}
              {timeline.length}
            </div>
            {(overview.rxErrors ?? 0) + (overview.txErrors ?? 0) + (overview.rxDropped ?? 0) + (overview.txDropped ?? 0) > 0 && (
              <div className="flex items-center gap-1.5 text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5" />
                Interface errors/drops detected: RX err {overview.rxErrors ?? 'N/A'}, TX err {overview.txErrors ?? 'N/A'}, Drops{' '}
                {overview.rxDropped == null && overview.txDropped == null
                  ? 'N/A'
                  : (overview.rxDropped ?? 0) + (overview.txDropped ?? 0)}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
