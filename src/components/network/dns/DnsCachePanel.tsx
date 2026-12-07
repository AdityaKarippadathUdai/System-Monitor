import React from 'react';
import { Database, Info } from 'lucide-react';
import { DnsCacheInfo } from '../../../types/dns';

interface DnsCachePanelProps {
  cacheInfo: DnsCacheInfo | null;
}

export const DnsCachePanel: React.FC<DnsCachePanelProps> = ({ cacheInfo }) => {
  if (!cacheInfo) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 text-xs font-mono-num text-slate-400">
        Inspecting OS DNS cache visibility...
      </div>
    );
  }

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
          <Database className="w-3.5 h-3.5 text-cyan-400" />
          <span>OS DNS Cache Inspection</span>
        </h3>
        <span className="text-[11px] font-mono-num text-slate-400">
          Source: {cacheInfo.source}
        </span>
      </div>

      <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5 text-[11px] font-mono-num text-slate-300 flex items-start gap-2">
        <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
        <span>{cacheInfo.limitationNote}</span>
      </div>

      {cacheInfo.supported && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono-num">
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-400 uppercase">Current Cache Size</div>
            <div className="text-base font-bold text-slate-100 mt-0.5">
              {cacheInfo.currentCacheSize !== null
                ? cacheInfo.currentCacheSize.toLocaleString()
                : 'Not exposed'}
            </div>
          </div>
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-400 uppercase">Cache Hits</div>
            <div className="text-base font-bold text-emerald-400 mt-0.5">
              {cacheInfo.cacheHits !== null
                ? cacheInfo.cacheHits.toLocaleString()
                : 'Not exposed'}
            </div>
          </div>
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-3">
            <div className="text-[10px] text-slate-400 uppercase">Cache Misses</div>
            <div className="text-base font-bold text-amber-300 mt-0.5">
              {cacheInfo.cacheMisses !== null
                ? cacheInfo.cacheMisses.toLocaleString()
                : 'Not exposed'}
            </div>
          </div>
        </div>
      )}

      {cacheInfo.entriesAvailable && cacheInfo.entries.length > 0 && (
        <div className="overflow-x-auto max-h-64 border border-[#1A2633] rounded">
          <table className="w-full text-xs font-mono-num">
            <thead className="bg-[#080B10] text-[11px] text-slate-400 uppercase tracking-wider sticky top-0">
              <tr>
                <th className="text-left px-3 py-2 font-normal">Cached Domain</th>
                <th className="text-left px-3 py-2 font-normal">Type</th>
                <th className="text-left px-3 py-2 font-normal">Flags / Preview</th>
              </tr>
            </thead>
            <tbody>
              {cacheInfo.entries.map((entry, idx) => (
                <tr key={`${entry.name}-${idx}`} className="border-t border-[#141E28]">
                  <td className="px-3 py-1.5 text-cyan-300 break-all">{entry.name}</td>
                  <td className="px-3 py-1.5 text-slate-300 whitespace-nowrap">
                    {entry.recordType || '—'}
                  </td>
                  <td className="px-3 py-1.5 text-slate-400">
                    {entry.dataPreview || (entry.flags !== null ? `Flags 0x${entry.flags.toString(16)}` : '—')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
