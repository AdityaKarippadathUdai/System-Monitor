import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { DnsPrivacySettings as DnsPrivacySettingsData } from '../../../types/dns';

interface DnsPrivacySettingsProps {
  privacy: DnsPrivacySettingsData | null;
  onUpdatePrivacy: (
    persistHistory: boolean,
    retentionDays: number,
    maxInMemoryQueries: number
  ) => void;
}

export const DnsPrivacySettings: React.FC<DnsPrivacySettingsProps> = ({
  privacy,
  onUpdatePrivacy,
}) => {
  const [persistHistory, setPersistHistory] = useState(privacy?.persistHistory ?? false);
  const [retentionDays, setRetentionDays] = useState(privacy?.retentionDays ?? 7);
  const [maxInMemory, setMaxInMemory] = useState(privacy?.maxInMemoryQueries ?? 5000);

  useEffect(() => {
    if (!privacy) return;
    setPersistHistory(privacy.persistHistory);
    setRetentionDays(privacy.retentionDays);
    setMaxInMemory(privacy.maxInMemoryQueries);
  }, [privacy]);

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>DNS Privacy, Persistence &amp; Retention Controls</span>
        </h3>
        <span className="text-[11px] font-mono-num text-emerald-300 inline-flex items-center gap-1">
          <Lock className="w-3 h-3" />
          <span>Local-only storage</span>
        </span>
      </div>

      <p className="text-[11px] font-mono-num text-slate-400">
        {privacy?.localOnlyNotice ||
          'DNS monitoring and local history storage are opt-in and disabled by default. Observed queries remain exclusively on this machine and are never transmitted externally.'}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono-num">
        <label className="bg-[#080B10] border border-[#1A2633] rounded p-3 flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={persistHistory}
            onChange={(e) => {
              const next = e.target.checked;
              setPersistHistory(next);
              onUpdatePrivacy(next, retentionDays, maxInMemory);
            }}
            className="accent-cyan-500 mt-0.5"
          />
          <div>
            <div className="text-slate-200 font-semibold">Persist DNS History Locally</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Off by default. Writes bounded local JSON history when enabled.
            </div>
          </div>
        </label>

        <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1">
          <div className="text-[10px] text-slate-400 uppercase">Retention Period (1–30 days)</div>
          <select
            value={retentionDays}
            onChange={(e) => {
              const days = Number(e.target.value);
              setRetentionDays(days);
              onUpdatePrivacy(persistHistory, days, maxInMemory);
            }}
            aria-label="DNS history retention days"
            className="w-full bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value={1}>1 day</option>
            <option value={3}>3 days</option>
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
          </select>
        </div>

        <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1">
          <div className="text-[10px] text-slate-400 uppercase">In-Memory Ring Cap</div>
          <select
            value={maxInMemory}
            onChange={(e) => {
              const cap = Number(e.target.value);
              setMaxInMemory(cap);
              onUpdatePrivacy(persistHistory, retentionDays, cap);
            }}
            aria-label="Maximum in-memory DNS queries"
            className="w-full bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value={1000}>1,000 transactions</option>
            <option value={2500}>2,500 transactions</option>
            <option value={5000}>5,000 transactions</option>
            <option value={10000}>10,000 transactions</option>
          </select>
        </div>
      </div>

      {privacy?.historyFilePath && (
        <div className="text-[11px] font-mono-num text-slate-500 break-all">
          Local history file path: {privacy.historyFilePath}
        </div>
      )}
    </div>
  );
};
