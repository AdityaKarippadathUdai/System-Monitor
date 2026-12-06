import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info, Shield, ShieldAlert, ShieldCheck } from 'lucide-react';
import { WifiSecurity, WifiSecurityGuideItem } from '../../../types/wifi';

interface WifiSecurityBadgeProps {
  security: WifiSecurity;
  label?: string;
}

const SECURITY_STYLES: Record<WifiSecurity, string> = {
  wpa3: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  wpa2_wpa3: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  wpa2: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  enterprise: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  wpa: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  wep: 'bg-red-500/15 text-red-300 border-red-500/30',
  open: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  unknown: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

const DEFAULT_LABELS: Record<WifiSecurity, string> = {
  wpa3: 'WPA3',
  wpa2_wpa3: 'WPA2 / WPA3 Mixed',
  wpa2: 'WPA2',
  enterprise: 'Enterprise (802.1X)',
  wpa: 'WPA',
  wep: 'WEP',
  open: 'Open (Unencrypted)',
  unknown: 'Unknown',
};

export const WifiSecurityBadge: React.FC<WifiSecurityBadgeProps> = ({ security, label }) => {
  const cls = SECURITY_STYLES[security] ?? SECURITY_STYLES.unknown;
  const text = label || DEFAULT_LABELS[security] || 'Unknown';
  const isStrong = security === 'wpa3' || security === 'wpa2_wpa3' || security === 'wpa2' || security === 'enterprise';
  const isWeak = security === 'wep' || security === 'open' || security === 'wpa';

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-mono-num whitespace-nowrap ${cls}`}
    >
      {isStrong ? (
        <ShieldCheck className="w-3 h-3 shrink-0" />
      ) : isWeak ? (
        <ShieldAlert className="w-3 h-3 shrink-0" />
      ) : (
        <Shield className="w-3 h-3 shrink-0" />
      )}
      <span>{text}</span>
    </span>
  );
};

interface WifiSecurityGuidePanelProps {
  guide: WifiSecurityGuideItem[];
}

export const WifiSecurityGuidePanel: React.FC<WifiSecurityGuidePanelProps> = ({ guide }) => {
  const [expanded, setExpanded] = useState(false);

  if (!guide || guide.length === 0) return null;

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#101720] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Info className="w-4 h-4 text-cyan-400 shrink-0" />
          <div>
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num">
              Wi-Fi Security Reference Guide (Informational)
            </h3>
            <p className="text-[11px] text-slate-400">
              Neutral protocol overview for WPA3, WPA2, Enterprise 802.1X, WPA, WEP, and Open networks.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-[#1A2633] p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {guide.map((item) => (
            <div
              key={item.security}
              className="bg-[#080B10] border border-[#1A2633] rounded-md p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <WifiSecurityBadge security={item.security} label={item.label} />
                <span className="text-[10px] font-mono-num uppercase text-slate-400">
                  {item.severity}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{item.explanation}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
