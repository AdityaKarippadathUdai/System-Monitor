import React from 'react';
import { ListeningPortRecord, PortClassification, PortSecuritySnapshot } from '../../../types/security';

interface Props {
  snapshot: PortSecuritySnapshot;
  onClassify: (portKey: string, classification: PortClassification) => void;
}

export const PortSecurityMonitor: React.FC<Props> = ({ snapshot, onClassify }) => {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono-num">
        {[
          { label: 'Active Listeners', val: snapshot.totalActive },
          { label: 'Expected', val: snapshot.expectedCount },
          { label: 'Custom', val: snapshot.customCount },
          { label: 'Requires Review', val: snapshot.reviewRequiredCount },
          { label: 'Ignored', val: snapshot.ignoredCount },
        ].map((item) => (
          <div key={item.label} className="bg-[#0B1118] border border-[#1A2633] rounded-lg px-3 py-2.5">
            <div className="text-[10px] uppercase text-slate-400">{item.label}</div>
            <div className="text-lg font-bold text-slate-100 mt-0.5">{item.val}</div>
          </div>
        ))}
      </div>

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1A2633] flex items-center justify-between">
          <h3 className="text-xs font-bold font-mono-num uppercase text-slate-200">
            Listening Ports &amp; Exposure Scope
          </h3>
          <span className="text-[11px] font-mono-num text-slate-400">
            {snapshot.listeningPorts.length} tracked sockets
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono-num">
            <thead className="bg-[#080B10] border-b border-[#1A2633] text-slate-400 text-[11px] uppercase">
              <tr>
                <th className="px-3 py-2">Protocol / Port</th>
                <th className="px-3 py-2">Bind Address</th>
                <th className="px-3 py-2">Process</th>
                <th className="px-3 py-2">Exposure</th>
                <th className="px-3 py-2">Service Hint</th>
                <th className="px-3 py-2">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A2633]">
              {snapshot.listeningPorts.map((p: ListeningPortRecord) => (
                <tr key={p.id} className={!p.activeNow ? 'opacity-60' : ''}>
                  <td className="px-3 py-2 text-cyan-300">
                    {p.protocol} :{p.port}
                  </td>
                  <td className="px-3 py-2 text-slate-300">{p.bindAddress}</td>
                  <td className="px-3 py-2 text-slate-100">
                    {p.processName}
                    {p.pid ? ` (${p.pid})` : ''}
                  </td>
                  <td className="px-3 py-2 text-slate-400 text-[11px]">{p.exposureScope}</td>
                  <td className="px-3 py-2 text-slate-300 text-[11px]">{p.serviceHint || '—'}</td>
                  <td className="px-3 py-2">
                    <select
                      value={p.classification}
                      onChange={(e) => onClassify(p.id, e.target.value as PortClassification)}
                      className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200"
                    >
                      <option value="expected">Expected</option>
                      <option value="custom">Custom</option>
                      <option value="requires_review">Requires Review</option>
                      <option value="ignored">Ignored</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
