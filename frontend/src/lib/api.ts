'use client';

/** Typed API client with JWT handling and automatic session-expiry redirect. */

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:8000';

const TOKEN_KEY = 'ng_token';
const USER_KEY = 'ng_user';

export type User = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  created_at: string;
};

export type Company = {
  id: number;
  company_name: string;
  branch_name?: string | null;
  city?: string | null;
  gateway_ip: string;
  router_ip?: string | null;
  firewall_ip?: string | null;
  isp_name?: string | null;
  admin_email: string;
  backup_email?: string | null;
  monitoring_interval: number;
  latency_threshold: number;
  packet_loss_threshold: number;
  speed_threshold: number;
  created_at: string;
  updated_at: string;
};

/** A company row enriched with its most recent monitoring result — powers the Company Setup table. */
export type CompanyWithStatus = Company & {
  status: 'online' | 'slow' | 'offline' | 'pending';
  latency: number | null;
  packet_loss: number | null;
  last_checked: string | null;
  open_incidents: number;
  gateway_reachable: boolean | null;
};

/** Per-company live payload pushed over /ws/live as {"type":"company_status",...}. */
export type CompanyStatusEvent = {
  type: 'company_status';
  company_id: number;
  status: 'online' | 'slow' | 'offline';
  latency: number | null;
  packet_loss: number;
  last_checked: string;
  open_incidents: number;
  gateway_reachable: boolean;
};

/** Returned by create/update — the result of an immediate reachability probe. */
export type CompanySaveResult = Company & {
  gateway_reachable: boolean | null;
  reachability_detail?: string | null;
};

export type Stats = {
  total_checks?: number;
  successful_checks?: number;
  failed_checks?: number;
  average_ping?: number | null;
  average_packet_loss?: number;
  total_downtime_seconds?: number;
  uptime_percentage?: number;
};

export type LiveStatus = {
  company: Company | null;
  status: 'online' | 'slow' | 'offline' | 'pending' | 'unconfigured';
  latency: number | null;
  jitter: number | null;
  packet_loss: number;
  download_speed: number | null;
  upload_speed: number | null;
  dns_time: number | null;
  http_time: number | null;
  gateway_reachable: boolean;
  internet_reachable: boolean;
  last_checked: string | null;
  uptime_seconds: number;
  detail?: string | null;
  stats: Stats;
  open_incidents: number;
};

export type MonitoringLog = {
  id: number;
  timestamp: string;
  latency: number | null;
  jitter: number | null;
  packet_loss: number;
  download_speed: number | null;
  upload_speed: number | null;
  dns_time: number | null;
  http_time: number | null;
  gateway_reachable: boolean;
  internet_reachable: boolean;
  status: string;
  detail: string | null;
};

export type Incident = {
  id: number;
  incident_type: string;
  severity: string;
  message: string | null;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  resolved: boolean;
  latency: number | null;
  packet_loss: number | null;
  download_speed: number | null;
};

export type Notification = {
  id: number;
  incident_id: number | null;
  recipient_email: string;
  subject: string;
  alert_type: string;
  sent_time: string;
  delivery_status: string;
  error: string | null;
};

/** One row of the simplified Reports table — a single check, any company. */
export type RecentMonitoringRow = {
  company_name: string;
  gateway_ip: string;
  status: 'online' | 'slow' | 'offline' | string;
  timestamp: string;
};

export type Report = {
  id: number;
  report_type: string;
  file_format: string;
  period_start: string;
  period_end: string;
  generated_at: string;
  file_path: string;
  generated_by: string | null;
};

export type ReportSummary = {
  period_start: string;
  period_end: string;
  total_checks: number;
  successful_checks: number;
  failed_checks: number;
  avg_latency: number;
  avg_packet_loss: number;
  avg_download: number;
  avg_upload: number;
  uptime_percentage: number;
  total_downtime_seconds: number;
  longest_downtime_seconds: number;
  incident_count: number;
  incidents_by_type: Record<string, number>;
  series: Array<{
    timestamp: string;
    latency: number | null;
    packet_loss: number | null;
    download_speed: number | null;
    upload_speed: number | null;
    status: string;
  }>;
};

export type AppSettings = {
  monitoring: Record<string, any>;
  email: Record<string, any>;
  notifications: Record<string, any>;
  appearance: Record<string, any>;
  profile?: User;
};

// --- Token helpers ----------------------------------------------------------

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function setSession(token: string, user: User, remember: boolean) {
  const store = remember ? localStorage : sessionStorage;
  store.setItem(TOKEN_KEY, token);
  store.setItem(USER_KEY, JSON.stringify(user));
}

export function getStoredUser(): User | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  try {
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  [localStorage, sessionStorage].forEach((store) => {
    store.removeItem(TOKEN_KEY);
    store.removeItem(USER_KEY);
  });
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function parseError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((item: any) => `${item.loc?.slice(-1)[0] ?? ''}: ${item.msg}`)
        .join(', ');
    }
    return JSON.stringify(data);
  } catch {
    return response.statusText || 'Request failed';
  }
}

