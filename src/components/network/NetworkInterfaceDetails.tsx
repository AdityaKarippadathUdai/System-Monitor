import React, { useMemo } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Wifi,
  Radio,
  Shield,
  Cpu,
  Globe,
  CheckCircle2,
  XCircle,
  Activity,
  Server,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  BandwidthUnit,
  NetworkInterface,
  NetworkInterfaceDetails as NetworkInterfaceDetailsType,
  NetworkTimePeriod,
} from '../../types/network';
import {
  convertBandwidthValue,
  formatBandwidthConverted,
  formatBandwidthRate,
  formatBytes,
} from '../../utils/formatters';

interface NetworkInterfaceDetailsProps {
  details: NetworkInterfaceDetailsType | null;
  isLoading: boolean;
  unit: BandwidthUnit;
  period: NetworkTimePeriod;
  onPeriodChange: (period: NetworkTimePeriod) => void;
  onBack: () => void;
  onRefresh: () => void;
  onUseAsScope: (ifaceName: string) => void;
}

const PERIOD_OPTIONS: NetworkTimePeriod[] = ['1m', '5m', '15m', '30m', '1h', '24h', '7d'];

function getInterfaceIcon(type: NetworkInterface['type']) {
  switch (type) {
    case 'wifi':
      return <Wifi className="w-5 h-5 text-cyan-400" />;
    case 'ethernet':
      return <Radio className="w-5 h-5 text-emerald-400" />;
    case 'vpn':
      return <Shield className="w-5 h-5 text-purple-400" />;
    case 'virtual':
      return <Cpu className="w-5 h-5 text-amber-400" />;
    default:
      return <Globe className="w-5 h-5 text-sky-400" />;
  }
}

function formatNum(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return val.toLocaleString();
}

