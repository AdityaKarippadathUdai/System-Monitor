import React from 'react';
import { Layers } from 'lucide-react';
import { WifiBandStatistics } from '../../../types/wifi';

interface WifiBandDistributionProps {
  stats: WifiBandStatistics | null;
}

export const WifiBandDistribution: React.FC<WifiBandDistributionProps> = ({ stats }) => {
  if (!stats) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-6 text-xs font-mono-num text-slate-400">
        Frequency band summary appears once scan observations are available.
      </div>
    );
  }

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Frequency Band Analysis (2.4 GHz / 5 GHz / 6 GHz)</span>
        </h3>
        <span className="text-[11px] font-mono-num text-slate-300 px-2 py-0.5 rounded bg-[#080B10] border border-[#1A2633]">
          Adapter 6 GHz Support:{' '}
          {stats.supports6ghz === true ? (
            <strong className="text-emerald-300">Supported</strong>
          ) : stats.supports6ghz === false ? (
            <strong className="text-slate-300">Not Supported / Disabled</strong>
          ) : (
            <strong className="text-amber-300">Unavailable / Driver Unreported</strong>
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {stats.bands.map((b) => (
          <div
            key={b.band}
            className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-100 font-mono-num">{b.bandLabel}</span>
              <span className="text-xs font-mono-num text-cyan-300">
                {b.apCount} AP{b.apCount === 1 ? '' : 's'} ({b.sharePercent.toFixed(0)}%)
              </span>
            </div>

            <div className="h-1.5 w-full bg-[#101720] rounded-full overflow-hidden border border-[#1A2633]">
              <div
                className="h-full bg-cyan-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, b.sharePercent))}%` }}
              />
            </div>

            <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] font-mono-num">
              <dt className="text-slate-400">Avg Signal</dt>
              <dd className="text-slate-200 text-right">
                {b.averageSignalPercent !== null ? `${b.averageSignalPercent}%` : 'N/A'}
                {b.averageRssiDbm !== null ? ` (${b.averageRssiDbm} dBm)` : ''}
              </dd>

              <dt className="text-slate-400">Strongest AP</dt>
              <dd
                className="text-slate-200 text-right truncate"
                title={
                  b.strongestApSsid
                    ? `${b.strongestApSsid} (${b.strongestApBssid || 'N/A'})`
                    : undefined
                }
              >
                {b.strongestApSsid
                  ? `${b.strongestApSsid} (${
                      b.strongestApSignalPercent !== null
                        ? `${b.strongestApSignalPercent}%`
                        : `${b.strongestApRssiDbm ?? 'N/A'} dBm`
                    })`
                  : 'None'}
              </dd>

              <dt className="text-slate-400">Channels</dt>
              <dd className="text-slate-300 text-right truncate" title={b.channelsObserved.join(', ')}>
                {b.channelsObserved.length > 0 ? b.channelsObserved.join(', ') : 'None'}
              </dd>
            </dl>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-slate-400 font-mono-num">
        {stats.note}
        {stats.unknownBandCount > 0
          ? ` (${stats.unknownBandCount} AP(s) had unknown operating frequency.)`
          : ''}
      </p>
    </div>
  );
};
