import React from 'react';
import { Info, ShieldAlert, X } from 'lucide-react';
import { DnsMessageSummary, DnsResourceRecord, DnsTransactionDetails } from '../../../types/dns';

interface DnsQueryDetailsProps {
  details: DnsTransactionDetails | null;
  onClose: () => void;
}

const RecordSection: React.FC<{ title: string; records: DnsResourceRecord[] }> = ({
  title,
  records,
}) => {
  if (records.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-mono-num font-semibold text-slate-300 uppercase tracking-wider">
        {title} ({records.length})
      </div>
      <div className="border border-[#1A2633] rounded overflow-hidden">
        <table className="w-full text-[11px] font-mono-num">
          <thead className="bg-[#080B10] text-slate-400">
            <tr>
              <th className="text-left px-2.5 py-1.5 font-normal">Name</th>
              <th className="text-left px-2.5 py-1.5 font-normal">Type</th>
              <th className="text-left px-2.5 py-1.5 font-normal">TTL</th>
              <th className="text-left px-2.5 py-1.5 font-normal">RDATA</th>
            </tr>
          </thead>
          <tbody>
            {records.map((rr, idx) => (
              <tr key={`${rr.name}-${rr.rtype}-${idx}`} className="border-t border-[#141E28]">
                <td className="px-2.5 py-1.5 text-slate-200 break-all">{rr.name}</td>
                <td className="px-2.5 py-1.5 text-cyan-300 whitespace-nowrap">{rr.rtype}</td>
                <td className="px-2.5 py-1.5 text-slate-400 whitespace-nowrap">{rr.ttl}s</td>
                <td className="px-2.5 py-1.5 text-slate-200 break-all">
                  <div>{rr.summary}</div>
                  {rr.rawHex && (
                    <div className="text-[10px] text-slate-500 mt-0.5">hex: {rr.rawHex}</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const MessageFlagsGrid: React.FC<{ label: string; msg: DnsMessageSummary }> = ({ label, msg }) => (
  <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-2">
    <div className="flex items-center justify-between text-xs font-mono-num">
      <span className="text-slate-200 font-semibold">{label}</span>
      <span className="text-slate-400">
        TX 0x{msg.transactionId.toString(16).padStart(4, '0')} · {msg.packetSizeBytes} B
      </span>
    </div>
    <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-num">
      <span className="px-1.5 py-0.5 rounded bg-[#101720] border border-[#1A2633] text-slate-300">
        QR={msg.isResponse ? '1 (Resp)' : '0 (Query)'}
      </span>
      <span className="px-1.5 py-0.5 rounded bg-[#101720] border border-[#1A2633] text-slate-300">
        OPCODE={msg.opcode}
      </span>
      <span className="px-1.5 py-0.5 rounded bg-[#101720] border border-[#1A2633] text-cyan-300">
        RCODE={msg.rcode} ({msg.rcodeValue})
      </span>
      <span className="px-1.5 py-0.5 rounded bg-[#101720] border border-[#1A2633] text-slate-300">
        RD={msg.recursionDesired ? '1' : '0'}
      </span>
      <span className="px-1.5 py-0.5 rounded bg-[#101720] border border-[#1A2633] text-slate-300">
        RA={msg.recursionAvailable ? '1' : '0'}
      </span>
      <span className="px-1.5 py-0.5 rounded bg-[#101720] border border-[#1A2633] text-slate-300">
        AA={msg.authoritativeAnswer ? '1' : '0'}
      </span>
      <span
        className={`px-1.5 py-0.5 rounded border ${
          msg.truncated
            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            : 'bg-[#101720] border-[#1A2633] text-slate-300'
        }`}
      >
        TC={msg.truncated ? '1 (Truncated)' : '0'}
      </span>
    </div>
    <div className="text-[11px] font-mono-num text-slate-400">
      QD={msg.qdCount} · AN={msg.anCount} · NS={msg.nsCount} · AR={msg.arCount}
    </div>
  </div>
);

export const DnsQueryDetails: React.FC<DnsQueryDetailsProps> = ({ details, onClose }) => {
  if (!details) return null;
  const { transaction: tx, queryMessage, responseMessage, correlationNote, visibilityNote } = details;

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      <div className="flex items-start justify-between gap-3 border-b border-[#141E28] pb-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono-num text-slate-400 uppercase tracking-wider">
              DNS Transaction #{tx.id}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#162230] text-cyan-300 text-[11px] font-mono-num">
              {tx.queryType}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#080B10] border border-[#1A2633] text-slate-300 text-[11px] font-mono-num">
              {tx.transport}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#080B10] border border-[#1A2633] text-slate-400 text-[11px] font-mono-num">
              {tx.observationSource}
            </span>
          </div>
          <h3 className="text-sm font-bold text-slate-100 font-mono-num break-all">
            {tx.domain}
          </h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close transaction inspection"
          className="p-1.5 rounded bg-[#080B10] hover:bg-[#101720] border border-[#1A2633] text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Summary Metadata Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono-num">
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Client Endpoint</div>
          <div className="text-slate-200 mt-0.5 break-all">
            {tx.clientIp || 'Unknown'}
            {tx.clientPort ? `:${tx.clientPort}` : ''}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">DNS Server</div>
          <div className="text-slate-200 mt-0.5 break-all">
            {tx.dnsServer}
            {tx.serverPort ? `:${tx.serverPort}` : ''}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Response / RTT</div>
          <div className="text-slate-200 mt-0.5">
            {tx.responseCode || tx.status.toUpperCase()} ·{' '}
            {tx.responseTimeMs !== null ? `${tx.responseTimeMs.toFixed(2)} ms` : 'Unavailable'}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Payload / TTL</div>
          <div className="text-slate-200 mt-0.5">
            {tx.querySizeBytes} B / {tx.responseSizeBytes ?? '—'} B ·{' '}
            {tx.minTtl !== null ? `Min TTL ${tx.minTtl}s` : 'TTL —'}
          </div>
        </div>
      </div>

      {/* Header Flags */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {queryMessage && <MessageFlagsGrid label="Query Packet" msg={queryMessage} />}
        {responseMessage && <MessageFlagsGrid label="Response Packet" msg={responseMessage} />}
      </div>

      {/* Decoded Resource Records */}
      {responseMessage && (
        <div className="space-y-3">
          <RecordSection title="Answers" records={responseMessage.answers} />
          <RecordSection title="Authority" records={responseMessage.authority} />
          <RecordSection title="Additional / EDNS0" records={responseMessage.additional} />
        </div>
      )}

      {/* Correlation & Visibility Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[11px] font-mono-num">
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5 flex items-start gap-2 text-slate-300">
          <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
          <span>{correlationNote}</span>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5 flex items-start gap-2 text-slate-400">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <span>{visibilityNote}</span>
        </div>
      </div>
    </div>
  );
};
