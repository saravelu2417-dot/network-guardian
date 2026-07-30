'use client';

import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';

import { STATUS_COLORS, useChartTheme } from '@/components/charts/chart-theme';
import type { MonitoringLog } from '@/lib/api';
import { ensureUtc } from '@/lib/utils';

type Point = {
  time: string;
  latency: number | null;
  packet_loss: number | null;
  download: number | null;
  upload: number | null;
};

export function toChartData(logs: MonitoringLog[]): Point[] {
  return logs.map((entry) => ({
    time: new Date(ensureUtc(entry.timestamp)).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }),
    latency: entry.latency,
    packet_loss: entry.packet_loss,
    download: entry.download_speed,
    upload: entry.upload_speed,
  }));
}

/** Shared tooltip — dark/light aware, values in ink not series color. */
function ChartTooltip({
  active,
  payload,
  label,
  unit,
}: any) {
  const theme = useChartTheme();
  if (!active || !payload?.length) return null;
  return (
    <div
      className="rounded-xl border px-3 py-2 text-[12px] shadow-xl backdrop-blur-sm"
      style={{
        background: theme.tooltipBg,
        borderColor: theme.tooltipBorder,
        color: theme.text,
      }}
    >
      <p className="mb-1 font-semibold opacity-70">{label}</p>
      {payload.map((item: any) => (
        <div key={item.dataKey} className="flex items-center gap-2 py-0.5">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: item.color }}
          />
          <span className="opacity-75">{item.name}</span>
          <span className="ml-auto font-semibold tabular-nums">
            {item.value === null || item.value === undefined
              ? '—'
              : `${Number(item.value).toFixed(1)}${unit ?? ''}`}
          </span>
        </div>
      ))}
    </div>
  );
}

const AXIS_PROPS = (theme: ReturnType<typeof useChartTheme>) => ({
  stroke: theme.axis,
  tickLine: false,
  axisLine: false,
  tick: { fontSize: 11, fill: theme.axis },
});

/** Latency over time — one series, so no legend box; the card title names it. */
export function LatencyChart({ data, threshold }: { data: Point[]; threshold?: number }) {
  const theme = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={230}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="latency-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={theme.series1} stopOpacity={0.32} />
            <stop offset="100%" stopColor={theme.series1} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 3" />
        <XAxis dataKey="time" {...AXIS_PROPS(theme)} minTickGap={40} />
        <YAxis {...AXIS_PROPS(theme)} width={54} unit="ms" />
        <Tooltip
          content={<ChartTooltip unit=" ms" />}
          cursor={{ stroke: theme.axis, strokeWidth: 1, strokeDasharray: '4 4' }}
        />
        <Area
          type="monotone"
          dataKey="latency"
          name="Latency"
          stroke={theme.series1}
          strokeWidth={2}
          fill="url(#latency-fill)"
          dot={false}
          activeDot={{ r: 4.5, strokeWidth: 2, stroke: theme.surface }}
          connectNulls
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Packet loss over time — one series. */
export function PacketLossChart({ data }: { data: Point[] }) {
  const theme = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={230}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="loss-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={theme.series2} stopOpacity={0.32} />
            <stop offset="100%" stopColor={theme.series2} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 3" />
        <XAxis dataKey="time" {...AXIS_PROPS(theme)} minTickGap={40} />
        <YAxis {...AXIS_PROPS(theme)} width={52} domain={[0, 100]} unit="%" />
        <Tooltip
          content={<ChartTooltip unit=" %" />}
          cursor={{ stroke: theme.axis, strokeWidth: 1, strokeDasharray: '4 4' }}
        />
        <Area
          type="monotone"
          dataKey="packet_loss"
          name="Packet loss"
          stroke={theme.series2}
          strokeWidth={2}
          fill="url(#loss-fill)"
          dot={false}
          activeDot={{ r: 4.5, strokeWidth: 2, stroke: theme.surface }}
          connectNulls
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Download vs upload — two series, so a legend is always present. */
export function SpeedChart({ data }: { data: Point[] }) {
  const theme = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={230}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 3" />
        <XAxis dataKey="time" {...AXIS_PROPS(theme)} minTickGap={40} />
        <YAxis {...AXIS_PROPS(theme)} width={54} unit="Mb" />
        <Tooltip
          content={<ChartTooltip unit=" Mbps" />}
          cursor={{ stroke: theme.axis, strokeWidth: 1, strokeDasharray: '4 4' }}
        />
        <Legend
          verticalAlign="top"
          align="right"
          height={28}
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 12, color: theme.axis }}
        />
        <Line
          type="monotone"
          dataKey="download"
          name="Download"
          stroke={theme.series1}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4.5, strokeWidth: 2, stroke: theme.surface }}
          connectNulls
        />
        <Line
          type="monotone"
          dataKey="upload"
          name="Upload"
          stroke={theme.series2}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4.5, strokeWidth: 2, stroke: theme.surface }}
          connectNulls
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/**
 * Uptime composition. Uses the reserved status palette (never a series color)
 * and every slice is labelled, so state never rests on colour alone.
 */
export function UptimeDonut({
  online,
  slow,
  offline,
}: {
  online: number;
  slow: number;
  offline: number;
}) {
  const theme = useChartTheme();
  const data = useMemo(
    () =>
      [
        { name: 'Online', value: online, color: STATUS_COLORS.good },
        { name: 'Degraded', value: slow, color: STATUS_COLORS.warning },
        { name: 'Offline', value: offline, color: STATUS_COLORS.critical },
      ].filter((slice) => slice.value > 0),
    [online, slow, offline],
  );

  const total = online + slow + offline;

  if (!total) {
    return (
      <div className="flex h-[230px] items-center justify-center text-[13px] text-muted-foreground">
        No checks recorded yet
      </div>
    );
  }

  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={230}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={62}
            outerRadius={92}
            paddingAngle={2}
            stroke={theme.surface}
            strokeWidth={2}
          >
            {data.map((slice) => (
              <Cell key={slice.name} fill={slice.color} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip unit=" checks" />} />
          <Legend
            verticalAlign="bottom"
            height={26}
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: 12, color: theme.axis }}
          />
        </PieChart>
      </ResponsiveContainer>

      {/* Hero number: the headline the donut supports */}
      <div className="pointer-events-none absolute inset-x-0 top-[86px] text-center">
        <div className="text-[26px] font-bold leading-none tabular-nums">
          {((online / total) * 100).toFixed(1)}%
        </div>
        <div className="mt-1 text-[10.5px] uppercase tracking-wider text-muted-foreground">
          Uptime
        </div>
      </div>
    </div>
  );
}
