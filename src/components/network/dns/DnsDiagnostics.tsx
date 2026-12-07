import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  HelpCircle,
  Play,
  XCircle,
} from 'lucide-react';
import {
  DnsDiagnosticItem,
  DnsDiagnosticsReport,
  DnsDiagnosticStatus,
  DnsServer,
} from '../../../types/dns';

interface DnsDiagnosticsProps {
  diagnostics: DnsDiagnosticsReport | null;
  knownServers: DnsServer[];
  isRunning: boolean;
  onRunDiagnostics: (targetServer?: string, testDomain?: string) => void;
}

function statusMeta(status: DnsDiagnosticStatus): {
  label: string;
  cls: string;
  Icon: React.FC<{ className?: string }>;
} {
  switch (status) {
    case 'passed':
      return {
        label: 'Passed',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        Icon: CheckCircle2,
      };
    case 'failed':
      return {
        label: 'Failed',
        cls: 'bg-red-500/15 text-red-300 border-red-500/30',
        Icon: XCircle,
      };
    case 'warning':
      return {
        label: 'Warning',
        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        Icon: AlertTriangle,
      };
    case 'unsupported':
      return {
        label: 'Unsupported',
        cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
        Icon: HelpCircle,
      };
    default:
      return {
        label: 'Not Tested',
        cls: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
        Icon: HelpCircle,
      };
  }
}

const DiagnosticRow: React.FC<{ item: DnsDiagnosticItem }> = ({ item }) => {
  const { label, cls, Icon } = statusMeta(item.status);
  return (
    <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono-num font-semibold text-slate-100">
          <Icon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>{item.name}</span>
          {item.target && (
            <span className="text-[11px] font-normal text-slate-400">({item.target})</span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono-num">
          {item.latencyMs !== null && (
            <span className="text-cyan-300">{item.latencyMs.toFixed(1)} ms</span>
          )}
          <span className={`px-2 py-0.5 rounded border text-[10px] ${cls}`}>{label}</span>
        </div>
      </div>
      <div className="text-xs font-mono-num text-slate-200">{item.summary}</div>
      <div className="text-[11px] font-mono-num text-slate-400">
        {item.details} · Source: {item.observationSource}
      </div>
    </div>
  );
};

export const DnsDiagnostics: React.FC<DnsDiagnosticsProps> = ({
  diagnostics,
  knownServers,
  isRunning,
  onRunDiagnostics,
}) => {
  const [targetServer, setTargetServer] = useState<string>('');
  const [testDomain, setTestDomain] = useState<string>('example.com');

  const uniqueServers = Array.from(new Set(knownServers.map((s) => s.address))).filter(Boolean);

  return (
    <div className="space-y-4">
      {/* User-triggered active diagnostic probe runner */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
              <FlaskConical className="w-3.5 h-3.5 text-cyan-400" />
              <span>DNS Health &amp; Resolver Diagnostics</span>
            </h3>
            <p className="text-[11px] font-mono-num text-slate-400 mt-0.5">
              Passive configuration checks run locally; active UDP/TCP probes run strictly when you click Run Diagnostic Tests.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
          <select
            value={targetServer}
            onChange={(e) => setTargetServer(e.target.value)}
            aria-label="Target DNS server for active probe"
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200"
          >
            <option value="">Auto (Primary OS DNS Server)</option>
            {uniqueServers.map((srv) => (
              <option key={srv} value={srv}>
                {srv}
              </option>
            ))}
            <option value="1.1.1.1">1.1.1.1 (Cloudflare probe)</option>
            <option value="8.8.8.8">8.8.8.8 (Google probe)</option>
          </select>

          <input
            type="text"
            value={testDomain}
            onChange={(e) => setTestDomain(e.target.value)}
            placeholder="example.com"
            aria-label="Test domain name for DNS probe"
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 w-56"
          />

          <button
            type="button"
            disabled={isRunning}
            onClick={() =>
              onRunDiagnostics(
                targetServer.trim() || undefined,
                testDomain.trim() || 'example.com'
              )
            }
            className="px-3 py-1.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isRunning ? 'Running Probes...' : 'Run Diagnostic Tests'}</span>
          </button>
        </div>

        {diagnostics?.encryptedDnsNotice && (
          <p className="text-[11px] font-mono-num text-slate-400">
            {diagnostics.encryptedDnsNotice}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Passive checks */}
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num">
            Passive OS &amp; Telemetry Checks
          </h4>
          {(diagnostics?.passiveChecks ?? []).length === 0 ? (
            <div className="text-xs font-mono-num text-slate-500 py-4">Loading checks...</div>
          ) : (
            (diagnostics?.passiveChecks ?? []).map((item) => (
              <DiagnosticRow key={item.id} item={item} />
            ))
          )}
        </div>

        {/* Active single-shot tests */}
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num">
            Active Probe Checks (UDP/TCP/AAAA/NXDOMAIN)
          </h4>
          {(diagnostics?.activeTests ?? []).length === 0 ? (
            <div className="text-xs font-mono-num text-slate-400 py-6 text-center border border-dashed border-[#1A2633] rounded px-4">
              Not Tested — Click &ldquo;Run Diagnostic Tests&rdquo; above to send explicit single-shot A, AAAA, TCP/53, and RFC 6761 NXDOMAIN probes.
            </div>
          ) : (
            (diagnostics?.activeTests ?? []).map((item) => (
              <DiagnosticRow key={item.id} item={item} />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
