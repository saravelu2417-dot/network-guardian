'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BellRing,
  CheckCircle2,
  FileDown,
  FileText,
  MailCheck,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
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
import { api, type Notification } from '@/lib/api';
import { INCIDENT_LABELS, downloadBlob, formatDateTime } from '@/lib/utils';

export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [alertType, setAlertType] = useState('');
  const [days, setDays] = useState(30);
  const [exporting, setExporting] = useState('');
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getNotifications({
        days,
        status: status || undefined,
        alert_type: alertType || undefined,
        search: search || undefined,
        limit: 500,
      });
      setItems(data);
    } catch (error) {
      toast.error('Could not load notifications', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [days, status, alertType, search]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 350 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const exportAs = async (fileFormat: 'csv' | 'pdf') => {
    setExporting(fileFormat);
    try {
      const response = await api.exportNotifications(fileFormat, {
        days,
        status: status || undefined,
        alert_type: alertType || undefined,
        search: search || undefined,
      });
      const blob = await response.blob();
      downloadBlob(blob, `notification-history.${fileFormat}`);
      toast.success(`Exported as ${fileFormat.toUpperCase()}`);
    } catch (error) {
      toast.error('Export failed', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setExporting('');
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const result = await api.sendTestEmail();
      toast.success(result.message);
      load();
    } catch (error) {
      toast.error('Test email failed', {
        description:
          error instanceof Error
            ? error.message
            : 'Check SMTP credentials under Settings → Email.',
        duration: 9000,
      });
      load();
    } finally {
      setTesting(false);
    }
  };

  const remove = async (item: Notification) => {
    if (!confirm('Delete this notification record?')) return;
    try {
      await api.deleteNotification(item.id);
      toast.success('Notification deleted');
      load();
    } catch (error) {
      toast.error('Delete failed', {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const sent = items.filter((item) => item.delivery_status === 'sent').length;
  const failed = items.length - sent;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notification History"
        description="Every alert email dispatched by Network Guardian"
        icon={<BellRing className="h-5 w-5" />}
        actions={
          <>
            <Button variant="secondary" onClick={sendTest} loading={testing}>
              <Send className="h-4 w-4" /> Send Test Email
            </Button>
            <Button
              variant="secondary"
              onClick={() => exportAs('csv')}
              loading={exporting === 'csv'}
            >
              <FileDown className="h-4 w-4" /> CSV
            </Button>
            <Button
              variant="secondary"
              onClick={() => exportAs('pdf')}
              loading={exporting === 'pdf'}
            >
              <FileText className="h-4 w-4" /> PDF
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryTile
          label="Total Alerts"
          value={items.length}
          icon={<MailCheck className="h-5 w-5" />}
          tone="text-indigo-500 bg-indigo-500/12"
        />
        <SummaryTile
          label="Delivered"
          value={sent}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="text-emerald-500 bg-emerald-500/12"
        />
        <SummaryTile
          label="Failed"
          value={failed}
          icon={<XCircle className="h-5 w-5" />}
          tone="text-rose-500 bg-rose-500/12"
        />
      </div>

      <Card>
        <CardContent className="flex flex-wrap gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search recipient or subject…"
              className="pl-10"
            />
          </div>
          <Select
            value={alertType}
            onChange={(event) => setAlertType(event.target.value)}
            className="w-[176px]"
            aria-label="Alert type"
          >
            <option value="">All alert types</option>
            <option value="offline">Internet Down</option>
            <option value="restored">Connection Restored</option>
            <option value="high_latency">High Latency</option>
            <option value="packet_loss">Packet Loss</option>
            <option value="slow_speed">Slow Speed</option>
            <option value="dns_failure">DNS Failure</option>
            <option value="test">Test Email</option>
          </Select>
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="w-[150px]"
            aria-label="Delivery status"
          >
            <option value="">All statuses</option>
            <option value="sent">Delivered</option>
            <option value="failed">Failed</option>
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
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <BellRing className="mb-3 h-10 w-10 text-muted-foreground" />
            <p className="text-[15px] font-semibold">No notifications yet</p>
            <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">
              Alert emails will appear here as soon as an incident is detected.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Incident</TableHead>
                <TableHead>Alert Type</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead>Email Sent</TableHead>
                <TableHead>Date &amp; Time</TableHead>
                <TableHead>Detail</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item, index) => (
                <motion.tr
                  key={item.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: Math.min(index * 0.015, 0.3) }}
                  className="border-b border-border/70 transition-colors hover:bg-muted/45"
                >
                  <TableCell className="px-4 py-3 font-mono text-[12.5px] text-muted-foreground">
                    {item.incident_id ? `#${item.incident_id}` : '—'}
                  </TableCell>
                  <TableCell className="px-4 py-3 font-medium">
                    {INCIDENT_LABELS[item.alert_type] ?? item.alert_type}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-[12.5px]">
                    {item.recipient_email}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <Badge variant={item.delivery_status === 'sent' ? 'success' : 'danger'}>
                      {item.delivery_status === 'sent' ? 'Delivered' : 'Failed'}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 text-[12.5px]">
                    {formatDateTime(item.sent_time)}
                  </TableCell>
                  <TableCell className="max-w-[280px] px-4 py-3">
                    <p className="line-clamp-1 text-[12px] text-muted-foreground" title={item.error || item.subject}>
                      {item.error || item.subject}
                    </p>
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right">
                    <Button size="sm" variant="ghost" onClick={() => remove(item)}>
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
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

function SummaryTile({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <Card className="flex items-center gap-4 p-5">
      <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}>
        {icon}
      </div>
      <div>
        <p className="text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        <p className="stat-value mt-1">{value}</p>
      </div>
    </Card>
  );
}
