import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Upload,
  Network,
  Wifi,
  Radio,
  Shield,
  Cpu,
  Globe,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  BandwidthUnit,
  NetworkInterface,
  NetworkTrafficOverview,
  TrackingTotalPeriod,
} from '../../types/network';
import { formatBandwidthRate, formatBytes } from '../../utils/formatters';

interface NetworkOverviewCardsProps {
  overview: NetworkTrafficOverview;
  unit: BandwidthUnit;
  trackingPeriod: TrackingTotalPeriod;
  onTrackingPeriodChange: (period: TrackingTotalPeriod) => void;
}

const TRACKING_OPTIONS: { value: TrackingTotalPeriod; label: string }[] = [
  { value: 'session', label: 'Session' },
  { value: '5m', label: '5m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: 'total', label: 'OS Total' },
];

function getInterfaceIcon(type?: NetworkInterface['type']) {
  switch (type) {
    case 'wifi':
      return <Wifi className="w-4 h-4 text-cyan-400" />;
    case 'ethernet':
      return <Radio className="w-4 h-4 text-emerald-400" />;
    case 'vpn':
      return <Shield className="w-4 h-4 text-purple-400" />;
    case 'virtual':
      return <Cpu className="w-4 h-4 text-amber-400" />;
    default:
      return <Globe className="w-4 h-4 text-sky-400" />;
  }
}

export const NetworkOverviewCards: React.FC<NetworkOverviewCardsProps> = ({
  overview,
  unit,
  trackingPeriod,
  onTrackingPeriodChange,
}) => {
  const selectedIfaceObj =
    overview.selectedInterface !== 'all'
      ? overview.interfaces.find((i) => i.name === overview.selectedInterface)
      : overview.interfaces.find((i) => i.name === overview.activeInterface) ||
        overview.interfaces.find((i) => i.isUp && i.type !== 'loopback');

  const scopeLabel =
    overview.selectedInterface === 'all'
      ? `All (${overview.activeInterface || 'Auto'})`
      : overview.selectedInterface;

  const includeVirtual = overview.includeVirtual ?? true;
  const eligibleInterfaces = overview.interfaces.filter(
    (i) => i.type !== 'loopback' && (includeVirtual || i.type !== 'virtual')
  );
  const activeCount =
    overview.activeInterfacesCount ?? eligibleInterfaces.filter((i) => i.isUp).length;
  const totalCount = overview.totalInterfacesCount ?? eligibleInterfaces.length;
  const disconnectedCount =
    overview.disconnectedInterfacesCount ?? Math.max(0, totalCount - activeCount);

  const isConnected =
    overview.connectionStatus === 'Connected' ||
    (overview.selectedInterface === 'all' ? activeCount > 0 : Boolean(selectedIfaceObj?.isUp));

  const currentIp =
    overview.currentIpv4 ||
    overview.currentIpv6 ||
    selectedIfaceObj?.ip4 ||
    selectedIfaceObj?.ip6 ||
    'No IP assigned';

  const getTrackedTotals = () => {
    if (trackingPeriod === 'total') {
      return {
        dl: overview.totalDownloadedBytes,
        ul: overview.totalUploadedBytes,
        subDl: `Session: ${formatBytes(overview.sessionDownloadedBytes)}`,
        subUl: `Session: ${formatBytes(overview.sessionUploadedBytes)}`,
      };
    }
    if (trackingPeriod === 'session') {
      return {
        dl: overview.sessionDownloadedBytes,
        ul: overview.sessionUploadedBytes,
        subDl: `OS Counter: ${formatBytes(overview.totalDownloadedBytes)}`,
        subUl: `OS Counter: ${formatBytes(overview.totalUploadedBytes)}`,
      };
    }
    const bucket = overview.periodTotals?.[trackingPeriod];
    return {
      dl: bucket ? bucket.downloadedBytes : overview.sessionDownloadedBytes,
      ul: bucket ? bucket.uploadedBytes : overview.sessionUploadedBytes,
      subDl: `Session: ${formatBytes(overview.sessionDownloadedBytes)}`,
      subUl: `Session: ${formatBytes(overview.sessionUploadedBytes)}`,
    };
  };

  const tracked = getTrackedTotals();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
      {/* 1. Download Speed */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider truncate">
            Download Speed
          </span>
          <div className="p-1.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
            <ArrowDownLeft className="w-3.5 h-3.5" />
          </div>
        </div>
        <div className="text-xl font-bold text-slate-100 font-mono-num truncate">
          {formatBandwidthRate(overview.downloadSpeedBytesSec, unit)}
        </div>
        <div className="text-[11px] text-slate-400 font-mono-num mt-1.5 flex items-center justify-between gap-1 truncate">
          <span className="truncate">
            Peak:{' '}
            <span className="text-emerald-400">
              {formatBandwidthRate(overview.peakDownloadBytesSec, unit)}
            </span>
          </span>
          <span className="text-slate-500 truncate">{scopeLabel}</span>
        </div>
      </div>

      {/* 2. Upload Speed */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider truncate">
            Upload Speed
          </span>
          <div className="p-1.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
        </div>
        <div className="text-xl font-bold text-slate-100 font-mono-num truncate">
          {formatBandwidthRate(overview.uploadSpeedBytesSec, unit)}
        </div>
        <div className="text-[11px] text-slate-400 font-mono-num mt-1.5 flex items-center justify-between gap-1 truncate">
          <span className="truncate">
            Peak:{' '}
            <span className="text-sky-400">
              {formatBandwidthRate(overview.peakUploadBytesSec, unit)}
            </span>
          </span>
          <span className="text-slate-500 truncate">{scopeLabel}</span>
        </div>
      </div>

      {/* 3. Total Downloaded */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between gap-1.5 mb-2">
          <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider truncate">
            Total Downloaded
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={trackingPeriod}
              onChange={(e) => onTrackingPeriodChange(e.target.value as TrackingTotalPeriod)}
              aria-label="Tracking period for downloaded total"
              className="bg-[#080B10] border border-[#1A2633] rounded px-1.5 py-0.5 text-[10px] font-mono-num text-slate-300 focus:border-cyan-500 focus:outline-none cursor-pointer"
            >
              {TRACKING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <div className="p-1.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
              <Download className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
        <div className="text-xl font-bold text-slate-100 font-mono-num truncate">
          {formatBytes(tracked.dl)}
        </div>
        <div className="text-[11px] text-slate-400 font-mono-num mt-1.5 truncate">
          {tracked.subDl}
        </div>
      </div>

      {/* 4. Total Uploaded */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between gap-1.5 mb-2">
          <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider truncate">
            Total Uploaded
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={trackingPeriod}
              onChange={(e) => onTrackingPeriodChange(e.target.value as TrackingTotalPeriod)}
              aria-label="Tracking period for uploaded total"
              className="bg-[#080B10] border border-[#1A2633] rounded px-1.5 py-0.5 text-[10px] font-mono-num text-slate-300 focus:border-cyan-500 focus:outline-none cursor-pointer"
            >
              {TRACKING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <div className="p-1.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
              <Upload className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
        <div className="text-xl font-bold text-slate-100 font-mono-num truncate">
          {formatBytes(tracked.ul)}
        </div>
        <div className="text-[11px] text-slate-400 font-mono-num mt-1.5 truncate">
          {tracked.subUl}
        </div>
      </div>

      {/* 5. Active Interfaces */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider truncate">
            Active Interfaces
          </span>
          <div className="p-1.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shrink-0">
            <Network className="w-3.5 h-3.5" />
          </div>
        </div>
        <div className="text-xl font-bold text-slate-100 font-mono-num truncate">
          {activeCount}
          <span className="text-xs font-normal text-slate-400 ml-1.5">/ {totalCount} links</span>
        </div>
        <div className="text-[11px] text-slate-400 font-mono-num mt-1.5 truncate">
          {disconnectedCount > 0 ? `${disconnectedCount} down · ` : ''}
          {overview.activeConnectionsCount} active sockets
        </div>
      </div>

      {/* 6. Connection Status */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider truncate">
            Connection Status
          </span>
          <div className="p-1.5 rounded bg-[#101720] border border-[#1A2633] shrink-0">
            {getInterfaceIcon(selectedIfaceObj?.type)}
          </div>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          {isConnected ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span
            className={`text-base font-bold font-mono-num truncate ${
              isConnected ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
        <div
          className="text-[11px] text-slate-400 font-mono-num mt-1.5 truncate"
          title={`${overview.selectedInterface === 'all' ? overview.activeInterface : overview.selectedInterface} · ${currentIp}`}
        >
          <span className="text-slate-200">
            {overview.selectedInterface === 'all'
              ? overview.activeInterface || 'N/A'
              : overview.selectedInterface}
          </span>
          {' · '}
          {currentIp}
        </div>
      </div>
    </div>
  );
};
