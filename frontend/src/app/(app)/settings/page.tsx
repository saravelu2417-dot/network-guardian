'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { motion } from 'framer-motion';
import {
  Bell,
  Gauge,
  Mail,
  Moon,
  Palette,
  Save,
  Send,
  Settings as SettingsIcon,
  Sun,
  UserCog,
} from 'lucide-react';
import { toast } from 'sonner';

import { useLive } from '@/components/live-status-context';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { api, getStoredUser, type AppSettings } from '@/lib/api';

const TABS = [
  { id: 'profile', label: 'Profile', icon: UserCog },
  { id: 'monitoring', label: 'Monitoring', icon: Gauge },
  { id: 'email', label: 'Email / SMTP', icon: Mail },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Palette },
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function SettingsPage() {
  const { refresh } = useLive();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState<TabId>('profile');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [profile, setProfile] = useState({
    name: '',
    email: '',
    phone: '',
    current_password: '',
    new_password: '',
  });

  useEffect(() => {
    (async () => {
      try {
        const data = await api.getSettings();
        setSettings(data);
        const user = data.profile ?? getStoredUser();
        if (user) {
          setProfile((previous) => ({
            ...previous,
            name: user.name,
            email: user.email,
            phone: user.phone ?? '',
          }));
        }
      } catch (error) {
        toast.error('Could not load settings', {
          description: error instanceof Error ? error.message : undefined,
        });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const patch = (section: keyof AppSettings, key: string, value: unknown) => {
    setSettings((previous) =>
      previous
        ? { ...previous, [section]: { ...(previous[section] as object), [key]: value } }
        : previous,
    );
  };

  const saveSection = async (section: 'monitoring' | 'email' | 'notifications' | 'appearance') => {
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await api.updateSettings({ [section]: settings[section] });
      setSettings(updated);
      toast.success('Settings saved');
      if (section === 'monitoring') refresh();
    } catch (error) {
      toast.error('Save failed', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
      };
      if (profile.new_password) {
        payload.current_password = profile.current_password;
        payload.new_password = profile.new_password;
      }
      await api.updateProfile(payload);
      setProfile((previous) => ({ ...previous, current_password: '', new_password: '' }));
      toast.success('Profile updated');
    } catch (error) {
      toast.error('Update failed', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const result = await api.sendTestEmail();
      toast.success(result.message);
    } catch (error) {
      toast.error('Test email failed', {
        description:
          error instanceof Error
            ? error.message
            : 'Verify your Gmail address and 16-character App Password.',
        duration: 10000,
      });
    } finally {
      setTesting(false);
    }
  };

  const requestBrowserPermission = async () => {
    if (!('Notification' in window)) {
      toast.error('This browser does not support notifications');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') toast.success('Browser notifications enabled');
    else toast.warning('Permission denied');
  };

  if (loading || !settings) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-[420px] w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Manage your profile, monitoring engine, alerts and appearance"
        icon={<SettingsIcon className="h-5 w-5" />}
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border/70 bg-card/60 p-1.5 backdrop-blur-xl">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`relative flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors ${
                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="settings-tab"
                  className="absolute inset-0 rounded-xl bg-primary/12 ring-1 ring-primary/20"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        {/* --- Profile --- */}
        {tab === 'profile' && (
          <Card>
            <CardHeader>
              <CardTitle>Administrator Profile</CardTitle>
              <CardDescription>Your account details and sign-in password</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Full Name</Label>
                <Input
                  value={profile.name}
                  onChange={(event) => setProfile({ ...profile, name: event.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Email Address</Label>
                <Input
                  type="email"
                  value={profile.email}
                  onChange={(event) => setProfile({ ...profile, email: event.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Phone Number</Label>
                <Input
                  value={profile.phone}
                  placeholder="+91 98765 43210"
                  onChange={(event) => setProfile({ ...profile, phone: event.target.value })}
                />
              </div>
              <div />
              <div className="space-y-2">
                <Label>Current Password</Label>
                <Input
                  type="password"
                  placeholder="Required only to change password"
                  value={profile.current_password}
                  onChange={(event) =>
                    setProfile({ ...profile, current_password: event.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>New Password</Label>
                <Input
                  type="password"
                  placeholder="Minimum 8 characters"
                  value={profile.new_password}
                  onChange={(event) =>
                    setProfile({ ...profile, new_password: event.target.value })
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <Button onClick={saveProfile} loading={saving}>
                  <Save className="h-4 w-4" /> Save Profile
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* --- Monitoring --- */}
        {tab === 'monitoring' && (
          <Card>
            <CardHeader>
              <CardTitle>Monitoring Engine</CardTitle>
              <CardDescription>
                Changes apply immediately — the scheduler reschedules itself
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Monitoring Interval</Label>
                <Select
                  value={settings.monitoring.monitoring_interval}
                  onChange={(event) =>
                    patch('monitoring', 'monitoring_interval', Number(event.target.value))
                  }
                >
                  <option value={10}>Every 10 seconds</option>
                  <option value={30}>Every 30 seconds</option>
                  <option value={60}>Every 1 minute</option>
                  <option value={300}>Every 5 minutes</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Latency Threshold (ms)</Label>
                <Input
                  type="number"
                  value={settings.monitoring.latency_threshold}
                  onChange={(event) =>
                    patch('monitoring', 'latency_threshold', Number(event.target.value))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Packet Loss Threshold (%)</Label>
                <Input
                  type="number"
                  value={settings.monitoring.packet_loss_threshold}
                  onChange={(event) =>
                    patch('monitoring', 'packet_loss_threshold', Number(event.target.value))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Speed Threshold (Mbps)</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={settings.monitoring.speed_threshold}
                  onChange={(event) =>
                    patch('monitoring', 'speed_threshold', Number(event.target.value))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Speed test frequency</Label>
                <Select
                  value={settings.monitoring.speedtest_every_n_cycles ?? 10}
                  onChange={(event) =>
                    patch('monitoring', 'speedtest_every_n_cycles', Number(event.target.value))
                  }
                >
                  <option value={1}>Every cycle (uses bandwidth)</option>
                  <option value={5}>Every 5th cycle</option>
                  <option value={10}>Every 10th cycle</option>
                  <option value={40}>Every 40th cycle</option>
                </Select>
              </div>
              <ToggleRow
                label="Auto refresh dashboard"
                description="Push live updates over WebSocket"
                checked={!!settings.monitoring.auto_refresh}
                onChange={(value) => patch('monitoring', 'auto_refresh', value)}
              />
              <div className="sm:col-span-2">
                <Button onClick={() => saveSection('monitoring')} loading={saving}>
                  <Save className="h-4 w-4" /> Save Monitoring Settings
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* --- Email --- */}
        {tab === 'email' && (
          <Card>
            <CardHeader>
              <CardTitle>SMTP Configuration</CardTitle>
              <CardDescription>
                Gmail requires a 16-character App Password — not your normal account password.
                Generate one at myaccount.google.com → Security → App passwords.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>SMTP Host</Label>
                <Input
                  value={settings.email.smtp_host ?? ''}
                  onChange={(event) => patch('email', 'smtp_host', event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>SMTP Port</Label>
                <Select
                  value={settings.email.smtp_port ?? 587}
                  onChange={(event) => patch('email', 'smtp_port', Number(event.target.value))}
                >
                  <option value={587}>587 (TLS)</option>
                  <option value={465}>465 (SSL)</option>
                  <option value={25}>25 (unencrypted)</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>SMTP Email Address</Label>
                <Input
                  type="email"
                  placeholder="alerts@company.com"
                  value={settings.email.smtp_user ?? ''}
                  onChange={(event) => patch('email', 'smtp_user', event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>App Password</Label>
                <Input
                  type="password"
                  placeholder={settings.email.configured ? '•••••••• (saved)' : 'abcd efgh ijkl mnop'}
                  value={
                    settings.email.smtp_password === '********'
                      ? ''
                      : (settings.email.smtp_password ?? '')
                  }
                  onChange={(event) => patch('email', 'smtp_password', event.target.value)}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Sender Display Name</Label>
                <Input
                  value={settings.email.from_name ?? ''}
                  onChange={(event) => patch('email', 'from_name', event.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button onClick={() => saveSection('email')} loading={saving}>
                  <Save className="h-4 w-4" /> Save SMTP Settings
                </Button>
                <Button variant="secondary" onClick={sendTest} loading={testing}>
                  <Send className="h-4 w-4" /> Send Test Email
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* --- Notifications --- */}
        {tab === 'notifications' && (
          <Card>
            <CardHeader>
              <CardTitle>Alert Preferences</CardTitle>
              <CardDescription>Choose how you are told about incidents</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <ToggleRow
                label="Email alerts"
                description="Send incident emails to the administrator"
                checked={!!settings.notifications.email_alerts}
                onChange={(value) => patch('notifications', 'email_alerts', value)}
              />
              <ToggleRow
                label="Alert on restore"
                description="Also email when connectivity recovers"
                checked={!!settings.notifications.alert_on_restore}
                onChange={(value) => patch('notifications', 'alert_on_restore', value)}
              />
              <ToggleRow
                label="Browser notifications"
                description="Desktop pop-ups while the dashboard is open"
                checked={!!settings.notifications.browser_notifications}
                onChange={(value) => {
                  patch('notifications', 'browser_notifications', value);
                  if (value) requestBrowserPermission();
                }}
              />
              <ToggleRow
                label="Sound alerts"
                description="Audible chime on a critical incident"
                checked={!!settings.notifications.sound_alerts}
                onChange={(value) => patch('notifications', 'sound_alerts', value)}
              />
              <ToggleRow
                label="SMS alerts"
                description="Reserved for a future release"
                checked={!!settings.notifications.sms_alerts}
                disabled
                onChange={(value) => patch('notifications', 'sms_alerts', value)}
              />
              <div className="sm:col-span-2">
                <Button onClick={() => saveSection('notifications')} loading={saving}>
                  <Save className="h-4 w-4" /> Save Notification Settings
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* --- Appearance --- */}
        {tab === 'appearance' && (
          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Theme, language and timezone</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Theme</Label>
                <div className="flex gap-3">
                  {(['light', 'dark'] as const).map((option) => (
                    <button
                      key={option}
                      onClick={() => {
                        setTheme(option);
                        patch('appearance', 'theme', option);
                      }}
                      className={`flex flex-1 items-center gap-3 rounded-xl border p-4 transition-colors ${
                        theme === option
                          ? 'border-primary bg-primary/10 ring-1 ring-primary/25'
                          : 'border-border hover:bg-secondary'
                      }`}
                    >
                      {option === 'light' ? (
                        <Sun className="h-5 w-5 text-amber-500" />
                      ) : (
                        <Moon className="h-5 w-5 text-indigo-400" />
                      )}
                      <span className="text-[13.5px] font-semibold capitalize">{option} mode</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Language</Label>
                <Select
                  value={settings.appearance.language ?? 'en'}
                  onChange={(event) => patch('appearance', 'language', event.target.value)}
                >
                  <option value="en">English</option>
                  <option value="ta">Tamil</option>
                  <option value="hi">Hindi</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Timezone</Label>
                <Select
                  value={settings.appearance.timezone ?? 'Asia/Kolkata'}
                  onChange={(event) => patch('appearance', 'timezone', event.target.value)}
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="Asia/Singapore">Asia/Singapore</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Button onClick={() => saveSection('appearance')} loading={saving}>
                  <Save className="h-4 w-4" /> Save Appearance
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </motion.div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border/70 p-4">
      <div className="min-w-0">
        <p className="text-[13.5px] font-semibold">{label}</p>
        <p className="mt-0.5 text-[11.5px] text-muted-foreground">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}
