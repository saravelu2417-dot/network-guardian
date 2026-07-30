'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { api, getToken, wsUrl, type CompanyStatusEvent, type CompanyWithStatus } from '@/lib/api';

/**
 * Loads every monitored company and keeps their status live via the shared
 * WebSocket feed (each row is probed independently on its own timer), with
 * REST polling as a fallback if the socket can't be established.
 */
export function useCompaniesStatus() {
  const [companies, setCompanies] = useState<CompanyWithStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attempts = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const data = await api.listCompanies();
      setCompanies(data);
    } catch {
      /* transient errors are surfaced by the page's own error handling */
    } finally {
      setLoading(false);
    }
  }, []);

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
          if (payload.type !== 'company_status') return;
          const update = payload as CompanyStatusEvent;
          setCompanies((prev) => {
            const index = prev.findIndex((c) => c.id === update.company_id);
            if (index === -1) return prev; // new/unknown row — next refresh() picks it up
            const next = [...prev];
            next[index] = {
              ...next[index],
              status: update.status,
              latency: update.latency,
              packet_loss: update.packet_loss,
              last_checked: update.last_checked,
              open_incidents: update.open_incidents,
              gateway_reachable: update.gateway_reachable,
            };
            return next;
          });
        } catch {
          /* ignore malformed frames */
        }
      };

      socket.onclose = () => {
        setConnected(false);
        socketRef.current = null;
        attempts.current += 1;
        const delay = Math.min(1000 * 2 ** attempts.current, 15000);
        retryRef.current = setTimeout(connect, delay);
        if (!pollRef.current) pollRef.current = setInterval(refresh, 8000);
      };

      socket.onerror = () => socket.close();
    } catch {
      if (!pollRef.current) pollRef.current = setInterval(refresh, 8000);
    }
  }, [refresh]);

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

  return { companies, loading, connected, refresh, setCompanies };
}
