'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, setSession, getToken, ApiError } from '@/lib/api';

type LoginForm = { email: string; password: string; remember: boolean };
type ForgotForm = { email: string };

function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot'>('login');

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    defaultValues: { email: '', password: '', remember: true },
  });

  const forgotForm = useForm<ForgotForm>({ defaultValues: { email: '' } });

  useEffect(() => {
    if (getToken()) router.replace('/dashboard');
    if (params.get('expired')) {
      toast.warning('Your session expired', { description: 'Please sign in again.' });
    }
  }, [params, router]);

  const onSubmit = async (values: LoginForm) => {
    setSubmitting(true);
    try {
      const result = await api.login(values.email.trim(), values.password, values.remember);
      setSession(result.access_token, result.user, values.remember);
      toast.success(`Welcome back, ${result.user.name.split(' ')[0]}`);
      router.replace('/dashboard');
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'Cannot reach the monitoring server. Is the backend running?';
      toast.error('Sign in failed', { description: message });
    } finally {
      setSubmitting(false);
    }
  };

  const onForgot = async (values: ForgotForm) => {
    setSubmitting(true);
    try {
      const result = await api.forgotPassword(values.email.trim());
      toast.success('Reset requested', { description: result.message });
      if (result.dev_token) {
        toast.info('Development reset token', {
          description: result.dev_token,
          duration: 15000,
        });
      }
      setMode('login');
    } catch (error) {
      toast.error('Request failed', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0a0d1a] px-4 py-10">
      {/* Animated aurora background */}
      <div className="pointer-events-none absolute inset-0">
        <div className="aurora absolute -left-1/4 -top-1/4 h-[130%] w-[130%] opacity-70 blur-3xl" />
        <div className="absolute left-1/4 top-16 h-72 w-72 animate-float rounded-full bg-indigo-500/25 blur-3xl" />
        <div
          className="absolute bottom-16 right-1/4 h-80 w-80 animate-float rounded-full bg-violet-500/25 blur-3xl"
          style={{ animationDelay: '2.5s' }}
        />
        <div
          className="absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.35) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.35) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse at center, black 20%, transparent 72%)',
            WebkitMaskImage: 'radial-gradient(ellipse at center, black 20%, transparent 72%)',
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 26, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[440px]"
      >
        {/* Brand */}
        <div className="mb-7 flex flex-col items-center text-center">
          <motion.div
            initial={{ scale: 0.6, rotate: -12 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ delay: 0.12, type: 'spring', stiffness: 190, damping: 14 }}
            className="relative mb-4"
          >
            <div className="absolute inset-0 animate-pulse-ring rounded-2xl bg-indigo-500/40" />
            <div className="gradient-brand relative flex h-16 w-16 items-center justify-center rounded-2xl shadow-2xl shadow-indigo-500/40">
              <ShieldCheck className="h-9 w-9 text-white" strokeWidth={2.1} />
            </div>
          </motion.div>
          <h1 className="text-[28px] font-bold tracking-tight text-white">
            Network <span className="gradient-text">Guardian</span>
          </h1>
          <p className="mt-1.5 text-[13.5px] text-slate-400">
            Company Internet Connectivity Monitoring
          </p>
        </div>

        {/* Glass card */}
        <div className="glass-strong rounded-3xl p-7 sm:p-8">
          <AnimatePresence mode="wait">
            {mode === 'login' ? (
              <motion.form
                key="login"
                initial={{ opacity: 0, x: -18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 18 }}
                transition={{ duration: 0.25 }}
                onSubmit={handleSubmit(onSubmit)}
                className="space-y-5"
                noValidate
              >
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-white">Administrator Sign In</h2>
                  <p className="text-[13px] text-slate-400">
                    Access your network monitoring dashboard
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email" className="text-slate-300">
                    Company Email
                  </Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="admin@company.com"
                      className="border-white/12 bg-white/[0.05] pl-10 text-white placeholder:text-slate-500"
                      {...register('email', {
                        required: 'Email is required',
                        pattern: {
                          value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                          message: 'Enter a valid email address',
                        },
                      })}
                    />
                  </div>
                  {errors.email && (
                    <p className="text-xs font-medium text-rose-400">{errors.email.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password" className="text-slate-300">
                    Password
                  </Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="••••••••••"
                      className="border-white/12 bg-white/[0.05] pl-10 pr-11 text-white placeholder:text-slate-500"
                      {...register('password', {
                        required: 'Password is required',
                        minLength: { value: 4, message: 'Password is too short' },
                      })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 transition-colors hover:text-slate-300"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-xs font-medium text-rose-400">
                      {errors.password.message}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <label className="flex cursor-pointer select-none items-center gap-2 text-[13px] text-slate-300">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-white/20 bg-white/10 accent-indigo-500"
                      {...register('remember')}
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => setMode('forgot')}
                    className="text-[13px] font-medium text-indigo-400 transition-colors hover:text-indigo-300"
                  >
                    Forgot password?
                  </button>
                </div>

                <Button type="submit" size="lg" className="w-full" loading={submitting}>
                  {submitting ? 'Signing in…' : 'Sign In'}
                </Button>

                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 text-center">
                  <p className="text-[11.5px] text-slate-400">
                    Default credentials —{' '}
                    <span className="font-mono text-slate-300">admin@company.com</span> /{' '}
                    <span className="font-mono text-slate-300">Admin@12345</span>
                  </p>
                </div>
              </motion.form>
            ) : (
              <motion.form
                key="forgot"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.25 }}
                onSubmit={forgotForm.handleSubmit(onForgot)}
                className="space-y-5"
                noValidate
              >
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="flex items-center gap-1.5 text-[13px] text-slate-400 transition-colors hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
                </button>

                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                    <KeyRound className="h-4.5 w-4.5 text-indigo-400" /> Reset Password
                  </h2>
                  <p className="text-[13px] text-slate-400">
                    We&apos;ll email a reset token to your registered address.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="forgot-email" className="text-slate-300">
                    Registered Email
                  </Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input
                      id="forgot-email"
                      type="email"
                      placeholder="admin@company.com"
                      className="border-white/12 bg-white/[0.05] pl-10 text-white placeholder:text-slate-500"
                      {...forgotForm.register('email', {
                        required: 'Email is required',
                        pattern: {
                          value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                          message: 'Enter a valid email address',
                        },
                      })}
                    />
                  </div>
                  {forgotForm.formState.errors.email && (
                    <p className="text-xs font-medium text-rose-400">
                      {forgotForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <Button type="submit" size="lg" className="w-full" loading={submitting}>
                  Send Reset Link
                </Button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        <p className="mt-6 text-center text-[11.5px] text-slate-500">
          Secured with JWT authentication · bcrypt password hashing
        </p>
      </motion.div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0d1a]" />}>
      <LoginContent />
    </Suspense>
  );
}
