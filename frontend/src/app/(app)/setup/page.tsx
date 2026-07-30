'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Globe2,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Radio,
  Search,
  Server,
  Trash2,
  Wifi,
} from 'lucide-react';
import { toast } from 'sonner';

import { useLive } from '@/components/live-status-context';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TableSkeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useCompaniesStatus } from '@/hooks/use-companies-status';
import { api, type CompanyWithStatus } from '@/lib/api';
import { cn, formatNumber, relativeTime, STATUS_META } from '@/lib/utils';

type FormValues = {
  company_name: string;
  city: string;
  isp_name: string;
  gateway_ip: string;
  admin_email: string;
};

const EMPTY_FORM: FormValues = {
  company_name: '',
  city: '',
  isp_name: '',
  gateway_ip: '',
  admin_email: '',
};

// Mirrors the backend's _validate_host: a dotted-quad-shaped string MUST pass
// strict IPv4 range checking and must never fall through to the hostname
// pattern below (which would otherwise wrongly accept "999.999.999.999").
const DOTTED_QUAD = /^\d{1,3}(\.\d{1,3}){3}$/;
const STRICT_IPV4 = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_OR_HOSTNAME =
  /^([a-fA-F0-9:]+:[a-fA-F0-9:]*|(?=.{1,253}$)[a-zA-Z0-9]([-a-zA-Z0-9]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([-a-zA-Z0-9]*[a-zA-Z0-9])?)*)$/;

function validateHost(value: string): string | true {
  if (DOTTED_QUAD.test(value)) {
    return STRICT_IPV4.test(value) || 'Each part of an IPv4 address must be 0–255';
  }
  return IPV6_OR_HOSTNAME.test(value) || 'Enter a valid IP address or hostname';
}

const PAGE_SIZE = 8;

type SortKey = 'company_name' | 'city' | 'isp_name' | 'gateway_ip' | 'admin_email' | 'status';

const SEARCHABLE: (keyof CompanyWithStatus)[] = [
  'company_name',
  'city',
  'isp_name',
  'gateway_ip',
  'admin_email',
];

