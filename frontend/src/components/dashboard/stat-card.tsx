'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

type Props = {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: React.ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  index?: number;
};

const TONES = {
  default: 'from-indigo-500/15 to-violet-500/10 text-indigo-500',
  success: 'from-emerald-500/15 to-teal-500/10 text-emerald-500',
  warning: 'from-amber-500/15 to-orange-500/10 text-amber-500',
  danger: 'from-rose-500/15 to-red-500/10 text-rose-500',
  info: 'from-sky-500/15 to-blue-500/10 text-sky-500',
};

export function StatCard({ label, value, sub, icon, tone = 'default', index = 0 }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.045, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -3 }}
      className="glass group relative overflow-hidden rounded-2xl p-5"
    >
      <div
        className={cn(
          'pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br opacity-60 blur-2xl transition-opacity group-hover:opacity-100',
          TONES[tone],
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
          </p>
          <p className="stat-value mt-2.5 truncate">{value}</p>
          {sub && <div className="mt-1.5 text-[11.5px] text-muted-foreground">{sub}</div>}
        </div>
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br',
            TONES[tone],
          )}
        >
          {icon}
        </div>
      </div>
    </motion.div>
  );
}
