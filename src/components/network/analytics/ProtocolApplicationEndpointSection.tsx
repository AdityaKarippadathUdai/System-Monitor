import React, { useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  Globe,
  Info,
  Layers,
  Lock,
  Search,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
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
  NetworkApplicationAnalytics,
  NetworkEndpointAnalytics,
  NetworkProtocolStatistics,
  NetworkTimelinePoint,
} from '../../../types/analytics';
import { formatBytes, formatSpeed } from '../../../utils/formatters';

interface ProtocolSectionProps {
  protocols: NetworkProtocolStatistics | null;
  timeline: NetworkTimelinePoint[];
}

export const ProtocolAnalyticsSection: React.FC<ProtocolSectionProps> = ({
  protocols,
  timeline,
}) => {
  if (!protocols) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading protocol distribution and port analytics...
      </div>
    );
  }

  const enc = protocols.encryptedVsPlaintext;

  return (
    <div className="space-y-4">
      {/* Honesty / Methodology Banner */}
      <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-medium text-slate-100">Protocol Attribution Methodology</p>
          <p className="text-slate-400">{protocols.methodologyNote}</p>
        </div>
      </div>

      {/* Transport Sockets vs Packet Capture App Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                OS Socket Transport Distribution
              </h3>
              <p className="text-xs text-slate-400 font-mono-num">
                {protocols.totalActiveSockets} inspected sockets · Source: OS Socket Table
              </p>
            </div>
          </div>
          {protocols.transportBreakdown.length > 0 ? (
            <div className="space-y-2">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={protocols.transportBreakdown} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                    <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="protocol"
                      tick={{ fill: '#cbd5e1', fontSize: 11 }}
                      width={70}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1118',
                        borderColor: '#1E2A36',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="connectionCount" name="Sockets" fill="#06b6d4" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-400 border-b border-[#1E2A36]">
                    <tr>
                      <th className="py-1.5 text-left font-medium">Protocol</th>
                      <th className="py-1.5 text-right font-medium">Sockets</th>
                      <th className="py-1.5 text-right font-medium">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A36]">
                    {protocols.transportBreakdown.map((item) => (
                      <tr key={item.protocol}>
                        <td className="py-1.5 text-slate-200 font-medium">{item.protocol}</td>
                        <td className="py-1.5 text-right font-mono-num text-slate-300">
                          {item.connectionCount}
                        </td>
                        <td className="py-1.5 text-right font-mono-num text-cyan-300">
                          {item.sharePercent.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              No active OS sockets observed for the current filter.
            </div>
          )}
        </div>

        {/* Packet Capture Application Protocols + Encrypted vs Plaintext Headers */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                {enc.available ? (
                  <Lock className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Unlock className="w-4 h-4 text-slate-400" />
                )}
                Encrypted vs Plaintext Packet Headers
              </h3>
              <span className="text-xs font-mono-num text-slate-400">{enc.source}</span>
            </div>
            {enc.available ? (
              <div className="grid grid-cols-3 gap-2.5 mt-3">
                <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                  <div className="text-[11px] text-slate-400">Encrypted Transport</div>
                  <div className="text-base font-bold text-emerald-400 font-mono-num">
                    {enc.encryptedPackets.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono-num">
                    {enc.encryptedPercent != null ? `${enc.encryptedPercent.toFixed(1)}%` : 'N/A'}
                  </div>
                </div>
                <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                  <div className="text-[11px] text-slate-400">Plaintext Headers</div>
                  <div className="text-base font-bold text-amber-400 font-mono-num">
                    {enc.plaintextHeaderPackets.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                  <div className="text-[11px] text-slate-400">Unclassified</div>
                  <div className="text-base font-bold text-slate-300 font-mono-num">
                    {enc.unclassifiedPackets.toLocaleString()}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-2 rounded-lg border border-[#1E2A36] bg-[#0B1118] p-3 text-xs text-slate-400">
                Packet-level encrypted vs plaintext classification is unavailable until Live Packet Capture collects frames.
              </div>
            )}
            <p className="mt-2.5 text-[11px] text-slate-400 leading-snug">{enc.note}</p>
          </div>

          <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
            <h3 className="text-sm font-semibold text-slate-100 mb-2">
              Packet-Capture Application Protocols ({protocols.totalCapturedPackets.toLocaleString()} pkts)
            </h3>
            {protocols.applicationBreakdown.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-400 border-b border-[#1E2A36]">
                    <tr>
                      <th className="py-1.5 text-left font-medium">Protocol</th>
                      <th className="py-1.5 text-right font-medium">Packets</th>
                      <th className="py-1.5 text-right font-medium">Bytes</th>
                      <th className="py-1.5 text-right font-medium">Encrypted</th>
                      <th className="py-1.5 text-right font-medium">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A36]">
                    {protocols.applicationBreakdown.map((item) => (
                      <tr key={`${item.protocol}-${item.layer}`}>
                        <td className="py-1.5 text-slate-200 font-medium">{item.protocol}</td>
                        <td className="py-1.5 text-right font-mono-num text-slate-300">
                          {item.packetCount != null ? item.packetCount.toLocaleString() : 'N/A'}
                        </td>
                        <td className="py-1.5 text-right font-mono-num text-slate-300">
                          {item.byteCount != null ? formatBytes(item.byteCount) : 'N/A'}
                        </td>
                        <td className="py-1.5 text-right font-mono-num text-slate-400">
                          {item.encrypted === true
                            ? 'Encrypted'
                            : item.encrypted === false
                            ? 'Plaintext'
                            : 'Header/Mixed'}
                        </td>
                        <td className="py-1.5 text-right font-mono-num text-cyan-300">
                          {item.sharePercent.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-4 text-center">
                No packet-capture application protocol samples recorded yet.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Synchronized Multi-Module Timeline */}
      {timeline.length > 0 && (
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-blue-400" />
            Synchronized Activity Timeline (Connections, DNS Queries & Security Alerts)
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} width={48} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1118',
                    borderColor: '#1E2A36',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line
                  type="monotone"
                  dataKey="activeConnections"
                  name="Active Connections"
                  stroke="#06b6d4"
                  dot={false}
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="dnsQueries"
                  name="DNS Queries"
                  stroke="#8b5cf6"
                  dot={false}
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="securityAlerts"
                  name="Security Alerts"
                  stroke="#f59e0b"
                  dot={false}
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Top Ports Table */}
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E2A36] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">Top Observed Destination / Service Ports</h3>
          <span className="text-xs text-slate-400 font-mono-num">{protocols.topPorts.length} ports</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
              <tr>
                <th className="py-2 px-3 text-left font-medium">Port</th>
                <th className="py-2 px-3 text-left font-medium">Service Hint</th>
                <th className="py-2 px-3 text-left font-medium">Transport</th>
                <th className="py-2 px-3 text-right font-medium">Connections</th>
                <th className="py-2 px-3 text-right font-medium">Observed Packets</th>
                <th className="py-2 px-3 text-right font-medium">Observed Bytes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2A36]">
              {protocols.topPorts.map((p) => (
                <tr key={`${p.port}-${p.protocol}`} className="hover:bg-[#16202B]">
                  <td className="py-2 px-3 font-mono-num text-cyan-300 font-semibold">{p.port}</td>
                  <td className="py-2 px-3 text-slate-200">{p.serviceHint}</td>
                  <td className="py-2 px-3 text-slate-400 font-mono-num">{p.protocol}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-200">
                    {p.connectionCount}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-300">
                    {p.packetCount != null ? p.packetCount.toLocaleString() : 'Unavailable'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-300">
                    {p.byteCount != null ? formatBytes(p.byteCount) : 'Unavailable'}
                  </td>
                </tr>
              ))}
              {protocols.topPorts.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No port activity observed in current window.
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

interface ApplicationSectionProps {
  applications: NetworkApplicationAnalytics | null;
}

export const ApplicationAnalyticsSection: React.FC<ApplicationSectionProps> = ({ applications }) => {
  const [search, setSearch] = useState('');

  const filteredApps = useMemo(() => {
    if (!applications) return [];
    const q = search.trim().toLowerCase();
    if (!q) return applications.applications;
    return applications.applications.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.executablePath || '').toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [applications, search]);

  if (!applications) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading application bandwidth analytics...
      </div>
    );
  }

  const chartData = filteredApps.slice(0, 10).map((a) => ({
    name: a.name.length > 16 ? `${a.name.slice(0, 15)}…` : a.name,
    downloadedMB: a.downloadedBytes != null ? Number((a.downloadedBytes / (1024 * 1024)).toFixed(2)) : 0,
    uploadedMB: a.uploadedBytes != null ? Number((a.uploadedBytes / (1024 * 1024)).toFixed(2)) : 0,
    connections: a.activeConnections,
  }));

  return (
    <div className="space-y-4">
      <div
        className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 ${
          applications.perProcessBytesSupported
            ? 'border-emerald-500/30 bg-emerald-500/5 text-slate-300'
            : 'border-amber-500/30 bg-amber-500/5 text-amber-200'
        }`}
      >
        <Cpu className="w-4 h-4 shrink-0 mt-0.5 text-cyan-400" />
        <div className="space-y-1">
          <div className="font-semibold">
            {applications.perProcessBytesSupported
              ? 'Per-Process Byte Counters Supported'
              : 'Socket Attribution Mode — Per-Process Byte Counters Unsupported on Host'}
          </div>
          <p className="text-slate-400">{applications.attributionNote}</p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="text-xs text-slate-400">Measured App Download</div>
          <div className="text-lg font-bold text-slate-100 font-mono-num mt-1">
            {applications.totalMeasuredDownloadedBytes != null
              ? formatBytes(applications.totalMeasuredDownloadedBytes)
              : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="text-xs text-slate-400">Measured App Upload</div>
          <div className="text-lg font-bold text-slate-100 font-mono-num mt-1">
            {applications.totalMeasuredUploadedBytes != null
              ? formatBytes(applications.totalMeasuredUploadedBytes)
              : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <div className="text-xs text-slate-400">Unattributed / System Overhead</div>
          <div className="text-lg font-bold text-amber-300 font-mono-num mt-1">
            {applications.unattributedSystemBytes != null
              ? formatBytes(applications.unattributedSystemBytes)
              : 'Not estimated'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Never divided across apps</div>
        </div>
      </div>

      {/* Chart */}
      {chartData.length > 0 && (
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">
            {applications.perProcessBytesSupported
              ? 'Top Applications by Measured Data Volume (MB)'
              : 'Top Applications by Active Socket Count'}
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1118',
                    borderColor: '#1E2A36',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                {applications.perProcessBytesSupported ? (
                  <>
                    <Bar dataKey="downloadedMB" name="Downloaded (MB)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="uploadedMB" name="Uploaded (MB)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </>
                ) : (
                  <Bar dataKey="connections" name="Active Sockets" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Applications Table */}
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E2A36] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Observed Applications ({filteredApps.length})
          </h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter application or path..."
              className="pl-8 pr-3 py-1 rounded-lg border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
              <tr>
                <th className="py-2 px-3 text-left font-medium">Application</th>
                <th className="py-2 px-3 text-left font-medium">Category</th>
                <th className="py-2 px-3 text-right font-medium">Downloaded</th>
                <th className="py-2 px-3 text-right font-medium">Uploaded</th>
                <th className="py-2 px-3 text-right font-medium">Current Rate</th>
                <th className="py-2 px-3 text-right font-medium">Sockets</th>
                <th className="py-2 px-3 text-right font-medium">Share</th>
                <th className="py-2 px-3 text-left font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2A36]">
              {filteredApps.map((app) => (
                <tr key={app.applicationKey} className="hover:bg-[#16202B]">
                  <td className="py-2 px-3">
                    <div className="font-medium text-slate-100">{app.name}</div>
                    {app.executablePath && (
                      <div className="text-[11px] text-slate-500 truncate max-w-xs" title={app.executablePath}>
                        {app.executablePath}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-3 text-slate-300">{app.category}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-200">
                    {app.downloadedBytes != null ? formatBytes(app.downloadedBytes) : 'Unavailable'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-200">
                    {app.uploadedBytes != null ? formatBytes(app.uploadedBytes) : 'Unavailable'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-cyan-300">
                    {app.currentDownloadBytesSec != null
                      ? `${formatSpeed(app.currentDownloadBytesSec)} / ${formatSpeed(app.currentUploadBytesSec || 0)}`
                      : 'Unavailable'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-200">
                    {app.activeConnections}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-300">
                    {app.sharePercent != null ? `${app.sharePercent.toFixed(1)}%` : 'N/A'}
                  </td>
                  <td className="py-2 px-3 text-[11px] text-slate-400">{app.measurementSource}</td>
                </tr>
              ))}
              {filteredApps.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    No applications matched your filter in this time window.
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

interface EndpointSectionProps {
  endpoints: NetworkEndpointAnalytics | null;
}

export const EndpointAnalyticsSection: React.FC<EndpointSectionProps> = ({ endpoints }) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    if (!endpoints) return [];
    const q = search.trim().toLowerCase();
    return endpoints.endpoints.filter((e) => {
      if (classFilter !== 'all' && e.ipClassification !== classFilter) return false;
      if (!q) return true;
      return (
        e.remoteIp.toLowerCase().includes(q) ||
        (e.resolvedDomain || '').toLowerCase().includes(q) ||
        e.associatedApps.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [endpoints, search, classFilter]);

  if (!endpoints) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-8 text-center text-sm text-slate-400">
        Loading remote endpoint and domain communication analytics...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <p>{endpoints.byteMeasurementNote}</p>
      </div>

      {/* Classification Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Unique Endpoints</div>
          <div className="text-lg font-bold text-slate-100 font-mono-num mt-1">
            {endpoints.totalUniqueEndpoints}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Active Now</div>
          <div className="text-lg font-bold text-emerald-400 font-mono-num mt-1">
            {endpoints.activeEndpointsCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Public IPs</div>
          <div className="text-lg font-bold text-cyan-400 font-mono-num mt-1">
            {endpoints.publicEndpointsCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Private / LAN IPs</div>
          <div className="text-lg font-bold text-slate-200 font-mono-num mt-1">
            {endpoints.privateEndpointsCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5">
          <div className="text-xs text-slate-400">Endpoints w/ Alerts</div>
          <div className="text-lg font-bold text-amber-400 font-mono-num mt-1">
            {endpoints.endpointsWithAlerts}
          </div>
        </div>
      </div>

      {/* Filterable Endpoints Table */}
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E2A36] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Globe className="w-4 h-4 text-cyan-400" />
            Communicating Remote Endpoints ({filtered.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-[#1E2A36] bg-[#0B1118] px-2.5 py-1 text-xs text-slate-200"
            >
              <option value="all">All IP Scopes</option>
              <option value="public">Public</option>
              <option value="private">Private</option>
              <option value="loopback">Loopback</option>
              <option value="link_local">Link-Local</option>
              <option value="multicast">Multicast</option>
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search IP, domain, app..."
                className="pl-8 pr-3 py-1 rounded-lg border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
              <tr>
                <th className="py-2 px-3 text-left font-medium">Remote IP</th>
                <th className="py-2 px-3 text-left font-medium">Resolved Domain</th>
                <th className="py-2 px-3 text-left font-medium">Scope</th>
                <th className="py-2 px-3 text-right font-medium">Active / Hist</th>
                <th className="py-2 px-3 text-left font-medium">Ports</th>
                <th className="py-2 px-3 text-left font-medium">Applications</th>
                <th className="py-2 px-3 text-right font-medium">Packet Bytes</th>
                <th className="py-2 px-3 text-right font-medium">DNS / Alerts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2A36]">
              {filtered.slice(0, 200).map((ep) => (
                <tr key={ep.remoteIp} className="hover:bg-[#16202B]">
                  <td className="py-2 px-3 font-mono-num text-slate-100 font-medium">
                    {ep.remoteIp}
                  </td>
                  <td className="py-2 px-3 text-slate-300 truncate max-w-[200px]">
                    {ep.resolvedDomain || 'Unresolved'}
                  </td>
                  <td className="py-2 px-3 text-slate-400 font-mono-num">{ep.ipClassification}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-200">
                    {ep.activeConnections} / {ep.historicalEvents}
                  </td>
                  <td className="py-2 px-3 font-mono-num text-cyan-300">
                    {ep.remotePorts.slice(0, 4).join(', ') || 'N/A'}
                  </td>
                  <td className="py-2 px-3 text-slate-300 truncate max-w-[180px]">
                    {ep.associatedApps.join(', ') || 'Unknown'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-slate-200">
                    {ep.packetBytesObserved != null ? formatBytes(ep.packetBytesObserved) : 'Uncaptured'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num">
                    <span className="text-slate-300">{ep.dnsQueriesObserved}</span>
                    {ep.alertCount > 0 && (
                      <span className="ml-2 text-amber-400 inline-flex items-center gap-0.5">
                        <ShieldAlert className="w-3 h-3" /> {ep.alertCount}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    No endpoints observed matching the current filter.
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
