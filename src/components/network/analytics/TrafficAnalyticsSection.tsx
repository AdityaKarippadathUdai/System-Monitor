import React, { useState } from 'react';
import { Download, ArrowDownUp, AlertCircle } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Brush,
} from 'recharts';
import type { AnalyticsFilterQuery, NetworkTrafficAnalytics } from '../../../types/analytics';
import { systemMonitorService } from '../../../services/systemMonitor';
import { formatBandwidthRate, formatBytes } from '../../../utils/formatters';
import type { BandwidthUnit } from '../../../types/system';

interface Props {
  traffic: NetworkTrafficAnalytics | null;
  filter: AnalyticsFilterQuery;
}

export const TrafficAnalyticsSection: React.FC<Props> = ({ traffic, filter }) => {
  const [unit, setUnit] = useState<BandwidthUnit>('KB/s');
  const [showPeaks, setShowPeaks] = useState(true);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  if (!traffic) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading traffic series and interface breakdown...
      </div>
    );
  }

  const handleExport = async (format: 'csv' | 'json') => {
    try {
      const res = await systemMonitorService.exportNetworkAnalyticsSection(
        'traffic',
        format,
        undefined,
        filter
      );
      setExportMsg(`Exported ${res.recordsExported} traffic point(s) as ${format.toUpperCase()}.`);
    } catch (err: any) {
      setExportMsg(err?.message || 'Failed exporting traffic metrics');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <ArrowDownUp className="w-4 h-4 text-cyan-400" />
              Historical Throughput & Peak Series ({traffic.windowLabel})
            </h3>
            <p className="text-xs text-slate-400 font-mono-num">
              Downloaded: {formatBytes(traffic.totalDownloadedBytes)} · Uploaded:{' '}
              {formatBytes(traffic.totalUploadedBytes)} · Gaps detected: {traffic.series.gapCount}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-[#1E2A36] bg-[#0B1118] p-0.5 text-xs">
              {(['B/s', 'KB/s', 'MB/s', 'Mbps'] as BandwidthUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`px-2 py-1 rounded-md font-mono-num transition-colors ${
                    unit === u ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowPeaks((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                showPeaks
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-[#1E2A36] bg-[#0B1118] text-slate-400'
              }`}
            >
              {showPeaks ? 'Peak Series: On' : 'Peak Series: Off'}
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] hover:border-cyan-500/40 text-xs text-slate-200"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] hover:border-cyan-500/40 text-xs text-slate-200"
            >
              <Download className="w-3.5 h-3.5" /> JSON
            </button>
          </div>
        </div>

        {exportMsg && (
          <div className="mb-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-300">
            {exportMsg}
          </div>
        )}

        {traffic.series.gapCount > 0 && (
          <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300 flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {traffic.series.gapCount} collection gap(s) detected in this window (app closed, sleeping, or interface reset). Gaps are not interpolated.
          </div>
        )}

        <div className="h-72 w-full">
          {traffic.series.points.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={traffic.series.points}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} minTickGap={24} />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(v) => formatBandwidthRate(Number(v), unit)}
                  width={84}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1118',
                    borderColor: '#1E2A36',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(v: any, name: string) => [formatBandwidthRate(Number(v), unit), name]}
                />
                <Area
                  type="monotone"
                  dataKey="downloadBytesSec"
                  name="Avg Download"
                  stroke="#06b6d4"
                  fill="#06b6d4"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="uploadBytesSec"
                  name="Avg Upload"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
                {showPeaks && (
                  <Area
                    type="monotone"
                    dataKey="peakDownloadBytesSec"
                    name="Peak Download"
                    stroke="#f59e0b"
                    fill="none"
                    strokeDasharray="4 2"
                    strokeWidth={1.5}
                  />
                )}
                {traffic.series.points.length > 12 && (
                  <Brush dataKey="label" height={22} stroke="#3b82f6" fill="#0B1118" />
                )}
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              No historical traffic samples recorded for the selected time range.
            </div>
          )}
        </div>
      </div>

      {/* Per-Interface Breakdown */}
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E2A36] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">Interface Traffic Breakdown</h3>
          <span className="text-xs text-slate-400 font-mono-num">{traffic.interfaces.length} interfaces</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Interface</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium">State</th>
                <th className="py-2.5 px-3 font-medium text-right">Downloaded</th>
                <th className="py-2.5 px-3 font-medium text-right">Uploaded</th>
                <th className="py-2.5 px-3 font-medium text-right">Current Down / Up</th>
                <th className="py-2.5 px-3 font-medium text-right">Errors / Drops</th>
                <th className="py-2.5 px-3 font-medium text-right">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2A36]">
              {traffic.interfaces.map((iface) => (
                <tr key={iface.interfaceName} className="hover:bg-[#16202B]">
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-100">{iface.displayName}</div>
                    <div className="text-[11px] text-slate-400 font-mono-num">{iface.interfaceName}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">
                    {iface.interfaceType}
                    {iface.isVirtual ? ' (Virtual)' : ''}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={iface.isUp ? 'text-emerald-400' : 'text-slate-500'}>
                      {iface.isUp ? 'UP' : 'DOWN'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-200">
                    {formatBytes(iface.downloadedBytes)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-200">
                    {formatBytes(iface.uploadedBytes)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-cyan-300">
                    {formatBandwidthRate(iface.currentDownloadBytesSec, unit)} /{' '}
                    {formatBandwidthRate(iface.currentUploadBytesSec, unit)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-400">
                    {iface.rxErrors == null && iface.txErrors == null
                      ? 'N/A'
                      : (iface.rxErrors ?? 0) + (iface.txErrors ?? 0)}{' '}
                    /{' '}
                    {iface.rxDropped == null && iface.txDropped == null
                      ? 'N/A'
                      : (iface.rxDropped ?? 0) + (iface.txDropped ?? 0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-200">
                    {iface.sharePercent.toFixed(1)}%
                  </td>
                </tr>
              ))}
              {traffic.interfaces.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    No matching network interfaces found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
