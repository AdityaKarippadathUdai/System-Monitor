import React from 'react';
import { Activity, Cpu, Gauge, Layers, Radio, Wifi } from 'lucide-react';
import { WifiConnection, WifiScanStatus } from '../../../types/wifi';

interface WifiSummaryCardsProps {
  connection: WifiConnection | null;
  scanStatus: WifiScanStatus | null;
  networkCount: number;
}

export const WifiSummaryCards: React.FC<WifiSummaryCardsProps> = ({
  connection,
  scanStatus,
  networkCount,
}) => {
  const connected = Boolean(connection?.connected);

  const signalMain = connected
    ? connection?.signalPercent !== null && connection?.signalPercent !== undefined
      ? `${connection.signalPercent}%`
      : connection?.rssiDbm !== null && connection?.rssiDbm !== undefined
      ? `${connection.rssiDbm} dBm`
      : 'Unavailable'
    : 'Disconnected';

  const signalSub = connected
    ? `${connection?.rssiDbm !== null && connection?.rssiDbm !== undefined ? `${connection.rssiDbm} dBm · ` : ''}${
        connection?.signalQualityLabel || 'Unknown'
      }`
    : connection?.statusLabel || 'No active Wi-Fi association';

  const channelMain =
    connected && connection?.channel !== null && connection?.channel !== undefined
      ? `Ch ${connection.channel}`
      : 'Unavailable';

  const channelSub =
    connected && connection?.channelWidthMhz
      ? `Width: ${connection.channelWidthMhz} MHz`
      : 'Width: Unavailable';

  const bandMain =
    connected && connection?.band && connection.band !== 'unknown'
      ? connection.bandLabel
      : 'Unavailable';

  const bandSub =
    connected && connection?.frequencyMhz
      ? `${connection.frequencyMhz} MHz center`
      : 'Center freq: Unavailable';

  const standardMain =
    connected && connection?.standard && connection.standard !== 'unknown'
      ? connection.standardLabel
      : 'Unavailable';

  const standardSub = connected && connection?.securityLabel
    ? `Security: ${connection.securityLabel}`
    : 'Security: Unavailable';

  const linkMain =
    connected && connection?.linkSpeedMbps !== null && connection?.linkSpeedMbps !== undefined
      ? `${connection.linkSpeedMbps} Mbps`
      : 'Unavailable';

  const linkSub =
    connected && (connection?.rxRateMbps !== null || connection?.txRateMbps !== null)
      ? `RX ${connection?.rxRateMbps ?? 'N/A'} / TX ${connection?.txRateMbps ?? 'N/A'} Mbps`
      : 'Negotiated PHY rate';

  const apMain = `${networkCount}`;
  const apSub = scanStatus?.lastScanCompletedMs
    ? 'Unique BSSIDs (latest scan)'
    : 'Run Scan Now to discover APs';

  const cards = [
    {
      label: 'Signal Strength',
      value: signalMain,
      sub: signalSub,
      icon: Wifi,
      accent: 'text-emerald-400',
    },
    {
      label: 'Current Channel',
      value: channelMain,
      sub: channelSub,
      icon: Radio,
      accent: 'text-cyan-400',
    },
    {
      label: 'Frequency Band',
      value: bandMain,
      sub: bandSub,
      icon: Layers,
      accent: 'text-sky-400',
    },
    {
      label: 'Wi-Fi Standard',
      value: standardMain,
      sub: standardSub,
      icon: Cpu,
      accent: 'text-indigo-400',
    },
    {
      label: 'Link Speed',
      value: linkMain,
      sub: linkSub,
      icon: Gauge,
      accent: 'text-amber-400',
    },
    {
      label: 'Nearby APs Detected',
      value: apMain,
      sub: apSub,
      icon: Activity,
      accent: 'text-teal-400',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="bg-[#0B1118] border border-[#1A2633] rounded-lg px-3.5 py-3 flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-num uppercase tracking-wider text-slate-400 truncate">
                {card.label}
              </span>
              <Icon className={`w-3.5 h-3.5 shrink-0 ${card.accent}`} />
            </div>
            <div className="text-base font-bold font-mono-num text-slate-100 truncate">
              {card.value}
            </div>
            <div className="text-[11px] font-mono-num text-slate-400 truncate" title={card.sub}>
              {card.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
};
