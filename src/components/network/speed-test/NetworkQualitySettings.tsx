import React, { useEffect, useState } from 'react';
import { Save, Settings } from 'lucide-react';
import { NetworkMonitoringSettings } from '../../../types/speed-test';

interface NetworkQualitySettingsProps {
  settings: NetworkMonitoringSettings;
  isBusy: boolean;
  onSave: (next: NetworkMonitoringSettings) => Promise<void>;
}

export const NetworkQualitySettings: React.FC<NetworkQualitySettingsProps> = ({
  settings,
  isBusy,
  onSave,
}) => {
  const [draft, setDraft] = useState<NetworkMonitoringSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(draft);
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4 font-mono-num text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-cyan-400" />
            <span>Background Monitoring, Quality Weights &amp; Notifications</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            Background monitoring only runs lightweight reachability/latency probes (never automatic speed tests).
          </p>
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="px-3.5 py-1.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save Settings</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-[#080B10] rounded p-3 space-y-2.5">
          <span className="text-[10px] uppercase text-slate-400 block font-semibold">
            Probe Scheduler
          </span>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-slate-200">Enable Background Probe Monitor</span>
            <input
              type="checkbox"
              checked={draft.monitoringEnabled}
              onChange={(e) => setDraft({ ...draft, monitoringEnabled: e.target.checked })}
              className="accent-cyan-400"
            />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-300">Interval (2–300s)</span>
            <input
              type="number"
              min={2}
              max={300}
              value={draft.probeIntervalSecs}
              onChange={(e) =>
                setDraft({ ...draft, probeIntervalSecs: Number(e.target.value) || 5 })
              }
              className="w-20 bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
            />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-300">Timeout (ms)</span>
            <input
              type="number"
              min={300}
              max={10000}
              value={draft.probeTimeoutMs}
              onChange={(e) =>
                setDraft({ ...draft, probeTimeoutMs: Number(e.target.value) || 2000 })
              }
              className="w-20 bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
            />
          </label>
        </div>

        <div className="bg-[#080B10] rounded p-3 space-y-2.5">
          <span className="text-[10px] uppercase text-slate-400 block font-semibold">
            Storage &amp; Quality Score
          </span>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-slate-200">Persist History to Disk</span>
            <input
              type="checkbox"
              checked={draft.persistHistory}
              onChange={(e) => setDraft({ ...draft, persistHistory: e.target.checked })}
              className="accent-cyan-400"
            />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-300">Retention (Days)</span>
            <input
              type="number"
              min={1}
              max={90}
              value={draft.retentionDays}
              onChange={(e) =>
                setDraft({ ...draft, retentionDays: Number(e.target.value) || 30 })
              }
              className="w-20 bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
            />
          </label>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-slate-200">Enable Composite Score</span>
            <input
              type="checkbox"
              checked={draft.enableQualityScore}
              onChange={(e) => setDraft({ ...draft, enableQualityScore: e.target.checked })}
              className="accent-cyan-400"
            />
          </label>
        </div>

        <div className="bg-[#080B10] rounded p-3 space-y-2.5">
          <span className="text-[10px] uppercase text-slate-400 block font-semibold">
            Notification Thresholds &amp; Cooldown
          </span>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-slate-200">Enable Alerts</span>
            <input
              type="checkbox"
              checked={draft.notifications.enabled}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  notifications: { ...draft.notifications, enabled: e.target.checked },
                })
              }
              className="accent-cyan-400"
            />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-300">High Latency (ms)</span>
            <input
              type="number"
              min={20}
              max={5000}
              value={draft.notifications.latencyThresholdMs}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  notifications: {
                    ...draft.notifications,
                    latencyThresholdMs: Number(e.target.value) || 150,
                  },
                })
              }
              className="w-20 bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
            />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-300">Cooldown (secs)</span>
            <input
              type="number"
              min={5}
              max={3600}
              value={draft.notifications.cooldownSeconds}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  notifications: {
                    ...draft.notifications,
                    cooldownSeconds: Number(e.target.value) || 120,
                  },
                })
              }
              className="w-20 bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
            />
          </label>
        </div>
      </div>
    </form>
  );
};
