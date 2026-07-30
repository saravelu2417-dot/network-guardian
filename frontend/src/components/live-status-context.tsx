'use client';

import { createContext, useContext } from 'react';
import type { LiveStatus } from '@/lib/api';

export type LiveStatusValue = {
  status: LiveStatus | null;
  connected: boolean;
  loading: boolean;
  refresh: () => void | Promise<void>;
};

export const LiveStatusContext = createContext<LiveStatusValue>({
  status: null,
  connected: false,
  loading: true,
  refresh: () => {},
});

export function useLive() {
  return useContext(LiveStatusContext);
}