export const NetworkInterfaceDetails: React.FC<NetworkInterfaceDetailsProps> = ({
  details,
  isLoading,
  unit,
  period,
  onPeriodChange,
  onBack,
  onRefresh,
  onUseAsScope,
}) => {
  const chartData = useMemo(() => {
    if (!details) return [];
    return details.history.map((p) => ({
      ...p,
      dlValue: convertBandwidthValue(p.downloadBytesSec, unit),
      ulValue: convertBandwidthValue(p.uploadBytesSec, unit),
    }));
  }, [details, unit]);

  const formatAxisValue = (val: number) => formatBandwidthConverted(val, unit, 1);

  if (isLoading && !details) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1.5 rounded bg-[#0B1118] hover:bg-[#101720] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
          Back to Network Overview
        </button>
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-10 text-center text-xs font-mono-num text-slate-400">
          Loading adapter telemetry, routing info, and traffic history...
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
          Back to Network Overview
        </button>
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-10 text-center text-xs font-mono-num text-slate-400">
          This network interface is unavailable or was disconnected.
        </div>
      </div>
    );
  }

  const { interface: iface, statistics, isPrimary } = details;

  const configItems = [
    { label: 'Interface Name', value: iface.name },
    { label: 'Adapter Type', value: iface.type.toUpperCase() },
    {
      label: 'Status',
      value: iface.isUp ? 'Connected (UP)' : 'Disconnected (DOWN)',
      tone: iface.isUp ? 'text-emerald-400' : 'text-rose-400',
    },
    { label: 'MAC Address', value: iface.mac || 'N/A' },
    { label: 'IPv4 Address', value: iface.ip4 || 'N/A' },
    { label: 'Subnet Mask', value: iface.subnetMask || 'N/A' },
    {
      label: 'IPv6 Address',
      value: iface.ip6
        ? iface.ip6Prefix != null
          ? `${iface.ip6} /${iface.ip6Prefix}`
          : iface.ip6
        : 'N/A',
    },
    { label: 'Gateway Address', value: iface.gateway || 'N/A' },
    {
      label: 'DNS Servers',
      value: iface.dnsServers && iface.dnsServers.length > 0 ? iface.dnsServers.join(', ') : 'N/A',
    },
    {
      label: 'Link Speed',
      value: iface.speedMbps ? `${iface.speedMbps.toLocaleString()} Mbps` : 'N/A',
    },
    { label: 'MTU Size', value: iface.mtu ? `${iface.mtu} bytes` : 'N/A' },
    {
      label: 'Primary Adapter',
      value: isPrimary ? 'Yes (Default Route)' : 'No',
    },
  ];

  const counterItems = [
    {
      label: 'Download Speed',
      value: formatBandwidthRate(iface.rxSpeedBytesSec, unit),
      sub: `Peak: ${formatBandwidthRate(statistics.peakDownloadSpeedBytesSec, unit)}`,
      tone: 'text-emerald-400',
    },
    {
      label: 'Upload Speed',
      value: formatBandwidthRate(iface.txSpeedBytesSec, unit),
      sub: `Peak: ${formatBandwidthRate(statistics.peakUploadSpeedBytesSec, unit)}`,
      tone: 'text-sky-400',
    },
    {
      label: 'RX Bytes Total',
      value: formatBytes(iface.rxBytesTotal),
      sub: `Session: ${formatBytes(statistics.sessionBytesRx)}`,
      tone: 'text-slate-100',
    },
    {
      label: 'TX Bytes Total',
      value: formatBytes(iface.txBytesTotal),
      sub: `Session: ${formatBytes(statistics.sessionBytesTx)}`,
      tone: 'text-slate-100',
    },
    {
      label: 'RX / TX Packets',
      value: `${formatNum(iface.rxPackets)} / ${formatNum(iface.txPackets)}`,
      sub:
        iface.packetLossPercent !== null
          ? `Loss/Error Rate: ${iface.packetLossPercent.toFixed(2)}%`
          : 'Loss Rate: N/A',
      tone: 'text-slate-200',
    },
    {
      label: 'Dropped (RX / TX)',
      value: `${formatNum(iface.rxDropped)} / ${formatNum(iface.txDropped)}`,
      sub: `Errors (RX/TX): ${formatNum(iface.rxErrors)} / ${formatNum(iface.txErrors)}`,
      tone:
        (iface.rxDropped ?? 0) + (iface.txDropped ?? 0) > 0
          ? 'text-amber-400'
          : 'text-slate-200',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header Navigation Card */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
            <span>Back</span>
          </button>

          <div className="p-2.5 rounded-lg bg-[#101720] border border-[#1A2633] shrink-0">
            {getInterfaceIcon(iface.type)}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-100 font-mono-num truncate">
                {iface.name}
              </h2>
              <span className="text-xs font-mono-num text-slate-400">
                {iface.type.toUpperCase()}
              </span>
              {iface.isUp ? (
                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> UP
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-rose-400">
                  <XCircle className="w-3.5 h-3.5" /> DOWN
                </span>
              )}
              {isPrimary && (
                <span className="text-[11px] font-mono-num text-sky-400">· Primary Route</span>
              )}
            </div>
            <div className="text-[11px] font-mono-num text-slate-400 truncate mt-0.5">
              {iface.displayName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onUseAsScope(iface.name)}
            className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-cyan-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            Scope Dashboard to {iface.name}
          </button>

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
      </div>

      {/* Live Counter KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 font-mono-num">
        {counterItems.map((item) => (
          <div
            key={item.label}
            className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between min-w-0"
          >
            <div className="text-[11px] text-slate-400 uppercase tracking-wider truncate">
              {item.label}
            </div>
            <div className={`text-base font-bold mt-1.5 truncate ${item.tone}`}>{item.value}</div>
            <div className="text-[10px] text-slate-500 mt-1 truncate">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* Adapter Configuration & Addressing Grid */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
        <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
          <Server className="w-3.5 h-3.5 text-cyan-400" />
          Interface Configuration &amp; Addressing
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono-num text-xs">
          {configItems.map((cfg) => (
            <div
              key={cfg.label}
              className="bg-[#101720] border border-[#14202c] rounded-lg p-3 min-w-0"
            >
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {cfg.label}
              </div>
              <div
                className={`text-xs font-semibold mt-1 truncate ${cfg.tone || 'text-slate-100'}`}
                title={cfg.value}
              >
                {cfg.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Interface Traffic History Graph */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              Interface Traffic History ({iface.name})
            </h3>
            <div className="flex items-center gap-3 text-[11px] font-mono-num">
              <span className="flex items-center gap-1.5 text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-400" /> Download
              </span>
              <span className="flex items-center gap-1.5 text-sky-400">
                <span className="w-2 h-2 rounded-full bg-sky-400" /> Upload
              </span>
            </div>
          </div>

          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {PERIOD_OPTIONS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onPeriodChange(p)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  period === p
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="h-64 w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono-num border border-dashed border-[#1A2633] rounded">
              Collecting interface traffic samples for {iface.name}...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="ifaceDlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="ifaceUlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#141E28" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#475569"
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                  tickLine={false}
                  axisLine={{ stroke: '#1A2633' }}
                  minTickGap={36}
                />
                <YAxis
                  stroke="#475569"
                  width={80}
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                  tickLine={false}
                  axisLine={{ stroke: '#1A2633' }}
                  tickFormatter={formatAxisValue}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const p = payload[0]?.payload;
                    if (!p) return null;
                    return (
                      <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] font-mono-num space-y-1">
                        <div className="text-slate-300 font-semibold">{p.timeLabel}</div>
                        <div className="text-emerald-400">
                          DL: {formatBandwidthRate(p.downloadBytesSec, unit)}
                        </div>
                        <div className="text-sky-400">
                          UL: {formatBandwidthRate(p.uploadBytesSec, unit)}
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="dlValue"
                  stroke="#10B981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#ifaceDlGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="ulValue"
                  stroke="#38BDF8"
                  strokeWidth={1.75}
                  fillOpacity={1}
                  fill="url(#ifaceUlGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
};
