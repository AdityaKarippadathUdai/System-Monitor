import React from 'react';
import { NetworkAnomaly, SecurityBaseline } from '../../../types/security';

interface Props {
  baseline: SecurityBaseline | null;
  anomalies: NetworkAnomaly[];
  onResetBaseline: () => void;
}

export const TrafficAnomalies: React.FC<Props> = ({ baseline, anomalies, onResetBaseline }) => {
  return (
    <div className="space-y-4">
      {baseline && (
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono-num">
                Statistical Network Traffic Baseline
              </h3>
              <p className="text-[11px] text-slate-400">
                Requires {baseline.minSamplesRequired} samples and {baseline.minObservationSecs}s observation before deviation alerts activate.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetBaseline}
              className="px-2.5 py-1 rounded bg-[#080B10] border border-[#1A2633] hover:border-cyan-500/40 text-xs font-mono-num text-slate-200 cursor-pointer"
            >
              Reset Baseline
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono-num">
            <div>
              <span className="text-[10px] text-slate-400 block">Status</span>
              <span className={baseline.ready ? 'text-emerald-300 font-semibold' : 'text-amber-300'}>
                {baseline.ready ? 'Ready' : 'Learning'}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Samples</span>
              <span className="text-slate-100">{baseline.sampleCount}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Mean Download</span>
              <span className="text-cyan-300">
                {(baseline.avgDownloadBytesSec / 1024).toFixed(1)} KB/s
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Mean Upload</span>
              <span className="text-emerald-300">
                {(baseline.avgUploadBytesSec / 1024).toFixed(1)} KB/s
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Mean Sockets</span>
              <span className="text-slate-100">{baseline.avgActiveConnections.toFixed(1)}</span>
            </div>
          </div>
        </div>
      )}

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono-num">
          Detected Bandwidth &amp; Traffic Anomalies ({anomalies.length})
        </h3>
        {anomalies.length === 0 ? (
          <div className="py-8 text-center text-xs font-mono-num text-slate-400">
            No traffic spikes or baseline deviations detected.
          </div>
        ) : (
          <div className="divide-y divide-[#1A2633]">
            {anomalies.map((an) => (
              <div key={an.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-100">{an.title}</div>
                  <div className="text-[11px] text-slate-400">{an.description}</div>
                  <div className="text-[10px] font-mono-num text-slate-500">{an.caveat}</div>
                </div>
                <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                  {new Date(an.timestampMs).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
