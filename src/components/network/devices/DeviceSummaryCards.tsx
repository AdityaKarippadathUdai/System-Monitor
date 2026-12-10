import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  HelpCircle,
  Monitor,
  WifiOff,
} from 'lucide-react';
import { DeviceDiscoveryStatistics } from '../../../types/devices';

interface DeviceSummaryCardsProps {
  statistics: DeviceDiscoveryStatistics;
}

export const DeviceSummaryCards: React.FC<DeviceSummaryCardsProps> = ({ statistics }) => {
  const cards = [
    {
      label: 'Total Discovered',
      value: statistics.totalDiscovered,
      sub: `${statistics.trustedCount} trusted · ${statistics.ignoredCount} ignored`,
      icon: Monitor,
      accent: 'text-cyan-600 dark:text-cyan-300',
    },
    {
      label: 'Online Devices',
      value: statistics.onlineCount,
      sub:
        statistics.avgResponseMs != null
          ? `Avg RTT ${statistics.avgResponseMs.toFixed(1)} ms`
          : 'No active RTT samples yet',
      icon: Activity,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Offline Devices',
      value: statistics.offlineCount,
      sub: `${statistics.unknownStatusCount} unverified status`,
      icon: WifiOff,
      accent: 'text-slate-500 dark:text-slate-400',
    },
    {
      label: 'New Devices',
      value: statistics.newDevicesCount,
      sub: 'First seen on recent scan',
      icon: AlertTriangle,
      accent: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Unknown Devices',
      value: statistics.unknownDevicesCount,
      sub: 'Unidentified vendor or identity',
      icon: HelpCircle,
      accent: 'text-amber-600 dark:text-amber-300',
    },
    {
      label: 'Changed IP Addresses',
      value: statistics.changedIpCount,
      sub: 'Known MAC observed on new IP',
      icon: ArrowLeftRight,
      accent: 'text-violet-600 dark:text-violet-300',
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="bg-[#0B1118] border border-[#1A2633] rounded-lg px-3.5 py-3 flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-400 truncate">
                {card.label}
              </span>
              <Icon className={`w-3.5 h-3.5 shrink-0 ${card.accent}`} />
            </div>
            <div className={`text-xl font-bold font-mono-num ${card.accent}`}>
              {card.value}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 truncate">
              {card.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
};
