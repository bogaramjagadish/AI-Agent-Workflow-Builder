'use client';

import React, { useState } from 'react';
import { useAuth } from '@/lib/apollo';

export default function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const res = await fetch('http://localhost:4000/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Login failed');
      }

      const data = await res.json();
      login(data.session, data.organizations, data.activeOrgId, data.activeRole);
      window.location.href = '/dashboard';
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (profileEmail: string) => {
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('http://localhost:4000/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: profileEmail, password: 'password' }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Login failed');
      }

      const data = await res.json();
      login(data.session, data.organizations, data.activeOrgId, data.activeRole);
      window.location.href = '/dashboard';
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 text-slate-100 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <h2 className="mt-6 text-3xl font-extrabold tracking-tight bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-500 bg-clip-text text-transparent">
          AI Agent Workflow Builder
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          Enter credentials or choose a quick login profile below
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-slate-900/60 backdrop-blur-md py-8 px-4 shadow-2xl border border-slate-800 rounded-2xl sm:px-10">
          <form className="space-y-6" onSubmit={handleLogin}>
            {error && (
              <div className="rounded-md bg-red-950/50 border border-red-500/30 p-3 text-sm text-red-400 text-center">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-300">
                Email address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="mt-1 block w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-300">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="mt-1 block w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
                placeholder="••••••••"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? 'Signing in...' : 'Sign in'}
              </button>
            </div>
          </form>

          <div className="mt-8">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-800"></div>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-slate-900 px-3 text-slate-400">Quick Login Profiles</span>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 text-center text-xs">
              <div className="space-y-2 col-span-1">
                <div className="text-slate-400 font-bold border-b border-slate-800 pb-1">Org A</div>
                <button
                  type="button"
                  onClick={() => quickLogin('orga-owner@example.com')}
                  className="w-full py-1.5 px-2 bg-slate-800/80 border border-slate-700/50 hover:bg-slate-700 rounded-lg text-blue-400 transition-all font-medium block"
                >
                  Owner A
                </button>
                <button
                  type="button"
                  onClick={() => quickLogin('orga-editor@example.com')}
                  className="w-full py-1.5 px-2 bg-slate-800/80 border border-slate-700/50 hover:bg-slate-700 rounded-lg text-indigo-400 transition-all font-medium block"
                >
                  Editor A
                </button>
                <button
                  type="button"
                  onClick={() => quickLogin('orga-viewer@example.com')}
                  className="w-full py-1.5 px-2 bg-slate-800/80 border border-slate-700/50 hover:bg-slate-700 rounded-lg text-slate-400 transition-all font-medium block"
                >
                  Viewer A
                </button>
              </div>

              <div className="space-y-2 col-span-1">
                <div className="text-slate-400 font-bold border-b border-slate-800 pb-1">Org B</div>
                <button
                  type="button"
                  onClick={() => quickLogin('orgb-owner@example.com')}
                  className="w-full py-1.5 px-2 bg-slate-800/80 border border-slate-700/50 hover:bg-slate-700 rounded-lg text-blue-400 transition-all font-medium block"
                >
                  Owner B
                </button>
                <button
                  type="button"
                  onClick={() => quickLogin('orgb-editor@example.com')}
                  className="w-full py-1.5 px-2 bg-slate-800/80 border border-slate-700/50 hover:bg-slate-700 rounded-lg text-indigo-400 transition-all font-medium block"
                >
                  Editor B
                </button>
                <button
                  type="button"
                  onClick={() => quickLogin('orgb-viewer@example.com')}
                  className="w-full py-1.5 px-2 bg-slate-800/80 border border-slate-700/50 hover:bg-slate-700 rounded-lg text-slate-400 transition-all font-medium block"
                >
                  Viewer B
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
