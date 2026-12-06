import React from 'react';
import { AlertTriangle, ExternalLink, RefreshCw, ShieldAlert, Terminal, X } from 'lucide-react';
import { PacketCapturePermissions, PacketCaptureStatus } from '../../../types/packet';

interface PacketPermissionStatusProps {
  permissions: PacketCapturePermissions | null;
  status: PacketCaptureStatus | null;
  lastError: string | null;
  onRetryCheck: () => void;
  onDismissError: () => void;
}

export const PacketPermissionStatus: React.FC<PacketPermissionStatusProps> = ({
  permissions,
  status,
  lastError,
  onRetryCheck,
  onDismissError,
}) => {
  const showPermissionWarning =
    permissions &&
    (!permissions.available ||
      status?.state === 'permission_required' ||
      status?.state === 'backend_missing' ||
      status?.state === 'interface_unavailable' ||
      status?.state === 'unavailable');

  if (!showPermissionWarning && !lastError) {
    return null;
  }

  return (
    <div className="space-y-3">
      {lastError && (
        <div className="bg-[#0B1118] border border-red-500/40 rounded-lg px-4 py-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs text-red-200 space-y-1 min-w-0">
              <div className="font-semibold text-red-300">Packet Capture Notice</div>
              <p className="text-red-200/90 break-words">{lastError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-[#101720] cursor-pointer shrink-0"
            aria-label="Dismiss packet capture error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showPermissionWarning && permissions && (
        <div className="bg-[#0B1118] border border-amber-500/40 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2 rounded bg-amber-500/10 border border-amber-500/25 text-amber-400 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    {permissions.status === 'backend_missing'
                      ? 'Packet Capture Driver / Library Missing'
                      : permissions.status === 'permission_required'
                      ? 'Packet Capture Permission Required'
                      : 'Packet Capture Backend Status'}
                  </h3>
                  <span className="text-[11px] font-mono-num text-amber-300">
                    {permissions.backend}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {permissions.explanation}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {permissions.guidanceUrl && (
                <a
                  href={permissions.guidanceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-cyan-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span>Npcap Guide</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onRetryCheck}
                className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                <span>Retry Check</span>
              </button>
            </div>
          </div>

          {permissions.setupInstructions.length > 0 && (
            <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1.5">
              <div className="text-[11px] font-mono-num text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                <span>Setup Instructions</span>
              </div>
              <ul className="space-y-1 text-xs text-slate-300 font-mono-num">
                {permissions.setupInstructions.map((step, idx) => (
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
