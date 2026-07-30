'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, CheckCircle2, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TableSkeleton } from '@/components/ui/skeleton';
import { api, type Incident } from '@/lib/api';
import { INCIDENT_LABELS, formatDateTime, formatDuration, formatNumber } from '@/lib/utils';

const SEVERITY_VARIANT: Record<string, 'danger' | 'warning' | 'success'> = {
  critical: 'danger',
  warning: 'warning',
  info: 'success',
};

export default function IncidentsPage() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [severity, setSeverity] = useState('');
  const [state, setState] = useState('');
  const [days, setDays] = useState(30);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getIncidents({
        days,
        incident_type: type || undefined,
        severity: severity || undefined,
        resolved: state === '' ? undefined : state === 'resolved',
        search: search || undefined,
        limit: 500,
      });
      setIncidents(data);
    } catch (error) {
      toast.error('Could not load incidents', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [days, type, severity, state, search]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 350 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const resolve = async (incident: Incident) => {
    try {
      await api.updateIncident(incident.id, { resolved: true });
      toast.success(`Incident #${incident.id} marked resolved`);
      load();
    } catch (error) {
      toast.error('Update failed', {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const remove = async (incident: Incident) => {
    if (!confirm(`Delete incident #${incident.id}? This cannot be undone.`)) return;
    try {
      await api.deleteIncident(incident.id);
      toast.success('Incident deleted');
      load();
    } catch (error) {
      toast.error('Delete failed', {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const open = incidents.filter((incident) => !incident.resolved).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Incidents"
        description="Every connectivity issue detected by the monitoring engine"
        icon={<Activity className="h-5 w-5" />}
        actions={
          <>
            <Badge variant={open ? 'danger' : 'success'}>{open} open</Badge>
            <Badge variant="neutral">{incidents.length} total</Badge>
          </>
        }
      />

      {/* Filters — one row above the table */}
      <Card>
        <CardContent className="flex flex-wrap gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search incident messages…"
              className="pl-10"
            />
          </div>
          <Select
            value={type}
            onChange={(event) => setType(event.target.value)}
            className="w-[172px]"
            aria-label="Incident type"
          >
            <option value="">All types</option>
            <option value="offline">Internet Down</option>
            <option value="high_latency">High Latency</option>
            <option value="packet_loss">Packet Loss</option>
            <option value="slow_speed">Slow Speed</option>
            <option value="dns_failure">DNS Failure</option>
          </Select>
          <Select
            value={severity}
            onChange={(event) => setSeverity(event.target.value)}
            className="w-[150px]"
            aria-label="Severity"
          >
            <option value="">All severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </Select>
          <Select
            value={state}
            onChange={(event) => setState(event.target.value)}
            className="w-[140px]"
            aria-label="Status"
          >
            <option value="">All states</option>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
          </Select>
          <Select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="w-[142px]"
            aria-label="Time range"
          >
            <option value={1}>Last 24 hours</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </Select>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={8} />
        ) : incidents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <CheckCircle2 className="mb-3 h-10 w-10 text-emerald-500" />
            <p className="text-[15px] font-semibold">No incidents found</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Your connection has been healthy for the selected period.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Started</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Latency</TableHead>
                <TableHead>Loss</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {incidents.map((incident, index) => (
                <motion.tr
                  key={incident.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: Math.min(index * 0.015, 0.3) }}
                  className="border-b border-border/70 transition-colors hover:bg-muted/45"
                >
                  <TableCell className="px-4 py-3 font-mono text-[12.5px] text-muted-foreground">
                    #{incident.id}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <div className="font-medium">
                      {INCIDENT_LABELS[incident.incident_type] ?? incident.incident_type}
                    </div>
                    <div className="mt-0.5 line-clamp-1 max-w-[320px] text-[11.5px] text-muted-foreground">
                      {incident.message}
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <Badge variant={SEVERITY_VARIANT[incident.severity] ?? 'neutral'}>
                      {incident.severity}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <Badge variant={incident.resolved ? 'success' : 'danger'}>
                      {incident.resolved ? 'Resolved' : 'Ongoing'}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 text-[12.5px]">
                    {formatDateTime(incident.start_time)}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-[12.5px] tabular-nums">
                    {incident.resolved ? formatDuration(incident.duration_seconds) : 'Ongoing'}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-[12.5px] tabular-nums">
                    {formatNumber(incident.latency, 'ms')}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-[12.5px] tabular-nums">
                    {formatNumber(incident.packet_loss, '%')}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {!incident.resolved && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => resolve(incident)}
                          title="Mark as resolved"
                        >
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => remove(incident)}
                        title="Delete incident"
                      >
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    </div>
                  </TableCell>
                </motion.tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
