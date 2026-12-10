import React from 'react';
import { HelpCircle, ShieldCheck, ArrowRight } from 'lucide-react';
import { NetworkDevice } from '../../../types/devices';
import { CATEGORY_LABELS, formatRtt, formatShortTime, statusDotClass, statusTextClass } from './deviceFormatters';

interface UnknownDevicesPanelProps {
  unknownDevices: NetworkDevice[];
  onSelectDevice: (deviceId: string) => void;
  onMarkTrusted: (deviceId: string) => void;
}

export const UnknownDevicesPanel: React.FC<UnknownDevicesPanelProps> = ({
  unknownDevices,
  onSelectDevice,
  onMarkTrusted,
}) => {
  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2633] pb-2.5">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-amber-500 dark:text-amber-300" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Unknown &amp; Unrecognized Devices ({unknownDevices.length})
          </h3>
        </div>
        <span className="text-[11px] text-slate-400">
          Unknown vendor or randomized MAC does not mean malicious — review and trust recognized hardware.
        </span>
      </div>

      {unknownDevices.length === 0 ? (
        <div className="py-8 text-center text-xs font-mono-num text-slate-400">
          All currently discovered devices have recognized vendors, hostnames, or trusted labels.
        </div>
      ) : (
        <div className="divide-y divide-[#1A2633]">
          {unknownDevices.map((dev) => (
            <div
              key={dev.id}
              className="py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#101720]/70 px-2 rounded transition-colors"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass(dev.availability.status)}`} />
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {dev.displayName}
                  </span>
                  {dev.identity.macRandomized && (
                    <span className="text-[10px] font-mono-num text-amber-600 dark:text-amber-300">
                      [Randomized MAC]
                    </span>
                  )}
                  {dev.isNew && (
                    <span className="text-[10px] font-mono-num text-blue-600 dark:text-blue-400">
                      [New]
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono-num text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                  <span>IP: {dev.network.ipv4Address || dev.network.ipv6Address || '—'}</span>
                  <span>MAC: {dev.identity.macAddress || 'Unavailable'}</span>
                  <span>Vendor: {dev.identity.vendor}</span>
                  <span>Class: {CATEGORY_LABELS[dev.identity.effectiveCategory]}</span>
                  <span>Seen: {formatShortTime(dev.lastSeenMs)}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className={`text-[11px] font-mono-num ${statusTextClass(dev.availability.status)}`}>
                  {formatRtt(dev.availability.lastResponseMs)}
                </span>
                <button
                  type="button"
                  onClick={() => onMarkTrusted(dev.id)}
                  className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-mono-num text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>Trust</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectDevice(dev.id)}
                  className="px-2 py-1 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-[11px] font-mono-num text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Inspect</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
