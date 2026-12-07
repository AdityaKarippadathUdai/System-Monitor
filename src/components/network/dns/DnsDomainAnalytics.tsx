import React from 'react';
import { Globe, Info, X } from 'lucide-react';
import { DnsDomainAnalytics as DnsDomainAnalyticsData, DnsDomainCount, DnsDomainDetails } from '../../../types/dns';

interface DnsDomainAnalyticsProps {
  analytics: DnsDomainAnalyticsData | null;
  windowValue: string;
  selectedDomain: string | null;
  selectedDomainDetails: DnsDomainDetails | null;
  onChangeWindow: (win: string) => void;
  onSelectDomain: (domain: string | null) => void;
}

const WINDOWS = ['5m', '30m', '1h', '24h', '7d', '30d'];

const DomainListCard: React.FC<{
  title: string;
  rows: DnsDomainCount[];
  metricMode: 'count' | 'nxdomain' | 'latency' | 'failure';
  selectedDomain: string | null;
  onSelectDomain: (domain: string) => void;
}> = ({ title, rows, metricMode, selectedDomain, onSelectDomain }) => (
  <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5">
    <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num">
      {title}
    </h4>
    {rows.length === 0 ? (
      <div className="text-xs font-mono-num text-slate-500 py-4 text-center">
        No matching domain observations in this window.
      </div>
    ) : (
      <div className="space-y-1.5 max-h-64 overflow-y-auto">
        {rows.map((row) => (
          <button
            key={`${title}-${row.domain}`}
            type="button"
            onClick={() => onSelectDomain(row.domain)}
            className={`w-full px-2.5 py-1.5 rounded border text-left text-xs font-mono-num flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              selectedDomain === row.domain
                ? 'bg-[#162230] border-cyan-500/40 text-cyan-200'
                : 'bg-[#080B10] border-[#141E28] hover:border-[#1A2633] text-slate-200'
            }`}
          >
            <span className="truncate text-cyan-300">{row.domain}</span>
            <span className="text-[11px] text-slate-300 shrink-0">
              {metricMode === 'count' && `${row.count}x`}
              {metricMode === 'nxdomain' && `${row.nxdomainCount} NXDOMAIN`}
              {metricMode === 'latency' &&
                (row.avgResponseTimeMs != null ? `${row.avgResponseTimeMs.toFixed(1)} ms` : '—')}
              {metricMode === 'failure' &&
                `${row.failureCount} fail · ${row.timeoutCount} timeout`}
            </span>
          </button>
        ))}
      </div>
    )}
  </div>
);

