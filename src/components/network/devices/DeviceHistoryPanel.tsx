import React, { useMemo, useState } from 'react';
import { History } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DeviceEventType,
  DeviceHistory,
  DeviceTimePeriod,
} from '../../../types/devices';
import { EVENT_TYPE_LABELS, formatTimestamp } from './deviceFormatters';

interface DeviceHistoryPanelProps {
  history: DeviceHistory | null;
  period: DeviceTimePeriod;
  onPeriodChange: (period: DeviceTimePeriod) => void;
}

const PERIOD_OPTIONS: { label: string; value: DeviceTimePeriod }[] = [
  { label: '1h', value: '1h' },
  { label: '24h', value: '24h' },
  { label: '7d', value: '7d' },
  { label: '30d', value: '30d' },
  { label: 'All', value: 'all' },
];

export const DeviceHistoryPanel: React.FC<DeviceHistoryPanelProps> = ({
  history,
  period,
  onPeriodChange,
}) => {
  const [eventFilter, setEventFilter] = useState<'all' | DeviceEventType>('all');

  const filteredEvents = useMemo(() => {
    if (!history) return [];
    if (eventFilter === 'all') return history.events;
    return history.events.filter((e) => e.eventType === eventFilter);
  }, [history, eventFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2633] pb-2.5">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Discovered &amp; Online Device Count History
            </h3>
          </div>

          <div className="inline-flex items-center gap-1 bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onPeriodChange(opt.value)}
                className={`px-2 py-1 rounded text-[11px] font-mono-num cursor-pointer ${
                  period === opt.value
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {history && history.points.length > 0 ? (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history.points} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="timeLabel" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1118',
                    borderColor: '#1A2633',
                    fontSize: 11,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="totalDevices"
                  name="Total Known"
                  stroke="#38BDF8"
                  fill="#38BDF8"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="onlineDevices"
                  name="Online"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="offlineDevices"
                  name="Offline"
                  stroke="#94A3B8"
                  fill="#94A3B8"
                  fillOpacity={0.08}
                  strokeWidth={1.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-10 text-center text-xs font-mono-num text-slate-400">
            No discovery scan snapshots recorded in this time window yet.
          </div>
        )}

        {history?.disclaimer && (
          <div className="text-[10px] text-slate-400">{history.disclaimer}</div>
        )}
      </div>

      {/* Lifecycle Event Log */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2633] pb-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Device Presence &amp; Change Timeline ({filteredEvents.length})
          </h3>
          <select
            aria-label="Filter timeline events"
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value as 'all' | DeviceEventType)}
            className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1 text-xs font-mono-num text-slate-200"
          >
            <option value="all">All Events</option>
            {(Object.keys(EVENT_TYPE_LABELS) as DeviceEventType[]).map((t) => (
              <option key={t} value={t}>
                {EVENT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="py-8 text-center text-xs font-mono-num text-slate-400">
            No device change or presence events recorded for this filter.
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-[#1A2633]">
            {filteredEvents.map((ev) => (
              <div key={ev.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-[11px] text-cyan-600 dark:text-cyan-300 font-semibold">
                      {EVENT_TYPE_LABELS[ev.eventType]}
                    </span>
                    <span className="font-semibold text-slate-100 truncate">{ev.deviceLabel}</span>
                    {ev.interfaceName && (
                      <span className="text-[10px] font-mono-num text-slate-400">
                        on {ev.interfaceName}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">{ev.detail}</div>
                </div>
                <div className="text-[10px] font-mono-num text-slate-400 shrink-0">
                  {formatTimestamp(ev.timestampMs)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
