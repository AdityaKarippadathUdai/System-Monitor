import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Upload,
  AlertTriangle,
  Cable,
  Bell,
  Cpu,
  Globe,
} from 'lucide-react';
import {
  ApplicationTimePeriod,
  BandwidthUnit,
  ProcessNetworkDetails,
} from '../../../types/system';
import { useApplicationNetworkStore } from '../../../stores/application-network-store';
import {
  formatBandwidthRate,
  formatBytes,
  formatUptime,
} from '../../../utils/formatters';
import { AppIconBadge } from '../AppIconBadge';
import { ApplicationTrafficChart } from './ApplicationTrafficChart';

interface ApplicationDetailsProps {
  details: ProcessNetworkDetails | null;
  isLoading: boolean;
  unit: BandwidthUnit;
  onBack: () => void;
  onRefresh: () => void;
}

export const ApplicationDetails: React.FC<ApplicationDetailsProps> = ({
  details,
  isLoading,
  unit,
  onBack,
  onRefresh,
}) => {
  const {
    selectedProcessHistory,
    selectedProcessHistoryPeriod,
    setSelectedProcessHistoryPeriod,
    refreshSelectedProcessHistory,
    alertConfig,
    setPerAppAlertRule,
  } = useApplicationNetworkStore();

  const pid = details?.usage.pid ?? null;
  const appKey =
    details?.usage.identity?.applicationKey ||
    (details?.usage.executablePath
      ? details.usage.executablePath.toLowerCase()
      : details?.usage.name.toLowerCase() || '');

  useEffect(() => {
    if (pid !== null || appKey) {
      void refreshSelectedProcessHistory(pid, appKey || null, selectedProcessHistoryPeriod);
    }
  }, [pid, appKey, selectedProcessHistoryPeriod, refreshSelectedProcessHistory]);

  const existingRule = appKey ? alertConfig.perAppRules[appKey] : undefined;
  const [dlLimitMb, setDlLimitMb] = useState<string>(
    existingRule?.downloadThresholdBytesSec
      ? String(Math.round((existingRule.downloadThresholdBytesSec / (1024 * 1024)) * 10) / 10)
      : ''
  );
  const [ulLimitMb, setUlLimitMb] = useState<string>(
    existingRule?.uploadThresholdBytesSec
      ? String(Math.round((existingRule.uploadThresholdBytesSec / (1024 * 1024)) * 10) / 10)
      : ''
  );
  const [totalLimitMb, setTotalLimitMb] = useState<string>(
    existingRule?.totalDataThresholdBytes
      ? String(Math.round(existingRule.totalDataThresholdBytes / (1024 * 1024)))
      : ''
  );

  useEffect(() => {
    setDlLimitMb(
      existingRule?.downloadThresholdBytesSec
        ? String(Math.round((existingRule.downloadThresholdBytesSec / (1024 * 1024)) * 10) / 10)
        : ''
    );
    setUlLimitMb(
      existingRule?.uploadThresholdBytesSec
        ? String(Math.round((existingRule.uploadThresholdBytesSec / (1024 * 1024)) * 10) / 10)
        : ''
    );
    setTotalLimitMb(
      existingRule?.totalDataThresholdBytes
        ? String(Math.round(existingRule.totalDataThresholdBytes / (1024 * 1024)))
        : ''
    );
  }, [appKey, existingRule]);

  const connectionMetrics = useMemo(() => {
    if (!details) {
      return {
        remoteAddresses: [] as string[],
        remotePorts: [] as number[],
        stateCounts: [] as Array<[string, number]>,
      };
    }
    const addrSet = new Set<string>(details.remoteAddresses || []);
    const portSet = new Set<number>(details.remotePorts || []);
    const states = new Map<string, number>();

    for (const c of details.connections) {
      if (
        c.remoteAddress &&
        c.remoteAddress !== '*' &&
        c.remoteAddress !== '0.0.0.0' &&
        c.remoteAddress !== '::'
      ) {
        addrSet.add(c.remoteAddress);
      }
      if (c.remotePort && c.remotePort > 0) {
        portSet.add(c.remotePort);
      }
      states.set(c.state, (states.get(c.state) || 0) + 1);
    }

    return {
      remoteAddresses: Array.from(addrSet).sort(),
      remotePorts: Array.from(portSet).sort((a, b) => a - b),
      stateCounts: Array.from(states.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [details]);

  const chartPoints = useMemo(() => {
    if (!details) return [];
    if (
      selectedProcessHistory &&
      selectedProcessHistory.points.length > 0 &&
      (selectedProcessHistoryPeriod === '24h' ||
        selectedProcessHistoryPeriod === '7d' ||
        selectedProcessHistoryPeriod === '30d' ||
        details.history.length === 0)
    ) {
      return selectedProcessHistory.points;
    }
    return details.history;
  }, [details, selectedProcessHistory, selectedProcessHistoryPeriod]);

  if (isLoading && !details) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1.5 rounded bg-[#0B1118] hover:bg-[#101720] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
          Back to Network Monitor
        </button>
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-8 text-center text-xs font-mono-num text-slate-400">
          Loading application network telemetry...
        </div>
      </div>
    );
  }

  if (!details) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1.5 rounded bg-[#0B1118] hover:bg-[#101720] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
          Back to Network Monitor
        </button>
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-8 text-center text-xs font-mono-num text-slate-400">
          This process is no longer active and has no retained network snapshot.
        </div>
      </div>
    );
  }

  const { usage, connections, capabilities } = details;
  const isTerminated = Boolean(details.terminated || usage.status === 'terminated');
  const receivedTotal = details.cumulativeReceivedBytes ?? usage.totalDownloadedBytes;
  const transmittedTotal = details.cumulativeTransmittedBytes ?? usage.totalUploadedBytes;
  const identity = usage.identity;

  const saveRule = (muted: boolean) => {
    if (!appKey) return;
    const dlNum = Number(dlLimitMb);
    const ulNum = Number(ulLimitMb);
    const totNum = Number(totalLimitMb);
    setPerAppAlertRule(appKey, {
      muted,
      downloadThresholdBytesSec:
        dlLimitMb.trim() !== '' && Number.isFinite(dlNum) && dlNum > 0
          ? Math.round(dlNum * 1024 * 1024)
          : null,
      uploadThresholdBytesSec:
        ulLimitMb.trim() !== '' && Number.isFinite(ulNum) && ulNum > 0
          ? Math.round(ulNum * 1024 * 1024)
          : null,
      totalDataThresholdBytes:
        totalLimitMb.trim() !== '' && Number.isFinite(totNum) && totNum > 0
          ? Math.round(totNum * 1024 * 1024)
          : null,
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Navigation & Process Header */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
            <span>Back to Network Monitor</span>
          </button>

          <AppIconBadge
            name={usage.name}
            executablePath={usage.executablePath}
            category={usage.category}
            iconDataUrl={usage.iconDataUrl}
            size="lg"
          />

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-100 truncate">{usage.name}</h2>
              <span className="text-xs font-mono-num text-slate-400">
                PID {usage.pid}
                {identity?.ppid ? ` · PPID ${identity.ppid}` : ''}
                {` · ${isTerminated ? 'Terminated' : usage.status}`}
                {usage.user ? ` · ${usage.user}` : ''}
              </span>
            </div>
            <div
              className="text-[11px] font-mono-num text-slate-500 truncate mt-0.5"
              title={usage.executablePath || 'Executable path unavailable'}
            >
              {usage.executablePath || 'Executable path unavailable'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Terminated Process Banner */}
      {isTerminated && (
        <div className="bg-[#0B1118] border border-red-500/35 rounded-lg px-4 py-3 text-xs text-red-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-red-300 font-mono-num">
              Process Terminated (PID {usage.pid})
            </div>
            <p className="text-slate-300 mt-0.5">
              This process has exited. Live socket monitoring is closed, while recorded cumulative totals and historical bandwidth remain available below.
            </p>
          </div>
        </div>
      )}

      {/* Unmeasured Telemetry Notice */}
      {!usage.isMeasured && (
        <div className="bg-[#0B1118] border border-amber-500/30 rounded-lg px-4 py-3 text-xs text-amber-200/90 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-amber-300 font-mono-num">
              Per-Socket Byte Counters Unmeasured ({capabilities.platformMethod})
            </div>
            <p className="text-slate-300 mt-0.5">
              {capabilities.limitationReason ||
                'Active sockets are monitored directly, while per-process transfer bytes require elevated/native socket accounting.'}
            </p>
          </div>
        </div>
      )}

      {/* 4 Network Speed & Cumulative KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono-num">
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
            <span>Download Speed</span>
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400">
            {usage.isMeasured ? formatBandwidthRate(usage.downloadSpeedBytesSec, unit) : 'N/A'}
          </div>
        </div>

        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
            <span>Upload Speed</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="text-xl font-bold text-sky-400">
            {usage.isMeasured ? formatBandwidthRate(usage.uploadSpeedBytesSec, unit) : 'N/A'}
          </div>
        </div>

        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
            <span>Cumulative Received</span>
            <Download className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-slate-100">
            {usage.isMeasured ? formatBytes(receivedTotal) : 'N/A'}
          </div>
        </div>

        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
            <span>Cumulative Transmitted</span>
            <Upload className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="text-xl font-bold text-slate-100">
            {usage.isMeasured ? formatBytes(transmittedTotal) : 'N/A'}
          </div>
        </div>
      </div>

      {/* Process Identity & Network Endpoint Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5 font-mono-num">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            Process Information
          </h3>
          <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
            <div className="text-slate-400">PID / PPID</div>
            <div className="text-slate-200 text-right">
              {usage.pid} / {identity?.ppid ?? '—'}
            </div>

            <div className="text-slate-400">User</div>
            <div className="text-slate-200 text-right">{usage.user || '—'}</div>

            <div className="text-slate-400">Start Time</div>
            <div className="text-slate-200 text-right truncate">
              {identity?.startTimeLabel || '—'}
            </div>

            <div className="text-slate-400">Uptime</div>
            <div className="text-slate-200 text-right">
              {identity?.uptimeSeconds != null ? formatUptime(identity.uptimeSeconds) : '—'}
            </div>

            <div className="text-slate-400">Recorded Sessions</div>
            <div className="text-slate-200 text-right">
              {selectedProcessHistory?.sessionsCount ?? 1}
            </div>

            <div className="text-slate-400">Identity Method</div>
            <div className="text-slate-400 text-right truncate">
              {identity?.platformIdentity || 'OS Process Table'}
            </div>
          </div>
        </div>

        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5 font-mono-num">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Globe className="w-3.5 h-3.5 text-emerald-400" />
            Network Endpoints &amp; Protocols
          </h3>
          <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
            <div className="text-slate-400">Connections / Sockets</div>
            <div className="text-slate-200 text-right">
              {usage.activeConnections} active · {usage.totalSockets} total
            </div>

            <div className="text-slate-400">Protocols</div>
            <div className="text-cyan-300 text-right">
              {usage.protocols.length > 0 ? usage.protocols.join(' · ') : '—'}
            </div>

            <div className="text-slate-400">Connection States</div>
            <div className="text-slate-200 text-right truncate">
              {connectionMetrics.stateCounts.length > 0
                ? connectionMetrics.stateCounts.map(([s, n]) => `${s} (${n})`).join(' · ')
                : 'None'}
            </div>

            <div className="text-slate-400">Unique Remote Hosts</div>
            <div className="text-slate-200 text-right">
              {connectionMetrics.remoteAddresses.length}
            </div>

            <div className="text-slate-400">Remote Ports</div>
            <div className="text-slate-300 text-right truncate">
              {connectionMetrics.remotePorts.length > 0
                ? connectionMetrics.remotePorts.slice(0, 8).join(', ') +
                  (connectionMetrics.remotePorts.length > 8 ? '…' : '')
                : '—'}
            </div>

            <div className="text-slate-400">Sample Remote IPs</div>
            <div className="text-slate-300 text-right truncate">
              {connectionMetrics.remoteAddresses.length > 0
                ? connectionMetrics.remoteAddresses.slice(0, 3).join(', ') +
                  (connectionMetrics.remoteAddresses.length > 3 ? '…' : '')
                : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Historical App Traffic Graph with 5m..30d Periods */}
      <ApplicationTrafficChart
        appName={usage.name}
        points={chartPoints}
        period={selectedProcessHistoryPeriod}
        unit={unit}
        isMeasured={usage.isMeasured || Boolean(selectedProcessHistory?.isMeasured)}
        onPeriodChange={(p: ApplicationTimePeriod) =>
          void setSelectedProcessHistoryPeriod(p, usage.pid, appKey || null)
        }
      />

      {/* Per-Application Alert Settings */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Bell className="w-3.5 h-3.5 text-amber-400" />
            Per-Application Bandwidth Alert Rule
          </h3>
          {existingRule && (
            <button
              type="button"
              onClick={() => appKey && setPerAppAlertRule(appKey, null)}
              className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Reset to Global Defaults
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase">Download Limit (MB/s)</span>
            <input
              type="number"
              min="0"
              step="0.5"
              value={dlLimitMb}
              onChange={(e) => setDlLimitMb(e.target.value)}
              placeholder="Global default"
              className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase">Upload Limit (MB/s)</span>
            <input
              type="number"
              min="0"
              step="0.5"
              value={ulLimitMb}
              onChange={(e) => setUlLimitMb(e.target.value)}
              placeholder="Global default"
              className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase">Total Data Limit (MB)</span>
            <input
              type="number"
              min="0"
              step="10"
              value={totalLimitMb}
              onChange={(e) => setTotalLimitMb(e.target.value)}
              placeholder="Global default"
              className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200"
            />
          </label>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => saveRule(Boolean(existingRule?.muted))}
              className="flex-1 px-3 py-1.5 rounded bg-[#162230] hover:bg-[#1E2E40] border border-cyan-500/35 text-cyan-300 cursor-pointer"
            >
              Save Rule
            </button>
            <button
              type="button"
              onClick={() => saveRule(!existingRule?.muted)}
              className={`px-3 py-1.5 rounded border cursor-pointer ${
                existingRule?.muted
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-[#101720] border-[#1A2633] text-slate-300 hover:text-slate-100'
              }`}
            >
              {existingRule?.muted ? 'Unmute' : 'Mute'}
            </button>
          </div>
        </div>
      </div>

      {/* Associated Socket Connections */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#1A2633] flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Cable className="w-3.5 h-3.5 text-cyan-400" />
            Associated Sockets &amp; Connections ({connections.length})
          </h3>
          <span className="text-[11px] font-mono-num text-slate-400">
            {usage.activeConnections} active · {usage.totalSockets} total sockets
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono-num">
            <thead>
              <tr className="bg-[#080B10] border-b border-[#1A2633] text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3.5">Protocol</th>
                <th className="py-2.5 px-3">Local Address</th>
                <th className="py-2.5 px-3">Remote Endpoint</th>
                <th className="py-2.5 px-3">State</th>
                <th className="py-2.5 px-3 text-right">RX Traffic</th>
                <th className="py-2.5 px-3.5 text-right">TX Traffic</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#141E28]">
              {connections.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    {isTerminated
                      ? 'All sockets closed because the process has terminated.'
                      : `No open sockets currently attached to PID ${usage.pid}.`}
                  </td>
                </tr>
              ) : (
                connections.map((conn) => (
                  <tr key={conn.id} className="hover:bg-[#101720]">
                    <td className="py-2 px-3.5 text-cyan-300 font-semibold whitespace-nowrap">
                      {conn.protocol}
                    </td>
                    <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                      {conn.localAddress}:{conn.localPort}
                    </td>
                    <td className="py-2 px-3 text-slate-200 whitespace-nowrap">
                      {conn.remoteAddress}
                      {conn.remotePort !== null ? `:${conn.remotePort}` : ''}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={
                          conn.state === 'ESTABLISHED'
                            ? 'text-emerald-400'
                            : conn.state === 'LISTEN'
                            ? 'text-sky-400'
                            : 'text-slate-400'
                        }
                      >
                        {conn.state}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {conn.rxSpeedBytesSec !== null ? (
                        <div>
                          <div className="text-emerald-400">
                            {formatBandwidthRate(conn.rxSpeedBytesSec, unit)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {formatBytes(conn.rxBytesTotal)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-2 px-3.5 text-right whitespace-nowrap">
                      {conn.txSpeedBytesSec !== null ? (
                        <div>
                          <div className="text-sky-400">
                            {formatBandwidthRate(conn.txSpeedBytesSec, unit)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {formatBytes(conn.txBytesTotal)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
