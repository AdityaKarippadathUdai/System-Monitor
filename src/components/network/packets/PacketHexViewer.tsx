import React, { useMemo, useState } from 'react';
import { PacketByteRange } from '../../../types/packet';

interface PacketHexViewerProps {
  rawBytes: number[];
  byteRanges: PacketByteRange[];
}

const RANGE_STYLES: Record<string, { badge: string; byteBg: string }> = {
  cyan: {
    badge: 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300',
    byteBg: 'bg-cyan-500/25 text-cyan-200',
  },
  emerald: {
    badge: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
    byteBg: 'bg-emerald-500/25 text-emerald-200',
  },
  sky: {
    badge: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
    byteBg: 'bg-sky-500/25 text-sky-200',
  },
  amber: {
    badge: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
    byteBg: 'bg-amber-500/25 text-amber-200',
  },
  violet: {
    badge: 'bg-violet-500/15 border-violet-500/40 text-violet-300',
    byteBg: 'bg-violet-500/25 text-violet-200',
  },
  slate: {
    badge: 'bg-slate-500/15 border-slate-500/40 text-slate-300',
    byteBg: 'bg-slate-500/25 text-slate-200',
  },
};

export const PacketHexViewer: React.FC<PacketHexViewerProps> = ({ rawBytes, byteRanges }) => {
  const [activeRangeLabel, setActiveRangeLabel] = useState<string | null>(null);
  const [hoveredByteIdx, setHoveredByteIdx] = useState<number | null>(null);

  const activeRange = useMemo(() => {
    if (activeRangeLabel) {
      return byteRanges.find((r) => r.label === activeRangeLabel) || null;
    }
    if (hoveredByteIdx !== null) {
      return (
        byteRanges.find((r) => hoveredByteIdx >= r.start && hoveredByteIdx < r.end) || null
      );
    }
    return null;
  }, [activeRangeLabel, hoveredByteIdx, byteRanges]);

  const rows = useMemo(() => {
    const out: { offset: number; slice: number[] }[] = [];
    for (let i = 0; i < rawBytes.length; i += 16) {
      out.push({ offset: i, slice: rawBytes.slice(i, i + 16) });
    }
    return out;
  }, [rawBytes]);

  return (
    <div className="space-y-2.5">
      {/* Header Region Highlight Chips */}
      {byteRanges.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-mono-num text-slate-400 mr-1">Regions:</span>
          {byteRanges.map((range) => {
            const style = RANGE_STYLES[range.color] || RANGE_STYLES.slate;
            const isSelected = activeRange?.label === range.label;
            return (
              <button
                key={`${range.label}-${range.start}`}
                type="button"
                onClick={() =>
                  setActiveRangeLabel((prev) => (prev === range.label ? null : range.label))
                }
                onMouseEnter={() => setActiveRangeLabel(range.label)}
                onMouseLeave={() => setActiveRangeLabel(null)}
                className={`px-2 py-0.5 rounded border text-[11px] font-mono-num cursor-pointer transition-colors ${
                  isSelected
                    ? style.badge
                    : 'bg-[#080B10] border-[#1A2633] text-slate-300 hover:border-slate-500'
                }`}
              >
                {range.label} ({range.start}..{Math.max(range.start, range.end - 1)})
              </button>
            );
          })}
        </div>
      )}

      {/* Hex + ASCII Dump */}
      <div className="bg-[#080B10] border border-[#1A2633] rounded p-3 overflow-x-auto max-h-64 overflow-y-auto font-mono-num text-[11px] leading-5">
        {rows.length === 0 ? (
          <div className="text-slate-500">No raw bytes retained for this packet.</div>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {rows.map((row) => (
                <tr key={row.offset} className="hover:bg-[#101720]/70">
                  <td className="pr-3 text-slate-500 select-none whitespace-nowrap align-top">
                    {row.offset.toString(16).padStart(4, '0')}
                  </td>
                  <td className="pr-4 whitespace-nowrap align-top">
                    {Array.from({ length: 16 }).map((_, col) => {
                      const byteIdx = row.offset + col;
                      const b = row.slice[col];
                      const spacer = col === 8 ? 'ml-2' : '';
                      if (b === undefined) {
                        return (
                          <span key={col} className={`inline-block w-[1.65em] ${spacer}`}>
                            {'  '}
                          </span>
                        );
                      }
                      const rangeMatch =
                        activeRange && byteIdx >= activeRange.start && byteIdx < activeRange.end
                          ? activeRange
                          : null;
                      const rangeStyle = rangeMatch
                        ? RANGE_STYLES[rangeMatch.color] || RANGE_STYLES.slate
                        : null;
                      const isHovered = hoveredByteIdx === byteIdx;
                      return (
                        <span
                          key={col}
                          onMouseEnter={() => setHoveredByteIdx(byteIdx)}
                          onMouseLeave={() => setHoveredByteIdx(null)}
                          className={`inline-block w-[1.65em] text-center rounded-sm cursor-default ${spacer} ${
                            isHovered
                              ? 'bg-cyan-500/40 text-white font-semibold'
                              : rangeStyle
                              ? rangeStyle.byteBg
                              : 'text-slate-200'
                          }`}
                        >
                          {b.toString(16).padStart(2, '0')}
                        </span>
                      );
                    })}
                  </td>
                  <td className="text-slate-300 whitespace-nowrap border-l border-[#1A2633] pl-3 align-top">
                    {row.slice.map((b, col) => {
                      const byteIdx = row.offset + col;
                      const ch = b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
                      const rangeMatch =
                        activeRange && byteIdx >= activeRange.start && byteIdx < activeRange.end
                          ? activeRange
                          : null;
                      const rangeStyle = rangeMatch
                        ? RANGE_STYLES[rangeMatch.color] || RANGE_STYLES.slate
                        : null;
                      const isHovered = hoveredByteIdx === byteIdx;
                      return (
                        <span
                          key={col}
                          onMouseEnter={() => setHoveredByteIdx(byteIdx)}
                          onMouseLeave={() => setHoveredByteIdx(null)}
                          className={`inline-block w-[0.72em] text-center ${
                            isHovered
                              ? 'bg-cyan-500/40 text-white font-semibold'
                              : rangeStyle
                              ? rangeStyle.byteBg
                              : b >= 0x20 && b <= 0x7e
                              ? 'text-slate-200'
                              : 'text-slate-600'
                          }`}
                        >
                          {ch}
                        </span>
                      );
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
