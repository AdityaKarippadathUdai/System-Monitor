import React, { useState } from 'react';
import { Info, Play, Square, WifiOff } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  LatencyMethod,
  PacketLossMeasurement,
  PacketLossSessionConfig,
} from '../../../types/speed-test';

interface PacketLossMonitorProps {
  packetLoss: PacketLossMeasurement;
  isBusy: boolean;
  onStart: (cfg: PacketLossSessionConfig) => Promise<void>;
  onStop: () => Promise<void>;
}

export const PacketLossMonitor: React.FC<PacketLossMonitorProps> = ({
  packetLoss,
  isBusy,
  onStart,
  onStop,
}) => {
  const [target, setTarget] = useState(packetLoss.target || '1.1.1.1');
  const [method, setMethod] = useState<LatencyMethod>(packetLoss.method || 'tcp');
  const [port, setPort] = useState('443');
  const [count, setCount] = useState('20');
  const [intervalMs, setIntervalMs] = useState('500');
  const [timeoutMs, setTimeoutMs] = useState('1500');

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    await onStart({
      target: target.trim(),
      port: port.trim() ? Number(port.trim()) : 443,
      method,
      count: Number(count) || 20,
      intervalMs: Number(intervalMs) || 500,
      timeoutMs: Number(timeoutMs) || 1500,
    });
  };

  const histData = packetLoss.history.slice(-30).map((h) => ({
    time: new Date(h.timestampMs).toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    loss: h.packetLossPercent,
    target: h.target,
  }));

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <WifiOff className="w-3.5 h-3.5 text-amber-400" />
            <span>Packet Loss Monitor</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            Session-based probe sequence tracking exact sent, received, timed-out, and loss %.
          </p>
        </div>
        {packetLoss.running ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onStop()}
            className="px-3 py-1.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <span>Stop Session</span>
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">
            Status: {packetLoss.probesSent > 0 ? 'Completed' : 'Idle — Not tested'}
          </span>
        )}
      </div>

      {/* Config Form */}
      <form
        onSubmit={(e) => void handleStart(e)}
        className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs bg-[#080B10] rounded p-3"
      >
        <label className="flex flex-col gap-1">
          <span className="text-[10px] uppercase text-slate-400">Target Host</span>
          <input
            required
            disabled={packetLoss.running}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] uppercase text-slate-400">Method</span>
          <select
            disabled={packetLoss.running}
            value={method}
            onChange={(e) => setMethod(e.target.value as LatencyMethod)}
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
          >
            <option value="tcp">TCP Probe</option>
            <option value="icmp">ICMP Ping</option>
            <option value="http">HTTP Probe</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] uppercase text-slate-400">Port (TCP/HTTP)</span>
          <input
            disabled={packetLoss.running || method === 'icmp'}
            value={port}
            onChange={(e) => setPort(e.target.value)}
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] uppercase text-slate-400">Probe Count</span>
          <input
            type="number"
            min={5}
            max={200}
            disabled={packetLoss.running}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] uppercase text-slate-400">Interval / Timeout (ms)</span>
          <div className="flex gap-1">
            <input
              type="number"
              min={250}
              max={10000}
              disabled={packetLoss.running}
              value={intervalMs}
              onChange={(e) => setIntervalMs(e.target.value)}
              className="w-1/2 bg-[#0B1118] border border-[#1A2633] rounded px-1.5 py-1 text-slate-200"
            />
            <input
              type="number"
              min={250}
              max={10000}
              disabled={packetLoss.running}
              value={timeoutMs}
              onChange={(e) => setTimeoutMs(e.target.value)}
              className="w-1/2 bg-[#0B1118] border border-[#1A2633] rounded px-1.5 py-1 text-slate-200"
            />
          </div>
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={packetLoss.running || isBusy}
            className="w-full px-3 py-1.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{packetLoss.running ? 'Running...' : 'Start Session'}</span>
          </button>
        </div>
      </form>

      {/* Live / Latest Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Probes Sent</span>
          <span className="text-sm font-semibold text-slate-100">{packetLoss.probesSent}</span>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Responses</span>
          <span className="text-sm font-semibold text-emerald-400">{packetLoss.probesReceived}</span>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Timed Out</span>
          <span className="text-sm font-semibold text-red-400">{packetLoss.probesTimedOut}</span>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Packet Loss %</span>
          <span className="text-sm font-semibold text-amber-300">
            {packetLoss.packetLossPercent != null
              ? `${packetLoss.packetLossPercent.toFixed(2)}%`
              : 'Not tested'}
          </span>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Last Probe RTT</span>
          <span className="text-sm font-semibold text-slate-100">
            {packetLoss.lastRttMs != null ? `${packetLoss.lastRttMs.toFixed(2)} ms` : '—'}
          </span>
        </div>
      </div>

      {/* Explicit Caveat */}
      <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-[#080B10] rounded px-3 py-2">
        <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
        <span>{packetLoss.caveat}</span>
      </div>

      {/* Historical Packet Loss Chart */}
      {histData.length > 0 && (
        <div className="h-[180px] w-full pt-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={histData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1A2633" />
              <XAxis dataKey="time" stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <YAxis stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} unit="%" width={45} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1118',
                  borderColor: '#1A2633',
                  fontSize: 11,
                  fontFamily: 'monospace',
                }}
              />
              <Bar dataKey="loss" name="Packet Loss %" fill="#F59E0B" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
