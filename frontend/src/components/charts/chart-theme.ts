'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';

/**
 * Validated categorical palette (blue / orange) plus the fixed status palette.
 * Both modes were checked against this app's real chart surfaces with the
 * data-viz validator: lightness band, chroma floor, CVD separation,
 * normal-vision floor and contrast all pass.
 */
export const PALETTE = {
  light: {
    series1: '#2a78d6', // blue   — latency, download
    series2: '#eb6834', // orange — packet loss, upload
    grid: '#e2e5ec',
    axis: '#6b7280',
    surface: '#ffffff',
    tooltipBg: 'rgba(255,255,255,0.97)',
    tooltipBorder: '#dfe3ea',
    text: '#0f172a',
  },
  dark: {
    series1: '#3987e5',
    series2: '#d95926',
    grid: '#2a3050',
    axis: '#93a0bb',
    surface: '#131625',
    tooltipBg: 'rgba(19,22,37,0.97)',
    tooltipBorder: '#333b5e',
    text: '#f1f5f9',
  },
} as const;

/** Fixed status palette — never themed, never reused as a series color. */
export const STATUS_COLORS = {
  good: '#0ca30c',
  warning: '#fab219',
  critical: '#d03b3b',
  neutral: '#94a3b8',
} as const;

export function useChartTheme() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const mode = mounted && resolvedTheme === 'light' ? 'light' : 'dark';
  return { ...PALETTE[mode], mode };
}
