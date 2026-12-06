import React, { useState } from 'react';
import { BarChart2, Info } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { WifiChannel, WifiChannelAnalysis } from '../../../types/wifi';

interface WifiChannelChartProps {
  analysis: WifiChannelAnalysis | null;
}

type BandTab = '2.4ghz' | '5ghz' | '6ghz';

export const WifiChannelChart: React.FC<WifiChannelChartProps> = ({ analysis }) => {
  const [bandTab, setBandTab] = useState<BandTab>('2.4ghz');

  if (!analysis) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-6 text-xs font-mono-num text-slate-400">
        Channel congestion analysis appears after scanning nearby access points.
      </div>
    );
  }

  const activeChannels: WifiChannel[] =
    bandTab === '2.4ghz'
      ? analysis.channels24ghz
      : bandTab === '5ghz'
      ? analysis.channels5ghz
      : analysis.channels6ghz;

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <BarChart2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Channel Analyzer &amp; Observed AP Overlap</span>
          </h3>
          {bandTab === '2.4ghz' && analysis.recommended24ghzChannels.length > 0 && (
            <p className="text-[11px] font-mono-num text-emerald-300">
              Canonical 2.4 GHz recommendations (lowest observed overlap): Channels{' '}
              {analysis.recommended24ghzChannels.join(', ')}
            </p>
          )}
        </div>

        <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
          {(
            [
              { id: '2.4ghz', label: `2.4 GHz (${analysis.channels24ghz.length})` },
              { id: '5ghz', label: `5 GHz (${analysis.channels5ghz.length})` },
              { id: '6ghz', label: `6 GHz (${analysis.channels6ghz.length})` },
            ] as { id: BandTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setBandTab(t.id)}
              className={`px-2.5 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                bandTab === t.id
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chart */}
      <div className="h-52 w-full">
        {activeChannels.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono-num border border-dashed border-[#1A2633] rounded px-4 text-center">
            No {bandTab === '2.4ghz' ? '2.4 GHz' : bandTab === '5ghz' ? '5 GHz' : '6 GHz'} access points observed yet. Run Scan Now to inspect active channels.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={activeChannels} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#141E28" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="channel"
                stroke="#475569"
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'monospace' }}
                tickFormatter={(ch) => `Ch ${ch}`}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
              />
              <YAxis
                stroke="#475569"
                width={38}
                allowDecimals={false}
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const ch: WifiChannel = payload[0]?.payload;
                  if (!ch) return null;
                  return (
                    <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] font-mono-num space-y-1 shadow-lg">
                      <div className="text-slate-100 font-semibold border-b border-[#1A2633] pb-1">
                        Channel {ch.channel} ({ch.frequencyMhz} MHz) · {ch.bandLabel}
                      </div>
                      <div className="flex justify-between gap-4 text-cyan-300">
                        <span>Nearby AP Count (on channel):</span>
                        <span>{ch.nearbyApCount}</span>
                      </div>
                      <div className="flex justify-between gap-4 text-amber-300">
                        <span>Potential Channel Overlap Count:</span>
                        <span>{ch.overlappingApCount}</span>
                      </div>
                      <div className="flex justify-between gap-4 text-slate-300">
                        <span>Observed AP Density:</span>
                        <span>{ch.congestionIndicator}</span>
                      </div>
                      {ch.observedWidthsMhz.length > 0 && (
                        <div className="flex justify-between gap-4 text-slate-400">
                          <span>Observed Widths:</span>
                          <span>{ch.observedWidthsMhz.join(', ')} MHz</span>
                        </div>
                      )}
                      {ch.strongestSignalPercent !== null && (
                        <div className="flex justify-between gap-4 text-emerald-400">
                          <span>Strongest Beacon:</span>
                          <span>
                            {ch.strongestSignalPercent}%
                            {ch.strongestRssiDbm !== null ? ` (${ch.strongestRssiDbm} dBm)` : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Bar dataKey="nearbyApCount" name="Nearby AP count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {activeChannels.map((entry) => (
                  <Cell
                    key={`cell-direct-${entry.channel}`}
                    fill={
                      bandTab === '2.4ghz' && entry.isNonOverlappingCanonical
                        ? '#10B981'
                        : '#06B6D4'
                    }
                  />
                ))}
              </Bar>
              {bandTab === '2.4ghz' && (
                <Bar
                  dataKey="overlappingApCount"
                  name="Potential channel overlap"
                  fill="#F59E0B"
                  fillOpacity={0.55}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Legend & Methodology Notice */}
      <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5 text-[11px] font-mono-num text-slate-400 space-y-1">
        <div className="flex flex-wrap items-center gap-4 pb-1">
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
            Canonical Non-Overlapping (1, 6, 11)
          </span>
          <span className="inline-flex items-center gap-1.5 text-cyan-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" />
            Nearby AP Count (on channel)
          </span>
          {bandTab === '2.4ghz' && (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/60" />
              Potential 2.4 GHz Overlap Count
            </span>
          )}
        </div>
        <p className="flex items-start gap-1.5 leading-relaxed">
          <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
          <span>{analysis.methodologyNote}</span>
        </p>
        {bandTab === '5ghz' && (
          <p className="text-amber-300/90 leading-relaxed">{analysis.regionalNote}</p>
        )}
        {analysis.unknownFrequencyCount > 0 && (
          <p className="text-slate-400">
            {analysis.unknownFrequencyCount} observed AP(s) lacked center frequency data and were excluded from channel bars.
          </p>
        )}
      </div>
    </div>
  );
};
