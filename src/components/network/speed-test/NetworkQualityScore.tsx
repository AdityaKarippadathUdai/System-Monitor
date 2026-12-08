import React from 'react';
import { Award, Info } from 'lucide-react';
import { NetworkQualityScore as NetworkQualityScoreType } from '../../../types/speed-test';

interface NetworkQualityScoreProps {
  qualityScore: NetworkQualityScoreType;
}

export const NetworkQualityScore: React.FC<NetworkQualityScoreProps> = ({ qualityScore }) => {
  const scoreTone =
    qualityScore.score == null
      ? 'text-slate-400'
      : qualityScore.score >= 85
      ? 'text-emerald-400'
      : qualityScore.score >= 70
      ? 'text-cyan-300'
      : qualityScore.score >= 50
      ? 'text-amber-400'
      : 'text-red-400';

  const labelReadable =
    qualityScore.label === 'insufficient_data'
      ? 'Insufficient data'
      : qualityScore.label.replace('_', ' ');

  const components = [
    {
      name: 'Latency Component',
      val: qualityScore.latencyComponent,
      weight: qualityScore.weights.latencyWeight,
    },
    {
      name: 'Jitter Component',
      val: qualityScore.jitterComponent,
      weight: qualityScore.weights.jitterWeight,
    },
    {
      name: 'Packet Loss Component',
      val: qualityScore.packetLossComponent,
      weight: qualityScore.weights.packetLossWeight,
    },
    {
      name: 'Stability Component',
      val: qualityScore.stabilityComponent,
      weight: qualityScore.weights.stabilityWeight,
    },
  ];

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-cyan-400" />
            <span>Network Quality Score (Optional Derived Composite)</span>
          </h3>
          <p className="text-[11px] text-slate-400">{qualityScore.formulaNote}</p>
        </div>

        <div className="text-right">
          <div className={`text-2xl font-bold leading-none ${scoreTone}`}>
            {qualityScore.available && qualityScore.score != null
              ? `${qualityScore.score.toFixed(1)} / 100`
              : 'Insufficient data'}
          </div>
          <div className="text-[11px] uppercase text-slate-400 mt-1">{labelReadable}</div>
        </div>
      </div>

      {qualityScore.missingMetrics.length > 0 && (
        <div className="bg-[#080B10] border border-amber-500/30 rounded px-3 py-2 text-xs text-amber-200">
          Missing real measurements before scoring:{' '}
          <span className="font-semibold">{qualityScore.missingMetrics.join(', ')}</span>. Unmeasured packet loss is never treated as 0%.
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        {components.map((c) => (
          <div key={c.name} className="bg-[#080B10] rounded p-2.5">
            <div className="flex items-center justify-between text-[10px] text-slate-400 uppercase">
              <span>{c.name}</span>
              <span>{(c.weight * 100).toFixed(0)}%</span>
            </div>
            <div className="text-sm font-semibold text-slate-100 mt-1">
              {c.val != null ? `${c.val.toFixed(1)} / 100` : 'Unmeasured'}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-start gap-2 text-[11px] text-slate-400">
        <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
        <span>{qualityScore.disclaimer}</span>
      </div>
    </div>
  );
};
