import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 3725 -> "1h 2m 5s" */
export function formatDuration(seconds?: number | null): string {
  if (seconds === null || seconds === undefined) return '—';
  const total = Math.max(0, Math.floor(seconds));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m ${s}s`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatNumber(
  value?: number | null,
  unit = '',
  digits = 1,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}${unit ? ` ${unit}` : ''}`;
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(ensureUtc(value)) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatTime(value?: string | Date | null): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(ensureUtc(value)) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** The API returns naive UTC timestamps; tag them so the browser converts correctly. */
export function ensureUtc(value: string): string {
  if (!value) return value;
  return /Z|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
}

export function relativeTime(value?: string | null): string {
  if (!value) return 'never';
  const then = new Date(ensureUtc(value)).getTime();
  if (Number.isNaN(then)) return 'never';
  const diff = Math.floor((Date.now() - then) / 1000);
  if (diff < 5) return 'just now';
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export const STATUS_META: Record<
  string,
  { label: string; dot: string; text: string; bg: string; ring: string }
> = {
  online: {
    label: 'Online',
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
    bg: 'bg-emerald-500/10',
    ring: 'ring-emerald-500/30',
  },
  slow: {
    label: 'Degraded',
    dot: 'bg-amber-500',
    text: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-500/10',
    ring: 'ring-amber-500/30',
  },
  offline: {
    label: 'Offline',
    dot: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    bg: 'bg-rose-500/10',
    ring: 'ring-rose-500/30',
  },
  pending: {
    label: 'Initialising',
    dot: 'bg-slate-400',
    text: 'text-slate-500',
    bg: 'bg-slate-500/10',
    ring: 'ring-slate-500/30',
  },
  unconfigured: {
    label: 'Not configured',
    dot: 'bg-slate-400',
    text: 'text-slate-500',
    bg: 'bg-slate-500/10',
    ring: 'ring-slate-500/30',
  },
};

export const INCIDENT_LABELS: Record<string, string> = {
  offline: 'Internet Down',
  high_latency: 'High Latency',
  packet_loss: 'Packet Loss',
  slow_speed: 'Slow Speed',
  dns_failure: 'DNS Failure',
  restored: 'Connection Restored',
  test: 'Test Email',
  password_reset: 'Password Reset',
};

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
