import React, { useState } from 'react';
import {
  AllowlistRule,
  AllowlistRuleType,
  NewAllowlistRuleInput,
  SecurityDetectionRule,
  SecurityEvent,
  SecurityEventFilter,
  SecurityRuleConfig,
  SecuritySettings,
} from '../../../types/security';

export const SecurityTimeline: React.FC<{
  events: SecurityEvent[];
  filter: SecurityEventFilter;
  onFilterChange: (patch: Partial<SecurityEventFilter>) => void;
}> = ({ events, filter, onFilterChange }) => (
  <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
      <h3 className="font-bold uppercase tracking-wider text-slate-200">
        Security Event Timeline ({events.length})
      </h3>
      <div className="flex items-center gap-2">
        <select
          value={filter.timeRange || '24h'}
          onChange={(e) => onFilterChange({ timeRange: e.target.value })}
          className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
        >
          <option value="15m">Last 15m</option>
          <option value="1h">Last 1h</option>
          <option value="24h">Last 24h</option>
          <option value="7d">Last 7d</option>
          <option value="all">All Time</option>
        </select>
        <select
          value={filter.category || 'all'}
          onChange={(e) => onFilterChange({ category: e.target.value })}
          className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
        >
          <option value="all">All Categories</option>
          <option value="connection">Connection</option>
          <option value="port_service">Ports</option>
          <option value="dns">DNS</option>
          <option value="traffic_anomaly">Traffic</option>
        </select>
      </div>
    </div>
    {events.length === 0 ? (
      <div className="py-8 text-center text-xs font-mono-num text-slate-400">
        No recorded security events in the selected window.
      </div>
    ) : (
      <div className="divide-y divide-[#1A2633] max-h-[460px] overflow-y-auto">
        {events.map((ev) => (
          <div key={ev.id} className="py-2 text-xs flex items-start justify-between gap-3">
            <div>
              <div className="text-slate-100 font-medium">{ev.title}</div>
              <div className="text-[11px] text-slate-400">{ev.description}</div>
            </div>
            <div className="text-right font-mono-num text-[10px] text-slate-400 shrink-0">
              <div>{new Date(ev.timestampMs).toLocaleTimeString()}</div>
              <div className="uppercase">{ev.severity}</div>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

export const AllowlistManager: React.FC<{
  rules: AllowlistRule[];
  onAdd: (input: NewAllowlistRuleInput) => void;
  onRemove: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
}> = ({ rules, onAdd, onRemove, onToggle }) => {
  const [ruleType, setRuleType] = useState<AllowlistRuleType>('process_identity');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono-num">
          Allowlist Exceptions ({rules.length})
        </h3>
        <p className="text-[11px] text-slate-400">
          Narrow exceptions suppress known benign findings without altering history cleanup. Broad &quot;*&quot; wildcards are disallowed.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 text-xs font-mono-num">
        <select
          value={ruleType}
          onChange={(e) => setRuleType(e.target.value as AllowlistRuleType)}
          className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
        >
          <option value="process_identity">Process Name / Key</option>
          <option value="process_path">Executable Path</option>
          <option value="listening_port">Listening Port</option>
          <option value="endpoint">Remote IP / Domain</option>
          <option value="dns_server">DNS Server IP</option>
          <option value="local_ip">Local IP</option>
        </select>
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Exact target (e.g. nginx, 8080, 1.1.1.1)"
          className="flex-1 min-w-[200px] bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
        />
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason"
          className="w-48 bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
        />
        <button
          type="button"
          onClick={() => {
            if (!value.trim()) return;
            onAdd({ ruleType, value: value.trim(), reason: reason.trim() || undefined });
            setValue('');
            setReason('');
          }}
          className="px-3 py-1.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 cursor-pointer"
        >
          Add Rule
        </button>
      </div>

      {rules.length === 0 ? (
        <div className="py-6 text-center text-xs font-mono-num text-slate-400">
          No allowlist rules configured.
        </div>
      ) : (
        <div className="divide-y divide-[#1A2633] text-xs font-mono-num">
          {rules.map((r) => (
            <div key={r.id} className="py-2 flex items-center justify-between gap-3">
              <div>
                <span className="text-cyan-300 uppercase text-[10px] mr-2">{r.ruleType}</span>
                <span className="text-slate-100 font-semibold">{r.value}</span>
                <span className="text-slate-400 text-[11px] ml-2">
                  ({r.reason}) · Matched {r.matchCount}×
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggle(r.id, !r.enabled)}
                  className="px-2 py-0.5 rounded bg-[#080B10] border border-[#1A2633] text-slate-300 cursor-pointer"
                >
                  {r.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(r.id)}
                  className="px-2 py-0.5 rounded bg-red-500/10 border border-red-500/30 text-red-300 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const SecurityRuleSettings: React.FC<{
  rules: SecurityDetectionRule[];
  settings: SecuritySettings | null;
  onUpdateRule: (cfg: SecurityRuleConfig) => void;
  onUpdateSettings: (settings: SecuritySettings) => void;
}> = ({ rules, settings, onUpdateRule, onUpdateSettings }) => (
  <div className="space-y-4">
    {settings && (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 text-xs font-mono-num">
        <h3 className="font-bold uppercase tracking-wider text-slate-200">
          Security Notifications &amp; Retention
        </h3>
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.notifications.enabled}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  notifications: { ...settings.notifications, enabled: e.target.checked },
                })
              }
            />
            Desktop Alerts Enabled
          </label>
          <label className="inline-flex items-center gap-2 text-slate-300">
            Min Severity:
            <select
              value={settings.notifications.minimumSeverity}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    minimumSeverity: e.target.value as SecuritySettings['notifications']['minimumSeverity'],
                  },
                })
              }
              className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
            >
              <option value="informational">Informational</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-2 text-slate-300">
            Retention (days):
            <input
              type="number"
              min={1}
              max={90}
              value={settings.retentionDays}
              onChange={(e) =>
                onUpdateSettings({ ...settings, retentionDays: Number(e.target.value) || 14 })
              }
              className="w-16 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
            />
          </label>
        </div>
      </div>
    )}

    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#1A2633] text-xs font-bold uppercase font-mono-num text-slate-200">
        Detection Rules ({rules.length})
      </div>
      <div className="divide-y divide-[#1A2633]">
        {rules.map((r) => (
          <div key={r.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5 max-w-2xl">
              <div className="font-semibold text-slate-100">{r.name}</div>
              <div className="text-[11px] text-slate-400">{r.description}</div>
              <div className="text-[10px] font-mono-num text-slate-500">Caveat: {r.caveat}</div>
            </div>
            <div className="flex items-center gap-2 font-mono-num">
              {r.config.thresholdValue != null && (
                <input
                  type="number"
                  value={r.config.thresholdValue}
                  onChange={(e) =>
                    onUpdateRule({
                      ...r.config,
                      thresholdValue: Number(e.target.value),
                    })
                  }
                  aria-label={`Threshold for ${r.name}`}
                  className="w-20 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
                />
              )}
              <button
                type="button"
                onClick={() => onUpdateRule({ ...r.config, enabled: !r.config.enabled })}
                className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer ${
                  r.config.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#080B10] border-[#1A2633] text-slate-400'
                }`}
              >
                {r.config.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>
);
