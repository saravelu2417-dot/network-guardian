'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  User as UserIcon,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { api, clearSession, getStoredUser, type Incident } from '@/lib/api';
import { INCIDENT_LABELS, cn, relativeTime } from '@/lib/utils';

type Props = {
  onMenuClick: () => void;
  connected: boolean;
  status: string;
  lastChecked?: string | null;
  onRefresh: () => void;
};

export function Topbar({ onMenuClick, connected, status, lastChecked, onRefresh }: Props) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [recent, setRecent] = useState<Incident[]>([]);
  const user = getStoredUser();
  const bellRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    api
      .getIncidents({ days: 7, limit: 8 })
      .then(setRecent)
      .catch(() => setRecent([]));
  }, [status]);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) setBellOpen(false);
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const unresolved = recent.filter((incident) => !incident.resolved).length;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await api.runCheck();
      onRefresh();
      toast.success('Monitoring check completed');
    } catch (error) {
      toast.error('Check failed', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      /* logging out locally is enough */
    }
    clearSession();
    toast.success('Signed out successfully');
    router.replace('/login');
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-background/75 px-4 backdrop-blur-xl sm:px-6">
      <button
        onClick={onMenuClick}
        className="rounded-lg p-2 text-muted-foreground hover:bg-secondary lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Live badge */}
      <div
        className={cn(
          'hidden items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-semibold sm:flex',
          connected
            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : 'border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400',
        )}
      >
        {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
        {connected ? 'LIVE' : 'Reconnecting…'}
      </div>

      <div className="hidden text-[12px] text-muted-foreground md:block">
        Last check <span className="font-medium text-foreground">{relativeTime(lastChecked)}</span>
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleRefresh}
          disabled={refreshing}
          className="gap-1.5"
        >
          <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
          <span className="hidden sm:inline">Check Now</span>
        </Button>

        {/* Notification bell */}
        <div className="relative" ref={bellRef}>
          <button
            onClick={() => setBellOpen((value) => !value)}
            className="relative rounded-lg p-2.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Notifications"
          >
            <Bell className="h-[18px] w-[18px]" />
            {unresolved > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9.5px] font-bold text-white">
                {unresolved}
              </span>
            )}
          </button>

          <AnimatePresence>
            {bellOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                className="glass-strong absolute right-0 top-full mt-2 w-[340px] overflow-hidden rounded-2xl"
              >
                <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
                  <span className="text-[13.5px] font-semibold">Recent Incidents</span>
                  <span className="text-[11.5px] text-muted-foreground">
                    {unresolved} open
                  </span>
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {recent.length === 0 ? (
                    <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">
                      No incidents in the last 7 days 🎉
                    </p>
                  ) : (
                    recent.map((incident) => (
                      <div
                        key={incident.id}
                        className="flex gap-3 border-b border-border/50 px-4 py-3 last:border-0"
                      >
                        <span
                          className={cn(
                            'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                            incident.severity === 'critical'
                              ? 'bg-rose-500'
                              : incident.severity === 'warning'
                                ? 'bg-amber-500'
                                : 'bg-emerald-500',
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium">
                            {INCIDENT_LABELS[incident.incident_type] ?? incident.incident_type}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] text-muted-foreground">
                            {incident.message}
                          </p>
                          <p className="mt-1 text-[10.5px] text-muted-foreground">
                            {relativeTime(incident.start_time)} ·{' '}
                            {incident.resolved ? 'Resolved' : 'Ongoing'}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <Link
                  href="/incidents"
                  onClick={() => setBellOpen(false)}
                  className="block border-t border-border/70 py-2.5 text-center text-[12.5px] font-medium text-primary hover:bg-secondary/60"
                >
                  View all incidents
                </Link>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Theme toggle */}
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="rounded-lg p-2.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          aria-label="Toggle theme"
        >
          {mounted && theme === 'dark' ? (
            <Sun className="h-[18px] w-[18px]" />
          ) : (
            <Moon className="h-[18px] w-[18px]" />
          )}
        </button>

        {/* Profile menu */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((value) => !value)}
            className="flex items-center gap-2.5 rounded-xl py-1.5 pl-1.5 pr-2.5 transition-colors hover:bg-secondary"
          >
            <div className="gradient-brand flex h-8 w-8 items-center justify-center rounded-lg text-[12.5px] font-bold text-white">
              {(user?.name || 'A').charAt(0).toUpperCase()}
            </div>
            <div className="hidden text-left leading-tight sm:block">
              <div className="text-[12.5px] font-semibold">{user?.name || 'Administrator'}</div>
              <div className="text-[10.5px] capitalize text-muted-foreground">
                {user?.role || 'admin'}
              </div>
            </div>
          </button>

          <AnimatePresence>
            {menuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                className="glass-strong absolute right-0 top-full mt-2 w-56 overflow-hidden rounded-2xl"
              >
                <div className="border-b border-border/70 px-4 py-3">
                  <p className="truncate text-[13px] font-semibold">{user?.name}</p>
                  <p className="truncate text-[11.5px] text-muted-foreground">{user?.email}</p>
                </div>
                <Link
                  href="/settings"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] hover:bg-secondary/70"
                >
                  <UserIcon className="h-4 w-4 text-muted-foreground" /> Profile & Settings
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 border-t border-border/70 px-4 py-2.5 text-left text-[13px] text-rose-500 hover:bg-rose-500/10"
                >
                  <LogOut className="h-4 w-4" /> Sign Out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
