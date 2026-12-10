import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  EyeOff,
  Radio,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DeviceCategory, DeviceDetails, DeviceUpdateInput } from '../../../types/devices';
import {
  CATEGORY_LABELS,
  EVENT_TYPE_LABELS,
  formatRtt,
  formatShortTime,
  formatTimestamp,
  statusDotClass,
  statusTextClass,
} from './deviceFormatters';

interface DeviceDetailsPanelProps {
  details: DeviceDetails | null;
  isLoading: boolean;
  isProbing: boolean;
  isBusy: boolean;
  onClose: () => void;
  onSaveUpdate: (input: DeviceUpdateInput) => Promise<unknown>;
  onProbeNow: (deviceId: string, includeTcpPorts: boolean) => void;
}

export const DeviceDetailsPanel: React.FC<DeviceDetailsPanelProps> = ({
  details,
  isLoading,
  isProbing,
  isBusy,
  onClose,
  onSaveUpdate,
  onProbeNow,
}) => {
  const [customName, setCustomName] = useState('');
  const [userCategory, setUserCategory] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [isTrusted, setIsTrusted] = useState(false);
  const [isIgnored, setIsIgnored] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!details) return;
    const d = details.device;
    setCustomName(d.identity.customName || '');
    setUserCategory(d.identity.userCategory || '');
    setNotes(d.notes || '');
    setIsTrusted(d.isTrusted);
    setIsIgnored(d.isIgnored);
    setIsFavorite(d.isFavorite);
    setSavedNotice(false);
  }, [details]);

  if (isLoading && !details) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-6 text-xs font-mono-num text-slate-400">
        Loading device details...
      </div>
    );
  }

  if (!details) return null;

  const { device, events, ouiCaveat, trustCaveat, availabilityCaveat } = details;
  const rttChartData = device.availability.recentRttSamples.map((s) => ({
    time: formatShortTime(s.timestampMs),
    rtt: s.rttMs,
    method: s.method,
  }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveUpdate({
      deviceId: device.id,
      customName,
      userCategory: (userCategory || null) as DeviceCategory | null,
      notes,
      isTrusted,
      isIgnored,
      isFavorite,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A2633] pb-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${statusDotClass(device.availability.status)}`} />
            <h3 className="text-sm font-bold text-slate-100 truncate">
              {device.displayName}
            </h3>
            <span className={`text-xs font-mono-num capitalize ${statusTextClass(device.availability.status)}`}>
              ({device.availability.status})
            </span>
          </div>
          <p className="text-[11px] font-mono-num text-slate-400">
            IP: {device.network.ipv4Address || device.network.ipv6Address || '—'} · MAC:{' '}
            {device.identity.macAddress || 'Unavailable'} · Vendor: {device.identity.vendor}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isProbing}
            onClick={() => onProbeNow(device.id, false)}
            className="px-2.5 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs font-mono-num text-cyan-700 dark:text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Activity className={`w-3.5 h-3.5 ${isProbing ? 'animate-pulse' : ''}`} />
            <span>{isProbing ? 'Probing...' : 'Probe RTT'}</span>
          </button>
          <button
            type="button"
            disabled={isProbing}
            onClick={() => onProbeNow(device.id, true)}
            className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Radio className="w-3.5 h-3.5 text-slate-400" />
            <span>Probe + Ports</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device details"
            className="p-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 2-Column Structured Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* General & Identity Form */}
        <form onSubmit={(e) => void handleSave(e)} className="bg-[#080B10] border border-[#1A2633] rounded-lg p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Identity, Labels &amp; Classification
            </h4>
            <span className="text-[10px] font-mono-num text-slate-400">
              Confidence: {device.identity.identificationConfidence.replace('_', ' ')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] uppercase text-slate-400 mb-1">
                Custom Label
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={device.identity.resolvedHostname || 'Assign custom name...'}
                className="w-full bg-[#0B1118] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] uppercase text-slate-400 mb-1">
                Category Override
              </label>
              <select
                value={userCategory}
                onChange={(e) => setUserCategory(e.target.value)}
                className="w-full bg-[#0B1118] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="">
                  Auto ({CATEGORY_LABELS[device.identity.deviceCategory]})
                </option>
                {(Object.keys(CATEGORY_LABELS) as DeviceCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Location, owner, switch port, or administrative notes..."
              className="w-full bg-[#0B1118] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={isTrusted}
                onChange={(e) => setIsTrusted(e.target.checked)}
                className="accent-emerald-500"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Trusted</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={isFavorite}
                onChange={(e) => setIsFavorite(e.target.checked)}
                className="accent-amber-500"
              />
              <Star className="w-3.5 h-3.5 text-amber-500" />
              <span>Favorite</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={isIgnored}
                onChange={(e) => setIsIgnored(e.target.checked)}
                className="accent-slate-500"
              />
              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              <span>Ignore Alerts</span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[10px] text-slate-400">{trustCaveat}</span>
            <button
              type="submit"
              disabled={isBusy}
              className="px-3 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-mono-num font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
            >
              {savedNotice && <Check className="w-3.5 h-3.5" />}
              <span>{savedNotice ? 'Saved' : 'Save Changes'}</span>
            </button>
          </div>

          {device.identity.evidenceNotes.length > 0 && (
            <div className="pt-2 border-t border-[#1A2633] space-y-1 text-[11px] text-slate-400">
              <div className="text-[10px] uppercase text-slate-400">Identification Evidence</div>
              {device.identity.evidenceNotes.map((note, idx) => (
                <div key={idx}>· {note}</div>
              ))}
              <div className="text-[10px] text-slate-500">{ouiCaveat}</div>
            </div>
          )}
        </form>

        {/* Network Information */}
        <div className="bg-[#080B10] border border-[#1A2633] rounded-lg p-3.5 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Network &amp; Address History
          </h4>
          <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
            <div>
              <div className="text-[10px] text-slate-400 uppercase">IPv4 Address</div>
              <div className="font-mono-num text-slate-100">{device.network.ipv4Address || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">IPv6 Address</div>
              <div className="font-mono-num text-slate-100 truncate">{device.network.ipv6Address || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">MAC Address</div>
              <div className="font-mono-num text-slate-100">
                {device.identity.macAddress || 'Unavailable'}
                {device.identity.macRandomized ? ' (Randomized)' : ''}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Interface / Subnet</div>
              <div className="font-mono-num text-slate-100">
                {device.network.interfaceName} · {device.network.subnet || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Reverse DNS</div>
              <div className="font-mono-num text-slate-200 truncate">{device.network.reverseDns || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">mDNS / NetBIOS</div>
              <div className="font-mono-num text-slate-200 truncate">
                {device.network.mdnsName || device.network.netbiosName || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Discovery Sources</div>
              <div className="font-mono-num text-slate-200">
                {device.network.discoverySources.join(', ') || device.network.discoverySource}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">First / Last Seen</div>
              <div className="font-mono-num text-slate-300 text-[11px]">
                {formatShortTime(device.firstSeenMs)} → {formatShortTime(device.lastSeenMs)}
              </div>
            </div>
          </div>

          {(device.network.previousIpv4Addresses.length > 0 ||
            device.network.previousMacAddresses.length > 0) && (
            <div className="pt-2 border-t border-[#1A2633] text-[11px] font-mono-num text-slate-400 space-y-0.5">
              {device.network.previousIpv4Addresses.length > 0 && (
                <div>Previous IPs: {device.network.previousIpv4Addresses.join(', ')}</div>
              )}
              {device.network.previousMacAddresses.length > 0 && (
                <div>Previous MACs: {device.network.previousMacAddresses.join(', ')}</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Availability & Observed Services */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#080B10] border border-[#1A2633] rounded-lg p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Availability &amp; Response Time (RTT)
            </h4>
            <span className="text-[11px] font-mono-num text-slate-400">
              {device.availability.uptimePercentage != null
                ? `Observed Reachability: ${device.availability.uptimePercentage.toFixed(1)}% (${device.availability.successfulProbes}/${device.availability.sampleCount})`
                : `${device.availability.sampleCount} samples collected`}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 text-xs font-mono-num">
            <div>
              <div className="text-[10px] text-slate-400">Last</div>
              <div className="text-slate-100">{formatRtt(device.availability.lastResponseMs)}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Min</div>
              <div className="text-emerald-600 dark:text-emerald-400">{formatRtt(device.availability.minResponseMs)}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Avg</div>
              <div className="text-cyan-600 dark:text-cyan-300">{formatRtt(device.availability.avgResponseMs)}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Max</div>
              <div className="text-amber-600 dark:text-amber-300">{formatRtt(device.availability.maxResponseMs)}</div>
            </div>
          </div>

          {rttChartData.length > 0 ? (
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rttChartData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} unit="ms" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1118',
                      borderColor: '#1A2633',
                      fontSize: 11,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="rtt"
                    name="RTT (ms)"
                    stroke="#06B6D4"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="py-6 text-center text-[11px] font-mono-num text-slate-400">
              No RTT probe history yet — click "Probe RTT" to measure response latency.
            </div>
          )}

          <div className="text-[10px] text-slate-400">
            {device.availability.uptimeCaveat || availabilityCaveat}
          </div>
        </div>

        {/* Observed Services & Recent Events */}
        <div className="bg-[#080B10] border border-[#1A2633] rounded-lg p-3.5 space-y-3">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Observed TCP Services ({device.observedServices.filter((s) => s.state === 'open').length} open)
            </h4>
            {device.observedServices.length === 0 ? (
              <div className="text-[11px] text-slate-400 py-2">
                No port probes recorded yet. Use "Probe + Ports" or enable optional local-subnet TCP probes in settings.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-36">
                <table className="w-full text-left text-[11px] font-mono-num">
                  <thead>
                    <tr className="border-b border-[#1A2633] text-slate-400 text-[10px]">
                      <th className="py-1">Port</th>
                      <th className="py-1">State</th>
                      <th className="py-1">Common Port Hint</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A2633]">
                    {device.observedServices.map((svc) => (
                      <tr key={`${svc.protocol}-${svc.port}`}>
                        <td className="py-1 text-slate-100">
                          {svc.port}/{svc.protocol}
                        </td>
                        <td
                          className={`py-1 capitalize ${
                            svc.state === 'open'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {svc.state}
                        </td>
                        <td className="py-1 text-slate-400">
                          {svc.commonPortLabel || 'Unverified service'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#1A2633]">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Device Event History ({events.length})
            </h4>
            {events.length === 0 ? (
              <div className="text-[11px] text-slate-400">No lifecycle events logged for this device yet.</div>
            ) : (
              <div className="max-h-32 overflow-y-auto divide-y divide-[#1A2633] text-[11px]">
                {events.slice(0, 15).map((ev) => (
                  <div key={ev.id} className="py-1.5 flex items-start justify-between gap-2">
                    <span className="text-slate-200">
                      <span className="font-mono-num text-cyan-600 dark:text-cyan-300 mr-1.5">
                        [{EVENT_TYPE_LABELS[ev.eventType]}]
                      </span>
                      {ev.detail}
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                      {formatTimestamp(ev.timestampMs)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
