import React, { useState } from 'react';
import { Filter, Search, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import {
  BpfValidationResult,
  PacketCapturePermissions,
  PacketCaptureStatus,
  PacketFilter,
} from '../../../types/packet';

interface PacketFiltersProps {
  displayFilter: PacketFilter;
  captureFilterDraft: string;
  bpfValidation: BpfValidationResult | null;
  permissions: PacketCapturePermissions | null;
  status: PacketCaptureStatus | null;
  onApplyDisplayFilter: (patch: Partial<PacketFilter>) => void;
  onResetDisplayFilter: () => void;
  onChangeCaptureFilterDraft: (expr: string) => void;
  onValidateCaptureFilter: () => void;
}

const PROTOCOL_FILTERS = ['ALL', 'TCP', 'UDP', 'ICMP', 'ICMPV6', 'ARP', 'DNS', 'HTTP', 'HTTPS', 'OTHER'];

const BPF_EXAMPLES = [
  'tcp port 443',
  'udp port 53',
  'host 1.1.1.1',
  'icmp or icmp6',
  'not port 22',
];

export const PacketFilters: React.FC<PacketFiltersProps> = ({
  displayFilter,
  captureFilterDraft,
  bpfValidation,
  permissions,
  status,
  onApplyDisplayFilter,
  onResetDisplayFilter,
  onChangeCaptureFilterDraft,
  onValidateCaptureFilter,
}) => {
  const [showAdvancedDisplay, setShowAdvancedDisplay] = useState(false);

  const activeProtocol = (displayFilter.protocol || 'ALL').toUpperCase();
  const activeDirection = (displayFilter.direction || 'all').toLowerCase();
  const activeFamily = (displayFilter.addressFamily || 'ALL').toUpperCase();
  const bpfSupported = Boolean(permissions?.bpfFilterSupported);

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      {/* Display Filters Section */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-mono-num text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-cyan-400" />
            <span>Display Filters</span>
            <span className="text-slate-500 normal-case">
              (Filters retained &amp; visible packets; does not drop OS capture)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvancedDisplay((v) => !v)}
              className="px-2 py-1 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-[11px] font-mono-num text-slate-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3 h-3 text-cyan-400" />
              <span>{showAdvancedDisplay ? 'Hide Endpoint Filters' : 'Endpoint & Port Filters'}</span>
            </button>
            <button
              type="button"
              onClick={onResetDisplayFilter}
              className="px-2 py-1 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-[11px] font-mono-num text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={displayFilter.search || ''}
              onChange={(e) => onApplyDisplayFilter({ search: e.target.value })}
              placeholder="Search IP, port, protocol, DNS domain, HTTP host, SNI..."
              aria-label="Search packets"
              className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-3 py-1.5 text-xs text-slate-200 font-mono-num"
            />
          </div>

          <select
            value={activeDirection}
            onChange={(e) => onApplyDisplayFilter({ direction: e.target.value })}
            aria-label="Filter by direction"
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
          >
            <option value="all">Direction: All</option>
            <option value="incoming">Incoming</option>
            <option value="outgoing">Outgoing</option>
            <option value="unknown">Unknown</option>
          </select>

          <select
            value={activeFamily}
            onChange={(e) => onApplyDisplayFilter({ addressFamily: e.target.value })}
            aria-label="Filter by IP version"
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
          >
            <option value="ALL">Family: All</option>
            <option value="IPV4">IPv4</option>
            <option value="IPV6">IPv6</option>
          </select>
        </div>

        {/* Protocol quick buttons */}
        <div className="flex flex-wrap items-center gap-1 bg-[#080B10] border border-[#1A2633] rounded p-1">
          {PROTOCOL_FILTERS.map((proto) => (
            <button
              key={proto}
              type="button"
              onClick={() => onApplyDisplayFilter({ protocol: proto })}
              className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                activeProtocol === proto
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {proto === 'ICMPV6' ? 'ICMPv6' : proto}
            </button>
          ))}
        </div>

        {showAdvancedDisplay && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
            <input
              type="text"
              value={displayFilter.sourceIp || ''}
              onChange={(e) => onApplyDisplayFilter({ sourceIp: e.target.value })}
              placeholder="Source IP (e.g. 192.168.1.)"
              className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
            />
            <input
              type="text"
              value={displayFilter.destinationIp || ''}
              onChange={(e) => onApplyDisplayFilter({ destinationIp: e.target.value })}
              placeholder="Destination IP"
              className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
            />
            <input
              type="number"
              min={1}
              max={65535}
              value={displayFilter.sourcePort ?? ''}
              onChange={(e) =>
                onApplyDisplayFilter({
                  sourcePort: e.target.value ? Number(e.target.value) : null,
                })
              }
              placeholder="Source Port"
              className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
            />
            <input
              type="number"
              min={1}
              max={65535}
              value={displayFilter.destinationPort ?? ''}
              onChange={(e) =>
                onApplyDisplayFilter({
                  destinationPort: e.target.value ? Number(e.target.value) : null,
                })
              }
              placeholder="Destination Port"
              className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
            />
          </div>
        )}
      </div>

      {/* Kernel BPF Capture Filter Section */}
      <div className="pt-2.5 border-t border-[#141E28] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-mono-num text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Capture Filter (BPF)</span>
            <span className="text-slate-500 normal-case">
              {bpfSupported
                ? '(Kernel-level filter via libpcap/Npcap; requires capture start/restart)'
                : '(Kernel BPF requires libpcap/Npcap; unavailable in AF_PACKET fallback)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {BPF_EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={!bpfSupported}
                onClick={() => onChangeCaptureFilterDraft(ex)}
                className={`px-2 py-0.5 rounded border text-[10px] font-mono-num whitespace-nowrap shrink-0 ${
                  bpfSupported
                    ? 'bg-[#080B10] hover:bg-[#101720] border-[#1A2633] text-slate-300 cursor-pointer'
                    : 'bg-[#080B10] border-[#1A2633] text-slate-600 cursor-not-allowed'
                }`}
              >
                {ex}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            disabled={!bpfSupported}
            value={captureFilterDraft}
            onChange={(e) => onChangeCaptureFilterDraft(e.target.value)}
            placeholder={
              bpfSupported
                ? 'Optional BPF expression (e.g. tcp port 443 or udp port 53)'
                : 'Kernel BPF capture filters unavailable in AF_PACKET fallback — use Display Filters above'
            }
            aria-label="BPF capture filter expression"
            className={`flex-1 min-w-[240px] bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-3 py-1.5 text-xs text-slate-200 font-mono-num ${
              !bpfSupported ? 'opacity-60 cursor-not-allowed' : ''
            }`}
          />
          <button
            type="button"
            disabled={!bpfSupported}
            onClick={onValidateCaptureFilter}
            className={`px-3 py-1.5 rounded border text-xs font-mono-num whitespace-nowrap shrink-0 ${
              bpfSupported
                ? 'bg-[#101720] hover:bg-[#16202C] border-[#1A2633] text-cyan-300 cursor-pointer'
                : 'bg-[#101720] border-[#1A2633] text-slate-500 cursor-not-allowed'
            }`}
          >
            Validate &amp; Stage BPF
          </button>
        </div>

        {bpfValidation && !bpfValidation.valid && bpfValidation.error && (
          <div className="text-xs font-mono-num text-red-400">{bpfValidation.error}</div>
        )}
        {status?.pendingBpfRestartRequired && (
          <div className="text-xs font-mono-num text-amber-300">
            Capture filter updated. Stop and restart capture for the new kernel BPF filter to take effect.
          </div>
        )}
      </div>
    </div>
  );
};
