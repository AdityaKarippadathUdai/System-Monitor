import React from 'react';
import { Activity, Info, Radio, Shield, X } from 'lucide-react';
import { WifiAccessPointDetails } from '../../../types/wifi';
import { WifiSecurityBadge } from './WifiSecurityBadge';

interface WifiNetworkDetailsProps {
  details: WifiAccessPointDetails | null;
  isLoading: boolean;
  onClose: () => void;
}

export const WifiNetworkDetails: React.FC<WifiNetworkDetailsProps> = ({
  details,
  isLoading,
  onClose,
}) => {
  if (isLoading && !details) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-6 text-xs font-mono-num text-slate-400">
        Loading access point telemetry and historical observations...
      </div>
    );
  }

  if (!details) return null;

  const net = details.network;

  return (
    <div className="bg-[#0B1118] border border-cyan-500/35 rounded-lg p-4 space-y-4">
      <div className="flex items-start justify-between gap-3 border-b border-[#1A2633] pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-100 truncate">{net.ssid}</h3>
            {net.hiddenSsid && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono-num text-amber-300">
                Hidden Network
              </span>
            )}
            {net.connected && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono-num text-emerald-300">
                Connected
              </span>
            )}
          </div>
          <p className="text-[11px] font-mono-num text-slate-400 mt-0.5">
            BSSID: {net.bssid || 'Unavailable'} · Observations recorded: {details.observationCount}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-[#101720] cursor-pointer shrink-0"
          aria-label="Close access point details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Network & Radio Info */}
      <div className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-2">
        <div className="text-[11px] font-mono-num uppercase text-slate-400">Radio &amp; Link</div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs font-mono-num">
          <dt className="text-slate-400">Signal</dt>
          <dd className="text-slate-100 text-right">
            {net.signalPercent !== null ? `${net.signalPercent}%` : 'N/A'}
            {net.rssiDbm !== null ? ` (${net.rssiDbm} dBm)` : ''} · {net.signalQualityLabel}
          </dd>

          <dt className="text-slate-400">Band / Freq</dt>
          <dd className="text-slate-200 text-right">
            {net.bandLabel} · {net.frequencyMhz ? `${net.frequencyMhz} MHz` : 'Unavailable'}
          </dd>

          <dt className="text-slate-400">Channel / Width</dt>
          <dd className="text-slate-200 text-right">
            {net.channel !== null ? `Ch ${net.channel}` : 'Unavailable'}
            {net.channelWidthMhz ? ` (${net.channelWidthMhz} MHz)` : ''}
          </dd>

          <dt className="text-slate-400">Standard / Max Rate</dt>
          <dd className="text-slate-200 text-right">
            {net.standardLabel}
            {net.maxRateMbps ? ` · ${net.maxRateMbps} Mbps` : ''}
          </dd>

          <dt className="text-slate-400">First / Last Seen</dt>
          <dd className="text-slate-300 text-right">
            {new Date(net.firstSeenMs).toLocaleTimeString([], { hour12: false })} /{' '}
            {new Date(net.lastSeenMs).toLocaleTimeString([], { hour12: false })}
          </dd>
        </dl>
        {details.channelOverlapNote && (
          <p className="text-[11px] font-mono-num text-amber-300/90 pt-1 border-t border-[#141E28]">
            {details.channelOverlapNote}
          </p>
        )}
      </div>

      {/* Security Assessment */}
      <div className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono-num uppercase text-slate-400 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-indigo-400" />
            Security Classification
          </span>
          <WifiSecurityBadge security={net.security} label={net.securityLabel} />
        </div>
        <div className="text-xs font-mono-num text-slate-300 space-y-1">
          <div>
            Auth Method: <span className="text-slate-100">{net.authMethod || 'Unavailable'}</span>
            {net.securityRaw ? ` (OS raw: ${net.securityRaw})` : ''}
          </div>
          <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
            {details.securityDescription}
          </p>
        </div>
      </div>

      {/* IEEE OUI Vendor Info & Disclaimer */}
      <div className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-1.5">
        <div className="flex items-center justify-between text-xs font-mono-num">
          <span className="text-slate-400 uppercase text-[11px]">Hardware Vendor (Local OUI)</span>
          <span className="text-slate-100 font-semibold">{details.vendor}</span>
        </div>
        {details.macRandomizedOrLocal && (
          <div className="text-[11px] font-mono-num text-amber-300">
            Locally Administered / Randomized BSSID Flag Set (bit 0x02)
          </div>
        )}
        <p className="text-[11px] text-slate-400 flex items-start gap-1.5 leading-relaxed">
          <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
          <span>{details.identityDisclaimer}</span>
        </p>
      </div>

      {/* Recent Signal Observations */}
      <div className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-2">
        <div className="text-[11px] font-mono-num uppercase text-slate-400 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-emerald-400" />
          <span>Recent AP Signal Samples ({details.signalObservations.length})</span>
        </div>
        {details.signalObservations.length === 0 ? (
          <p className="text-[11px] font-mono-num text-slate-500">
            Samples accumulate as scans observe this BSSID over time.
          </p>
        ) : (
          <div className="max-h-32 overflow-y-auto divide-y divide-[#141E28] text-[11px] font-mono-num">
            {[...details.signalObservations]
              .reverse()
              .slice(0, 12)
              .map((s, idx) => (
                <div key={`${s.timestampMs}-${idx}`} className="py-1 flex justify-between gap-3">
                  <span className="text-slate-400">
                    {new Date(s.timestampMs).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: false,
                    })}
                  </span>
                  <span className="text-slate-200">
                    {s.signalPercent !== null ? `${s.signalPercent}%` : 'N/A'}
                    {s.rssiDbm !== null ? ` · ${s.rssiDbm} dBm` : ''}
                  </span>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
};
