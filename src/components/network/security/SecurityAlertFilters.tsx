import React from 'react';
import { Search } from 'lucide-react';
import { SecurityAlertFilter } from '../../../types/security';

interface Props {
  filter: SecurityAlertFilter;
  onChange: (patch: Partial<SecurityAlertFilter>) => void;
}

export const SecurityAlertFilters: React.FC<Props> = ({ filter, onChange }) => {
  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 flex flex-wrap items-center gap-2 text-xs font-mono-num">
      <div className="relative flex-1 min-w-[200px]">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={filter.search || ''}
          onChange={(e) => onChange({ search: e.target.value })}
          placeholder="Search process, IP, domain, or rule..."
          className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-2.5 py-1.5 text-slate-200"
        />
      </div>

      <select
        value={filter.severity || 'all'}
        onChange={(e) => onChange({ severity: e.target.value })}
        aria-label="Filter by severity"
        className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
      >
        <option value="all">Severity: All</option>
        <option value="critical">Critical</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
        <option value="informational">Informational</option>
      </select>

      <select
        value={filter.category || 'all'}
        onChange={(e) => onChange({ category: e.target.value })}
        aria-label="Filter by category"
        className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
      >
        <option value="all">Category: All</option>
        <option value="connection">Connection</option>
        <option value="port_service">Port / Service</option>
        <option value="dns">DNS</option>
        <option value="traffic_anomaly">Traffic Anomaly</option>
        <option value="endpoint">Endpoint</option>
        <option value="monitoring">Monitoring</option>
      </select>

      <select
        value={filter.status || 'all'}
        onChange={(e) => onChange({ status: e.target.value })}
        aria-label="Filter by alert status"
        className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
      >
        <option value="all">Status: All</option>
        <option value="active">Active Only</option>
        <option value="new">New</option>
        <option value="acknowledged">Acknowledged</option>
        <option value="investigating">Investigating</option>
        <option value="resolved">Resolved</option>
        <option value="ignored">Ignored</option>
      </select>
    </div>
  );
};
