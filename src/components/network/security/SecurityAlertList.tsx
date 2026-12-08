import React from 'react';
import { SecurityAlert } from '../../../types/security';

interface Props {
  alerts: SecurityAlert[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onQuickStatus: (id: string, status: string) => void;
}

export const SecurityAlertList: React.FC<Props> = ({
  alerts,
  selectedId,
  onSelect,
  onQuickStatus,
}) => {
  if (alerts.length === 0) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-8 text-center text-xs font-mono-num text-slate-400">
        No security alerts match the current filters.
      </div>
    );
  }

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-mono-num">
          <thead className="bg-[#080B10] border-b border-[#1A2633] text-slate-400 text-[11px] uppercase">
            <tr>
              <th className="px-3 py-2.5">Severity</th>
              <th className="px-3 py-2.5">Alert</th>
              <th className="px-3 py-2.5">Source / Evidence</th>
              <th className="px-3 py-2.5 text-right">Count</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A2633]">
            {alerts.map((a) => {
              const selected = a.id === selectedId;
              return (
                <tr
                  key={a.id}
                  onClick={() => onSelect(a.id)}
                  className={`cursor-pointer transition-colors ${
                    selected ? 'bg-[#14202E]' : 'hover:bg-[#101822]'
                  }`}
                >
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] uppercase ${
                        a.severity === 'critical' || a.severity === 'high'
                          ? 'bg-red-500/15 border-red-500/40 text-red-300'
                          : a.severity === 'medium'
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                          : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                      }`}
                    >
                      {a.severity}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 max-w-[360px]">
                    <div className="text-slate-100 font-semibold truncate">{a.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {a.category} · {a.detectionKind === 'statistical_baseline' ? 'Baseline Heuristic' : 'Rule'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-300 text-[11px] max-w-[240px] truncate">
                    {a.primaryEvidence.processName ||
                      a.primaryEvidence.domain ||
                      a.primaryEvidence.remoteAddress ||
                      a.sourceModule}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">{a.occurrenceCount}×</td>
                  <td className="px-3 py-2.5 text-slate-300 uppercase text-[10px]">{a.status}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {a.status === 'new' && (
                      <button
                        type="button"
                        onClick={() => onQuickStatus(a.id, 'acknowledged')}
                        className="px-2 py-0.5 rounded bg-[#080B10] border border-[#1A2633] hover:border-cyan-500/40 text-cyan-300 text-[10px] mr-1 cursor-pointer"
                      >
                        Ack
                      </button>
                    )}
                    {a.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => onQuickStatus(a.id, 'resolved')}
                        className="px-2 py-0.5 rounded bg-[#080B10] border border-[#1A2633] hover:border-emerald-500/40 text-emerald-300 text-[10px] cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
