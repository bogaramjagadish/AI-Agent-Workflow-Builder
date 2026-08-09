'use client';

import React, { useEffect } from 'react';
import { useAuth } from '@/lib/apollo';
import { LogOut, LayoutDashboard, Workflow, Users, Shuffle } from 'lucide-react';
import Link from 'next/link';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const {
    token,
    userName,
    userEmail,
    activeOrgId,
    activeRole,
    organizations,
    logout,
    switchOrg,
  } = useAuth();

  useEffect(() => {
    // Redirect to login if no token exists
    if (!token) {
      window.location.href = '/login';
    }
  }, [token]);

  if (!token) {
    return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading Session...</div>;
  }

  const activeOrgName = organizations.find(o => o.id === activeOrgId)?.name || 'Default Org';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Navbar */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          <span className="text-xl font-extrabold bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-500 bg-clip-text text-transparent">
            Antigravity Flow
          </span>
          <span className="text-xs bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full border border-slate-700/50">
            v1.0.0
          </span>
        </div>

        <div className="flex items-center gap-6">
          {/* Org Selector */}
          {organizations.length > 1 && (
            <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
              <Shuffle className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={activeOrgId || ''}
                onChange={e => switchOrg(e.target.value)}
                className="bg-transparent text-xs text-slate-200 focus:outline-none pr-2 cursor-pointer font-medium"
              >
                {organizations.map(org => (
                  <option key={org.id} value={org.id} className="bg-slate-900 text-slate-200">
                    {org.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* User Profile Info */}
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-semibold text-slate-200">{userName || 'User'}</div>
              <div className="text-xs text-slate-400 capitalize">{activeOrgName} • <span className="text-indigo-400 font-medium">{activeRole}</span></div>
            </div>
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center font-bold text-white shadow-md">
              {(userName || 'U')[0].toUpperCase()}
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-1 flex flex-col md:flex-row">
        {/* Sidebar */}
        <aside className="w-full md:w-64 bg-slate-900/50 md:border-r border-slate-800/80 p-4 space-y-2 flex flex-row md:flex-col justify-around md:justify-start">
          <Link
            href="/dashboard"
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition-all text-sm font-medium w-full"
          >
            <LayoutDashboard className="w-4 h-4 text-indigo-400" />
            <span className="hidden md:inline">Dashboard</span>
          </Link>

          <Link
            href="/workflows"
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition-all text-sm font-medium w-full"
          >
            <Workflow className="w-4 h-4 text-indigo-400" />
            <span className="hidden md:inline">Workflows</span>
          </Link>

          <Link
            href="/settings/members"
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition-all text-sm font-medium w-full"
          >
            <Users className="w-4 h-4 text-indigo-400" />
            <span className="hidden md:inline">Members</span>
          </Link>

          <div className="md:pt-8 md:mt-auto w-full">
            <button
              onClick={logout}
              className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-red-950/40 text-slate-400 hover:text-red-400 hover:border-red-900/50 border border-transparent transition-all text-sm font-medium w-full"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Content Page */}
        <main className="flex-1 p-6 sm:p-10 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
