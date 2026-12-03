import React, { useMemo, useState } from 'react';
import {
  Network,
  Wifi,
  Radio,
  Shield,
  Cpu,
  Globe,
  CheckCircle2,
  XCircle,
  Activity,
  Play,
  Layers,
  Search,
  ChevronRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import { BandwidthUnit, NetworkInterface } from '../../types/network';
import { PingResult } from '../../types/system';
import { formatBandwidthRate, formatBytes } from '../../utils/formatters';
import { systemMonitorService } from '../../services/systemMonitor';

interface NetworkInterfacesPanelProps {
  interfaces: NetworkInterface[];
  selectedInterface: string;
  activeInterface: string;
  includeVirtual: boolean;
  unit: BandwidthUnit;
  onSelectInterface: (iface: string) => void;
  onToggleIncludeVirtual: (include: boolean) => void;
  onInspectInterface: (iface: string) => void;
}

const PRESET_TARGETS = ['1.1.1.1', '8.8.8.8', 'google.com', 'localhost'];

function getInterfaceIcon(type: NetworkInterface['type']) {
  switch (type) {
    case 'wifi':
      return <Wifi className="w-4 h-4 text-cyan-400" />;
    case 'ethernet':
      return <Radio className="w-4 h-4 text-emerald-400" />;
    case 'vpn':
      return <Shield className="w-4 h-4 text-purple-400" />;
    case 'virtual':
      return <Cpu className="w-4 h-4 text-amber-400" />;
    default:
      return <Globe className="w-4 h-4 text-sky-400" />;
  }
}

export const NetworkInterfacesPanel: React.FC<NetworkInterfacesPanelProps> = ({
  interfaces,
  selectedInterface,
  activeInterface,
  includeVirtual,
  unit,
  onSelectInterface,
  onToggleIncludeVirtual,
  onInspectInterface,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [pingTarget, setPingTarget] = useState('1.1.1.1');
  const [pingResult, setPingResult] = useState<PingResult | null>(null);
  const [isPinging, setIsPinging] = useState(false);

  const handlePing = async (targetOverride?: string) => {
    const target = (targetOverride ?? pingTarget).trim();
    if (!target || isPinging) return;
    setIsPinging(true);
    try {
      const res = await systemMonitorService.pingTarget(target);
      setPingResult(res);
    } finally {
      setIsPinging(false);
    }
  };

  const visiblePool = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return interfaces.filter((iface) => {
      if (!includeVirtual && iface.type === 'virtual') return false;
      if (!q) return true;
      return (
        iface.name.toLowerCase().includes(q) ||
        iface.displayName.toLowerCase().includes(q) ||
        iface.type.toLowerCase().includes(q) ||
        (iface.ip4 && iface.ip4.toLowerCase().includes(q)) ||
        (iface.ip6 && iface.ip6.toLowerCase().includes(q)) ||
        (iface.mac && iface.mac.toLowerCase().includes(q))
      );
    });
  }, [interfaces, includeVirtual, searchQuery]);

  const aggregateEligible = interfaces.filter(
    (i) => i.isUp && i.type !== 'loopback' && (includeVirtual || i.type !== 'virtual')
  );
  const allRxSpeed = aggregateEligible.reduce((acc, i) => acc + i.rxSpeedBytesSec, 0);
  const allTxSpeed = aggregateEligible.reduce((acc, i) => acc + i.txSpeedBytesSec, 0);
  const virtualCount = interfaces.filter((i) => i.type === 'virtual').length;

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      {/* Header + Search + Virtual Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Network className="w-3.5 h-3.5 text-blue-400" />
            Network Interface Manager ({visiblePool.length}
            {visiblePool.length !== interfaces.length ? ` / ${interfaces.length}` : ''})
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Inspect full adapter metadata or scope the overview dashboard to a single link
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search adapter, IP, MAC, type..."
              className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 font-mono-num"
            />
          </div>

          <button
            type="button"
            onClick={() => onToggleIncludeVirtual(!includeVirtual)}
            className={`px-2.5 py-1.5 rounded border text-[11px] font-mono-num inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              includeVirtual
                ? 'bg-[#101720] border-[#1A2633] text-slate-200 hover:border-cyan-500/50'
                : 'bg-[#162230] border-cyan-500/40 text-cyan-300'
            }`}
            title="Include or exclude virtual interfaces (docker, veth, virbr, hyper-v) from totals"
          >
            {includeVirtual ? (
              <Eye className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>
              {includeVirtual ? `Virtual Included (${virtualCount})` : `Virtual Hidden (${virtualCount})`}
            </span>
          </button>
        </div>
      </div>

      {/* Interface Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 font-mono-num text-xs">
        {/* All Interfaces Option Card */}
        <div
          className={`bg-[#101720] border rounded-lg p-3 flex flex-col justify-between space-y-2.5 transition-colors ${
            selectedInterface === 'all'
              ? 'border-cyan-500/60 bg-[#121D29]'
              : 'border-[#1A2633]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded bg-[#0B1118] border border-[#1A2633] shrink-0">
                <Layers className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-slate-100 truncate">All Interfaces</div>
                <div className="text-[10px] text-slate-400 truncate">
                  {aggregateEligible.length} active · Excludes loopback
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectInterface('all')}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border ${
                selectedInterface === 'all'
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-[#080B10] text-slate-300 border-[#1A2633] hover:border-cyan-500/40'
              }`}
            >
              {selectedInterface === 'all' ? 'Active Scope' : 'Use Scope'}
            </button>
          </div>

          <div className="bg-[#080B10] p-2 rounded border border-[#14202c] space-y-1 text-[11px]">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Primary Link:</span>
              <span className="text-slate-200 font-semibold truncate">{activeInterface || 'N/A'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Virtual Links:</span>
              <span className="text-slate-300">{includeVirtual ? 'Included' : 'Excluded'}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-400 pt-1 border-t border-[#14202c]">
            <div>
              RX:{' '}
              <span className="text-emerald-400 font-semibold">
                {formatBandwidthRate(allRxSpeed, unit)}
              </span>
            </div>
            <div className="text-right">
              TX:{' '}
              <span className="text-sky-400 font-semibold">
                {formatBandwidthRate(allTxSpeed, unit)}
              </span>
            </div>
          </div>
        </div>

        {/* Individual Interfaces */}
        {visiblePool.length === 0 ? (
          <div className="md:col-span-1 xl:col-span-3 bg-[#101720] border border-dashed border-[#1A2633] rounded-lg p-6 flex items-center justify-center text-slate-500">
            No network interfaces match "{searchQuery}".
          </div>
        ) : (
          visiblePool.map((iface) => {
            const isSelected = selectedInterface === iface.name;
            const isDefault = iface.name === activeInterface;

            return (
              <div
                key={iface.name}
                className={`bg-[#101720] border rounded-lg p-3 flex flex-col justify-between space-y-2.5 transition-colors ${
                  isSelected
                    ? 'border-cyan-500/60 bg-[#121D29]'
                    : iface.isUp
                    ? 'border-[#1A2633] hover:border-slate-600'
                    : 'border-[#141E28] opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectInterface(iface.name)}
                    className="flex items-center gap-2 min-w-0 text-left group cursor-pointer"
                    title="Open Interface Details"
                  >
                    <div className="p-1.5 rounded bg-[#0B1118] border border-[#1A2633] shrink-0">
                      {getInterfaceIcon(iface.type)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-slate-100 group-hover:text-cyan-300 truncate">
                          {iface.name}
                        </span>
                        <ChevronRight className="w-3 h-3 text-slate-500 group-hover:text-cyan-400 shrink-0" />
                        {isDefault && (
                          <span className="text-[10px] text-sky-400 font-medium shrink-0">Primary</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate" title={iface.displayName}>
                        {iface.type.toUpperCase()}
                        {iface.speedMbps ? ` · ${iface.speedMbps} Mbps` : ''}
                        {iface.mtu ? ` · MTU ${iface.mtu}` : ''}
                      </div>
                    </div>
                  </button>

                  {iface.isUp ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> UP
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 shrink-0">
                      <XCircle className="w-3 h-3" /> DOWN
                    </span>
                  )}
                </div>

                <div className="bg-[#080B10] p-2 rounded border border-[#14202c] space-y-1 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 shrink-0">IPv4:</span>
                    <span className="text-slate-200 font-semibold truncate">{iface.ip4 || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 shrink-0">IPv6:</span>
                    <span className="text-slate-300 text-[10px] truncate" title={iface.ip6 || 'N/A'}>
                      {iface.ip6 || 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 shrink-0">MAC:</span>
                    <span className="text-slate-400 text-[10px] truncate">{iface.mac || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 shrink-0">Bytes:</span>
                    <span className="text-slate-300 text-[10px] truncate">
                      {formatBytes(iface.rxBytesTotal)} / {formatBytes(iface.txBytesTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 shrink-0">Pkts / Err:</span>
                    <span className="text-slate-400 text-[10px] truncate">
                      {iface.rxPackets != null && iface.txPackets != null
                        ? `${(iface.rxPackets + iface.txPackets).toLocaleString()} pkts`
                        : 'N/A'}
                      {' · '}
                      {(iface.rxErrors ?? 0) + (iface.txErrors ?? 0) + (iface.rxDropped ?? 0) + (iface.txDropped ?? 0)} err/drop
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 pt-1 border-t border-[#14202c]">
                  <div className="truncate">
                    <span className="text-emerald-400 font-semibold">
                      {formatBandwidthRate(iface.rxSpeedBytesSec, unit)}
                    </span>
                    {' / '}
                    <span className="text-sky-400 font-semibold">
                      {formatBandwidthRate(iface.txSpeedBytesSec, unit)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectInterface(iface.name)}
                      className={`px-2 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-semibold'
                          : 'bg-[#080B10] text-slate-300 border-[#1A2633] hover:border-cyan-500/40'
                      }`}
                    >
                      {isSelected ? 'Scoped' : 'Scope'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectInterface(iface.name)}
                      className="px-2 py-0.5 rounded border bg-[#080B10] text-cyan-300 border-[#1A2633] hover:border-cyan-500/50 cursor-pointer whitespace-nowrap"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Preserved Configurable Latency Monitor */}
      <div className="bg-[#101720] border border-[#14202c] rounded-lg p-3 font-mono-num text-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            <span>Latency Monitor (Configurable Ping Target)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_TARGETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setPingTarget(preset);
                  void handlePing(preset);
                }}
                className={`px-2 py-0.5 rounded text-[10px] border transition-colors cursor-pointer ${
                  pingTarget === preset
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    : 'bg-[#080B10] text-slate-400 border-[#1A2633] hover:text-slate-200'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={pingTarget}
            onChange={(e) => setPingTarget(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handlePing();
            }}
            placeholder="Hostname or IP (e.g. 1.1.1.1)"
            className="flex-1 min-w-[180px] bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="button"
            onClick={() => void handlePing()}
            disabled={isPinging}
            className="px-3 py-1.5 rounded bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className={`w-3 h-3 ${isPinging ? 'animate-spin' : ''}`} />
            <span>{isPinging ? 'Probing...' : 'Ping Target'}</span>
          </button>

          {pingResult && (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-[#080B10] border border-[#1A2633]">
              <span
                className={`w-2 h-2 rounded-full ${
                  pingResult.reachable ? 'bg-emerald-400' : 'bg-red-400'
                }`}
              />
              <span className="text-slate-300">{pingResult.target}:</span>
              <span className={pingResult.reachable ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                {pingResult.latencyMs != null ? `${pingResult.latencyMs} ms` : 'Unreachable'}
              </span>
              <span className="text-[10px] text-slate-500">({pingResult.method})</span>
            </div>
          )}
        </div>
        {pingResult && !pingResult.reachable && pingResult.error && (
          <div className="text-[10px] text-red-400/90">{pingResult.error}</div>
        )}
      </div>
    </div>
  );
};
