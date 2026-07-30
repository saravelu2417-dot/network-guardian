'use client';

import { motion } from 'framer-motion';
import { Globe, Router, Server, Signal } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import type { LiveStatus } from '@/lib/api';
import { STATUS_META, cn, formatDuration, relativeTime } from '@/lib/utils';

export function StatusHero({ status }: { status: LiveStatus }) {
  const meta = STATUS_META[status.status] ?? STATUS_META.pending;
  const company = status.company;

  const gradient =
    status.status === 'online'
      ? 'from-emerald-500/18 via-teal-500/10 to-transparent'
      : status.status === 'slow'
        ? 'from-amber-500/18 via-orange-500/10 to-transparent'
        : status.status === 'offline'
          ? 'from-rose-500/20 via-red-500/10 to-transparent'
          : 'from-slate-500/12 to-transparent';

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="glass relative overflow-hidden rounded-2xl"
    >
      <div className={cn('absolute inset-0 bg-gradient-to-br', gradient)} />

      <div className="relative flex flex-col gap-6 p-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Status indicator */}
        <div className="flex items-center gap-5">
          <div className="relative flex h-[70px] w-[70px] shrink-0 items-center justify-center">
            <span
              className={cn(
                'absolute inset-0 animate-pulse-ring rounded-2xl opacity-60',
                meta.dot,
              )}
            />
            <div
              className={cn(
                'relative flex h-[70px] w-[70px] items-center justify-center rounded-2xl ring-1',
                meta.bg,
                meta.ring,
              )}
            >
              <Signal className={cn('h-8 w-8', meta.text)} strokeWidth={2.1} />
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className={cn('text-[30px] font-bold leading-none tracking-tight', meta.text)}>
                {meta.label}
              </h2>
              {status.open_incidents > 0 && (
                <Badge variant="danger">{status.open_incidents} open incident(s)</Badge>
              )}
            </div>
            <p className="mt-2 truncate text-[15px] font-semibold">
              {company?.company_name ?? 'No company configured'}
              {company?.branch_name && (
                <span className="font-normal text-muted-foreground"> · {company.branch_name}</span>
              )}
            </p>
            <p className="mt-1 line-clamp-2 text-[12.5px] text-muted-foreground">
              {status.detail || 'Monitoring the company gateway continuously.'}
            </p>
          </div>
        </div>

        {/* Key facts */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4 lg:text-right">
          <Fact icon={<Router className="h-3.5 w-3.5" />} label="Gateway IP">
            <span className="font-mono">{company?.gateway_ip ?? '—'}</span>
          </Fact>
          <Fact icon={<Globe className="h-3.5 w-3.5" />} label="ISP">
            {company?.isp_name ?? '—'}
          </Fact>
          <Fact icon={<Server className="h-3.5 w-3.5" />} label="Current uptime">
            {formatDuration(status.uptime_seconds)}
          </Fact>
          <Fact icon={<Signal className="h-3.5 w-3.5" />} label="Last checked">
            {relativeTime(status.last_checked)}
          </Fact>
        </div>
      </div>
    </motion.div>
  );
}

function Fact({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground lg:justify-end">
        {icon}
        {label}
      </div>
      <p className="mt-1 truncate text-[13.5px] font-semibold">{children}</p>
    </div>
  );
}
