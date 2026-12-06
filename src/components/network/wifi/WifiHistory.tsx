import React, { useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import { WifiHistoryPeriod, WifiHistoryResponse } from '../../../types/wifi';
import { WifiSecurityBadge } from './WifiSecurityBadge';

interface WifiHistoryProps {
  history: WifiHistoryResponse | null;
  period: WifiHistoryPeriod;
  onPeriodChange: (period: WifiHistoryPeriod) => void;
  onRetentionChange: (days: number) => void;
  onClearHistory: () => void;
}

const PERIOD_OPTIONS: { label: string; value: WifiHistoryPeriod }[] = [
  { label: '1h', value: '1h' },
  { label: '24h', value: '24h' },
  { label: '7d', value: '7d' },
  { label: '30d', value: '30d' },
];

const RETENTION_OPTIONS = [1, 3, 7, 14, 30];

export const WifiHistory: React.FC<WifiHistoryProps> = ({
  history,
  period,
  onPeriodChange,
  onRetentionChange,
  onClearHistory,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  const entries = history?.entries ?? [];
  const retentionDays = history?.retentionDays ?? 7;

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-[#1A2633] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Local Wi-Fi Observation History ({history?.totalEntries ?? 0} stored ·{' '}
              {history?.currentlyObservedCount ?? 0} currently observed)
            </span>
          </h3>
          {history?.privacyNote && (
            <p className="text-[11px] text-slate-400">{history.privacyNote}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onPeriodChange(opt.value)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  period === opt.value
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-[11px] font-mono-num text-slate-300">
            <span className="text-slate-400">Retention:</span>
            <select
              value={retentionDays}
              onChange={(e) => onRetentionChange(Number(e.target.value))}
              className="bg-transparent text-slate-200 focus:outline-none"
            >
              {RETENTION_OPTIONS.map((d) => (
                <option key={d} value={d} className="bg-[#0B1118]">
                  {d}d
                </option>
              ))}
            </select>
          </label>

          {!confirmClear ? (
            <button
              type="button"
              disabled={entries.length === 0 && (history?.totalEntries ?? 0) === 0}
              onClick={() => setConfirmClear(true)}
              className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-red-500/15 border border-[#1A2633] hover:border-red-500/40 text-xs font-mono-num text-slate-300 hover:text-red-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-xs font-mono-num text-red-200 cursor-pointer"
              >
                Confirm Wipe
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 rounded bg-[#101720] border border-[#1A2633] text-xs font-mono-num text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="overflow-x-auto max-h-72">
        <table className="w-full text-left border-collapse">
          <thead className="bg-[#080B10] border-b border-[#1A2633] sticky top-0 text-[11px] font-mono-num uppercase text-slate-400">
            <tr>
              <th className="px-3 py-2">SSID / BSSID</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Band / Ch</th>
              <th className="px-3 py-2">Last Signal</th>
              <th className="px-3 py-2">Security</th>
              <th className="px-3 py-2">First Seen</th>
              <th className="px-3 py-2">Last Seen</th>
              <th className="px-3 py-2 text-right">Samples</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#141E28] text-xs font-mono-num">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  No locally recorded Wi-Fi observations in the selected timeframe.
                </td>
              </tr>
            ) : (
              entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#101720] text-slate-300">
                  <td className="px-3 py-2">
                    <div className="text-slate-100 font-semibold truncate max-w-[200px]">
                      {entry.ssid}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {entry.bssid || 'Unavailable'} · {entry.vendor}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {entry.currentlyObserved ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-300">
                        Currently Observed
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-slate-700/30 border border-[#1A2633] text-[10px] text-slate-400">
                        Not Currently Observed
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {entry.band} {entry.channel ? `· Ch ${entry.channel}` : ''}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {entry.signalPercent !== null ? `${entry.signalPercent}%` : 'N/A'}
                    {entry.rssiDbm !== null ? ` (${entry.rssiDbm} dBm)` : ''}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <WifiSecurityBadge security={entry.security} label={entry.securityLabel} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-[11px] text-slate-400">
                    {new Date(entry.firstSeenMs).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-[11px] text-slate-400">
                    {new Date(entry.lastSeenMs).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-200">{entry.observationCount}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
