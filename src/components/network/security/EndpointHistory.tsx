import React from 'react';
import { EndpointDetails, MonitoredEndpoint } from '../../../types/security';

interface Props {
  endpoints: MonitoredEndpoint[];
  selectedDetails: EndpointDetails | null;
  onSelectEndpoint: (ip: string | null) => void;
  onAllowlistEndpoint: (ip: string) => void;
}

export const EndpointHistory: React.FC<Props> = ({
  endpoints,
  selectedDetails,
  onSelectEndpoint,
  onAllowlistEndpoint,
}) => {
  return (
    <div className="space-y-4">
      {selectedDetails && (
        <div className="bg-[#0B1118] border border-cyan-500/35 rounded-lg p-4 space-y-2 text-xs font-mono-num">
          <div className="flex items-center justify-between">
            <span className="font-bold text-cyan-300">
              Endpoint: {selectedDetails.endpoint.ipAddress} ({selectedDetails.endpoint.ipRange})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onAllowlistEndpoint(selectedDetails.endpoint.ipAddress)}
                className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 cursor-pointer"
              >
                Allowlist IP
              </button>
              <button
                type="button"
                onClick={() => onSelectEndpoint(null)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">{selectedDetails.visibilityNote}</p>
          <div className="text-[11px] text-slate-300">
            Observed Domains:{' '}
            {selectedDetails.endpoint.observedDnsNames.length > 0
              ? selectedDetails.endpoint.observedDnsNames.join(', ')
              : 'None captured locally'}
          </div>
          <div className="text-[11px] text-slate-300">
            Processes: {selectedDetails.endpoint.processNames.join(', ') || 'Unknown'}
          </div>
        </div>
      )}

      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1A2633] flex items-center justify-between text-xs font-mono-num">
          <span className="font-bold uppercase text-slate-200">
            Remote Endpoint History ({endpoints.length})
          </span>
        </div>
        {endpoints.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono-num text-slate-400">
            No remote endpoints recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-num">
              <thead className="bg-[#080B10] border-b border-[#1A2633] text-slate-400 text-[11px] uppercase">
                <tr>
                  <th className="px-3 py-2">Remote IP</th>
                  <th className="px-3 py-2">Scope</th>
                  <th className="px-3 py-2">DNS / Label</th>
                  <th className="px-3 py-2">Processes</th>
                  <th className="px-3 py-2 text-right">Conns</th>
                  <th className="px-3 py-2">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2633]">
                {endpoints.slice(0, 120).map((ep) => (
                  <tr
                    key={ep.id}
                    onClick={() => onSelectEndpoint(ep.ipAddress)}
                    className="hover:bg-[#101822] cursor-pointer"
                  >
                    <td className="px-3 py-2 text-cyan-300">{ep.ipAddress}</td>
                    <td className="px-3 py-2 text-slate-300">{ep.ipRange}</td>
                    <td className="px-3 py-2 text-slate-200 truncate max-w-[220px]">
                      {ep.reverseDnsLabel}
                    </td>
                    <td className="px-3 py-2 text-slate-300 truncate max-w-[200px]">
                      {ep.processNames.join(', ')}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-200">{ep.connectionCount}</td>
                    <td className="px-3 py-2 text-slate-400">
                      {ep.activeNow ? 'Active' : 'Historical'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
