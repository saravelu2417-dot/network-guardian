'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { api, getToken, wsUrl, type LiveStatus } from '@/lib/api';
import { INCIDENT_LABELS } from '@/lib/utils';

type Options = { notify?: boolean };

/**
 * Subscribes to the backend WebSocket for live status and falls back to REST
 * polling if the socket cannot be established.
 */
export function useLiveStatus({ notify = true }: Options = {}) {
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  const socketRef = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previousStatus = useRef<string | null>(null);
  const attempts = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const data = await api.getStatus();
      setStatus(data);
    } catch {
      /* transient errors are surfaced by the connection badge */
    } finally {
      setLoading(false);
    }
  }, []);

  const announce = useCallback(
    (next: LiveStatus) => {
      if (!notify) return;
      const previous = previousStatus.current;
      previousStatus.current = next.status;
      if (!previous || previous === next.status) return;

      if (next.status === 'offline') {
        toast.error('Internet connection is DOWN', {
          description: next.detail || 'The gateway is unreachable.',
          duration: 8000,
        });
        notifyBrowser('Internet Down', next.detail || 'Gateway unreachable');
      } else if (next.status === 'slow') {
        toast.warning('Connection degraded', {
          description: next.detail || 'A performance threshold was breached.',
        });
      } else if (next.status === 'online' && previous !== 'pending') {
        toast.success('Internet connection restored', {
          description: 'All checks are passing again.',
        });
        notifyBrowser('Connection Restored', 'All checks are passing again.');
      }
    },
    [notify],
  );

  const connect = useCallback(() => {
    if (!getToken() || typeof window === 'undefined') return;

    try {
      const socket = new WebSocket(wsUrl());
      socketRef.current = socket;

      socket.onopen = () => {
        setConnected(true);
        attempts.current = 0;
        if (pollRef.current) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type !== 'status') return;
          setStatus(payload as LiveStatus);
          setLoading(false);
          announce(payload as LiveStatus);

          const opened: number[] = payload.incident_events?.opened ?? [];
          if (notify && opened.length && payload.status !== 'offline') {
            toast.warning(`${opened.length} new incident(s) detected`, {
              description: payload.detail || undefined,
            });
          }
        } catch {
          /* ignore malformed frames */
        }
      };

      socket.onclose = () => {
        setConnected(false);
        socketRef.current = null;
        // Exponential backoff, capped at 15s, plus REST polling as a fallback.
        attempts.current += 1;
        const delay = Math.min(1000 * 2 ** attempts.current, 15000);
        retryRef.current = setTimeout(connect, delay);
        if (!pollRef.current) pollRef.current = setInterval(refresh, 15000);
      };

      socket.onerror = () => socket.close();
    } catch {
      if (!pollRef.current) pollRef.current = setInterval(refresh, 15000);
    }
  }, [announce, notify, refresh]);

  useEffect(() => {
    refresh();
    connect();
    return () => {
      if (retryRef.current) clearTimeout(retryRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { status, connected, loading, refresh };
}

function notifyBrowser(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    new Notification(`Network Guardian — ${title}`, { body, icon: '/favicon.ico' });
  }
}

export { INCIDENT_LABELS };
