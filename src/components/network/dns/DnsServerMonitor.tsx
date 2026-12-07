import React from 'react';
import { AlertTriangle, Lock, Server, Shield } from 'lucide-react';
import { DnsServer, DnsServerConfiguration } from '../../../types/dns';

interface DnsServerMonitorProps {
  serverConfig: DnsServerConfiguration | null;
}

function roleBadge(role: DnsServer['role']): { label: string; cls: string } {
  switch (role) {
    case 'local_stub':
      return { label: 'Local Stub', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    case 'upstream':
      return { label: 'Upstream', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    case 'vpn':
      return { label: 'VPN Tunnel', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' };
    case 'interface':
      return { label: 'Interface', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' };
    default:
      return { label: role, cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' };
  }
}

export const DnsServerMonitor: React.FC<DnsServerMonitorProps> = ({ serverConfig }) => {
  if (!serverConfig) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-6 text-xs font-mono-num text-slate-400">
        Loading operating system DNS resolver configuration...
      </div>
    );
  }

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Server className="w-3.5 h-3.5 text-cyan-400" />
            <span>Configured OS DNS Servers &amp; Resolver Topology</span>
          </h3>
          <p className="text-[11px] font-mono-num text-slate-400">
            Source: {serverConfig.osSource} · {serverConfig.servers.length} server(s) detected
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num">
          {serverConfig.localStubDetected && (
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
              Local Stub ({serverConfig.stubAddresses.join(', ')})
            </span>
          )}
          {serverConfig.vpnDnsDetected && (
            <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 inline-flex items-center gap-1">
              <Shield className="w-3 h-3" />
              <span>VPN DNS</span>
            </span>
          )}
          {serverConfig.encryptedDnsConfigured && (
            <span className="px-2 py-0.5 rounded bg-teal-500/15 border border-teal-500/30 text-teal-300 inline-flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>Encrypted DNS Configured</span>
            </span>
          )}
        </div>
      </div>

      {serverConfig.encryptedDnsNote && (
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5 text-[11px] font-mono-num text-slate-300 flex items-start gap-2">
          <Lock className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
          <span>{serverConfig.encryptedDnsNote}</span>
        </div>
      )}

      {serverConfig.warnings.length > 0 && (
        <div className="space-y-1.5">
          {serverConfig.warnings.map((w, idx) => (
            <div
              key={idx}
              className="bg-amber-500/5 border border-amber-500/25 rounded p-2.5 text-[11px] font-mono-num text-amber-200 flex items-start gap-2"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto border border-[#1A2633] rounded">
        <table className="w-full text-xs font-mono-num">
          <thead className="bg-[#080B10] text-[11px] text-slate-400 uppercase tracking-wider">
            <tr>
              <th className="text-left px-3 py-2 font-normal">Server IP</th>
              <th className="text-left px-3 py-2 font-normal">Role</th>
              <th className="text-left px-3 py-2 font-normal">Interface</th>
              <th className="text-left px-3 py-2 font-normal">Protocol</th>
              <th className="text-left px-3 py-2 font-normal">Reachability</th>
              <th className="text-left px-3 py-2 font-normal">Last Probe RTT</th>
              <th className="text-left px-3 py-2 font-normal">Discovery Source / Notes</th>
            </tr>
          </thead>
          <tbody>
            {serverConfig.servers.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                  No DNS servers reported by OS configuration files/APIs.
                </td>
              </tr>
            ) : (
              serverConfig.servers.map((srv, idx) => {
                const badge = roleBadge(srv.role);
                return (
                  <tr
                    key={`${srv.address}-${srv.interfaceName || 'global'}-${idx}`}
                    className="border-t border-[#141E28] hover:bg-[#101720]"
                  >
                    <td className="px-3 py-2 text-slate-100 font-semibold whitespace-nowrap">
                      {srv.address}:{srv.port}
                      {srv.isPrimary && (
                        <span className="ml-1.5 text-[10px] px-1 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                          primary
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                      {srv.interfaceName || 'Global'}
                    </td>
                    <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                      {srv.protocol}
                      {srv.dohTemplate ? ` (${srv.dohTemplate})` : ''}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {srv.isReachable === true ? (
                        <span className="text-emerald-400">Reachable</span>
                      ) : srv.isReachable === false ? (
                        <span className="text-red-400">Unreachable / Timeout</span>
                      ) : (
                        <span className="text-slate-500">Not Tested</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                      {srv.lastResponseTimeMs !== null
                        ? `${srv.lastResponseTimeMs.toFixed(1)} ms`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-400">
                      <div>{srv.source}</div>
                      {srv.notes && <div className="text-[10px] text-slate-500">{srv.notes}</div>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {serverConfig.searchDomains.length > 0 && (
        <div className="text-[11px] font-mono-num text-slate-400">
          Search Domains:{' '}
          <span className="text-slate-200">{serverConfig.searchDomains.join(', ')}</span>
        </div>
      )}
    </div>
  );
};
