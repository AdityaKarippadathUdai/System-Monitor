import React, { useMemo } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, EyeOff, Search, Wifi } from 'lucide-react';
import { WifiBand, WifiNetwork, WifiSecurity, WifiSortField } from '../../../types/wifi';
import { WifiSecurityBadge } from './WifiSecurityBadge';

interface WifiNetworkTableProps {
  networks: WifiNetwork[];
  selectedNetworkId: string | null;
  searchQuery: string;
  bandFilter: 'all' | WifiBand;
  securityFilter: 'all' | WifiSecurity;
  sortField: WifiSortField;
  sortOrder: 'asc' | 'desc';
  onSearchChange: (q: string) => void;
  onBandFilterChange: (b: 'all' | WifiBand) => void;
  onSecurityFilterChange: (s: 'all' | WifiSecurity) => void;
  onSortChange: (field: WifiSortField) => void;
  onSelectNetwork: (id: string) => void;
}

export const WifiNetworkTable: React.FC<WifiNetworkTableProps> = ({
  networks,
  selectedNetworkId,
  searchQuery,
  bandFilter,
  securityFilter,
  sortField,
  sortOrder,
  onSearchChange,
  onBandFilterChange,
  onSecurityFilterChange,
  onSortChange,
  onSelectNetwork,
}) => {
  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = networks.filter((n) => {
      if (bandFilter !== 'all' && n.band !== bandFilter) return false;
      if (securityFilter !== 'all' && n.security !== securityFilter) return false;
      if (q) {
        const hay = `${n.ssid} ${n.bssid ?? ''} ${n.vendor} ${n.securityLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = sortOrder === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'signal': {
          const sa = a.rssiDbm ?? (a.signalPercent !== null ? a.signalPercent - 120 : -999);
          const sb = b.rssiDbm ?? (b.signalPercent !== null ? b.signalPercent - 120 : -999);
          cmp = sa - sb;
          break;
        }
        case 'ssid':
          cmp = a.ssid.toLowerCase().localeCompare(b.ssid.toLowerCase());
          break;
        case 'channel':
          cmp = (a.channel ?? 0) - (b.channel ?? 0);
          break;
        case 'frequency':
          cmp = (a.frequencyMhz ?? 0) - (b.frequencyMhz ?? 0);
          break;
        case 'band':
          cmp = a.bandLabel.localeCompare(b.bandLabel);
          break;
        case 'security':
          cmp = a.securityLabel.localeCompare(b.securityLabel);
          break;
      }
      if (cmp !== 0) return cmp * dir;
      if (a.connected !== b.connected) return a.connected ? -1 : 1;
      return a.ssid.toLowerCase().localeCompare(b.ssid.toLowerCase());
    });
  }, [networks, searchQuery, bandFilter, securityFilter, sortField, sortOrder]);

  const renderSortIcon = (field: WifiSortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-500" />;
    return sortOrder === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-cyan-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-cyan-400" />
    );
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      {/* Header & Filters */}
      <div className="px-4 py-3 border-b border-[#1A2633] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wifi className="w-4 h-4 text-cyan-400 shrink-0" />
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num">
            Nearby Access Points ({filteredAndSorted.length}
            {filteredAndSorted.length !== networks.length ? ` of ${networks.length}` : ''})
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search SSID, BSSID, vendor..."
              className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-2.5 py-1 text-xs text-slate-200 font-mono-num w-52"
            />
          </div>

          <select
            value={bandFilter}
            onChange={(e) => onBandFilterChange(e.target.value as 'all' | WifiBand)}
            aria-label="Filter by frequency band"
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2 py-1 text-xs text-slate-200 font-mono-num"
          >
            <option value="all">Band: All</option>
            <option value="2.4ghz">2.4 GHz</option>
            <option value="5ghz">5 GHz</option>
            <option value="6ghz">6 GHz</option>
          </select>

          <select
            value={securityFilter}
            onChange={(e) => onSecurityFilterChange(e.target.value as 'all' | WifiSecurity)}
            aria-label="Filter by security protocol"
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2 py-1 text-xs text-slate-200 font-mono-num"
          >
            <option value="all">Security: All</option>
            <option value="wpa3">WPA3</option>
            <option value="wpa2_wpa3">WPA2 / WPA3</option>
            <option value="wpa2">WPA2</option>
            <option value="enterprise">Enterprise (802.1X)</option>
            <option value="wpa">WPA</option>
            <option value="wep">WEP</option>
            <option value="open">Open</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto max-h-[420px]">
        <table className="w-full text-left border-collapse">
          <thead className="bg-[#080B10] border-b border-[#1A2633] sticky top-0 z-10 text-[11px] font-mono-num uppercase text-slate-400">
            <tr>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange('ssid')}
                  className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                >
                  <span>SSID / BSSID</span>
                  {renderSortIcon('ssid')}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange('signal')}
                  className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                >
                  <span>Signal</span>
                  {renderSortIcon('signal')}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange('channel')}
                  className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                >
                  <span>Channel</span>
                  {renderSortIcon('channel')}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange('frequency')}
                  className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                >
                  <span>Frequency</span>
                  {renderSortIcon('frequency')}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange('band')}
                  className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                >
                  <span>Band / PHY</span>
                  {renderSortIcon('band')}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onSortChange('security')}
                  className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                >
                  <span>Security</span>
                  {renderSortIcon('security')}
                </button>
              </th>
              <th className="px-3 py-2.5">Vendor (OUI)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#141E28] text-xs font-mono-num">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  {networks.length === 0
                    ? 'No nearby access points scanned yet. Click Scan Now to probe surrounding radios.'
                    : 'No access points match the active search/filter criteria.'}
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((net) => {
                const isSelected = net.id === selectedNetworkId;
                return (
                  <tr
                    key={net.id}
                    onClick={() => onSelectNetwork(net.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#162230] text-slate-100'
                        : 'hover:bg-[#101720] text-slate-300'
                    }`}
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        {net.hiddenSsid && (
                          <span title="Hidden SSID">
                            <EyeOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          </span>
                        )}
                        <span className="font-semibold text-slate-100 truncate max-w-[200px]">
                          {net.ssid}
                        </span>
                        {net.connected && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-300 shrink-0">
                            Connected
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {net.bssid || 'BSSID Unavailable'}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="text-slate-100 font-semibold">
                        {net.signalPercent !== null ? `${net.signalPercent}%` : 'N/A'}
                        {net.rssiDbm !== null ? ` · ${net.rssiDbm} dBm` : ''}
                      </div>
                      <div className="text-[10px] text-slate-400">{net.signalQualityLabel}</div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div>{net.channel !== null ? `Ch ${net.channel}` : 'Unavailable'}</div>
                      {net.channelWidthMhz && (
                        <div className="text-[10px] text-slate-400">{net.channelWidthMhz} MHz</div>
                      )}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {net.frequencyMhz !== null ? `${net.frequencyMhz} MHz` : 'Unavailable'}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div>{net.bandLabel}</div>
                      <div className="text-[10px] text-slate-400">{net.standardLabel}</div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <WifiSecurityBadge security={net.security} label={net.securityLabel} />
                    </td>

                    <td className="px-3 py-2.5 max-w-[180px]">
                      <div className="truncate text-slate-300" title={net.vendor}>
                        {net.vendor}
                      </div>
                      {net.macRandomizedOrLocal && (
                        <div className="text-[10px] text-amber-300">Local / Randomized</div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
