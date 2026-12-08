import React, { useState } from 'react';
import {
  AlertTriangle,
  Play,
  RotateCw,
  Server,
  Square,
} from 'lucide-react';
import {
  LatencyMethod,
  SpeedTestConfig,
  SpeedTestProgress,
  SpeedTestServer,
} from '../../../types/speed-test';

interface SpeedTestControlProps {
  config: SpeedTestConfig;
  servers: SpeedTestServer[];
  selectedServerId: string | null;
  progress: SpeedTestProgress;
  isTesting: boolean;
  hasPreviousResult: boolean;
  bandwidthWarningConfirmed: boolean;
  onUpdateConfig: (patch: Partial<SpeedTestConfig>) => void;
  onAcknowledgeBandwidthWarning: (persist?: boolean) => Promise<void>;
  onSelectServer: (serverId: string) => Promise<void>;
  onStartTest: () => Promise<void>;
  onCancelTest: () => Promise<void>;
}

export const SpeedTestControl: React.FC<SpeedTestControlProps> = ({
  config,
  servers,
  selectedServerId,
  isTesting,
  hasPreviousResult,
  bandwidthWarningConfirmed,
  onUpdateConfig,
  onAcknowledgeBandwidthWarning,
  onSelectServer,
  onStartTest,
  onCancelTest,
}) => {
  const [showBandwidthNotice, setShowBandwidthNotice] = useState(false);

  const enabledServers = servers.filter((s) => s.enabled);
  const currentDirection: 'both' | 'download' | 'upload' =
    config.runDownload && config.runUpload
      ? 'both'
      : config.runDownload
      ? 'download'
      : 'upload';

  const handleLaunchClick = () => {
    if (!bandwidthWarningConfirmed) {
      setShowBandwidthNotice(true);
      return;
    }
    void onStartTest();
  };

  const confirmAndRun = async () => {
    setShowBandwidthNotice(false);
    await onAcknowledgeBandwidthWarning(true);
    await onStartTest();
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-mono-num">
            Internet Speed Test Controls
          </h3>
          <p className="text-[11px] font-mono-num text-slate-400">
            Streaming HTTP/HTTPS throughput measurement using non-PII synthetic data. Never runs automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
          {!isTesting ? (
            <button
              type="button"
              onClick={handleLaunchClick}
              className="px-3.5 py-1.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {hasPreviousResult ? (
                <>
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Retest</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Start Speed Test</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onCancelTest()}
              className="px-3.5 py-1.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/50 text-red-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Cancel Test</span>
            </button>
          )}
        </div>
      </div>

      {/* Bandwidth confirmation prompt before transferring test payloads */}
      {showBandwidthNotice && !isTesting && (
        <div className="bg-[#080B10] border border-amber-500/40 rounded p-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono-num">
          <div className="flex items-start gap-2 text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Bandwidth Usage Notice</p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Running a speed test transfers streaming payloads up to{' '}
                {Math.round(config.maxTransferBytes / (1024 * 1024))} MB per direction to measure real link capacity. Avoid running on metered cellular connections unless intended.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBandwidthNotice(false)}
              className="px-2.5 py-1 rounded bg-[#101720] border border-[#1A2633] text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void confirmAndRun()}
              className="px-3 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-200 font-semibold cursor-pointer"
            >
              Confirm &amp; Start
            </button>
          </div>
        </div>
      )}

      {/* Configuration Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs font-mono-num">
        <div className="bg-[#080B10] rounded p-2.5 flex flex-col gap-1.5">
          <span className="text-[10px] uppercase text-slate-400">Test Mode</span>
          <div className="inline-flex rounded bg-[#0B1118] border border-[#1A2633] p-0.5">
            {(['both', 'download', 'upload'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={isTesting}
                onClick={() =>
                  onUpdateConfig({
                    runDownload: mode === 'both' || mode === 'download',
                    runUpload: mode === 'both' || mode === 'upload',
                  })
                }
                className={`flex-1 px-2 py-1 rounded text-[11px] capitalize cursor-pointer ${
                  currentDirection === mode
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode === 'both' ? 'Both' : mode === 'download' ? 'DL Only' : 'UL Only'}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#080B10] rounded p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase text-slate-400 inline-flex items-center gap-1">
              <Server className="w-3 h-3 text-cyan-400" />
              Test Server
            </span>
            <label className="inline-flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={isTesting}
                checked={config.autoSelectServer}
                onChange={(e) => onUpdateConfig({ autoSelectServer: e.target.checked })}
                className="accent-cyan-400"
              />
              Auto-select
            </label>
          </div>
          <select
            disabled={isTesting || config.autoSelectServer}
            value={config.serverId ?? selectedServerId ?? ''}
            onChange={(e) => {
              const id = e.target.value;
              onUpdateConfig({ serverId: id, autoSelectServer: false });
              if (id) void onSelectServer(id);
            }}
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200 disabled:opacity-60"
          >
            {enabledServers.length === 0 ? (
              <option value="">No enabled servers (see Servers tab)</option>
            ) : (
              enabledServers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.lastRttMs != null ? ` (${s.lastRttMs.toFixed(1)} ms)` : ''}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="bg-[#080B10] rounded p-2.5 flex flex-col gap-1.5">
          <span className="text-[10px] uppercase text-slate-400">Loaded Probe Method</span>
          <select
            disabled={isTesting}
            value={config.probeMethod}
            onChange={(e) => onUpdateConfig({ probeMethod: e.target.value as LatencyMethod })}
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="tcp">TCP Connect RTT</option>
            <option value="http">HTTP Request RTT</option>
            <option value="icmp">ICMP Echo (OS Ping)</option>
          </select>
        </div>

        <div className="bg-[#080B10] rounded p-2.5 flex flex-col gap-1.5">
          <span className="text-[10px] uppercase text-slate-400">
            Transfer Cap &amp; Duration
          </span>
          <div className="flex items-center gap-2">
            <select
              disabled={isTesting}
              value={config.downloadDurationSecs}
              onChange={(e) => {
                const secs = Number(e.target.value);
                onUpdateConfig({ downloadDurationSecs: secs, uploadDurationSecs: Math.max(4, secs - 2) });
              }}
              className="flex-1 bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200"
            >
              <option value={5}>5s / stage</option>
              <option value={8}>8s / stage</option>
              <option value={12}>12s / stage</option>
              <option value={15}>15s / stage</option>
            </select>
            <select
              disabled={isTesting}
              value={config.maxTransferBytes}
              onChange={(e) => onUpdateConfig({ maxTransferBytes: Number(e.target.value) })}
              className="flex-1 bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200"
            >
              <option value={32 * 1024 * 1024}>Max 32 MB</option>
              <option value={128 * 1024 * 1024}>Max 128 MB</option>
              <option value={256 * 1024 * 1024}>Max 256 MB</option>
              <option value={512 * 1024 * 1024}>Max 512 MB</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
