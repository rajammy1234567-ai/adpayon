import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, Phone, ArrowRight, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSandboxMode } from '../services/api';

export const AdminLogin: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const t = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setError(null);
    setIsLoading(true);

    try {
      const data = await login(identifier.trim(), password, { timeoutMs: 15000 });
      if (data && data.accessToken) {
        navigate('/', { replace: true });
      } else {
        setError('Unexpected authentication response. Please verify credentials and try again.');
      }
    } catch (err: any) {
      if (typeof err?.retryAfterSeconds === 'number' && err.retryAfterSeconds > 0) {
        setCooldownSeconds(err.retryAfterSeconds);
      }
      setError(err.message || 'Failed to authenticate administrator credentials. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-obsidian-950 p-4 font-sans text-slate-100">
      <div
        className={`absolute inset-0 pointer-events-none ${
          isSandboxMode
            ? 'bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(245,158,11,0.15),rgba(255,255,255,0))]'
            : 'bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(16,185,129,0.15),rgba(255,255,255,0))]'
        }`}
      />

      <div className="relative w-full max-w-md rounded-2xl border border-obsidian-700 bg-obsidian-900/90 p-8 shadow-2xl backdrop-blur-xl glass-panel-elevated">
        {isSandboxMode && (
          <div className="mb-6 flex items-center justify-center gap-2 rounded-xl bg-amber-500/15 border border-amber-500/40 py-2 px-3 text-xs font-bold text-amber-300 shadow-sm animate-pulse">
            <Shield className="w-4 h-4 text-amber-400" />
            <span>SANDBOX DASHBOARD (API: 127.0.0.1:5001)</span>
          </div>
        )}

        <div className="text-center">
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-xl font-black text-2xl ${
              isSandboxMode
                ? 'bg-gradient-to-tr from-amber-600 to-orange-400 shadow-amber-950/80'
                : 'bg-gradient-to-tr from-emerald-600 to-teal-400 shadow-emerald-950/80'
            }`}
          >
            A
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">
            {isSandboxMode ? 'ADPAYON SANDBOX OPERATIONS' : 'ADPAYON OPERATIONS'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {isSandboxMode
              ? 'Authorized Sandbox Administrative Command Center'
              : 'Super Admin, Admin & Sub-Admin Command Center'}
          </p>
        </div>

        {error && (
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-950/40 p-3.5 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Admin Mobile or Email ID
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Phone className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                placeholder="+91 98765 43210 or admin@adpayon.com"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full rounded-xl border border-obsidian-600 bg-obsidian-800/80 pl-9 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-obsidian-600 bg-obsidian-800/80 pl-9 pr-10 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white transition"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading || cooldownSeconds > 0}
            className="w-full mt-2 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-950/60 hover:from-emerald-500 hover:to-teal-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 transition"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Signing In...</span>
              </>
            ) : cooldownSeconds > 0 ? (
              <span>Locked — Wait {cooldownSeconds}s</span>
            ) : (
              <>
                <span>{isSandboxMode ? 'Sign In to Sandbox' : 'Sign In to Dashboard'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-8 border-t border-obsidian-700 pt-4 text-center text-[10px] text-slate-500 space-y-1">
          <p>Argon2id password security, rate limits, account lockout &amp; audit logs active.</p>
          <p>Authorized personnel only — no public registration permitted.</p>
        </div>
      </div>
    </div>
  );
};
