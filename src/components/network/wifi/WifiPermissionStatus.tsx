import React from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert, Terminal, WifiOff, X } from 'lucide-react';
import { WifiCapabilities, WifiScanStatus } from '../../../types/wifi';

interface WifiPermissionStatusProps {
  capabilities: WifiCapabilities | null;
  scanStatus: WifiScanStatus | null;
  error: string | null;
  onRefreshCapabilities: () => void;
  onDismissError?: () => void;
}

export const WifiPermissionStatus: React.FC<WifiPermissionStatusProps> = ({
  capabilities,
  scanStatus,
  error,
  onRefreshCapabilities,
  onDismissError,
}) => {
  const capNoticeVisible =
    capabilities !== null &&
    (capabilities.status !== 'wifi_supported' ||
      Boolean(capabilities.limitationReason) ||
      !capabilities.canScan);

  const scanErr = scanStatus?.lastError || null;

  if (!capNoticeVisible && !scanErr && !error) {
    return null;
  }

  return (
    <div className="space-y-3">
      {(error || scanErr) && (
        <div className="bg-[#0B1118] border border-red-500/40 rounded-lg px-4 py-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs text-red-200 space-y-1 min-w-0">
              <div className="font-semibold text-red-300">
                Wi-Fi Scan / Probe Notice {scanErr ? `(${scanErr.code})` : ''}
              </div>
              <p className="text-red-200/90 break-words">{scanErr?.message || error}</p>
              {scanErr?.remediation && (
                <p className="text-[11px] text-amber-200/90 font-mono-num">{scanErr.remediation}</p>
              )}
            </div>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-[#101720] cursor-pointer shrink-0"
              aria-label="Dismiss Wi-Fi error"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {capNoticeVisible && capabilities && (
        <div className="bg-[#0B1118] border border-amber-500/40 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2 rounded bg-amber-500/10 border border-amber-500/25 text-amber-400 shrink-0">
                {capabilities.status === 'no_wireless_adapter' || capabilities.status === 'wifi_disabled' ? (
                  <WifiOff className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    {capabilities.statusLabel}
                  </h3>
                  <span className="text-[11px] font-mono-num text-amber-300">
                    {capabilities.backend}
                  </span>
                </div>
                {capabilities.limitationReason && (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {capabilities.limitationReason}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onRefreshCapabilities}
              className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>Recheck Adapter</span>
            </button>
          </div>

          {capabilities.setupInstructions.length > 0 && (
            <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
              <div className="text-[11px] font-mono-num text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                <span>Diagnostics &amp; Setup Guidance</span>
              </div>
              <ul className="space-y-1 text-xs text-slate-300 font-mono-num">
                {capabilities.setupInstructions.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {idx + 1}. {step}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