type RequestOptions = RequestInit & { raw?: boolean };

export async function apiFetch<T = any>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (response.status === 401) {
    clearSession();
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login?expired=1';
    }
    throw new ApiError('Session expired. Please sign in again.', 401);
  }

  if (!response.ok) {
    throw new ApiError(await parseError(response), response.status);
  }

  if (options.raw) return response as unknown as T;
  if (response.status === 204) return null as T;

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) return response as unknown as T;
  return (await response.json()) as T;
}

// --- Endpoints --------------------------------------------------------------

export const api = {
  login: (email: string, password: string, remember_me: boolean) =>
    apiFetch<{ access_token: string; expires_in: number; user: User }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password, remember_me }) },
    ),
  logout: () => apiFetch('/api/auth/logout', { method: 'POST' }),
  me: () => apiFetch<User>('/api/auth/me'),
  updateProfile: (payload: Record<string, any>) =>
    apiFetch<User>('/api/auth/me', { method: 'PUT', body: JSON.stringify(payload) }),
  forgotPassword: (email: string) =>
    apiFetch<{ message: string; dev_token?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPassword: (token: string, new_password: string) =>
    apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, new_password }),
    }),

  getCompany: () => apiFetch<Company | null>('/api/company'),
  listCompanies: () => apiFetch<CompanyWithStatus[]>('/api/company/all'),
  suggestGateway: () =>
    apiFetch<{ gateway_ip: string | null; local_ip: string | null }>('/api/company/suggest'),
  createCompany: (payload: Record<string, any>) =>
    apiFetch<CompanySaveResult>('/api/company', { method: 'POST', body: JSON.stringify(payload) }),
  updateCompany: (id: number, payload: Record<string, any>) =>
    apiFetch<CompanySaveResult>(`/api/company/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteCompany: (id: number) => apiFetch(`/api/company/${id}`, { method: 'DELETE' }),

  getStatus: () => apiFetch<LiveStatus>('/api/monitoring/status'),
  getHistory: (hours = 6, limit = 500) =>
    apiFetch<MonitoringLog[]>(`/api/monitoring/history?hours=${hours}&limit=${limit}`),
  runCheck: () => apiFetch('/api/monitoring/run', { method: 'POST' }),
  pingHost: (host: string) =>
    apiFetch<Record<string, any>>(`/api/monitoring/ping?host=${encodeURIComponent(host)}`),

  getIncidents: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return apiFetch<Incident[]>(`/api/incidents?${query.toString()}`);
  },
  incidentSummary: (days = 7) =>
    apiFetch<{ total: number; open: number; by_type: Record<string, number>; by_severity: Record<string, number> }>(
      `/api/incidents/summary?days=${days}`,
    ),
  updateIncident: (id: number, payload: Record<string, any>) =>
    apiFetch<Incident>(`/api/incidents/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteIncident: (id: number) => apiFetch(`/api/incidents/${id}`, { method: 'DELETE' }),

  getNotifications: (params: Record<string, string | number | undefined> = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return apiFetch<Notification[]>(`/api/notifications?${query.toString()}`);
  },
  exportNotifications: (fileFormat: 'csv' | 'pdf', params: Record<string, any> = {}) => {
    const query = new URLSearchParams({ file_format: fileFormat });
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return apiFetch<Response>(`/api/notifications/export?${query.toString()}`, { raw: true });
  },
  deleteNotification: (id: number) =>
    apiFetch(`/api/notifications/${id}`, { method: 'DELETE' }),
  sendTestEmail: (recipient?: string) =>
    apiFetch<{ message: string }>('/api/notifications/send-email', {
      method: 'POST',
      body: JSON.stringify({ recipient }),
    }),

  getReports: () => apiFetch<Report[]>('/api/reports'),
  getRecentReport: (limit = 10) =>
    apiFetch<RecentMonitoringRow[]>(`/api/reports/recent?limit=${limit}`),
  downloadRecentReportPdf: (limit = 10) =>
    apiFetch<Response>(`/api/reports/recent/download?limit=${limit}`, { raw: true }),
  reportSummary: (reportType: string, start?: string, end?: string) => {
    const query = new URLSearchParams({ report_type: reportType });
    if (start) query.set('start_date', start);
    if (end) query.set('end_date', end);
    return apiFetch<ReportSummary>(`/api/reports/summary?${query.toString()}`);
  },
  generateReport: (payload: Record<string, any>) =>
    apiFetch<Response>('/api/reports/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
      raw: true,
    }),
  deleteReport: (id: number) => apiFetch(`/api/reports/${id}`, { method: 'DELETE' }),

  getSettings: () => apiFetch<AppSettings>('/api/settings'),
  updateSettings: (payload: Record<string, any>) =>
    apiFetch<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),
};

export function wsUrl(): string {
  const token = getToken() || '';
  const base = API_BASE.replace(/^http/, 'ws');
  return `${base}/ws/live?token=${encodeURIComponent(token)}`;
}
