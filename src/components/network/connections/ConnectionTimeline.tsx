import React from 'react';
import {
  CheckCircle2,
  ArrowLeftRight,
  XCircle,
  Radio,
  Activity,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import { ConnectionEvent } from '../../../types/network';
import { formatUptime } from '../../../utils/formatters';

interface ConnectionTimelineProps {
  events: ConnectionEvent[];
  emptyMessage?: string;
  onInspectConnection?: (connectionId: string) => void;
}

const EVENT_META: Record<
  string,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  tcp_established: {
    label: 'TCP Established',
    colorClass: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
    Icon: CheckCircle2,
  },
  tcp_state_changed: {
    label: 'TCP State Changed',
    colorClass: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/25',
    Icon: ArrowLeftRight,
  },
  connection_closed: {
    label: 'Connection Closed',
    colorClass: 'text-rose-300 bg-rose-500/10 border-rose-500/25',
    Icon: XCircle,
  },
  listening_socket_opened: {
    label: 'Listening Opened',
    colorClass: 'text-sky-400 bg-sky-500/10 border-sky-500/25',
    Icon: Radio,
  },
  udp_endpoint_appeared: {
    label: 'UDP Endpoint Opened',
    colorClass: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
    Icon: Activity,
  },
  udp_endpoint_disappeared: {
    label: 'UDP Endpoint Closed',
    colorClass: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
    Icon: XCircle,
  },
  process_changed: {
    label: 'Process Reassigned',
    colorClass: 'text-violet-300 bg-violet-500/10 border-violet-500/25',
    Icon: UserCheck,
  },
  process_terminated: {
    label: 'Process Terminated',
    colorClass: 'text-rose-400 bg-rose-500/15 border-rose-500/35',
    Icon: AlertTriangle,
  },
};

export const ConnectionTimeline: React.FC<ConnectionTimelineProps> = ({
  events,
  emptyMessage = 'No connection transition events recorded in this time window.',
  onInspectConnection,
}) => {
  if (events.length === 0) {
    return (
      <div className="py-8 text-center text-xs font-mono-num text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs font-mono-num">
        <thead>
          <tr className="bg-[#080B10] border-b border-[#1A2633] text-[10px] uppercase tracking-wider text-slate-400">
            <th className="py-2.5 px-3.5">Time</th>
            <th className="py-2.5 px-3">Event</th>
            <th className="py-2.5 px-3">Application</th>
            <th className="py-2.5 px-3">Proto</th>
            <th className="py-2.5 px-3">Endpoints</th>
            <th className="py-2.5 px-3">State Transition</th>
            <th className="py-2.5 px-3.5 text-right">Duration</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#141E28]">
          {events.map((ev) => {
            const meta = EVENT_META[ev.eventType] || {
              label: ev.eventType,
              colorClass: 'text-slate-300 bg-slate-500/10 border-slate-500/25',
              Icon: ArrowLeftRight,
            };
            const Icon = meta.Icon;
            const ts = new Date(ev.timestampMs).toLocaleTimeString([], {
              hour12: false,
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            const remoteStr = `${ev.remoteAddress}${ev.remotePort !== null ? `:${ev.remotePort}` : ''}`;

            return (
              <tr
                key={ev.id}
                onClick={() => onInspectConnection?.(ev.connectionId)}
                className={onInspectConnection ? 'hover:bg-[#101720] cursor-pointer' : 'hover:bg-[#101720]'}
              >
                <td className="py-2 px-3.5 text-slate-400 whitespace-nowrap">{ts}</td>
                <td className="py-2 px-3 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${meta.colorClass}`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span>{meta.label}</span>
                  </span>
                </td>
                <td className="py-2 px-3 text-slate-200 whitespace-nowrap">
                  <span>{ev.processName}</span>
                  {ev.pid !== null && (
                    <span className="text-slate-500 ml-1.5">({ev.pid})</span>
                  )}
                </td>
                <td className="py-2 px-3 text-cyan-300 whitespace-nowrap">
                  {ev.protocol}
                  <span className="text-slate-500 ml-1 text-[10px]">
                    {ev.addressFamily}
                  </span>
                </td>
                <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                  {ev.localAddress}:{ev.localPort}
                  <span className="text-slate-500 mx-1.5">&rarr;</span>
                  {remoteStr}
                </td>
                <td className="py-2 px-3 whitespace-nowrap">
                  {ev.previousState ? (
                    <span>
                      <span className="text-slate-500">{ev.previousState}</span>
                      <span className="text-slate-600 mx-1">&rarr;</span>
                      <span className="text-slate-200 font-semibold">{ev.state}</span>
                    </span>
                  ) : (
                    <span className="text-slate-200 font-semibold">{ev.state}</span>
                  )}
                </td>
                <td className="py-2 px-3.5 text-right text-slate-400 whitespace-nowrap">
                  {ev.durationSeconds > 0 ? formatUptime(ev.durationSeconds) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
