import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import {
  DeviceCategory,
  DeviceFilter,
  DeviceSortField,
  NetworkDevice,
} from '../../../types/devices';
import {
  CATEGORY_LABELS,
  formatRtt,
  formatShortTime,
  ipv4SortKey,
  statusDotClass,
  statusTextClass,
} from './deviceFormatters';

interface DeviceTableProps {
  devices: NetworkDevice[];
  filter: DeviceFilter;
  selectedDeviceId: string | null;
  selectedIds: string[];
  onFilterChange: (patch: Partial<DeviceFilter>) => void;
  onSortChange: (field: DeviceSortField) => void;
  onSelectDevice: (deviceId: string) => void;
  onToggleRowSelect: (deviceId: string) => void;
  onToggleTrust: (device: NetworkDevice) => void;
  onToggleFavorite: (device: NetworkDevice) => void;
}

const PAGE_SIZE = 25;

export const DeviceTable: React.FC<DeviceTableProps> = ({
  devices,
  filter,
  selectedDeviceId,
  selectedIds,
  onFilterChange,
  onSortChange,
  onSelectDevice,
  onToggleRowSelect,
  onToggleTrust,
  onToggleFavorite,
}) => {
  const [page, setPage] = useState(1);

  const filteredDevices = useMemo(() => {
    const q = (filter.search || '').trim().toLowerCase();
    const list = devices.filter((dev) => {
      if (filter.status && filter.status !== 'all' && dev.availability.status !== filter.status) {
        return false;
      }
      if (
        filter.category &&
        filter.category !== 'all' &&
        dev.identity.effectiveCategory !== filter.category
      ) {
        return false;
      }
      switch (filter.trustFilter) {
        case 'trusted':
          if (!dev.isTrusted) return false;
          break;
        case 'unknown':
          if (!dev.isUnknown) return false;
          break;
        case 'ignored':
          if (!dev.isIgnored) return false;
          break;
        case 'new':
          if (!dev.isNew) return false;
          break;
        case 'ip_changed':
          if (!dev.ipChangedRecently) return false;
          break;
        case 'favorites':
          if (!dev.isFavorite) return false;
          break;
        default:
          break;
      }
      if (q) {
        const hay = [
          dev.displayName,
          dev.identity.customName,
          dev.identity.resolvedHostname,
          dev.network.ipv4Address,
          dev.network.ipv6Address,
          dev.identity.macAddress,
          dev.identity.vendor,
          dev.identity.effectiveCategory,
          dev.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortBy = filter.sortBy || 'ip';
    const dir = filter.sortOrder === 'desc' ? -1 : 1;

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') {
        cmp = a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase());
      } else if (sortBy === 'ip') {
        cmp = ipv4SortKey(a.network.ipv4Address) - ipv4SortKey(b.network.ipv4Address);
      } else if (sortBy === 'last_seen') {
        cmp = a.lastSeenMs - b.lastSeenMs;
      } else if (sortBy === 'response_time') {
        const ra = a.availability.lastResponseMs ?? Number.MAX_SAFE_INTEGER;
        const rb = b.availability.lastResponseMs ?? Number.MAX_SAFE_INTEGER;
        cmp = ra - rb;
      }
      return cmp * dir;
    });
  }, [devices, filter]);

  const totalPages = Math.max(1, Math.ceil(filteredDevices.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = filteredDevices.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const renderSortIcon = (field: DeviceSortField) => {
    if (filter.sortBy !== field) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
    return filter.sortOrder === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-cyan-500" />
    ) : (
      <ArrowDown className="w-3 h-3 text-cyan-500" />
    );
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter.search || ''}
            onChange={(e) => {
              setPage(1);
              onFilterChange({ search: e.target.value });
            }}
            placeholder="Search name, IP, MAC, vendor, or notes..."
            className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by status"
            value={filter.status || 'all'}
            onChange={(e) => {
              setPage(1);
              onFilterChange({ status: e.target.value });
            }}
            className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-200"
          >
            <option value="all">Status: All</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
            <option value="unknown">Unknown</option>
          </select>

          <select
            aria-label="Filter by category"
            value={filter.category || 'all'}
            onChange={(e) => {
              setPage(1);
              onFilterChange({ category: e.target.value });
            }}
            className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-200"
          >
            <option value="all">Category: All</option>
            {(Object.keys(CATEGORY_LABELS) as DeviceCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by trust or state"
            value={filter.trustFilter || 'all'}
            onChange={(e) => {
              setPage(1);
              onFilterChange({ trustFilter: e.target.value as DeviceFilter['trustFilter'] });
            }}
            className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-200"
          >
            <option value="all">Tag: All Devices</option>
            <option value="trusted">Trusted</option>
            <option value="unknown">Unknown Devices</option>
            <option value="new">New Devices</option>
            <option value="ip_changed">Changed IP</option>
            <option value="favorites">Favorites</option>
            <option value="ignored">Ignored</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1A2633] text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
              <th className="py-2 px-2 w-7">Sel</th>
              <th className="py-2 px-2">
                <button
                  type="button"
                  onClick={() => onSortChange('name')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-200"
                >
                  <span>Device</span>
                  {renderSortIcon('name')}
                </button>
              </th>
              <th className="py-2 px-2">
                <button
                  type="button"
                  onClick={() => onSortChange('ip')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-200"
                >
                  <span>IP Address</span>
                  {renderSortIcon('ip')}
                </button>
              </th>
              <th className="py-2 px-2">MAC &amp; Vendor</th>
              <th className="py-2 px-2">Category</th>
              <th className="py-2 px-2">Status</th>
              <th className="py-2 px-2 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('response_time')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-200"
                >
                  <span>RTT</span>
                  {renderSortIcon('response_time')}
                </button>
              </th>
              <th className="py-2 px-2 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('last_seen')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-200"
                >
                  <span>Last Seen</span>
                  {renderSortIcon('last_seen')}
                </button>
              </th>
              <th className="py-2 px-2 text-right">Flags</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A2633]">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-xs font-mono-num text-slate-400">
                  {devices.length === 0
                    ? 'No local devices recorded yet. Click "Start Discovery" to scan the active local subnet.'
                    : 'No discovered devices match the active filters.'}
                </td>
              </tr>
            ) : (
              visibleRows.map((dev) => {
                const isSelectedRow = selectedDeviceId === dev.id;
                const isChecked = selectedIds.includes(dev.id);
                return (
                  <tr
                    key={dev.id}
                    onClick={() => onSelectDevice(dev.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelectedRow
                        ? 'bg-cyan-500/10'
                        : 'hover:bg-[#101720]'
                    } ${dev.isIgnored ? 'opacity-60' : ''}`}
                  >
                    <td
                      className="py-2.5 px-2"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleRowSelect(dev.id);
                      }}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${dev.displayName}`}
                        checked={isChecked}
                        onChange={() => {}}
                        className="accent-cyan-500 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2 min-w-[170px]">
                      <div className="font-semibold text-slate-100 truncate max-w-[230px]">
                        {dev.displayName}
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-400 truncate max-w-[230px]">
                        {dev.network.isGateway
                          ? 'Default Gateway'
                          : dev.network.isLocalHost
                          ? 'This Computer'
                          : dev.identity.resolvedHostname || dev.network.discoverySource}
                        {dev.isNew ? ' · New' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono-num text-slate-200 whitespace-nowrap">
                      <div>{dev.network.ipv4Address || dev.network.ipv6Address || '—'}</div>
                      {dev.ipChangedRecently && (
                        <div className="text-[10px] text-violet-600 dark:text-violet-300">
                          IP changed
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 min-w-[170px]">
                      <div className="font-mono-num text-slate-200">
                        {dev.identity.macAddress || 'Unavailable'}
                        {dev.identity.macRandomized ? (
                          <span className="ml-1.5 text-[10px] text-amber-600 dark:text-amber-300">
                            (Rand)
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                        {dev.identity.vendor}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-300 whitespace-nowrap">
                      {CATEGORY_LABELS[dev.identity.effectiveCategory]}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 font-mono-num ${statusTextClass(dev.availability.status)}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass(dev.availability.status)}`} />
                        <span className="capitalize">{dev.availability.status}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-slate-200 whitespace-nowrap">
                      {formatRtt(dev.availability.lastResponseMs)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-slate-400 whitespace-nowrap">
                      {formatShortTime(dev.lastSeenMs)}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleTrust(dev)}
                          title={dev.isTrusted ? 'Trusted (click to clear)' : 'Mark as Trusted'}
                          className={`p-1 rounded cursor-pointer ${
                            dev.isTrusted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(dev)}
                          title={dev.isFavorite ? 'Remove Favorite' : 'Mark Favorite'}
                          className={`p-1 rounded cursor-pointer ${
                            dev.isFavorite
                              ? 'text-amber-500'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {filteredDevices.length > PAGE_SIZE && (
        <div className="pt-2 border-t border-[#1A2633] flex items-center justify-between text-[11px] font-mono-num text-slate-400">
          <span>
            Showing {(safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredDevices.length)} of {filteredDevices.length} devices
          </span>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2 py-1 rounded bg-[#101720] border border-[#1A2633] disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span>
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2 py-1 rounded bg-[#101720] border border-[#1A2633] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
