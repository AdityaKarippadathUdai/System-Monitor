import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  FileSearch,
  FileText,
  Gauge,
  Globe,
  Laptop,
  Layers,
  RefreshCw,
  Server,
  Wifi,
} from 'lucide-react';
import { useNetworkAnalyticsStore, type AnalyticsSubTab } from '../../../stores/analytics-store';
import { useNetworkStore } from '../../../stores/network-store';
import type { AnalyticsTimeRange } from '../../../types/analytics';
import { AnalyticsOverviewSection } from './AnalyticsOverviewSection';
import { TrafficAnalyticsSection } from './TrafficAnalyticsSection';
import {
  ApplicationAnalyticsSection,
  EndpointAnalyticsSection,
  ProtocolAnalyticsSection,
} from './ProtocolApplicationEndpointSection';
import {
  DeviceAnalyticsSection,
  DnsAnalyticsSection,
  QualityAnalyticsSection,
  WifiAnalyticsSection,
} from './DiagnosticsAnalyticsSection';
import { PcapAnalyzerSection } from './PcapAnalyzerSection';
import { AnalyticsReportsSection } from './AnalyticsReportsSection';

const SUB_TABS: Array<{ id: AnalyticsSubTab; label: string; icon: React.ComponentType<any> }> = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'traffic', label: 'Traffic', icon: Activity },
  { id: 'protocols', label: 'Protocols', icon: Layers },
  { id: 'applications', label: 'Applications', icon: Cpu },
  { id: 'endpoints', label: 'Endpoints', icon: Server },
  { id: 'dns', label: 'DNS', icon: Globe },
  { id: 'devices', label: 'Devices', icon: Laptop },
  { id: 'wifi', label: 'Wi-Fi', icon: Wifi },
  { id: 'quality', label: 'Quality', icon: Gauge },
  { id: 'pcap', label: 'PCAP Analyzer', icon: FileSearch },
  { id: 'reports', label: 'Reports & Settings', icon: FileText },
];

const TIME_RANGES: Array<{ id: AnalyticsTimeRange; label: string }> = [
  { id: '5m', label: '5m' },
  { id: '15m', label: '15m' },
  { id: '1h', label: '1h' },
  { id: '6h', label: '6h' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: 'custom', label: 'Custom' },
];

