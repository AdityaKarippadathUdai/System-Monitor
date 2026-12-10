import React from 'react';
import { Activity, Gauge, Globe, Info, Laptop, Radio, Wifi } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type {
  NetworkDeviceAnalytics,
  NetworkDnsAnalytics,
  NetworkQualityAnalytics,
  NetworkWifiAnalytics,
} from '../../../types/analytics';

export const DnsAnalyticsSection: React.FC<{ dns: NetworkDnsAnalytics | null }> = ({ dns }) => {
  if (!dns) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading DNS analytics...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-100">DNS Measurement Scope ({dns.captureStatus}): </span>
          {dns.limitationsNote}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Total Queries</div>
          <div className="text-lg font-bold text-slate-100 font-mono-num mt-1">{dns.totalQueries}</div>
          <div className="text-[11px] text-slate-400 font-mono-num">Answered: {dns.answeredCount}</div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">NXDOMAIN</div>
          <div className="text-lg font-bold text-amber-300 font-mono-num mt-1">{dns.nxdomainCount}</div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            {dns.nxdomainRatePercent != null ? `${dns.nxdomainRatePercent.toFixed(1)}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">SERVFAIL</div>
          <div className="text-lg font-bold text-red-400 font-mono-num mt-1">{dns.servfailCount}</div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            {dns.serverFailureRatePercent != null ? `${dns.serverFailureRatePercent.toFixed(1)}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Timeouts (No Reply)</div>
          <div className="text-lg font-bold text-orange-400 font-mono-num mt-1">{dns.timeoutCount}</div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            {dns.timeoutRatePercent != null ? `${dns.timeoutRatePercent.toFixed(1)}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Median / p95 RTT</div>
          <div className="text-base font-bold text-cyan-300 font-mono-num mt-1">
            {dns.latencyMedianMs != null ? `${dns.latencyMedianMs.toFixed(1)} ms` : 'Unavailable'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            p95: {dns.latencyP95Ms != null ? `${dns.latencyP95Ms.toFixed(1)} ms` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Plain vs Encrypted DNS</div>
          <div className="text-base font-bold text-slate-100 font-mono-num mt-1">
            {dns.plainDnsCount} / {dns.encryptedTransportCount}
          </div>
          <div className="text-[11px] text-slate-500">Plain / Encrypted (DoH/DoT)</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3 flex items-center gap-2">
            <Globe className="w-4 h-4 text-cyan-400" />
            Query Types & Response Codes
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-44">
              {dns.queryTypeBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dns.queryTypeBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                    <XAxis dataKey="queryType" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Queries" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No query types recorded
                </div>
              )}
            </div>
            <div className="h-44">
              {dns.responseCodeBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dns.responseCodeBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                    <XAxis dataKey="responseCode" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Responses" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No response codes recorded
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">DNS Timeline & Latency</h3>
          <div className="h-44">
            {dns.timeline.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dns.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="totalQueries" name="Queries" stroke="#06b6d4" dot={false} />
                  <Line type="monotone" dataKey="medianLatencyMs" name="Median ms" stroke="#f59e0b" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No DNS timeline buckets recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top Domains & Resolvers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#1E2A36] text-sm font-semibold text-slate-100">
            Top Queried Domains
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
                <tr>
                  <th className="py-2 px-3 text-left font-medium">Domain</th>
                  <th className="py-2 px-3 text-right font-medium">Queries</th>
                  <th className="py-2 px-3 text-right font-medium">NXDOMAIN</th>
                  <th className="py-2 px-3 text-right font-medium">Timeouts</th>
                  <th className="py-2 px-3 text-right font-medium">Avg RTT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2A36]">
                {dns.topDomains.map((d) => (
                  <tr key={d.domain}>
                    <td className="py-1.5 px-3 text-slate-200 truncate max-w-[200px]">{d.domain}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-slate-200">{d.queryCount}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-amber-300">{d.nxdomainCount}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-orange-400">{d.timeoutCount}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-cyan-300">
                      {d.avgLatencyMs != null ? `${d.avgLatencyMs.toFixed(1)} ms` : 'N/A'}
                    </td>
                  </tr>
                ))}
                {dns.topDomains.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-5 text-center text-slate-500">
                      No domain queries observed yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#1E2A36] text-sm font-semibold text-slate-100">
            DNS Resolver Performance
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
                <tr>
                  <th className="py-2 px-3 text-left font-medium">Resolver IP</th>
                  <th className="py-2 px-3 text-right font-medium">Queries</th>
                  <th className="py-2 px-3 text-right font-medium">Avg RTT</th>
                  <th className="py-2 px-3 text-right font-medium">Failures</th>
                  <th className="py-2 px-3 text-right font-medium">Timeouts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2A36]">
                {dns.serverBreakdown.map((s) => (
                  <tr key={s.server}>
                    <td className="py-1.5 px-3 font-mono-num text-slate-200">{s.server}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-slate-200">{s.queryCount}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-cyan-300">
                      {s.avgLatencyMs != null ? `${s.avgLatencyMs.toFixed(1)} ms` : 'N/A'}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-red-400">{s.failureCount}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-orange-400">{s.timeoutCount}</td>
                  </tr>
                ))}
                {dns.serverBreakdown.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-5 text-center text-slate-500">
                      No resolver queries observed yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export const DeviceAnalyticsSection: React.FC<{ devices: NetworkDeviceAnalytics | null }> = ({
  devices,
}) => {
  if (!devices) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading LAN device discovery analytics...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Discovered</div>
          <div className="text-lg font-bold text-slate-100 font-mono-num mt-1">
            {devices.totalDiscovered}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Online</div>
          <div className="text-lg font-bold text-emerald-400 font-mono-num mt-1">
            {devices.onlineCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Offline</div>
          <div className="text-lg font-bold text-slate-400 font-mono-num mt-1">
            {devices.offlineCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Trusted</div>
          <div className="text-lg font-bold text-cyan-400 font-mono-num mt-1">
            {devices.trustedCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Unknown</div>
          <div className="text-lg font-bold text-amber-400 font-mono-num mt-1">
            {devices.unknownCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">IP Changes</div>
          <div className="text-lg font-bold text-violet-400 font-mono-num mt-1">
            {devices.ipChangesCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3 flex items-center gap-2">
            <Laptop className="w-4 h-4 text-emerald-400" />
            Vendor & Category Breakdown
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="h-44">
              {devices.vendorBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={devices.vendorBreakdown.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                    <XAxis dataKey="vendor" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Devices" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No vendor data
                </div>
              )}
            </div>
            <div className="h-44">
              {devices.categoryBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={devices.categoryBreakdown.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                    <XAxis dataKey="category" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                    />
                    <Bar dataKey="count" name="Devices" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No category data
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Device Availability Timeline</h3>
          <div className="h-44">
            {devices.availabilityTimeline.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={devices.availabilityTimeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="onlineCount" name="Online" stroke="#10b981" dot={false} />
                  <Line type="monotone" dataKey="offlineCount" name="Offline" stroke="#94a3b8" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Run snapshots or a LAN discovery scan to build availability timeline.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Device Changes */}
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1E2A36] text-sm font-semibold text-slate-100">
          Recent Device Change Events ({devices.recentChanges.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
              <tr>
                <th className="py-2 px-3 text-left font-medium">Time</th>
                <th className="py-2 px-3 text-left font-medium">Device</th>
                <th className="py-2 px-3 text-left font-medium">IP / MAC</th>
                <th className="py-2 px-3 text-left font-medium">Event</th>
                <th className="py-2 px-3 text-left font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2A36]">
              {devices.recentChanges.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-1.5 px-3 font-mono-num text-slate-400">
                    {new Date(ev.timestampMs).toLocaleTimeString()}
                  </td>
                  <td className="py-1.5 px-3 text-slate-200 font-medium">{ev.deviceName}</td>
                  <td className="py-1.5 px-3 font-mono-num text-slate-300">
                    {ev.ipAddress} {ev.macAddress ? `(${ev.macAddress})` : ''}
                  </td>
                  <td className="py-1.5 px-3 text-cyan-300 font-mono-num">{ev.eventType}</td>
                  <td className="py-1.5 px-3 text-slate-400">{ev.summary}</td>
                </tr>
              ))}
              {devices.recentChanges.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-5 text-center text-slate-500">
                    No device change events recorded in this window.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const WifiAnalyticsSection: React.FC<{ wifi: NetworkWifiAnalytics | null }> = ({ wifi }) => {
  if (!wifi) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading Wi-Fi telemetry analytics...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
        <Wifi className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-100">
            {wifi.supported
              ? wifi.connected
                ? `Connected to ${wifi.currentSsid || 'Wireless Network'}`
                : 'Wireless Adapter Present (Disconnected)'
              : 'Wireless Telemetry Unavailable'}
            :{' '}
          </span>
          {wifi.limitationsNote}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">SSID / Band</div>
          <div className="text-base font-bold text-slate-100 truncate mt-1">
            {wifi.currentSsid || 'Disconnected'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            {wifi.currentBand || 'N/A'} {wifi.currentChannel ? `· Ch ${wifi.currentChannel}` : ''}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Signal (Current / Avg)</div>
          <div className="text-base font-bold text-cyan-300 font-mono-num mt-1">
            {wifi.currentRssiDbm != null ? `${wifi.currentRssiDbm} dBm` : 'Unavailable'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            Min/Avg/Max: {wifi.minSignalDbm ?? 'N/A'} /{' '}
            {wifi.avgSignalDbm != null ? wifi.avgSignalDbm.toFixed(1) : 'N/A'} / {wifi.maxSignalDbm ?? 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Link Speed (Tx / Rx)</div>
          <div className="text-base font-bold text-emerald-400 font-mono-num mt-1">
            {wifi.txRateMbps != null ? `${wifi.txRateMbps} Mbps` : 'Unavailable'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            Rx: {wifi.rxRateMbps != null ? `${wifi.rxRateMbps} Mbps` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">BSSID Switches & Security</div>
          <div className="text-base font-bold text-slate-100 font-mono-num mt-1">
            {wifi.apSwitchesCount} switches
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {wifi.security || 'Unknown'} {wifi.currentBssid ? `· ${wifi.currentBssid}` : ''}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3 flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-400" />
            Channel Congestion
          </h3>
          <div className="h-52">
            {wifi.channelCongestion.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wifi.channelCongestion}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                  <XAxis dataKey="channel" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                  />
                  <Bar dataKey="apCount" name="Nearby APs" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="overlappingCount" name="Overlapping" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No Wi-Fi scan channel congestion samples available.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">RSSI Signal History</h3>
          <div className="h-52">
            {wifi.signalTimeline.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={wifi.signalTimeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} domain={[-100, -20]} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                  />
                  <Line type="monotone" dataKey="rssiDbm" name="RSSI (dBm)" stroke="#06b6d4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No historical Wi-Fi signal samples recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const QualityAnalyticsSection: React.FC<{ quality: NetworkQualityAnalytics | null }> = ({
  quality,
}) => {
  if (!quality) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading speed test and link quality analytics...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-100">Probe & Speed Methodology: </span>
          {quality.limitationsNote}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Latest Download</div>
          <div className="text-lg font-bold text-cyan-400 font-mono-num mt-1">
            {quality.latestDownloadMbps != null ? `${quality.latestDownloadMbps.toFixed(1)} Mbps` : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            Avg: {quality.avgDownloadMbps != null ? `${quality.avgDownloadMbps.toFixed(1)} Mbps` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Latest Upload</div>
          <div className="text-lg font-bold text-emerald-400 font-mono-num mt-1">
            {quality.latestUploadMbps != null ? `${quality.latestUploadMbps.toFixed(1)} Mbps` : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            Avg: {quality.avgUploadMbps != null ? `${quality.avgUploadMbps.toFixed(1)} Mbps` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Median / p95 Latency</div>
          <div className="text-base font-bold text-slate-100 font-mono-num mt-1">
            {quality.medianLatencyMs != null ? `${quality.medianLatencyMs.toFixed(1)} ms` : 'Unavailable'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">
            p95: {quality.p95LatencyMs != null ? `${quality.p95LatencyMs.toFixed(1)} ms` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Jitter</div>
          <div className="text-lg font-bold text-slate-100 font-mono-num mt-1">
            {quality.latestJitterMs != null ? `${quality.latestJitterMs.toFixed(1)} ms` : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Packet Loss</div>
          <div className="text-lg font-bold text-amber-300 font-mono-num mt-1">
            {quality.packetLossPercent != null ? `${quality.packetLossPercent.toFixed(2)}%` : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Quality Score</div>
          <div className="text-lg font-bold text-slate-100 font-mono-num mt-1">
            {quality.latestQualityScore != null ? `${quality.latestQualityScore.toFixed(0)}/100` : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">
            {quality.stabilityState} · {quality.testsCompleted} tests / {quality.probesRecorded} probes
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3 flex items-center gap-2">
            <Gauge className="w-4 h-4 text-cyan-400" />
            Speed Test History ({quality.speedTimeline.length})
          </h3>
          <div className="h-52">
            {quality.speedTimeline.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={quality.speedTimeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="downloadMbps" name="Download Mbps" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="uploadMbps" name="Upload Mbps" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No speed tests completed in this time window.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3 flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-400" />
            Latency Probe History ({quality.probeMethodsObserved.join(', ') || 'No probes'})
          </h3>
          <div className="h-52">
            {quality.latencyTimeline.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={quality.latencyTimeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                  />
                  <Line type="monotone" dataKey="rttMs" name="RTT (ms)" stroke="#f59e0b" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No continuous latency probes recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
