import React, { useState } from 'react';
import { X } from 'lucide-react';
import { NewAllowlistRuleInput, SecurityAlertDetails } from '../../../types/security';

interface Props {
  details: SecurityAlertDetails;
  onClose: () => void;
  onUpdateStatus: (id: string, status: string, reason?: string) => void;
  onAddNote: (id: string, note: string) => void;
  onAllowlist: (input: NewAllowlistRuleInput) => void;
}

export const SecurityAlertDetailsPanel: React.FC<Props> = ({
  details,
  onClose,
  onUpdateStatus,
  onAddNote,
  onAllowlist,
}) => {
  const [noteInput, setNoteInput] = useState('');
  const { alert, relatedEvents } = details;
  const ev = alert.primaryEvidence;

  const canAllowProcess = Boolean(ev.applicationKey || ev.processName);
  const canAllowEndpoint = Boolean(ev.remoteAddress || ev.domain);

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px]">
            <span className="uppercase px-1.5 py-0.5 rounded bg-[#080B10] border border-[#1A2633] text-cyan-300">
              {alert.severity}
            </span>
            <span className="text-slate-400">{alert.ruleName}</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300 uppercase">{alert.status}</span>
          </div>
          <h3 className="text-sm font-bold text-slate-100">{alert.title}</h3>
          <p className="text-xs text-slate-300">{alert.description}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded bg-[#080B10] border border-[#1A2633] text-slate-400 hover:text-slate-200 cursor-pointer"
          aria-label="Close alert details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {alert.caveat && (
        <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] text-amber-200/90">
          <strong>Context &amp; Caveat:</strong> {alert.caveat}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-num">
        <div>
          <span className="text-slate-500 block">First Observed</span>
          <span className="text-slate-200">{new Date(alert.firstObservedMs).toLocaleTimeString()}</span>
        </div>
        <div>
          <span className="text-slate-500 block">Last Observed</span>
          <span className="text-slate-200">{new Date(alert.lastObservedMs).toLocaleTimeString()}</span>
        </div>
        <div>
          <span className="text-slate-500 block">Occurrences</span>
          <span className="text-slate-200">{alert.occurrenceCount}</span>
        </div>
        <div>
          <span className="text-slate-500 block">Process / Endpoint</span>
          <span className="text-slate-200">
            {ev.processName || ev.domain || ev.remoteAddress || alert.sourceModule}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
        {(['acknowledged', 'investigating', 'resolved', 'ignored'] as const).map((st) => (
          <button
            key={st}
            type="button"
            disabled={alert.status === st}
            onClick={() => onUpdateStatus(alert.id, st)}
            className="px-2.5 py-1 rounded bg-[#080B10] border border-[#1A2633] hover:border-cyan-500/40 text-slate-200 disabled:opacity-40 cursor-pointer capitalize"
          >
            Mark {st}
          </button>
        ))}

        {canAllowProcess && (
          <button
            type="button"
            onClick={() =>
              onAllowlist({
                ruleType: 'process_identity',
                value: ev.applicationKey || ev.processName || '',
                label: `Allow ${ev.processName}`,
                reason: `Allowlisted from alert ${alert.id}`,
              })
            }
            className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 cursor-pointer"
          >
            Allowlist Process
          </button>
        )}

        {canAllowEndpoint && (
          <button
            type="button"
            onClick={() =>
              onAllowlist({
                ruleType: 'endpoint',
                value: ev.remoteAddress || ev.domain || '',
                label: `Allow ${ev.remoteAddress || ev.domain}`,
                reason: `Allowlisted from alert ${alert.id}`,
              })
            }
            className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 cursor-pointer"
          >
            Allowlist Endpoint
          </button>
        )}
      </div>

      <div className="space-y-2 border-t border-[#1A2633] pt-3">
        <div className="text-xs font-bold text-slate-200 font-mono-num">
          Investigation Notes ({alert.notes.length})
        </div>
        {alert.notes.map((n) => (
          <div key={n.id} className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-1.5 text-xs">
            <span className="text-[10px] font-mono-num text-slate-500 mr-2">
              {new Date(n.timestampMs).toLocaleTimeString()}
            </span>
            <span className="text-slate-200">{n.text}</span>
          </div>
        ))}
        <div className="flex gap-2">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Record verification or triage note..."
            className="flex-1 bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (!noteInput.trim()) return;
              onAddNote(alert.id, noteInput);
              setNoteInput('');
            }}
            className="px-3 py-1.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-xs font-mono-num cursor-pointer"
          >
            Add Note
          </button>
        </div>
      </div>

      {relatedEvents.length > 0 && (
        <div className="border-t border-[#1A2633] pt-3 space-y-1.5">
          <div className="text-[11px] font-bold text-slate-300 font-mono-num uppercase">
            Correlated Timeline Events ({relatedEvents.length})
          </div>
          {relatedEvents.slice(0, 5).map((e) => (
            <div key={e.id} className="text-[11px] font-mono-num text-slate-400">
              [{new Date(e.timestampMs).toLocaleTimeString()}] {e.title}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