export default function SetupPage() {
  const { refresh: refreshLive } = useLive();
  const { companies, loading, connected, refresh, setCompanies } = useCompaniesStatus();

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('company_name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyWithStatus | null>(null);
  const [viewing, setViewing] = useState<CompanyWithStatus | null>(null);
  const [deleting, setDeleting] = useState<CompanyWithStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [removing, setRemoving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: EMPTY_FORM });

  useEffect(() => {
    setPage(1);
  }, [search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) =>
      SEARCHABLE.some((key) => String(c[key] ?? '').toLowerCase().includes(q)),
    );
  }, [companies, search]);

  const sorted = useMemo(() => {
    const rows = [...filtered];
    rows.sort((a, b) => {
      const av = String(a[sortKey] ?? '').toLowerCase();
      const bv = String(b[sortKey] ?? '').toLowerCase();
      const cmp = av.localeCompare(bv);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const openAdd = () => {
    setEditing(null);
    reset(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (company: CompanyWithStatus) => {
    setEditing(company);
    reset({
      company_name: company.company_name,
      city: company.city ?? '',
      isp_name: company.isp_name ?? '',
      gateway_ip: company.gateway_ip,
      admin_email: company.admin_email,
    });
    setFormOpen(true);
  };

  const testGateway = async () => {
    const host = getValues('gateway_ip');
    if (!host) {
      toast.error('Enter a gateway IP first');
      return;
    }
    setTesting(true);
    try {
      const result = await api.pingHost(host);
      if (result.reachable) {
        toast.success(`${host} is reachable`, {
          description: `Latency ${result.latency ?? '—'} ms · packet loss ${result.packet_loss}%`,
        });
      } else {
        toast.error(`${host} is not reachable`, { description: result.detail || undefined });
      }
    } catch (error) {
      toast.error('Probe failed', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setTesting(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    setSaving(true);
    try {
      const saved = editing
        ? await api.updateCompany(editing.id, values)
        : await api.createCompany(values);

      if (saved.gateway_reachable === false) {
        // Still saved — monitoring will keep retrying — but the admin needs to
        // know right away that this server can't currently reach that IP.
        toast.warning(`Gateway IP ${values.gateway_ip} is not reachable`, {
          description:
            'The monitoring server could not reach this address. Verify the IP, or ' +
            'make sure this server is connected to the same network as the gateway.',
          duration: 9000,
        });
      } else if (editing) {
        toast.success('Company updated', {
          description: `Now monitoring ${values.gateway_ip} for ${values.company_name}.`,
        });
      } else {
        toast.success('Company added — monitoring started', {
          description: `${values.company_name} (${values.gateway_ip}) is reachable and being probed every 30s.`,
        });
      }
      setFormOpen(false);
      await refresh();
      refreshLive();
    } catch (error) {
      toast.error(editing ? 'Update failed' : 'Save failed', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setRemoving(true);
    try {
      await api.deleteCompany(deleting.id);
      setCompanies((prev) => prev.filter((c) => c.id !== deleting.id));
      toast.success(`'${deleting.company_name}' deleted`);
      setDeleting(null);
      refreshLive();
    } catch (error) {
      toast.error('Delete failed', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Company Setup"
        description="Every company below is monitored continuously and independently on its own gateway"
        icon={<Building2 className="h-5 w-5" />}
        actions={
          <>
            <Badge variant={connected ? 'success' : 'neutral'}>
              <Radio className="h-3 w-3" /> {connected ? 'Live' : 'Polling'}
            </Badge>
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" /> Add Company
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search company, city, ISP, gateway IP or email…"
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : companies.length === 0 ? (
          <EmptyState onAdd={openAdd} />
        ) : sorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Search className="mb-3 h-9 w-9 text-muted-foreground" />
            <p className="text-[15px] font-semibold">No companies match &ldquo;{search}&rdquo;</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Try a different company name, city, ISP or IP address.
            </p>
          </div>
        ) : (
          <>
            <div className="max-h-[560px] overflow-y-auto">
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-card/95 backdrop-blur">
                  <TableRow>
                    <SortableHead label="Company Name" col="company_name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <SortableHead label="City" col="city" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <SortableHead label="ISP Name" col="isp_name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <SortableHead label="Gateway IP Address" col="gateway_ip" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <SortableHead label="Administrator Email" col="admin_email" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <SortableHead label="Internet Status" col="status" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <AnimatePresence initial={false}>
                    {paged.map((company, index) => {
                      const meta = STATUS_META[company.status] ?? STATUS_META.pending;
                      return (
                        <motion.tr
                          key={company.id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ delay: Math.min(index * 0.02, 0.25) }}
                          className={cn(
                            'border-b border-border/70 transition-colors hover:bg-muted/45',
                            index % 2 === 1 && 'bg-muted/20',
                          )}
                        >
                          <TableCell className="font-medium">{company.company_name}</TableCell>
                          <TableCell className="text-muted-foreground">{company.city || '—'}</TableCell>
                          <TableCell className="text-muted-foreground">{company.isp_name || '—'}</TableCell>
                          <TableCell className="font-mono text-[12.5px]">{company.gateway_ip}</TableCell>
                          <TableCell className="text-muted-foreground">{company.admin_email}</TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1',
                                  meta.bg,
                                  meta.text,
                                  meta.ring,
                                )}
                              >
                                <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
                                {meta.label}
                              </span>
                              <ReachabilityTag reachable={company.gateway_reachable} />
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="ghost" onClick={() => setViewing(company)} title="View">
                                <Eye className="h-4 w-4 text-muted-foreground" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => openEdit(company)} title="Edit">
                                <Pencil className="h-4 w-4 text-primary" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setDeleting(company)} title="Delete">
                                <Trash2 className="h-4 w-4 text-rose-500" />
                              </Button>
                            </div>
                          </TableCell>
                        </motion.tr>
                      );
                    })}
                  </AnimatePresence>
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-border/70 px-5 py-3.5 sm:flex-row">
              <p className="text-[12.5px] text-muted-foreground">
                Showing <span className="font-medium text-foreground">{paged.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}
                </span>
                –<span className="font-medium text-foreground">{(currentPage - 1) * PAGE_SIZE + paged.length}</span> of{' '}
                <span className="font-medium text-foreground">{sorted.length}</span> compan{sorted.length === 1 ? 'y' : 'ies'}
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-2 text-[12.5px] tabular-nums text-muted-foreground">
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Add / Edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>{editing ? 'Edit Company' : 'Add Company'}</DialogTitle>
              <DialogDescription>
                {editing
                  ? 'Update the network details for this company.'
                  : 'Register a new company gateway. Monitoring starts immediately after saving.'}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 px-6 py-5">
              <Field label="Company Name" required error={errors.company_name?.message}>
                <Input
                  placeholder="Acme Technologies Pvt Ltd"
                  {...register('company_name', {
                    required: 'Company name is required',
                    minLength: { value: 2, message: 'Too short' },
                  })}
                />
              </Field>
              <Field label="City" required error={errors.city?.message}>
                <Input
                  placeholder="Chennai"
                  {...register('city', { required: 'City is required' })}
                />
              </Field>
              <Field label="ISP Name" required error={errors.isp_name?.message}>
                <Input
                  placeholder="Airtel / Jio Fiber / ACT"
                  {...register('isp_name', { required: 'ISP name is required' })}
                />
              </Field>
              <Field label="Gateway IP Address" required error={errors.gateway_ip?.message}>
                <div className="flex gap-2">
                  <Input
                    placeholder="192.168.1.1"
                    className="font-mono"
                    {...register('gateway_ip', {
                      required: 'Gateway IP is required',
                      validate: validateHost,
                    })}
                  />
                  <Button type="button" variant="secondary" onClick={testGateway} loading={testing} className="shrink-0">
                    <Search className="h-4 w-4" /> Test
                  </Button>
                </div>
                <p className="text-[11.5px] text-muted-foreground">
                  This is the monitoring target — the company&rsquo;s router/firewall, not this computer.
                </p>
              </Field>
              <Field label="Administrator Email" required error={errors.admin_email?.message}>
                <Input
                  type="email"
                  placeholder="admin@company.com"
                  {...register('admin_email', {
                    required: 'Administrator email is required',
                    pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' },
                  })}
                />
              </Field>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {editing ? 'Save Changes' : 'Save & Start Monitoring'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* View dialog */}
      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent>
          {viewing && (
            <>
              <DialogHeader>
                <DialogTitle>{viewing.company_name}</DialogTitle>
                <DialogDescription>Network monitoring details</DialogDescription>
              </DialogHeader>
              <div className="space-y-3.5 px-6 py-5">
                <DetailRow icon={<MapPin className="h-4 w-4" />} label="City" value={viewing.city || '—'} />
                <DetailRow icon={<Wifi className="h-4 w-4" />} label="ISP Name" value={viewing.isp_name || '—'} />
                <DetailRow icon={<Server className="h-4 w-4" />} label="Gateway IP" value={viewing.gateway_ip} mono />
                <DetailRow icon={<Mail className="h-4 w-4" />} label="Administrator Email" value={viewing.admin_email} />
                <DetailRow
                  icon={<Globe2 className="h-4 w-4" />}
                  label="Internet Status"
                  value={
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1',
                        STATUS_META[viewing.status]?.bg,
                        STATUS_META[viewing.status]?.text,
                        STATUS_META[viewing.status]?.ring,
                      )}
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_META[viewing.status]?.dot)} />
                      {STATUS_META[viewing.status]?.label}
                    </span>
                  }
                />
                <DetailRow
                  icon={<Radio className="h-4 w-4" />}
                  label="Reachable from server"
                  value={<ReachabilityTag reachable={viewing.gateway_reachable} />}
                />
                <div className="grid grid-cols-3 gap-3 border-t border-border/70 pt-3.5">
                  <MiniStat label="Latency" value={formatNumber(viewing.latency, 'ms')} />
                  <MiniStat label="Packet Loss" value={formatNumber(viewing.packet_loss, '%')} />
                  <MiniStat label="Open Incidents" value={String(viewing.open_incidents)} />
                </div>
                <p className="text-[11.5px] text-muted-foreground">
                  Last checked {relativeTime(viewing.last_checked)}
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewing(null)}>
                  Close
                </Button>
                <Button
                  onClick={() => {
                    openEdit(viewing);
                    setViewing(null);
                  }}
                >
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-500/12 text-rose-500">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <DialogTitle>Delete Company</DialogTitle>
            </div>
            <DialogDescription className="pt-1">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-foreground">{deleting?.company_name}</span>? This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={removing}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} loading={removing}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReachabilityTag({ reachable }: { reachable: boolean | null }) {
  if (reachable === null) {
    return <span className="text-[11px] text-muted-foreground">Not checked yet</span>;
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[11px] font-medium',
        reachable ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', reachable ? 'bg-emerald-500' : 'bg-rose-500')} />
      {reachable ? 'Reachable' : 'Not Reachable'}
    </span>
  );
}

function SortableHead({
  label,
  col,
  sortKey,
  sortDir,
  onSort,
}: {
  label: string;
  col: SortKey;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  onSort: (col: SortKey) => void;
}) {
  const active = sortKey === col;
  return (
    <TableHead>
      <button
        type="button"
        onClick={() => onSort(col)}
        className={cn(
          'inline-flex items-center gap-1 rounded transition-colors hover:text-foreground',
          active && 'text-foreground',
        )}
      >
        {label}
        {active ? (
          sortDir === 'asc' ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </TableHead>
  );
}

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}
        {required && <span className="ml-0.5 text-rose-500">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
    </div>
  );
}

function DetailRow({
  icon,
  label,
  value,
  mono,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className={cn('text-[13.5px] font-medium', mono && 'font-mono')}>{value}</span>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-secondary/60 p-3 text-center">
      <p className="text-[15px] font-bold tabular-nums">{value}</p>
      <p className="mt-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">{label}</p>
    </div>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="gradient-brand mb-4 flex h-14 w-14 items-center justify-center rounded-2xl shadow-lg shadow-indigo-500/20">
        <Building2 className="h-7 w-7 text-white" />
      </div>
      <p className="text-[16px] font-semibold">No companies configured yet</p>
      <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">
        Add a company and its gateway IP to start continuous, real-time internet monitoring.
      </p>
      <Button className="mt-5" onClick={onAdd}>
        <Plus className="h-4 w-4" /> Add Company
      </Button>
    </div>
  );
}
