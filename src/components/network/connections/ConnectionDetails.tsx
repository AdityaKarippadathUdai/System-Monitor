import React from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Cpu,
  Cable,
  Activity,
  ShieldAlert,
  Info,
  History,
  ExternalLink,
} from 'lucide-react';
import { BandwidthUnit, ConnectionDetails as ConnectionDetailsType } from '../../../types/network';
import { formatBandwidthRate, formatBytes, formatUptime } from '../../../utils/formatters';
import { AppIconBadge } from '../AppIconBadge';
import { ConnectionLifecycleTag, ConnectionStateBadge } from './ConnectionStateBadge';
import { ConnectionTimeline } from './ConnectionTimeline';

interface ConnectionDetailsProps {
  details: ConnectionDetailsType | null;
  isLoading: boolean;
  unit: BandwidthUnit;
  onBack: () => void;
  onRefresh: () => void;
  onInspectProcess?: (pid: number) => void;
}

export const ConnectionDetails: React.FC<ConnectionDetailsProps> = ({
  details,
  isLoading,
  unit,
  onBack,
  onRefresh,
  onInspectProcess,
}) => {
  if (isLoading && !details) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1.5 rounded bg-[#0B1118] hover:bg-[#101720] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
          <span>Back to Connections</span>
        </button>
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-10 text-center text-xs font-mono-num text-slate-400">
          Inspecting socket metadata and kernel counters...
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
          <span>Back to Connections</span>
        </button>
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-10 text-center text-xs font-mono-num text-slate-400">
          This connection is no longer active or has aged out of the recently closed buffer.
        </div>
      </div>
    );
  }

  const {
    connection,
    localEndpoint,
    remoteEndpoint,
    process,
    trafficSupported,
    trafficLimitationNote,
    relatedEvents,
    securityIndicators,
  } = details;

  const firstObservedText = connection.createdAtMs
    ? new Date(connection.createdAtMs).toLocaleString()
    : '—';

  return (
    <div className="space-y-4 font-mono-num">
      {/* Header */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
            <span>Back to Connections</span>
          </button>

          <AppIconBadge
            name={process.name || connection.processName}
            executablePath={process.executablePath || connection.executablePath}
            iconDataUrl={process.iconDataUrl ?? connection.iconDataUrl}
            size="lg"
          />

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-100 truncate">
                {process.name || connection.processName}
              </h2>
              <ConnectionStateBadge state={connection.state} protocol={connection.protocol} />
              <ConnectionLifecycleTag status={connection.status} />
            </div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">
              {connection.protocol} ({localEndpoint.addressFamily}) ·{' '}
              {localEndpoint.address}:{localEndpoint.port ?? 0} &rarr;{' '}
              {remoteEndpoint.address}
              {remoteEndpoint.port !== null ? `:${remoteEndpoint.port}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {process.pid !== null && process.pid > 0 && onInspectProcess && (
            <button
              type="button"
              onClick={() => onInspectProcess(process.pid!)}
              className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>App Details</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Application Info + Connection Info */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Application Info */}
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            Application &amp; Process Identity
          </h3>
          <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
            <div className="text-slate-400">Application</div>
            <div className="text-slate-100 text-right font-semibold truncate">{process.name}</div>

            <div className="text-slate-400">PID / PPID</div>
            <div className="text-slate-200 text-right">
              {process.pid ?? 'N/A'} / {process.ppid ?? '—'}
            </div>

            <div className="text-slate-400">Owner / User</div>
            <div className="text-slate-200 text-right">{process.user || '—'}</div>

            <div className="text-slate-400">Process Start Time</div>
            <div className="text-slate-200 text-right truncate">
              {process.startTimeLabel || '—'}
            </div>

            <div className="text-slate-400">Process Uptime</div>
            <div className="text-slate-200 text-right">
              {process.uptimeSeconds != null ? formatUptime(process.uptimeSeconds) : '—'}
            </div>

            <div className="text-slate-400">Executable Path</div>
            <div
              className="text-slate-300 text-right truncate"
              title={process.executablePath || 'Unavailable'}
            >
              {process.executablePath || 'Unavailable'}
            </div>
          </div>
        </div>

        {/* Connection Info */}
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Cable className="w-3.5 h-3.5 text-emerald-400" />
            Socket &amp; Endpoint Metadata
          </h3>
          <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
            <div className="text-slate-400">Protocol / Family</div>
            <div className="text-cyan-300 text-right font-semibold">
              {connection.protocol} · {localEndpoint.addressFamily}
            </div>

            <div className="text-slate-400">Local Endpoint</div>
            <div className="text-slate-200 text-right truncate" title={`${localEndpoint.address}:${localEndpoint.port ?? 0}`}>
              {localEndpoint.address}:{localEndpoint.port ?? 0}
            </div>

            <div className="text-slate-400">Remote Endpoint</div>
            <div className="text-slate-100 text-right truncate" title={`${remoteEndpoint.address}${remoteEndpoint.port !== null ? `:${remoteEndpoint.port}` : ''}`}>
              {remoteEndpoint.address}
              {remoteEndpoint.port !== null ? `:${remoteEndpoint.port}` : ''}
            </div>

            <div className="text-slate-400">Resolved Interface</div>
            <div className="text-slate-200 text-right">
              {connection.interfaceName || (connection.isListening ? 'Wildcard / Any' : 'Unresolved')}
            </div>

            <div className="text-slate-400">First Observed</div>
            <div className="text-slate-200 text-right truncate">{firstObservedText}</div>

            <div className="text-slate-400">Observed Duration</div>
            <div className="text-slate-200 text-right">
              {formatUptime(connection.durationSeconds ?? 0)}
              {connection.inode ? ` · Inode ${connection.inode}` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Traffic Info */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            Per-Connection Traffic Statistics
          </h3>
          <span className="text-[11px] text-slate-400">
            {trafficSupported ? 'Kernel Socket Accounting Active' : 'Kernel Counters Unavailable'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-500 uppercase">Download Speed</div>
            <div className="text-sm font-bold text-emerald-400 mt-1">
              {formatBandwidthRate(connection.rxSpeedBytesSec, unit)}
            </div>
          </div>
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-500 uppercase">Upload Speed</div>
            <div className="text-sm font-bold text-sky-400 mt-1">
              {formatBandwidthRate(connection.txSpeedBytesSec, unit)}
            </div>
          </div>
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-500 uppercase">Bytes Received</div>
            <div className="text-sm font-bold text-slate-100 mt-1">
              {formatBytes(connection.rxBytesTotal)}
            </div>
          </div>
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-500 uppercase">Bytes Sent</div>
            <div className="text-sm font-bold text-slate-100 mt-1">
              {formatBytes(connection.txBytesTotal)}
            </div>
          </div>
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-500 uppercase">Packets Received</div>
            <div className="text-sm font-bold text-slate-200 mt-1">
              {connection.packetsRx !== null && connection.packetsRx !== undefined
                ? connection.packetsRx.toLocaleString()
                : 'N/A'}
            </div>
          </div>
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-500 uppercase">Packets Sent</div>
            <div className="text-sm font-bold text-slate-200 mt-1">
              {connection.packetsTx !== null && connection.packetsTx !== undefined
                ? connection.packetsTx.toLocaleString()
                : 'N/A'}
            </div>
          </div>
        </div>

        {trafficLimitationNote && (
          <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-[#080B10] border border-[#1A2633] rounded px-3 py-2">
            <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
            <span>{trafficLimitationNote}</span>
          </div>
        )}
      </div>

      {/* Informational Security Indicators */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            Informational Security Observations ({securityIndicators.length})
          </h3>
          <span className="text-[10px] text-slate-500">
            Informational only &mdash; no automatic blocking or termination
          </span>
        </div>

        {securityIndicators.length === 0 ? (
          <div className="text-xs text-slate-400 py-2">
            No unusual connection patterns flagged for this socket within the current monitoring session.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {securityIndicators.map((ind, idx) => (
              <div
                key={`${ind.kind}-${idx}`}
                className={`rounded border px-3 py-2.5 text-xs ${
                  ind.severity === 'notice'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                    : 'bg-cyan-500/10 border-cyan-500/25 text-cyan-200'
                }`}
              >
                <div className="font-semibold">{ind.title}</div>
                <div className="text-slate-300 text-[11px] mt-0.5">{ind.description}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Related Connection Events */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#1A2633] flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-cyan-400" />
            Related Lifecycle Events ({relatedEvents.length})
          </h3>
        </div>
        <ConnectionTimeline
          events={relatedEvents}
          emptyMessage="No differential transition events recorded for this socket yet."
        />
      </div>
    </div>
  );
};
