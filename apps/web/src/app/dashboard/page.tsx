'use client';

import React from 'react';
import { useQuery } from '@apollo/client';
import { GET_ORG_USAGE, GET_ORGANIZATION_WORKFLOWS } from '@/graphql/operations';
import { useAuth } from '@/lib/apollo';
import { Award, Shield, Cpu, RefreshCw, BarChart2 } from 'lucide-react';
import Link from 'next/link';

export default function DashboardPage() {
  const { activeOrgId } = useAuth();

  const { data: usageData, loading: usageLoading, refetch: refetchUsage } = useQuery(GET_ORG_USAGE, {
    variables: { orgId: activeOrgId },
    skip: !activeOrgId,
  });

  const { data: workflowsData, loading: workflowsLoading, refetch: refetchWorkflows } = useQuery(
    GET_ORGANIZATION_WORKFLOWS,
    {
      variables: { orgId: activeOrgId },
      skip: !activeOrgId,
    }
  );

  const handleRefresh = () => {
    refetchUsage();
    refetchWorkflows();
  };

  const usage = usageData?.org_usage_current_month?.[0] || {
    quota_allowed: 100,
    quota_used: 0,
    remaining_quota: 100,
    usage_percentage: 0,
  };

  const workflows = workflowsData?.workflows || [];
  
  // Calculate total runs, status counts, etc.
  const activeRunsCount = workflows.filter((w: any) => w.runs?.[0]?.status === 'running').length;
  const pausedRunsCount = workflows.filter((w: any) => w.runs?.[0]?.status === 'paused').length;

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Top Welcome Title */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Dashboard</h1>
          <p className="text-slate-400 text-sm mt-1">Real-time usage and workflow statistics for your organization</p>
        </div>
        <button
          onClick={handleRefresh}
          className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl px-4 py-2 text-xs font-semibold shadow-md transition-all active:scale-95"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Stats
        </button>
      </div>

      {/* Overview Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Quota Usage card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 rounded-full blur-2xl"></div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-slate-400 text-xs uppercase tracking-wider font-bold">Quota Usage</h3>
            <BarChart2 className="w-5 h-5 text-indigo-400" />
          </div>
          {usageLoading ? (
            <div className="animate-pulse space-y-2">
              <div className="h-6 bg-slate-800 rounded w-1/3"></div>
              <div className="h-4 bg-slate-800 rounded w-1/2"></div>
            </div>
          ) : (
            <div>
              <div className="text-3xl font-black text-white">
                {usage.quota_used} <span className="text-slate-500 text-sm font-normal">/ {usage.quota_allowed} runs</span>
              </div>
              <div className="text-xs text-indigo-400 font-medium mt-1">
                {usage.remaining_quota} runs remaining this period
              </div>

              {/* Progress Bar */}
              <div className="mt-4 w-full bg-slate-800 rounded-full h-2 overflow-hidden border border-slate-800">
                <div
                  className="bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Number(usage.usage_percentage))}%` }}
                ></div>
              </div>
              <div className="flex justify-between items-center text-[10px] text-slate-500 mt-1.5 font-semibold">
                <span>0% USED</span>
                <span>{usage.usage_percentage}% USED</span>
                <span>100% LIMIT</span>
              </div>
            </div>
          )}
        </div>

        {/* Active Runs card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/10 rounded-full blur-2xl"></div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-slate-400 text-xs uppercase tracking-wider font-bold">Active Executions</h3>
            <Cpu className="w-5 h-5 text-blue-400" />
          </div>
          {workflowsLoading ? (
            <div className="animate-pulse space-y-2">
              <div className="h-6 bg-slate-800 rounded w-1/4"></div>
              <div className="h-4 bg-slate-800 rounded w-1/3"></div>
            </div>
          ) : (
            <div>
              <div className="text-3xl font-black text-white">{activeRunsCount}</div>
              <div className="text-xs text-blue-400 font-medium mt-1">
                Workflows currently running in the engine
              </div>
              <div className="text-[11px] text-slate-500 mt-4 font-semibold uppercase">
                Continuous execution tracking active
              </div>
            </div>
          )}
        </div>

        {/* Paused Approvals card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/10 rounded-full blur-2xl"></div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-slate-400 text-xs uppercase tracking-wider font-bold">Awaiting Approval</h3>
            <Shield className="w-5 h-5 text-purple-400" />
          </div>
          {workflowsLoading ? (
            <div className="animate-pulse space-y-2">
              <div className="h-6 bg-slate-800 rounded w-1/4"></div>
              <div className="h-4 bg-slate-800 rounded w-1/3"></div>
            </div>
          ) : (
            <div>
              <div className="text-3xl font-black text-white">{pausedRunsCount}</div>
              <div className="text-xs text-purple-400 font-medium mt-1">
                Step executions paused at approval gates
              </div>
              <div className="text-[11px] text-slate-500 mt-4 font-semibold uppercase">
                Requires manual owner/editor review
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Bottom Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <h3 className="text-lg font-bold text-white mb-6">Recent Workflows Status</h3>
        {workflowsLoading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-10 bg-slate-800 rounded"></div>
            <div className="h-10 bg-slate-800 rounded"></div>
            <div className="h-10 bg-slate-800 rounded"></div>
          </div>
        ) : workflows.length === 0 ? (
          <div className="text-center py-12 text-slate-500 border border-dashed border-slate-800 rounded-xl">
            No workflows found in this organization. Go to{' '}
            <Link href="/workflows" className="text-indigo-400 hover:underline">
              Workflows page
            </Link>{' '}
            to create one!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-xs uppercase tracking-wider font-bold">
                  <th className="pb-3">Workflow Name</th>
                  <th className="pb-3">Steps</th>
                  <th className="pb-3">Triggers</th>
                  <th className="pb-3">Latest Run Status</th>
                  <th className="pb-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {workflows.map((wf: any) => {
                  const latestRun = wf.runs?.[0] || null;

                  return (
                    <tr key={wf.id} className="text-slate-300 hover:bg-slate-850/30 transition-colors">
                      <td className="py-4 font-medium text-white">{wf.name}</td>
                      <td className="py-4">
                        <span className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded text-xs">
                          {wf.steps?.length || 0} steps
                        </span>
                      </td>
                      <td className="py-4">
                        <div className="flex gap-1.5 flex-wrap">
                          {wf.triggers?.map((tr: any) => (
                            <span
                              key={tr.id}
                              className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold border ${
                                tr.enabled
                                  ? 'bg-blue-950/40 text-blue-400 border-blue-900/30'
                                  : 'bg-slate-850/50 text-slate-500 border-slate-800'
                              }`}
                            >
                              {tr.trigger_type.replace('_', ' ')}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-4">
                        {latestRun ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize inline-block border ${
                              latestRun.status === 'completed'
                                ? 'bg-emerald-950/50 text-emerald-400 border-emerald-900/30'
                                : latestRun.status === 'failed'
                                ? 'bg-red-950/50 text-red-400 border-red-900/30'
                                : latestRun.status === 'paused'
                                ? 'bg-purple-950/50 text-purple-400 border-purple-900/30'
                                : 'bg-blue-950/50 text-blue-400 border-blue-900/30'
                            }`}
                          >
                            {latestRun.status}
                          </span>
                        ) : (
                          <span className="text-slate-500 italic text-xs">No runs recorded</span>
                        )}
                      </td>
                      <td className="py-4">
                        <Link
                          href={`/workflows/${wf.id}`}
                          className="text-xs text-indigo-400 hover:text-indigo-300 hover:underline font-bold"
                        >
                          View Builder
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