export const AnalyticsPage: React.FC = () => {
  const {
    subTab,
    range,
    interfaceName,
    includeVirtual,
    protocolFilter,
    directionFilter,
    comparePrevious,
    overview,
    traffic,
    protocols,
    applications,
    endpoints,
    dns,
    devices,
    wifi,
    quality,
    timeline,
    coverage,
    isLoadingAnalytics,
    analyticsError,
    setSubTab,
    setRange,
    setInterfaceFilter,
    setIncludeVirtual,
    setProtocolFilter,
    setDirectionFilter,
    setComparePrevious,
    buildFilterQuery,
    refreshActiveSection,
  } = useNetworkAnalyticsStore();

  const networkOverview = useNetworkStore((s) => s.overview);
  const [customStartInput, setCustomStartInput] = useState('');
  const [customEndInput, setCustomEndInput] = useState('');
  const [protoDraft, setProtoDraft] = useState(protocolFilter);

  useEffect(() => {
    void refreshActiveSection();
  }, [refreshActiveSection]);

  const applyCustomRange = () => {
    const start = customStartInput ? new Date(customStartInput).getTime() : null;
    const end = customEndInput ? new Date(customEndInput).getTime() : null;
    if (start && end && end > start) {
      void setRange('custom', start, end);
    }
  };

  const interfaces = networkOverview?.interfaces || [];

  return (
    <div className="space-y-4">
      {/* Unified Filter Header */}
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-[#1E2A36] bg-[#0B1118] p-0.5">
              {TIME_RANGES.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => {
                    if (tr.id !== 'custom') {
                      void setRange(tr.id);
                    } else {
                      const now = new Date();
                      const start = new Date(now.getTime() - 3600_000);
                      setCustomStartInput(start.toISOString().slice(0, 16));
                      setCustomEndInput(now.toISOString().slice(0, 16));
                      void setRange('custom', start.getTime(), now.getTime());
                    }
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-mono-num whitespace-nowrap shrink-0 transition-colors ${
                    range === tr.id
                      ? 'bg-[#162230] text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tr.label}
                </button>
              ))}
            </div>

            <select
              value={interfaceName}
              onChange={(e) => void setInterfaceFilter(e.target.value)}
              className="rounded-lg border border-[#1E2A36] bg-[#0B1118] px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
            >
              <option value="all">All Interfaces</option>
              {interfaces
                .filter((i) => includeVirtual || i.type !== 'virtual')
                .map((i) => (
                  <option key={i.name} value={i.name}>
                    {i.name}
                  </option>
                ))}
            </select>

            <select
              value={directionFilter}
              onChange={(e) => void setDirectionFilter(e.target.value as any)}
              className="rounded-lg border border-[#1E2A36] bg-[#0B1118] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="all">Direction: All</option>
              <option value="download">Download / RX</option>
              <option value="upload">Upload / TX</option>
            </select>

            <input
              type="text"
              value={protoDraft}
              onChange={(e) => setProtoDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void setProtocolFilter(protoDraft);
              }}
              onBlur={() => {
                if (protoDraft !== protocolFilter) void setProtocolFilter(protoDraft);
              }}
              placeholder="Proto filter (e.g. TCP)"
              className="w-36 rounded-lg border border-[#1E2A36] bg-[#0B1118] px-2.5 py-1.5 text-xs text-slate-200 font-mono-num focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={includeVirtual}
                onChange={(e) => void setIncludeVirtual(e.target.checked)}
                className="rounded border-[#1E2A36]"
              />
              Include Virtual
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={comparePrevious}
                onChange={(e) => void setComparePrevious(e.target.checked)}
                className="rounded border-[#1E2A36]"
              />
              Compare Prev
            </label>

            {coverage && (
              <span className="font-mono-num text-[11px] text-slate-400">
                Coverage: {coverage.overallCoveragePercent.toFixed(0)}%
              </span>
            )}

            <button
              type="button"
              onClick={() => void refreshActiveSection()}
              className="px-2.5 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] hover:border-cyan-500/40 text-xs text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-cyan-400 ${isLoadingAnalytics ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E2A36] text-xs">
            <span className="text-slate-400">From:</span>
            <input
              type="datetime-local"
              value={customStartInput}
              onChange={(e) => setCustomStartInput(e.target.value)}
              className="rounded border border-[#1E2A36] bg-[#0B1118] px-2 py-1 text-slate-200 font-mono-num"
            />
            <span className="text-slate-400">To:</span>
            <input
              type="datetime-local"
              value={customEndInput}
              onChange={(e) => setCustomEndInput(e.target.value)}
              className="rounded border border-[#1E2A36] bg-[#0B1118] px-2 py-1 text-slate-200 font-mono-num"
            />
            <button
              type="button"
              onClick={applyCustomRange}
              className="px-3 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
            >
              Apply Range
            </button>
          </div>
        )}

        {/* Sub-Tab Strip */}
        <div className="flex items-center gap-1 overflow-x-auto pt-1 border-t border-[#1E2A36]">
          {SUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#162230] text-cyan-300 font-semibold border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {analyticsError && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {analyticsError}
        </div>
      )}

      {/* Active Sub-Section */}
      {subTab === 'overview' && (
        <AnalyticsOverviewSection
          overview={overview}
          traffic={traffic}
          timeline={timeline}
          onNavigateTab={setSubTab}
        />
      )}
      {subTab === 'traffic' && (
        <TrafficAnalyticsSection traffic={traffic} filter={buildFilterQuery()} />
      )}
      {subTab === 'protocols' && (
        <ProtocolAnalyticsSection protocols={protocols} timeline={timeline} />
      )}
      {subTab === 'applications' && <ApplicationAnalyticsSection applications={applications} />}
      {subTab === 'endpoints' && <EndpointAnalyticsSection endpoints={endpoints} />}
      {subTab === 'dns' && <DnsAnalyticsSection dns={dns} />}
      {subTab === 'devices' && <DeviceAnalyticsSection devices={devices} />}
      {subTab === 'wifi' && <WifiAnalyticsSection wifi={wifi} />}
      {subTab === 'quality' && <QualityAnalyticsSection quality={quality} />}
      {subTab === 'pcap' && <PcapAnalyzerSection />}
      {subTab === 'reports' && <AnalyticsReportsSection />}
    </div>
  );
};
