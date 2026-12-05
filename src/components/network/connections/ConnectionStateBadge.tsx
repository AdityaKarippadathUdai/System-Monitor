import React from 'react';
import {
  Activity,
  Radio,
  Clock,
  ArrowUpRight,
  XCircle,
  ShieldAlert,
  Info,
  Sparkles,
  CheckCircle2,
  CircleDot,
} from 'lucide-react';
import { ConnectionSecurityIndicator } from '../../../types/network';

interface ConnectionStateBadgeProps {
  state: string;
  protocol?: string;
}

export const ConnectionStateBadge: React.FC<ConnectionStateBadgeProps> = ({ state, protocol }) => {
  const s = (state || 'UNKNOWN').toUpperCase();
  const isUdp = (protocol || '').toUpperCase().startsWith('UDP');

  let colorClass = 'text-slate-300 bg-slate-500/10 border-slate-500/25';
  let Icon = CircleDot;
  let label = s;

  if (s === 'STATELESS' || (isUdp && s !== 'UDP_CONNECTED' && s !== 'CLOSED' && s !== 'TERMINATED')) {
    colorClass = 'text-amber-300 bg-amber-500/10 border-amber-500/25';
    Icon = Activity;
    label = 'STATELESS';
  } else if (s === 'UDP_CONNECTED') {
    colorClass = 'text-cyan-300 bg-cyan-500/10 border-cyan-500/25';
    Icon = Activity;
    label = 'UDP_CONNECTED';
  } else if (s === 'ESTABLISHED') {
    colorClass = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25';
    Icon = CheckCircle2;
  } else if (s === 'LISTEN') {
    colorClass = 'text-sky-400 bg-sky-500/10 border-sky-500/25';
    Icon = Radio;
  } else if (s === 'SYN_SENT' || s === 'SYN_RECEIVED' || s === 'SYN_RECV' || s === 'SYN_RCVD') {
    colorClass = 'text-cyan-300 bg-cyan-500/10 border-cyan-500/25';
    Icon = ArrowUpRight;
  } else if (
    s === 'TIME_WAIT' ||
    s === 'CLOSE_WAIT' ||
    s === 'FIN_WAIT_1' ||
    s === 'FIN_WAIT1' ||
    s === 'FIN_WAIT_2' ||
    s === 'FIN_WAIT2' ||
    s === 'CLOSING' ||
    s === 'LAST_ACK'
  ) {
    colorClass = 'text-amber-300 bg-amber-500/10 border-amber-500/25';
    Icon = Clock;
  } else if (s === 'CLOSED' || s === 'TERMINATED') {
    colorClass = 'text-rose-300 bg-rose-500/10 border-rose-500/25';
    Icon = XCircle;
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono-num font-semibold whitespace-nowrap ${colorClass}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
};

interface ConnectionLifecycleTagProps {
  status?: string;
}

export const ConnectionLifecycleTag: React.FC<ConnectionLifecycleTagProps> = ({ status }) => {
  const st = (status || 'current').toLowerCase();
  if (st === 'new') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 text-[10px] font-mono-num font-semibold whitespace-nowrap">
        <Sparkles className="w-2.5 h-2.5 shrink-0" />
        <span>New</span>
      </span>
    );
  }
  if (st === 'recently_closed') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 text-[10px] font-mono-num font-semibold whitespace-nowrap">
        <XCircle className="w-2.5 h-2.5 shrink-0" />
        <span>Closed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#1A2633] bg-[#080B10] text-slate-400 text-[10px] font-mono-num whitespace-nowrap">
      <span>Active</span>
    </span>
  );
};

interface SecurityIndicatorBadgesProps {
  indicators?: ConnectionSecurityIndicator[];
}

export const SecurityIndicatorBadges: React.FC<SecurityIndicatorBadgesProps> = ({ indicators }) => {
  if (!indicators || indicators.length === 0) return null;
  const hasNotice = indicators.some((i) => i.severity === 'notice');
  const titleText = indicators.map((i) => `${i.title}: ${i.description}`).join(' | ');

  return (
    <span
      title={titleText}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono-num whitespace-nowrap ${
        hasNotice
          ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
          : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
      }`}
    >
      {hasNotice ? (
        <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
      ) : (
        <Info className="w-2.5 h-2.5 shrink-0" />
      )}
      <span>{indicators.length}</span>
    </span>
  );
};
