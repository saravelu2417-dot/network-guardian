'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';

import { getToken } from '@/lib/api';

export default function RootPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace(getToken() ? '/dashboard' : '/login');
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="gradient-brand flex h-14 w-14 animate-pulse items-center justify-center rounded-2xl">
          <ShieldCheck className="h-7 w-7 text-white" />
        </div>
        <p className="text-sm text-muted-foreground">Loading Network Guardian…</p>
      </div>
    </main>
  );
}
