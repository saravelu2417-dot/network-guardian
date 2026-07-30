'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';

import { Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { LiveStatusContext } from '@/components/live-status-context';
import { useLiveStatus } from '@/hooks/use-live-status';
import { getToken } from '@/lib/api';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authorised, setAuthorised] = useState(false);

  // Route guard — every page under (app) requires a valid token.
  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    setAuthorised(true);
  }, [router]);

  const live = useLiveStatus({ notify: true });

  if (!authorised) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <LiveStatusContext.Provider value={live}>
      <div className="min-h-screen bg-background">
        {/* Ambient background wash */}
        <div className="pointer-events-none fixed inset-0 opacity-[0.55]">
          <div className="absolute -left-40 top-0 h-[420px] w-[420px] rounded-full bg-indigo-500/[0.07] blur-3xl" />
          <div className="absolute -right-40 top-1/3 h-[460px] w-[460px] rounded-full bg-violet-500/[0.07] blur-3xl" />
        </div>

        <Sidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          status={live.status?.status ?? 'pending'}
          openIncidents={live.status?.open_incidents ?? 0}
        />

        <div className="relative lg:pl-[264px]">
          <Topbar
            onMenuClick={() => setSidebarOpen(true)}
            connected={live.connected}
            status={live.status?.status ?? 'pending'}
            lastChecked={live.status?.last_checked}
            onRefresh={live.refresh}
          />

          <AnimatePresence mode="wait">
            <motion.main
              key={pathname}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto max-w-[1560px] p-4 sm:p-6 lg:p-8"
            >
              {children}
            </motion.main>
          </AnimatePresence>
        </div>
      </div>
    </LiveStatusContext.Provider>
  );
}
