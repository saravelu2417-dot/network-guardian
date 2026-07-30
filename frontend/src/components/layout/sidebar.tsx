'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Activity,
  BellRing,
  Building2,
  FileBarChart2,
  LayoutDashboard,
  Settings as SettingsIcon,
  ShieldCheck,
  X,
} from 'lucide-react';

import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/setup', label: 'Company Setup', icon: Building2 },
  { href: '/incidents', label: 'Incidents', icon: Activity },
  { href: '/notifications', label: 'Notifications', icon: BellRing },
  { href: '/reports', label: 'Reports', icon: FileBarChart2 },
  { href: '/settings', label: 'Settings', icon: SettingsIcon },
];

type Props = {
  open: boolean;
  onClose: () => void;
  status?: string;
  openIncidents?: number;
};

export function Sidebar({ open, onClose, status = 'pending', openIncidents = 0 }: Props) {
  const pathname = usePathname();

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-border/70 bg-card/80 backdrop-blur-2xl transition-transform duration-300 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-border/70 px-5">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="gradient-brand flex h-9 w-9 items-center justify-center rounded-xl shadow-lg shadow-indigo-500/25">
              <ShieldCheck className="h-5 w-5 text-white" strokeWidth={2.2} />
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-bold tracking-tight">Network Guardian</div>
              <div className="text-[10.5px] uppercase tracking-[0.13em] text-muted-foreground">
                Monitoring Suite
              </div>
            </div>
          </Link>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
            Main Menu
          </p>
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn(
                  'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors',
                  active
                    ? 'text-primary'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active"
                    className="absolute inset-0 rounded-xl bg-primary/12 ring-1 ring-primary/20"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  />
                )}
                <Icon className="relative z-10 h-[18px] w-[18px]" />
                <span className="relative z-10">{item.label}</span>
                {item.href === '/incidents' && openIncidents > 0 && (
                  <span className="relative z-10 ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10.5px] font-bold text-white">
                    {openIncidents}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Live status footer */}
        <div className="border-t border-border/70 p-4">
          <div className="glass rounded-xl p-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Monitor
              </span>
              <span className="relative flex h-2 w-2">
                <span
                  className={cn(
                    'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
                    status === 'online'
                      ? 'bg-emerald-500'
                      : status === 'slow'
                        ? 'bg-amber-500'
                        : status === 'offline'
                          ? 'bg-rose-500'
                          : 'bg-slate-400',
                  )}
                />
                <span
                  className={cn(
                    'relative inline-flex h-2 w-2 rounded-full',
                    status === 'online'
                      ? 'bg-emerald-500'
                      : status === 'slow'
                        ? 'bg-amber-500'
                        : status === 'offline'
                          ? 'bg-rose-500'
                          : 'bg-slate-400',
                  )}
                />
              </span>
            </div>
            <p className="text-[12.5px] font-semibold">
              {status === 'online'
                ? 'All systems normal'
                : status === 'slow'
                  ? 'Performance degraded'
                  : status === 'offline'
                    ? 'Connection down'
                    : 'Awaiting first check'}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Engine running continuously
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
