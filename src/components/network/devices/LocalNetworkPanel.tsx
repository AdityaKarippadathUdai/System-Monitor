import React from 'react';
import { Globe, Info, Router, ShieldAlert } from 'lucide-react';
import { DeviceDiscoveryPermissions, LocalNetworkInfo } from '../../../types/devices';
import { formatTimestamp } from './deviceFormatters';

interface LocalNetworkPanelProps {
  localNetwork: LocalNetworkInfo | null;
  permissions: DeviceDiscoveryPermissions;
  ouiCount: number;
  ouiSource: string;
}

export const LocalNetworkPanel: React.FC<LocalNetworkPanelProps> = ({
  localNetwork,
  permissions,
  ouiCount,
  ouiSource,
}) => {
  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2633] pb-2.5">
        <div className="flex items-center gap-2">
          <Router className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Local Network Context &amp; Permissions
          </h2>
        </div>
        <span className="text-[11px] font-mono-num text-slate-400">
          {permissions.platformLabel} · {ouiCount.toLocaleString()} OUI entries ({ouiSource})
        </span>
      </div>

      {localNetwork ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Interface</div>
            <div className="font-mono-num font-semibold text-slate-100 truncate">
              {localNetwork.interfaceName} ({localNetwork.interfaceType})
            </div>
            <div className="text-[10px] font-mono-num text-emerald-600 dark:text-emerald-400">
              {localNetwork.isUp ? 'Link UP' : 'Link DOWN'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Local IPv4</div>
            <div className="font-mono-num text-slate-100">
              {localNetwork.ipv4Address || 'Unavailable'}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 truncate">
              {localNetwork.ipv6Address ? `IPv6: ${localNetwork.ipv6Address}` : 'No IPv6'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Subnet Mask</div>
            <div className="font-mono-num text-slate-100">
              {localNetwork.subnetMask || '—'}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400">
              {localNetwork.cidrPrefix != null ? `/${localNetwork.cidrPrefix}` : 'Unknown CIDR'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Network Range</div>
            <div className="font-mono-num text-slate-100">
              {localNetwork.networkAddress || '—'}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400">
              Scoped ≤ {localNetwork.hostCountEstimate} hosts
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Default Gateway</div>
            <div className="font-mono-num text-cyan-600 dark:text-cyan-300">
              {localNetwork.gatewayIp || 'Unavailable'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Scan Status</div>
            <div className="font-mono-num text-slate-100">
              {localNetwork.scanStatusLabel}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Last Scan</div>
            <div className="font-mono-num text-slate-100">
              {formatTimestamp(localNetwork.lastScanTimestampMs)}
            </div>
          </div>
        </div>
      ) : (
        <div className="text-xs text-slate-400 flex items-center gap-2">
          <Globe className="w-3.5 h-3.5" />
          <span>No active local IPv4 network interface detected for subnet discovery.</span>
        </div>
      )}

      <div className="pt-2 border-t border-[#1A2633] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-start gap-2 max-w-4xl">
          {permissions.limitationReasons.length > 0 ? (
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
          )}
          <div>
            <span>{permissions.explanation}</span>
            {permissions.limitationReasons.length > 0 && (
              <span className="block text-[10px] text-amber-600 dark:text-amber-300 mt-0.5">
                {permissions.limitationReasons.join(' · ')}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 font-mono-num text-[10px]">
          <span className={permissions.neighborTableAvailable ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
            Neighbor: {permissions.neighborTableAvailable ? 'Ready' : 'N/A'}
          </span>
          <span className={permissions.arpScanAvailable ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}>
            ARP: {permissions.arpScanAvailable ? 'Active' : 'Fallback'}
          </span>
          <span className={permissions.icmpAvailable ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}>
            ICMP: {permissions.icmpAvailable ? 'Ready' : 'Limited'}
          </span>
          <span className={permissions.tcpProbeAvailable ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
            TCP: {permissions.tcpProbeAvailable ? 'Ready' : 'N/A'}
          </span>
        </div>
      </div>
    </div>
  );
};
