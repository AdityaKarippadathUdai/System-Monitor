import React from 'react';
import { SecurityAlert } from '../../../types/security';

interface Props {
  alerts: SecurityAlert[];
  title: string;
  emptyText: string;
  onSelectAlert: (id: string) => void;
}

const CategoryAlertSection: React.FC<Props> = ({ alerts, title, emptyText, onSelectAlert }) => (
  <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
    <div className="flex items-center justify-between">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono-num">
        {title} ({alerts.length})
      </h3>
    </div>
    {alerts.length === 0 ? (
      <div className="py-8 text-center text-xs font-mono-num text-slate-400">{emptyText}</div>
    ) : (
      <div className="divide-y divide-[#1A2633]">
        {alerts.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onSelectAlert(a.id)}
            className="w-full text-left py-2.5 hover:bg-[#101822] px-2 flex items-start justify-between gap-3 cursor-pointer"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-semibold text-slate-100">{a.title}</div>
              <div className="text-[11px] text-slate-400">{a.description}</div>
              <div className="text-[10px] font-mono-num text-slate-500">
                Rule: {a.ruleName} · Occurrences: {a.occurrenceCount} · Status: {a.status}
              </div>
            </div>
            <span className="text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded border border-[#1A2633] text-slate-300 shrink-0">
              {a.severity}
            </span>
          </button>
        ))}
      </div>
    )}
  </div>
);

export const ConnectionSecurity: React.FC<{
  alerts: SecurityAlert[];
  onSelectAlert: (id: string) => void;
}> = ({ alerts, onSelectAlert }) => (
  <CategoryAlertSection
    alerts={alerts.filter((a) => a.category === 'connection')}
    title="Connection Security Alerts"
    emptyText="No suspicious or unusual connection alerts recorded."
    onSelectAlert={onSelectAlert}
  />
);

export const DnsSecurityAnalysis: React.FC<{
  alerts: SecurityAlert[];
  dnsActive: boolean;
  onSelectAlert: (id: string) => void;
}> = ({ alerts, dnsActive, onSelectAlert }) => (
  <div className="space-y-3">
    {!dnsActive && (
      <div className="bg-[#0B1118] border border-amber-500/35 rounded-lg px-4 py-3 text-xs text-amber-200/90">
        DNS live packet monitoring is opt-in disabled. Enable monitoring in the DNS Monitor tab to inspect live NXDOMAIN spikes, domain entropy anomalies, and alternate DNS servers.
      </div>
    )}
    <CategoryAlertSection
      alerts={alerts.filter((a) => a.category === 'dns')}
      title="DNS Security Findings"
      emptyText="No DNS security anomalies or off-config resolver warnings recorded."
      onSelectAlert={onSelectAlert}
    />
  </div>
);
