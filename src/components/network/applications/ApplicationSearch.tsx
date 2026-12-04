import React from 'react';
import { Search, Bell, ArrowUpDown } from 'lucide-react';
import { AppUsageSortField, AppUsageStatusFilter } from '../../../types/system';

interface ApplicationSearchProps {
  searchQuery: string;
  statusFilter: AppUsageStatusFilter;
  sortField: AppUsageSortField;
  sortOrder: 'asc' | 'desc';
  alertsCount: number;
  showAlertsPanel: boolean;
  onSearchChange: (query: string) => void;
  onFilterChange: (filter: AppUsageStatusFilter) => void;
  onSortFieldChange: (field: AppUsageSortField) => void;
  onToggleAlertsPanel: () => void;
}

const SORT_OPTIONS: { value: AppUsageSortField; label: string }[] = [
  { value: 'downloadSpeed', label: 'Sort: Download Speed' },
  { value: 'uploadSpeed', label: 'Sort: Upload Speed' },
  { value: 'totalTraffic', label: 'Sort: Total Usage' },
  { value: 'received', label: 'Sort: Received' },
  { value: 'transmitted', label: 'Sort: Transmitted' },
  { value: 'name', label: 'Sort: Application Name' },
  { value: 'pid', label: 'Sort: PID' },
  { value: 'status', label: 'Sort: Status' },
];

export const ApplicationSearch: React.FC<ApplicationSearchProps> = ({
  searchQuery,
  statusFilter,
  sortField,
  sortOrder,
  alertsCount,
  showAlertsPanel,
  onSearchChange,
  onFilterChange,
  onSortFieldChange,
  onToggleAlertsPanel,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {/* Search Box */}
      <div className="relative flex-1 min-w-[240px] max-w-md">
        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search application name, PID, path, protocol..."
          aria-label="Search network applications"
          className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 font-mono-num"
        />
      </div>

      {/* Filter, Sort & Alerts Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'active', label: 'Active' },
              { key: 'inactive', label: 'Inactive' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => onFilterChange(tab.key)}
              className={`px-2.5 py-1 text-[11px] font-mono-num rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === tab.key
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1">
          <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />
          <select
            value={sortField}
            onChange={(e) => onSortFieldChange(e.target.value as AppUsageSortField)}
            aria-label="Sort applications by"
            className="bg-transparent text-[11px] font-mono-num text-slate-200 focus:outline-none cursor-pointer"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#080B10] text-slate-200">
                {opt.label} ({sortField === opt.value ? sortOrder.toUpperCase() : 'DESC'})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onToggleAlertsPanel}
          className={`px-2.5 py-1.5 rounded border text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
            showAlertsPanel
              ? 'bg-[#162230] border-cyan-500/40 text-cyan-300'
              : alertsCount > 0
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
              : 'bg-[#101720] border-[#1A2633] text-slate-200 hover:border-cyan-500/40'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>Alerts{alertsCount > 0 ? ` (${alertsCount})` : ''}</span>
        </button>
      </div>
    </div>
  );
};
