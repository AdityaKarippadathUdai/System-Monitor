import React, { useState } from 'react';
import { Check, Plus, RefreshCw, Server, Trash2 } from 'lucide-react';
import { NewSpeedTestServerInput, SpeedTestServer } from '../../../types/speed-test';

interface SpeedTestServerSelectorProps {
  servers: SpeedTestServer[];
  selectedServerId: string | null;
  isBusy: boolean;
  onRefreshServers: () => Promise<void>;
  onSelectServer: (id: string) => Promise<void>;
  onAddServer: (input: NewSpeedTestServerInput) => Promise<boolean>;
  onRemoveServer: (id: string) => Promise<void>;
}

export const SpeedTestServerSelector: React.FC<SpeedTestServerSelectorProps> = ({
  servers,
  selectedServerId,
  isBusy,
  onRefreshServers,
  onSelectServer,
  onAddServer,
  onRemoveServer,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('Self-Hosted HTTP');
  const [downloadUrl, setDownloadUrl] = useState('http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/download?bytes=16777216');
  const [uploadUrl, setUploadUrl] = useState('http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/upload');
  const [latencyUrl, setLatencyUrl] = useState('http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/ping');
  const [region, setRegion] = useState('Self-Hosted LAN');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onAddServer({
      name,
      provider,
      downloadUrl,
      uploadUrl,
      latencyUrl,
      region,
    });
    if (ok) {
      setName('');
      setShowAddForm(false);
    }
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-cyan-400" />
            <span>Speed Test Endpoints &amp; Self-Hosted Servers</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            Configure or benchmark HTTP/HTTPS throughput servers. Server proximity labels are not claimed unless verified.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onRefreshServers()}
            className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isBusy ? 'animate-spin' : ''}`} />
            <span>Probe Servers</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-2.5 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Custom Endpoint</span>
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-[#080B10] border border-[#1A2633] rounded p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs"
        >
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Endpoint Name (e.g. Office LibreSpeed Node)"
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
          />
          <div className="flex gap-2">
            <input
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              placeholder="Provider"
              className="flex-1 bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
            />
            <input
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="Region"
              className="flex-1 bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
            />
          </div>
          <input
            required
            value={downloadUrl}
            onChange={(e) => setDownloadUrl(e.target.value)}
            placeholder="Download URL (http:// or https://)"
            className="md:col-span-2 bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
          />
          <input
            required
            value={uploadUrl}
            onChange={(e) => setUploadUrl(e.target.value)}
            placeholder="Upload POST URL (http:// or https://)"
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
          />
          <input
            required
            value={latencyUrl}
            onChange={(e) => setLatencyUrl(e.target.value)}
            placeholder="Latency / Ping URL (http:// or https://)"
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
          />
          <div className="md:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1 rounded bg-[#101720] border border-[#1A2633] text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="px-3 py-1 rounded bg-cyan-500/20 border border-cyan-500/50 text-cyan-200 font-semibold cursor-pointer"
            >
              Save Endpoint
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1A2633] text-[10px] uppercase text-slate-400">
              <th className="py-2 pr-3">Server</th>
              <th className="py-2 pr-3">Region</th>
              <th className="py-2 pr-3">Host</th>
              <th className="py-2 pr-3 text-right">Probe RTT</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A2633]">
            {servers.map((srv) => {
              const isSelected = srv.id === selectedServerId;
              return (
                <tr key={srv.id} className="hover:bg-[#080B10]/70">
                  <td className="py-2 pr-3">
                    <div className="font-semibold text-slate-100">{srv.name}</div>
                    <div className="text-[11px] text-slate-400">{srv.provider}</div>
                  </td>
                  <td className="py-2 pr-3 text-slate-300">{srv.region}</td>
                  <td className="py-2 pr-3 text-slate-400">{srv.host}</td>
                  <td className="py-2 pr-3 text-right text-slate-200">
                    {srv.lastRttMs != null ? `${srv.lastRttMs.toFixed(1)} ms` : 'Not probed'}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={
                        srv.available === true
                          ? 'text-emerald-400'
                          : srv.available === false
                          ? 'text-red-400'
                          : 'text-slate-400'
                      }
                    >
                      {srv.available === true
                        ? 'Reachable'
                        : srv.available === false
                        ? 'Unreachable'
                        : srv.enabled
                        ? 'Configured'
                        : 'Disabled Template'}
                    </span>
                  </td>
                  <td className="py-2 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onSelectServer(srv.id)}
                      className={`px-2.5 py-1 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                          : 'bg-[#101720] border border-[#1A2633] text-slate-200 hover:border-cyan-500/40'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                      <span>{isSelected ? 'Selected' : 'Select'}</span>
                    </button>
                    {srv.isCustom && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onRemoveServer(srv.id)}
                        title="Remove custom endpoint"
                        className="p-1 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
