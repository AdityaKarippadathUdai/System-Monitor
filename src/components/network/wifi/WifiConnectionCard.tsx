import React from 'react';
import { Globe, Lock, Radio, Server, Wifi, WifiOff } from 'lucide-react';
import { WifiConnection } from '../../../types/wifi';
import { WifiSecurityBadge } from './WifiSecurityBadge';

interface WifiConnectionCardProps {
  connection: WifiConnection | null;
}

function displayOrUnavailable(val: string | number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined || val === '') return 'Unavailable';
  return `${val}${suffix}`;
}

export const WifiConnectionCard: React.FC<WifiConnectionCardProps> = ({ connection }) => {
  if (!connection) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-6 text-xs font-mono-num text-slate-400">
        Inspecting active wireless association and OS link attributes...
      </div>
    );
  }

  const signalPct = connection.signalPercent ?? null;
  const barColor =
    signalPct === null
      ? 'bg-slate-600'
      : signalPct >= 75
      ? 'bg-emerald-500'
      : signalPct >= 50
      ? 'bg-cyan-500'
      : signalPct >= 30
      ? 'bg-amber-500'
      : 'bg-red-500';

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A2633] pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`p-2 rounded border shrink-0 ${
              connection.connected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-slate-800/50 border-[#1A2633] text-slate-400'
            }`}
          >
            {connection.connected ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-100 truncate">
                {connection.connected
                  ? connection.ssid || (connection.hiddenSsid ? 'Hidden Network' : 'Connected Wi-Fi')
                  : 'Not Connected to Wi-Fi'}
              </h2>
              {connection.connected && connection.hiddenSsid && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono-num text-amber-300">
                  Hidden SSID
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-mono-num uppercase ${
                  connection.connected
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-slate-700/30 border-[#1A2633] text-slate-400'
                }`}
              >
                {connection.statusLabel}
              </span>
            </div>
            <p className="text-[11px] font-mono-num text-slate-400 truncate mt-0.5">
              Interface: {connection.interfaceName || 'Unavailable'} · BSSID:{' '}
              {connection.bssid || 'Unavailable'}
              {connection.bssid ? ` · Vendor: ${connection.vendor}` : ''}
              {connection.macRandomizedOrLocal ? ' (Local / Randomized MAC)' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <WifiSecurityBadge security={connection.security} label={connection.securityLabel} />
        </div>
      </div>

      {/* Signal Meter + Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Radio & Signal Column */}
        <div className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase text-slate-400">
            <span className="flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-cyan-400" />
              Radio &amp; Signal
            </span>
            <span className="text-slate-200 font-semibold">{connection.signalQualityLabel}</span>
          </div>

          <div className="space-y-1">
            <div className="flex items-baseline justify-between font-mono-num">
              <span className="text-lg font-bold text-slate-100">
                {signalPct !== null ? `${signalPct}%` : 'Unavailable'}
              </span>
              <span className="text-xs text-slate-300">
                {connection.rssiDbm !== null && connection.rssiDbm !== undefined
                  ? `${connection.rssiDbm} dBm`
                  : 'RSSI: Unavailable'}
              </span>
            </div>
            <div className="h-2 w-full bg-[#101720] rounded-full overflow-hidden border border-[#1A2633]">
              <div
                className={`h-full transition-all duration-300 ${barColor}`}
                style={{ width: `${signalPct ?? 0}%` }}
              />
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs font-mono-num pt-1">
            <dt className="text-slate-400">Band</dt>
            <dd className="text-slate-200 text-right">{connection.bandLabel}</dd>
            <dt className="text-slate-400">Center Freq</dt>
            <dd className="text-slate-200 text-right">
              {displayOrUnavailable(connection.frequencyMhz, ' MHz')}
            </dd>
            <dt className="text-slate-400">Channel</dt>
            <dd className="text-slate-200 text-right">
              {connection.channel !== null && connection.channel !== undefined
                ? `Ch ${connection.channel}${
                    connection.channelWidthMhz ? ` (${connection.channelWidthMhz} MHz)` : ''
                  }`
                : 'Unavailable'}
            </dd>
            <dt className="text-slate-400">Standard</dt>
            <dd className="text-slate-200 text-right">{connection.standardLabel}</dd>
          </dl>
        </div>

        {/* Link Speed & Security Column */}
        <div className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-mono-num uppercase text-slate-400">
            <Lock className="w-3.5 h-3.5 text-indigo-400" />
            <span>Link Rates &amp; Authentication</span>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs font-mono-num">
            <dt className="text-slate-400">Link Speed</dt>
            <dd className="text-slate-200 text-right">
              {displayOrUnavailable(connection.linkSpeedMbps, ' Mbps')}
            </dd>
            <dt className="text-slate-400">RX Bitrate</dt>
            <dd className="text-slate-200 text-right">
              {displayOrUnavailable(connection.rxRateMbps, ' Mbps')}
            </dd>
            <dt className="text-slate-400">TX Bitrate</dt>
            <dd className="text-slate-200 text-right">
              {displayOrUnavailable(connection.txRateMbps, ' Mbps')}
            </dd>
            <dt className="text-slate-400">Security</dt>
            <dd className="text-slate-200 text-right truncate">{connection.securityLabel}</dd>
            <dt className="text-slate-400">Auth / Key Mgmt</dt>
            <dd className="text-slate-200 text-right truncate" title={connection.authMethod || undefined}>
              {displayOrUnavailable(connection.authMethod)}
            </dd>
          </dl>
        </div>

        {/* IP & Gateway Column (Reused from NetworkInterface) */}
        <div className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-mono-num uppercase text-slate-400">
            <Globe className="w-3.5 h-3.5 text-emerald-400" />
            <span>IP Addressing &amp; Routing</span>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs font-mono-num">
            <dt className="text-slate-400">IPv4 Address</dt>
            <dd className="text-slate-200 text-right truncate" title={connection.ipv4 || undefined}>
              {displayOrUnavailable(connection.ipv4)}
            </dd>
            <dt className="text-slate-400">IPv6 Address</dt>
            <dd className="text-slate-200 text-right truncate" title={connection.ipv6 || undefined}>
              {displayOrUnavailable(connection.ipv6)}
            </dd>
            <dt className="text-slate-400">Gateway</dt>
            <dd className="text-slate-200 text-right truncate" title={connection.gateway || undefined}>
              {displayOrUnavailable(connection.gateway)}
            </dd>
            <dt className="text-slate-400 flex items-center gap-1">
              <Server className="w-3 h-3 text-slate-500" /> DNS Servers
            </dt>
            <dd
              className="text-slate-200 text-right truncate"
              title={connection.dnsServers.join(', ') || undefined}
            >
              {connection.dnsServers.length > 0 ? connection.dnsServers.join(', ') : 'Unavailable'}
            </dd>
          </dl>
        </div>
      </div>

      {/* Honest Scale Note */}
      <p className="text-[11px] text-slate-400 font-mono-num">
        Note: {connection.signalScaleNote}
      </p>
    </div>
  );
};
