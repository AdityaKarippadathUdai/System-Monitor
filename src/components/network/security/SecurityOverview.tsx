import React from 'react';
import { SecurityOverview, SecurityAlert } from '../../../types/security';
import { SecurityStatusCard } from './SecurityStatusCard';

interface Props {
  overview: SecurityOverview;
  onInspectAlert: (id: string) => void;
  onSwitchView: (view: 'alerts' | 'ports' | 'endpoints' | 'traffic' | 'timeline') => void;
}

export const SecurityOverviewPanel: React.FC<Props> = ({
  overview,
  onInspectAlert,
  onSwitchView,
}) => {
  const { status, statistics, recentAlerts, recentAnomalies, listeningPortsSummary } = overview;

  return (
    <div className="space-y-4">
      <SecurityStatusCard status={status} statistics={statistics} />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Active Alerts', value: statistics.activeAlerts, tone: statistics.activeAlerts > 0 ? 'text-amber-300' : 'text-emerald-300' },
          { label: 'Critical / High', value: statistics.criticalActive + statistics.highActive, tone: statistics.criticalActive + statistics.highActive > 0 ? 'text-red-300' : 'text-slate-200' },
          { label: 'Listening Ports', value: statistics.listeningPortsCount, tone: 'text-cyan-300' },
          { label: 'Ports For Review', value: statistics.reviewRequiredPortsCount, tone: statistics.reviewRequiredPortsCount > 0 ? 'text-amber-300' : 'text-slate-200' },
          { label: 'DNS Alerts', value: statistics.dnsAlertsCount, tone: 'text-slate-200' },
          { label: 'Tracked Endpoints', value: statistics.monitoredEndpointsCount, tone: 'text-slate-200' },
        ].map((card) => (
          <div key={card.label} className="bg-[#0B1118] border border-[#1A2633] rounded-lg px-3.5 py-3">
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
              {card.label}
            </div>
            <div className={`text-xl font-bold font-mono-num mt-1 ${card.tone}`}>{card.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono-num">
              Recent Security Alerts
            </h3>
            <button
              type="button"
              onClick={() => onSwitchView('alerts')}
              className="text-[11px] font-mono-num text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              View All ({statistics.totalAlerts})
            </button>
          </div>
          {recentAlerts.length === 0 ? (
            <div className="py-8 text-center text-xs font-mono-num text-slate-400">
              No active or recent security alerts detected in current telemetry.
            </div>
          ) : (
            <div className="divide-y divide-[#1A2633]">
              {recentAlerts.slice(0, 6).map((alert: SecurityAlert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onInspectAlert(alert.id)}
                  className="w-full text-left py-2.5 px-1 hover:bg-[#101822] flex items-start justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-100 truncate">{alert.title}</div>
                    <div className="text-[11px] font-mono-num text-slate-400 truncate">
                      {alert.sourceModule} · {alert.occurrenceCount}× · {alert.status}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                      alert.severity === 'critical' || alert.severity === 'high'
                        ? 'bg-red-500/15 border-red-500/40 text-red-300'
                        : alert.severity === 'medium'
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                    }`}
                  >
                    {alert.severity}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono-num">
              Active Listening Services &amp; Anomalies
            </h3>
            <button
              type="button"
              onClick={() => onSwitchView('ports')}
              className="text-[11px] font-mono-num text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              Inspect Ports ({statistics.listeningPortsCount})
            </button>
          </div>
          {listeningPortsSummary.length === 0 ? (
            <div className="py-8 text-center text-xs font-mono-num text-slate-400">
              No active listening sockets observed in last snapshot.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] font-mono-num">
                <thead className="text-slate-400 border-b border-[#1A2633]">
                  <tr>
                    <th className="py-1.5 pr-2">Port</th>
                    <th className="py-1.5 pr-2">Bind</th>
                    <th className="py-1.5 pr-2">Process</th>
                    <th className="py-1.5">Class</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A2633]">
                  {listeningPortsSummary.slice(0, 6).map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5 pr-2 text-cyan-300">
                        {p.protocol} :{p.port}
                      </td>
                      <td className="py-1.5 pr-2 text-slate-300">{p.bindAddress}</td>
                      <td className="py-1.5 pr-2 text-slate-200">{p.processName}</td>
                      <td className="py-1.5 text-slate-300">{p.classification}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {recentAnomalies.length > 0 && (
            <div className="pt-2 border-t border-[#1A2633] text-[11px] font-mono-num text-amber-300 flex items-center justify-between">
              <span>{recentAnomalies[0].title}</span>
              <button
                type="button"
                onClick={() => onSwitchView('traffic')}
                className="text-cyan-400 hover:underline cursor-pointer"
              >
                Anomalies
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
