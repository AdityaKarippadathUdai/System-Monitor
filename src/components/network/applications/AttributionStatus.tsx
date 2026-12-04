import React from 'react';
import { ShieldCheck, ShieldAlert, Lock, Info } from 'lucide-react';
import { NetworkAttributionStatus } from '../../../types/system';

interface AttributionStatusProps {
  status: NetworkAttributionStatus | null;
}

export const AttributionStatus: React.FC<AttributionStatusProps> = ({ status }) => {
  if (!status) return null;

  const isFull = status.state === 'fully_supported';
  const isPerm = status.state === 'permission_required';
  const isUnavailable =
    status.state === 'unsupported' || status.state === 'monitoring_unavailable';

  const borderClass = isFull
    ? 'border-emerald-500/25'
    : isPerm || isUnavailable
    ? 'border-amber-500/35'
    : 'border-[#1A2633]';

  const titleColor = isFull
    ? 'text-emerald-400'
    : isPerm || isUnavailable
    ? 'text-amber-300'
    : 'text-cyan-300';

  const Icon = isFull ? ShieldCheck : isPerm ? Lock : isUnavailable ? ShieldAlert : Info;

  return (
    <div className={`bg-[#0B1118] border ${borderClass} rounded-lg px-4 py-3 text-xs space-y-1.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${titleColor}`} />
          <span className={`font-semibold font-mono-num ${titleColor}`}>{status.label}</span>
          <span className="text-[11px] font-mono-num text-slate-400">
            · {status.platformMethod} · {status.kernelSupport}
          </span>
        </div>

        <div className="text-[11px] font-mono-num text-slate-400">
          {status.perProcessBytesSupported ? 'Kernel Byte Counters Active' : 'Socket Ownership Mode'}
          {status.isElevated ? ' · Elevated' : ''}
          {status.unreadableProcessCount > 0
            ? ` · ${status.unreadableProcessCount} restricted PIDs`
            : ''}
        </div>
      </div>

      {status.limitationReason && (
        <p className="text-[11px] text-slate-300 leading-relaxed">{status.limitationReason}</p>
      )}

      {status.remediationHint && !isFull && (
        <p className="text-[11px] text-cyan-300/90 font-mono-num">
          Remediation: {status.remediationHint}
        </p>
      )}

      <p className="text-[10px] text-slate-500 font-mono-num">
        Note: Sum of per-application socket byte counters may differ from total OS interface bytes due to kernel protocol headers, retransmissions, UDP/ICMP traffic, or short-lived sockets.
      </p>
    </div>
  );
};
