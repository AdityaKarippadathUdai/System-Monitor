import React from 'react';
import { BarChart3 } from 'lucide-react';
import { DnsStatistics } from '../../../types/dns';

interface DnsResponseDistributionProps {
  statistics: DnsStatistics | null;
}

const BreakdownCard: React.FC<{
  title: string;
  items: { label: string; count: number; percent: number; barColor: string }[];
  emptyText: string;
}> = ({ title, items, emptyText }) => (
  <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
    <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
      <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
      <span>{title}</span>
    </h4>
    {items.length === 0 ? (
      <div className="text-xs font-mono-num text-slate-500 py-4 text-center">{emptyText}</div>
    ) : (
      <div className="space-y-2">
        {items.slice(0, 8).map((item) => (
          <div key={item.label} className="space-y-1 text-xs font-mono-num">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-200 font-semibold">{item.label}</span>
              <span className="text-slate-400">
                {item.count.toLocaleString()} ({item.percent.toFixed(1)}%)
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#080B10] rounded overflow-hidden">
              <div
                className={`h-full ${item.barColor} rounded`}
                style={{ width: `${Math.min(100, Math.max(2, item.percent))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

function rcodeBarColor(rcode: string): string {
  switch (rcode.toUpperCase()) {
    case 'NOERROR':
      return 'bg-emerald-500';
    case 'NXDOMAIN':
      return 'bg-orange-500';
    case 'SERVFAIL':
    case 'REFUSED':
      return 'bg-red-500';
    case 'TIMEOUT':
      return 'bg-amber-500';
    default:
      return 'bg-cyan-500';
  }
}

export const DnsResponseDistribution: React.FC<DnsResponseDistributionProps> = ({
  statistics,
}) => {
  const rcodes = (statistics?.rcodeBreakdown ?? []).map((r) => ({
    label: r.rcode,
    count: r.count,
    percent: r.percent,
    barColor: rcodeBarColor(r.rcode),
  }));

  const qtypes = (statistics?.queryTypeBreakdown ?? []).map((t) => ({
    label: t.queryType,
    count: t.count,
    percent: t.percent,
    barColor: 'bg-cyan-500',
  }));

  const transports = (statistics?.transportBreakdown ?? []).map((tr) => ({
    label: tr.transport,
    count: tr.count,
    percent: tr.percent,
    barColor: 'bg-teal-500',
  }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <BreakdownCard
        title="Response Codes (RCODE)"
        items={rcodes}
        emptyText="No DNS responses observed yet."
      />
      <BreakdownCard
        title="Query Record Types"
        items={qtypes}
        emptyText="No DNS query types observed yet."
      />
      <BreakdownCard
        title="Transport Distribution"
        items={transports}
        emptyText="No DNS transports observed yet."
      />
    </div>
  );
};