export const DnsDomainAnalytics: React.FC<DnsDomainAnalyticsProps> = ({
  analytics,
  windowValue,
  selectedDomain,
  selectedDomainDetails,
  onChangeWindow,
  onSelectDomain,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Globe className="w-3.5 h-3.5 text-teal-400" />
            <span>Domain &amp; TLD Resolution Analytics</span>
          </h3>
          <p className="text-[11px] font-mono-num text-slate-400 mt-0.5">
            {analytics?.uniqueDomains ?? 0} unique domain(s) across{' '}
            {analytics?.totalQueries ?? 0} observed quer{(analytics?.totalQueries ?? 0) === 1 ? 'y' : 'ies'}
          </p>
        </div>

        <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onChangeWindow(w)}
              className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer ${
                windowValue === w
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {w}
            </button>
          ))}
        </div>
      </div>

      {analytics?.notice && (
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5 text-[11px] font-mono-num text-slate-400 flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
          <span>{analytics.notice}</span>
        </div>
      )}

      {/* Selected Domain Details Drawer */}
      {selectedDomain && (
        <div className="bg-[#0B1118] border border-cyan-500/30 rounded-lg p-4 space-y-3">
          <div className="flex items-start justify-between gap-3 border-b border-[#141E28] pb-2.5">
            <div>
              <div className="text-[10px] font-mono-num text-cyan-400 uppercase tracking-wider">
                Selected Domain Inspection
              </div>
              <h4 className="text-sm font-bold font-mono-num text-slate-100 break-all">
                {selectedDomainDetails?.domain ?? selectedDomain}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => onSelectDomain(null)}
              aria-label="Close selected domain details"
              className="p-1 rounded bg-[#080B10] border border-[#1A2633] text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selectedDomainDetails ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs font-mono-num">
                <div className="bg-[#080B10] border border-[#1A2633] rounded p-2">
                  <div className="text-[10px] text-slate-400">Queries</div>
                  <div className="text-slate-100 font-semibold">{selectedDomainDetails.totalQueries}</div>
                </div>
                <div className="bg-[#080B10] border border-[#1A2633] rounded p-2">
                  <div className="text-[10px] text-slate-400">Success / Fail / Timeout</div>
                  <div className="text-slate-100 font-semibold">
                    {selectedDomainDetails.successCount} / {selectedDomainDetails.failureCount} /{' '}
                    {selectedDomainDetails.timeoutCount}
                  </div>
                </div>
                <div className="bg-[#080B10] border border-[#1A2633] rounded p-2">
                  <div className="text-[10px] text-slate-400">Avg RTT</div>
                  <div className="text-cyan-300 font-semibold">
                    {selectedDomainDetails.avgResponseTimeMs != null
                      ? `${selectedDomainDetails.avgResponseTimeMs.toFixed(1)} ms`
                      : '—'}
                  </div>
                </div>
                <div className="bg-[#080B10] border border-[#1A2633] rounded p-2">
                  <div className="text-[10px] text-slate-400">First Seen</div>
                  <div className="text-slate-200">
                    {selectedDomainDetails.firstSeenMs
                      ? new Date(selectedDomainDetails.firstSeenMs).toLocaleTimeString([], {
                          hour12: false,
                        })
                      : '—'}
                  </div>
                </div>
                <div className="bg-[#080B10] border border-[#1A2633] rounded p-2">
                  <div className="text-[10px] text-slate-400">Last Seen</div>
                  <div className="text-slate-200">
                    {selectedDomainDetails.lastSeenMs
                      ? new Date(selectedDomainDetails.lastSeenMs).toLocaleTimeString([], {
                          hour12: false,
                        })
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono-num">
                <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
                  <div className="text-slate-400 uppercase text-[10px] mb-1">
                    Observed Record Types
                  </div>
                  <div className="text-slate-200">
                    {selectedDomainDetails.queryTypes.length > 0
                      ? selectedDomainDetails.queryTypes
                          .map((t) => `${t.queryType} (${t.count})`)
                          .join(', ')
                      : '—'}
                  </div>
                </div>
                <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
                  <div className="text-slate-400 uppercase text-[10px] mb-1">
                    Resolved IPs / Servers Used
                  </div>
                  <div className="text-slate-200 break-all">
                    {selectedDomainDetails.resolvedIps.length > 0
                      ? selectedDomainDetails.resolvedIps.join(', ')
                      : 'No A/AAAA answers'}
                    {selectedDomainDetails.dnsServersUsed.length > 0
                      ? ` · via ${selectedDomainDetails.dnsServersUsed.join(', ')}`
                      : ''}
                  </div>
                </div>
              </div>
              <p className="text-[11px] font-mono-num text-slate-400">
                {selectedDomainDetails.observationNote}
              </p>
            </>
          ) : (
            <div className="text-xs font-mono-num text-slate-400">Loading domain details...</div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4">
        <DomainListCard
          title="Most Frequently Queried"
          rows={analytics?.topDomains ?? []}
          metricMode="count"
          selectedDomain={selectedDomain}
          onSelectDomain={(d) => onSelectDomain(d)}
        />
        <DomainListCard
          title="NXDOMAIN Responses"
          rows={analytics?.nxdomainDomains ?? []}
          metricMode="nxdomain"
          selectedDomain={selectedDomain}
          onSelectDomain={(d) => onSelectDomain(d)}
        />
        <DomainListCard
          title="Slowest Domains"
          rows={analytics?.slowDomains ?? []}
          metricMode="latency"
          selectedDomain={selectedDomain}
          onSelectDomain={(d) => onSelectDomain(d)}
        />
        <DomainListCard
          title="Repeated Failures / Timeouts"
          rows={analytics?.failingDomains ?? []}
          metricMode="failure"
          selectedDomain={selectedDomain}
          onSelectDomain={(d) => onSelectDomain(d)}
        />
      </div>

      {/* Top TLDs */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5">
        <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num">
          Top-Level Domains (TLDs)
        </h4>
        {(analytics?.topTlds ?? []).length === 0 ? (
          <div className="text-xs font-mono-num text-slate-500">No TLDs observed yet.</div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {(analytics?.topTlds ?? []).map((t) => (
              <span
                key={t.tld}
                className="px-2.5 py-1 rounded bg-[#080B10] border border-[#1A2633] text-xs font-mono-num text-slate-200"
              >
                .{t.tld}{' '}
                <span className="text-cyan-300">
                  {t.count} ({t.percent.toFixed(1)}%)
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
