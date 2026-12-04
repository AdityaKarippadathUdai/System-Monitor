import React from 'react';
import { ArrowUpDown, ChevronUp, ChevronDown, ChevronRight } from 'lucide-react';
import {
  AppUsageSortField,
  BandwidthUnit,
  ProcessNetworkUsage,
} from '../../../types/system';
import { formatBandwidthRate, formatBytes, formatUptime } from '../../../utils/formatters';
import { AppIconBadge } from '../AppIconBadge';

interface ApplicationUsageTableProps {
  processes: ProcessNetworkUsage[];
  totalCount: number;
  unit: BandwidthUnit;
  sortField: AppUsageSortField;
  sortOrder: 'asc' | 'desc';
  hasFilter: boolean;
  onSort: (field: AppUsageSortField) => void;
  onSelectApp: (pid: number) => void;
}

export const ApplicationUsageTable: React.FC<ApplicationUsageTableProps> = ({
  processes,
  totalCount,
  unit,
  sortField,
  sortOrder,
  hasFilter,
  onSort,
  onSelectApp,
}) => {
  const renderSortIcon = (field: AppUsageSortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-slate-600 inline ml-1" />;
    }
    return sortOrder === 'asc' ? (
      <ChevronUp className="w-3 h-3 text-cyan-400 inline ml-1" />
    ) : (
      <ChevronDown className="w-3 h-3 text-cyan-400 inline ml-1" />
    );
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs font-mono-num">
        <thead>
          <tr className="bg-[#080B10] border-b border-[#1A2633] text-[10px] uppercase tracking-wider text-slate-400">
            <th className="py-2.5 px-3 w-11">Icon</th>
            <th className="py-2.5 px-2.5">
              <button
                type="button"
                onClick={() => onSort('name')}
                className="hover:text-slate-200 cursor-pointer flex items-center whitespace-nowrap"
              >
                Application {renderSortIcon('name')}
              </button>
            </th>
            <th className="py-2.5 px-2.5 text-right">
              <button
                type="button"
                onClick={() => onSort('pid')}
                className="hover:text-slate-200 cursor-pointer inline-flex items-center whitespace-nowrap"
              >
                PID {renderSortIcon('pid')}
              </button>
            </th>
            <th className="py-2.5 px-2.5">
              <button
                type="button"
                onClick={() => onSort('status')}
                className="hover:text-slate-200 cursor-pointer inline-flex items-center whitespace-nowrap"
              >
                Status {renderSortIcon('status')}
              </button>
            </th>
            <th className="py-2.5 px-2.5 text-right">
              <button
                type="button"
                onClick={() => onSort('downloadSpeed')}
                className="hover:text-slate-200 cursor-pointer inline-flex items-center whitespace-nowrap"
              >
                Download {renderSortIcon('downloadSpeed')}
              </button>
            </th>
            <th className="py-2.5 px-2.5 text-right">
              <button
                type="button"
                onClick={() => onSort('uploadSpeed')}
                className="hover:text-slate-200 cursor-pointer inline-flex items-center whitespace-nowrap"
              >
                Upload {renderSortIcon('uploadSpeed')}
              </button>
            </th>
            <th className="py-2.5 px-2.5 text-right">
              <button
                type="button"
                onClick={() => onSort('received')}
                className="hover:text-slate-200 cursor-pointer inline-flex items-center whitespace-nowrap"
              >
                Received {renderSortIcon('received')}
              </button>
            </th>
            <th className="py-2.5 px-2.5 text-right">
              <button
                type="button"
                onClick={() => onSort('transmitted')}
                className="hover:text-slate-200 cursor-pointer inline-flex items-center whitespace-nowrap"
              >
                Transmitted {renderSortIcon('transmitted')}
              </button>
            </th>
            <th className="py-2.5 px-2.5 text-right">
              <button
                type="button"
                onClick={() => onSort('totalTraffic')}
                className="hover:text-slate-200 cursor-pointer inline-flex items-center whitespace-nowrap"
              >
                Total Usage {renderSortIcon('totalTraffic')}
              </button>
            </th>
            <th className="py-2.5 px-3 text-right whitespace-nowrap">Usage Share</th>
          </tr>
        </thead>

        <tbody className="divide-y divide-[#141E28]">
          {processes.length === 0 ? (
            <tr>
              <td colSpan={10} className="py-10 text-center text-slate-500">
                {totalCount === 0
                  ? 'No applications with active network sockets detected.'
                  : hasFilter
                  ? 'No applications match your current search or filter.'
                  : 'No applications to display.'}
              </td>
            </tr>
          ) : (
            processes.map((proc) => {
              const isActivelyTransferring =
                (proc.downloadSpeedBytesSec ?? 0) > 0 || (proc.uploadSpeedBytesSec ?? 0) > 0;
              const isActive = isActivelyTransferring || proc.activeConnections > 0;
              const uptime = proc.identity?.uptimeSeconds ?? null;

              const statusLabel =
                proc.status === 'terminated'
                  ? 'Terminated'
                  : isActivelyTransferring
                  ? 'Active'
                  : proc.activeConnections > 0
                  ? 'Connected'
                  : 'Idle';

              const statusColor =
                proc.status === 'terminated'
                  ? 'text-red-400'
                  : isActivelyTransferring
                  ? 'text-emerald-400'
                  : proc.activeConnections > 0
                  ? 'text-cyan-300'
                  : 'text-slate-500';

              return (
                <tr
                  key={`${proc.identity?.instanceKey || proc.pid}`}
                  onClick={() => onSelectApp(proc.pid)}
                  className="hover:bg-[#101720] transition-colors cursor-pointer group"
                >
                  <td className="py-2.5 px-3">
                    <AppIconBadge
                      name={proc.name}
                      executablePath={proc.executablePath}
                      category={proc.category}
                      iconDataUrl={proc.iconDataUrl}
                      size="sm"
                    />
                  </td>

                  <td className="py-2.5 px-2.5 max-w-[270px]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-200 group-hover:text-cyan-300 transition-colors truncate">
                          {proc.name}
                        </span>
                        <ChevronRight className="w-3 h-3 text-slate-600 group-hover:text-cyan-400 shrink-0" />
                      </div>
                      <div
                        className="text-[10px] text-slate-500 truncate"
                        title={proc.executablePath || proc.measurementSource}
                      >
                        {proc.protocols.length > 0 ? proc.protocols.join('/') : proc.category.toUpperCase()}
                        {` · ${proc.activeConnections}/${proc.totalSockets} sockets`}
                        {uptime !== null ? ` · up ${formatUptime(uptime)}` : ''}
                      </div>
                    </div>
                  </td>

                  <td className="py-2.5 px-2.5 text-right text-slate-400 whitespace-nowrap">
                    {proc.pid}
                  </td>

                  <td className={`py-2.5 px-2.5 whitespace-nowrap font-semibold ${statusColor}`}>
                    {statusLabel}
                  </td>

                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {proc.isMeasured ? (
                      <span
                        className={
                          (proc.downloadSpeedBytesSec ?? 0) > 0
                            ? 'text-emerald-400 font-semibold'
                            : 'text-slate-400'
                        }
                      >
                        {formatBandwidthRate(proc.downloadSpeedBytesSec, unit)}
                      </span>
                    ) : (
                      <span className="text-slate-600" title="Per-process byte counter unavailable">
                        —
                      </span>
                    )}
                  </td>

                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {proc.isMeasured ? (
                      <span
                        className={
                          (proc.uploadSpeedBytesSec ?? 0) > 0
                            ? 'text-sky-400 font-semibold'
                            : 'text-slate-400'
                        }
                      >
                        {formatBandwidthRate(proc.uploadSpeedBytesSec, unit)}
                      </span>
                    ) : (
                      <span className="text-slate-600" title="Per-process byte counter unavailable">
                        —
                      </span>
                    )}
                  </td>

                  <td className="py-2.5 px-2.5 text-right text-slate-300 whitespace-nowrap">
                    {proc.isMeasured ? (
                      formatBytes(proc.totalDownloadedBytes)
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>

                  <td className="py-2.5 px-2.5 text-right text-slate-300 whitespace-nowrap">
                    {proc.isMeasured ? (
                      formatBytes(proc.totalUploadedBytes)
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>

                  <td className="py-2.5 px-2.5 text-right font-semibold text-slate-200 whitespace-nowrap">
                    {proc.isMeasured ? (
                      formatBytes(proc.combinedTotalBytes)
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>

                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {proc.trafficSharePercent !== null ? (
                      <div className="inline-flex flex-col items-end gap-1 min-w-[56px]">
                        <span className={isActive ? 'text-slate-100' : 'text-slate-400'}>
                          {proc.trafficSharePercent.toFixed(1)}%
                        </span>
                        <div className="w-12 h-1 bg-[#141E28] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-400"
                            style={{
                              width: `${Math.min(100, Math.max(2, proc.trafficSharePercent))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};
