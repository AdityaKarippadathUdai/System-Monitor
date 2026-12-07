import React, { useState } from 'react';
import { Download, History, Trash2 } from 'lucide-react';
import { DnsExportResult, DnsHistoryResponse } from '../../../types/dns';

interface DnsHistoryProps {
  history: DnsHistoryResponse | null;
  period: string;
  lastExportResult: DnsExportResult | null;
  onChangePeriod: (period: string) => void;
  onClearHistory: () => void;
  onExport: (format: 'csv' | 'json') => void;
}

const PERIODS = ['1h', '24h', '7d', '30d'];

export const DnsHistory: React.FC<DnsHistoryProps> = ({
  history,
  period,
  lastExportResult,
  onChangePeriod,
  onClearHistory,
  onExport,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-cyan-400" />
            <span>DNS History &amp; Safe Export</span>
          </h3>
          <p className="text-[11px] font-mono-num text-slate-400 mt-0.5">
            {history?.totalMatching ?? 0} matching in {period} ({history?.totalStored ?? 0} stored on disk · retention {history?.retentionDays ?? 7}d)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onChangePeriod(p)}
                className={`px-2 py-1 text-[11px] rounded cursor-pointer ${
                  period === p
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onExport('csv')}
            className="px-2.5 py-1.5 rounded bg-[#080B10] hover:bg-[#101720] border border-[#1A2633] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => onExport('json')}
            className="px-2.5 py-1.5 rounded bg-[#080B10] hover:bg-[#101720] border border-[#1A2633] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-teal-400" />
            <span>Export JSON</span>
          </button>

          {confirmClear ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1.5 rounded bg-[#080B10] border border-[#1A2633] text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="px-2.5 py-1.5 rounded bg-[#080B10] hover:bg-[#101720] border border-[#1A2633] text-red-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>
      </div>

      {lastExportResult && (
        <div
          className={`rounded border p-2.5 text-[11px] font-mono-num ${
            lastExportResult.success
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border-red-500/30 text-red-200'
          }`}
        >
          {lastExportResult.success
            ? `Exported ${lastExportResult.recordsExported} record(s) as ${lastExportResult.format.toUpperCase()} (${lastExportResult.bytesWritten.toLocaleString()} bytes) -> ${lastExportResult.path}`
            : `Export failed: ${lastExportResult.error || 'Unknown error'}`}
        </div>
      )}

      <div className="overflow-x-auto max-h-64 border border-[#1A2633] rounded">
        <table className="w-full text-xs font-mono-num">
          <thead className="bg-[#080B10] text-[11px] text-slate-400 uppercase tracking-wider sticky top-0">
            <tr>
              <th className="text-left px-3 py-2 font-normal">Timestamp</th>
              <th className="text-left px-3 py-2 font-normal">Domain</th>
              <th className="text-left px-3 py-2 font-normal">Type</th>
              <th className="text-left px-3 py-2 font-normal">Server</th>
              <th className="text-left px-3 py-2 font-normal">Result</th>
              <th className="text-right px-3 py-2 font-normal">RTT</th>
            </tr>
          </thead>
          <tbody>
            {(history?.transactions ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                  {history?.persistHistory
                    ? 'No stored DNS transactions in this historical period.'
                    : 'Local history persistence is currently disabled (opt-in privacy default).'}
                </td>
              </tr>
            ) : (
              (history?.transactions ?? []).map((tx) => (
                <tr key={`hist-${tx.id}-${tx.timestampMs}`} className="border-t border-[#141E28]">
                  <td className="px-3 py-1.5 text-slate-400 whitespace-nowrap">
                    {new Date(tx.timestampMs).toLocaleString()}
                  </td>
                  <td className="px-3 py-1.5 text-cyan-300 break-all">{tx.domain}</td>
                  <td className="px-3 py-1.5 text-slate-200">{tx.queryType}</td>
                  <td className="px-3 py-1.5 text-slate-300">{tx.dnsServer}</td>
                  <td className="px-3 py-1.5 text-slate-300">
                    {tx.responseCode || tx.status.toUpperCase()}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-300">
                    {tx.responseTimeMs != null ? `${tx.responseTimeMs.toFixed(1)} ms` : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
