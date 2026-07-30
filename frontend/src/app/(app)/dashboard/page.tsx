'use client';

import { motion } from 'framer-motion';

import { useLive } from '@/components/live-status-context';
import { cn, formatTime } from '@/lib/utils';

type LightStatus = 'online' | 'slow' | 'offline';

const LEGEND: { key: LightStatus; label: string; color: string }[] = [
  { key: 'online', label: 'Online', color: 'bg-emerald-500' },
  { key: 'slow', label: 'Degraded', color: 'bg-amber-400' },
  { key: 'offline', label: 'Offline', color: 'bg-rose-500' },
];

const STATUS_TEXT: Record<LightStatus | 'pending', string> = {
  online: 'Internet Status: Online',
  slow: 'Internet Status: Degraded',
  offline: 'Internet Status: Offline',
  pending: 'Internet Status: Checking…',
};

export default function DashboardPage() {
  const { status } = useLive();
  const company = status?.company;
  const active: LightStatus | 'pending' =
    status?.status === 'online' || status?.status === 'slow' || status?.status === 'offline'
      ? status.status
      : 'pending';

  return (
    <div className="grid min-h-[calc(100vh-140px)] grid-cols-1 items-center gap-8 lg:grid-cols-[220px_1fr]">
      {/* Legend panel — a static status key, always visible */}
      <aside className="glass mx-auto w-full max-w-[220px] rounded-2xl border border-border/70 p-5 lg:mx-0">
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Status Legend
        </p>
        <ul className="space-y-3.5">
          {LEGEND.map((item) => (
            <li key={item.key} className="flex items-center gap-3">
              <span className={cn('h-3 w-3 shrink-0 rounded-full shadow-sm', item.color)} />
              <span className="text-[13.5px] font-medium">{item.label}</span>
            </li>
          ))}
        </ul>
      </aside>

      {/* Main monitoring area */}
      <div className="flex flex-col items-center justify-center gap-7 text-center">
        {company && (
          <div>
            <p className="text-base font-semibold tracking-tight">{company.company_name}</p>
            <p className="mt-1 font-mono text-[12.5px] text-muted-foreground">
              {company.gateway_ip}
            </p>
          </div>
        )}

        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col items-center gap-4 rounded-[32px] bg-slate-900 p-5 shadow-2xl ring-1 ring-white/10 dark:bg-black/70 sm:p-6"
        >
          <TrafficLight color="red" on={active === 'offline'} />
          <TrafficLight color="amber" on={active === 'slow'} />
          <TrafficLight color="green" on={active === 'online'} />
        </motion.div>

        <p
          className={cn(
            'text-2xl font-semibold tracking-tight transition-colors duration-700 ease-out sm:text-3xl',
            active === 'online' && 'text-emerald-600 dark:text-emerald-400',
            active === 'slow' && 'text-amber-600 dark:text-amber-400',
            active === 'offline' && 'text-rose-600 dark:text-rose-400',
            active === 'pending' && 'text-muted-foreground',
          )}
        >
          {STATUS_TEXT[active]}
        </p>

        {(active === 'offline' || active === 'slow') && status?.detail && (
          <p className="max-w-md text-[12.5px] text-muted-foreground">
            Reason: {status.detail}
          </p>
        )}

        {company && (
          <p className="text-[12.5px] text-muted-foreground">
            Last checked {status?.last_checked ? formatTime(status.last_checked) : '—'}
          </p>
        )}
      </div>
    </div>
  );
}

const LIGHT_STYLE: Record<string, { bg: string; glow: string }> = {
  red: { bg: 'bg-rose-500', glow: 'shadow-[0_0_24px_7px_rgba(244,63,94,0.65)]' },
  amber: { bg: 'bg-amber-400', glow: 'shadow-[0_0_24px_7px_rgba(251,191,36,0.65)]' },
  green: { bg: 'bg-emerald-500', glow: 'shadow-[0_0_24px_7px_rgba(16,185,129,0.65)]' },
};

function TrafficLight({ color, on }: { color: string; on: boolean }) {
  const style = LIGHT_STYLE[color];
  return (
    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/40 ring-4 ring-black/30 sm:h-[72px] sm:w-[72px]">
      <span
        className={cn(
          'h-11 w-11 rounded-full transition-all duration-700 ease-out sm:h-12 sm:w-12',
          style.bg,
          on ? cn('opacity-100 animate-pulse [animation-duration:1s]', style.glow) : 'opacity-20',
        )}
      />
    </span>
  );
}
