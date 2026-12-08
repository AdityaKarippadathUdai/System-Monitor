import React from 'react';
import { ShieldCheck, ShieldAlert, AlertTriangle, Info, PauseCircle, CheckCircle2 } from 'lucide-react';
import { SecurityMonitoringStatus, SecurityStatistics } from '../../../types/security';

interface Props {
  status: SecurityMonitoringStatus;
  statistics: SecurityStatistics;
}

export const SecurityStatusCard: React.FC<Props> = ({ status, statistics }) => {
  const tone =
    status.overallStatus === 'critical_alerts'
      ? { border: 'border-red-500/40', icon: <ShieldAlert className="w-5 h-5 text-red-400" />, text: 'text-red-300' }
      : status.overallStatus === 'warning'
      ? { border: 'border-amber-500/40', icon: <AlertTriangle className="w-5 h-5 text-amber-400" />, text: 'text-amber-300' }
      : status.overallStatus === 'informational_events'
      ? { border: 'border-cyan-500/35', icon: <Info className="w-5 h-5 text-cyan-400" />, text: 'text-cyan-300' }
      : status.overallStatus === 'monitoring_unavailable'
      ? { border: 'border-slate-500/40', icon: <PauseCircle className="w-5 h-5 text-slate-400" />, text: 'text-slate-300' }
      : { border: 'border-emerald-500/35', icon: <ShieldCheck className="w-5 h-5 text-emerald-400" />, text: 'text-emerald-300' };

  return (
    <div className={`bg-[#0B1118] border ${tone.border} rounded-lg p-4 space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2 rounded bg-[#080B10] border border-[#1A2633] shrink-0">{tone.icon}</div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-sm font-bold font-mono-num ${tone.text}`}>{status.overallLabel}</span>
              <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-[#080B10] border border-[#1A2633] text-slate-300 uppercase">
                State: {status.state.replace('_', ' ')}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">{status.scopeDisclaimer}</p>
          </div>
        </div>

        <div className="text-right font-mono-num text-[11px] text-slate-400 shrink-0 space-y-0.5">
          <div>
            Baseline:{' '}
            <span className={status.baselineReady ? 'text-emerald-300 font-semibold' : 'text-amber-300'}>
              {status.baselineReady
                ? 'Ready'
                : `Learning (${status.baselineSampleCount}/${status.baselineRequiredSamples} samples)`}
            </span>
          </div>
          <div>
            Suppressed by allowlist: <span className="text-slate-200">{statistics.suppressedEventsCount}</span>
          </div>
        </div>
      </div>

      {status.partialVisibilityReasons.length > 0 && (
        <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] text-amber-200/90 space-y-1">
          {status.partialVisibilityReasons.map((reason, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{reason}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
        {status.capabilities.map((cap) => (
          <div key={cap.sourceId} className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-2 text-[11px]">
            <div className="flex items-center justify-between gap-2 font-mono-num">
              <span className="text-slate-200 font-semibold truncate">{cap.label}</span>
              {cap.active ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <span className="text-[10px] text-amber-300 shrink-0">
                  {cap.available ? 'Off' : 'Limited'}
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-400 mt-1 line-clamp-2">{cap.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
