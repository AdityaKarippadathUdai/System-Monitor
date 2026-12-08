import React from 'react';
import { CheckCircle2, HelpCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { NetworkStabilityStatus } from '../../../types/speed-test';

interface StabilityMonitorProps {
  stability: NetworkStabilityStatus;
}

function boolBadge(val: boolean | null, trueText = 'Reachable', falseText = 'Unreachable') {
  if (val === null) return <span className="text-slate-400">Not tested</span>;
  return val ? (
    <span className="text-emerald-400 inline-flex items-center gap-1">
      <CheckCircle2 className="w-3.5 h-3.5" />
      {trueText}
    </span>
  ) : (
    <span className="text-red-400 inline-flex items-center gap-1">
      <ShieldAlert className="w-3.5 h-3.5" />
      {falseText}
    </span>
  );
}

export const StabilityMonitor: React.FC<StabilityMonitorProps> = ({ stability }) => {
  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Connection Stability &amp; Multi-Target Reachability</span>
          </h3>
          <p className="text-[11px] text-slate-400">{stability.disclaimer}</p>
        </div>
        <span className="text-xs font-semibold text-cyan-300">
          State: {stability.label}
        </span>
      </div>

      {/* Layer Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Default Gateway</span>
          <div className="mt-1 font-semibold">{boolBadge(stability.gatewayReachable)}</div>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">DNS Resolvers</span>
          <div className="mt-1 font-semibold">{boolBadge(stability.dnsAvailable, 'Available', 'Degraded')}</div>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Internet Endpoints</span>
          <div className="mt-1 font-semibold">{boolBadge(stability.internetReachable)}</div>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Observed Uptime</span>
          <div className="mt-1 font-semibold text-slate-100">
            {stability.uptimePercent != null ? `${stability.uptimePercent.toFixed(2)}%` : 'Not tested'}
          </div>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Outages / Recovery</span>
          <div className="mt-1 font-semibold text-slate-100">
            {stability.interruptionCount} drops
            {stability.lastRecoverySecs != null ? ` · ${stability.lastRecoverySecs.toFixed(1)}s` : ''}
          </div>
        </div>
      </div>

      {/* Per-target status rows */}
      <div className="space-y-1.5">
        <span className="text-[10px] uppercase text-slate-400 block">Target Reachability Status</span>
        {stability.targetStatuses.length === 0 ? (
          <div className="bg-[#080B10] rounded p-3 text-xs text-slate-400 inline-flex items-center gap-2 w-full">
            <HelpCircle className="w-4 h-4 text-slate-400 shrink-0" />
            <span>No periodic multi-target probes have executed yet. Enable background monitoring in Settings.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1A2633] text-[10px] uppercase text-slate-400">
                  <th className="py-1.5 pr-3">Target</th>
                  <th className="py-1.5 pr-3">Kind</th>
                  <th className="py-1.5 pr-3">Method</th>
                  <th className="py-1.5 pr-3 text-right">Last RTT</th>
                  <th className="py-1.5">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2633]">
                {stability.targetStatuses.map((t) => (
                  <tr key={t.targetId}>
                    <td className="py-1.5 pr-3 text-slate-200">{t.label}</td>
                    <td className="py-1.5 pr-3 text-slate-400 uppercase text-[11px]">{t.kind.replace('_', ' ')}</td>
                    <td className="py-1.5 pr-3 text-slate-400 uppercase text-[11px]">{t.method}</td>
                    <td className="py-1.5 pr-3 text-right text-slate-200">
                      {t.lastRttMs != null ? `${t.lastRttMs.toFixed(1)} ms` : '—'}
                    </td>
                    <td className="py-1.5">{boolBadge(t.reachable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transition Event Log */}
      {stability.recentEvents.length > 0 && (
        <div className="border-t border-[#1A2633] pt-3 space-y-1.5">
          <span className="text-[10px] uppercase text-slate-400 block">Stability Event Log</span>
          <div className="space-y-1 max-h-44 overflow-y-auto text-[11px]">
            {stability.recentEvents.map((ev) => (
              <div key={ev.id} className="bg-[#080B10] rounded px-3 py-1.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-slate-200 font-semibold">{ev.title}</span>
                  <span className="text-slate-400 ml-2">{ev.detail}</span>
                </div>
                <span className="text-slate-500 shrink-0">
                  {new Date(ev.timestampMs).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
