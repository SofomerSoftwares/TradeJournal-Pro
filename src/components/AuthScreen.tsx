import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  TrendingUp,
  User as UserIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, setAuthToken } from '../lib/apiClient';
import { User } from '../types/trading';

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER' | 'RESET'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === 'LOGIN') {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        toast.success(`Welcome back, ${res.user.name}`);
        onAuthenticated(res.user);
      } else if (mode === 'REGISTER') {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name,
            email,
            password,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York',
            defaultCurrency: 'USD',
          }),
        });
        setAuthToken(res.token);
        toast.success('Account created! Welcome to TradeJournal Pro.');
        onAuthenticated(res.user);
      } else if (mode === 'RESET') {
        const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, newPassword }),
        });
        toast.success(res.message);
        setPassword(newPassword);
        setMode('LOGIN');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Left Institutional Showcase Column */}
      <div className="lg:w-7/12 p-8 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold shadow-sm">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-white">
              TradeJournal Pro
            </span>
          </div>

          <div className="mt-12 max-w-xl">
            <p className="text-xs font-mono tracking-wider text-blue-400 uppercase">
              Institutional Trading Analytics &amp; Audit Platform
            </p>
            <h1 className="mt-3 font-display text-3xl lg:text-5xl font-bold tracking-tight text-white leading-tight">
              Turn raw broker statements into verified trading edge.
            </h1>
            <p className="mt-4 text-slate-400 text-base leading-relaxed">
              Import PDF, Excel, and CSV statements across Forex, Gold (XAUUSD), Crypto, and
              Indices. Validate every execution without silent data invention, journal your
              3-stage trading psychology, and uncover quantitative edge leaks.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl">
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/60">
              <FileSpreadsheet className="w-5 h-5 text-blue-400 mb-2" />
              <div className="text-sm font-semibold text-white">5-Step Import Engine</div>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                PDF OCR, Excel &amp; CSV mapping, duplicate detection, and 1-click batch rollback.
              </p>
            </div>
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/60">
              <BarChart3 className="w-5 h-5 text-emerald-400 mb-2" />
              <div className="text-sm font-semibold text-white">13+ Verified KPIs</div>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Real-time Profit Factor, Expectancy, Drawdown, and 7 dimensional breakdowns.
              </p>
            </div>
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/60">
              <ShieldCheck className="w-5 h-5 text-amber-400 mb-2" />
              <div className="text-sm font-semibold text-white">AI Trading Coach</div>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Separates statistical observations from actionable risk &amp; psychology guidance.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Supports XAUUSD · Forex · Crypto · US Indices</span>
          <span>Strict User Data Isolation · Immutable Raw Import Audit</span>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:w-5/12 p-8 lg:p-16 flex flex-col justify-center bg-slate-950">
        <div className="max-w-md w-full mx-auto">
          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg mb-8">
            <button
              type="button"
              onClick={() => setMode('LOGIN')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'LOGIN'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('REGISTER')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'REGISTER'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => setMode('RESET')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'RESET'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Reset Password
            </button>
          </div>

          <h2 className="font-display text-2xl font-bold text-white">
            {mode === 'LOGIN'
              ? 'Access Your Trading Workspace'
              : mode === 'REGISTER'
              ? 'Register New Trader Account'
              : 'Reset Account Password'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {mode === 'LOGIN'
              ? 'Sign in with your email and password to access your trading workspace.'
              : mode === 'REGISTER'
              ? 'Start with isolated multi-account tracking and institutional analytics.'
              : 'Enter your registered email and choose a new password.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'REGISTER' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your Full Name"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="trader@example.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {mode !== 'RESET' ? (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  New Password (min 6 characters)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>
                {loading
                  ? 'Authenticating...'
                  : mode === 'LOGIN'
                  ? 'Sign In to Workspace'
                  : mode === 'REGISTER'
                  ? 'Create Trader Account'
                  : 'Update Password'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
