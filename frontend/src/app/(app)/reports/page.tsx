'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Gauge,
  SignalLow,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, type ReportSummary } from '@/lib/api';
import { cn, formatDuration } from '@/lib/utils';

const FULL_REPORT_LIMIT = 50;

type Metric = {
  label: string;
  value: string;
  icon: React.ElementType;
  tint: string;
};

function mostCommonIssue(byType: Record<string, number>): string {
  const entries = Object.entries(byType);
  if (entries.length === 0) return 'None';
  const [label] = entries.sort((a, b) => b[1] - a[1])[0];
  return label
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function buildMetrics(summary: ReportSummary): Metric[] {
  return [
    {
      label: 'Uptime',
      value: `${summary.uptime_percentage.toFixed(1)}%`,
      icon: Activity,
      tint: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
    },
    {
      label: 'Total Checks',
      value: summary.total_checks.toLocaleString(),
      icon: CheckCircle2,
      tint: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10',
    },
    {
      label: 'Failed Checks',
      value: summary.failed_checks.toLocaleString(),
      icon: XCircle,
      tint: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
    },
    {
      label: 'Average Latency',
      value: `${summary.avg_latency.toFixed(0)} ms`,
      icon: Gauge,
      tint: 'text-sky-600 dark:text-sky-400 bg-sky-500/10',
    },
    {
      label: 'Average Packet Loss',
      value: `${summary.avg_packet_loss.toFixed(1)}%`,
      icon: SignalLow,
      tint: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
    },
    {
      label: 'Average Download Speed',
      value: `${summary.avg_download.toFixed(1)} Mbps`,
      icon: ArrowDownToLine,
      tint: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10',
    },
    {
      label: 'Average Upload Speed',
      value: `${summary.avg_upload.toFixed(1)} Mbps`,
      icon: ArrowUpFromLine,
      tint: 'text-violet-600 dark:text-violet-400 bg-violet-500/10',
    },
    {
      label: 'Total Downtime',
      value: formatDuration(summary.total_downtime_seconds),
      icon: Clock,
      tint: 'text-orange-600 dark:text-orange-400 bg-orange-500/10',
    },
    {
      label: 'Most Common Issue',
      value: mostCommonIssue(summary.incidents_by_type),
      icon: AlertTriangle,
      tint: 'text-fuchsia-600 dark:text-fuchsia-400 bg-fuchsia-500/10',
    },
  ];
}

export default function ReportsPage() {
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSummary(await api.reportSummary('daily'));
    } catch (error) {
      toast.error('Could not load report summary', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const viewFullReport = async () => {
    setOpening(true);
    try {
      const response = await api.downloadRecentReportPdf(FULL_REPORT_LIMIT);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (error) {
      toast.error('Could not open full report', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setOpening(false);
    }
  };

  const metrics = summary ? buildMetrics(summary) : [];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Reports"
        description="Today's monitoring summary at a glance"
        icon={<FileBarChart2 className="h-5 w-5" />}
      />

      <div className="grid flex-1 grid-cols-1 content-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {loading
          ? Array.from({ length: 9 }).map((_, index) => (
              <Card key={index} className="p-3.5">
                <Skeleton className="h-8 w-8 rounded-lg" />
                <Skeleton className="mt-3 h-3 w-24" />
                <Skeleton className="mt-2 h-5 w-16" />
              </Card>
            ))
          : metrics.map((metric, index) => (
              <motion.div
                key={metric.label}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(index * 0.03, 0.2) }}
              >
                <Card className="flex items-center gap-3 p-3.5">
                  <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', metric.tint)}>
                    <metric.icon className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] font-medium text-muted-foreground">
                      {metric.label}
                    </p>
                    <p className="truncate text-lg font-bold leading-tight">{metric.value}</p>
                  </div>
                </Card>
              </motion.div>
            ))}
      </div>

      <div className="mt-4 flex justify-center">
        <Button onClick={viewFullReport} loading={opening} disabled={loading}>
          <FileBarChart2 className="h-4 w-4" /> View Full Report
        </Button>
      </div>
    </div>
  );
}
