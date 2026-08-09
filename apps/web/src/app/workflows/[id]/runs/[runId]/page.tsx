'use client';

import React, { useState } from 'react';
import { useParams } from 'next/navigation';
import { useSubscription, useMutation } from '@apollo/client';
import { SUBSCRIBE_TO_STEP_RUNS, SUBSCRIBE_TO_WORKFLOW_RUN, APPROVE_STEP } from '@/graphql/operations';
import { useAuth } from '@/lib/apollo';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
  Loader2,
  AlertCircle,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import Link from 'next/link';

export default function RunTimelinePage() {
  const { id: workflowId, runId } = useParams() as { id: string; runId: string };
  const { activeRole } = useAuth();

  const { data: runData, loading: runLoading, error: runError } = useSubscription(SUBSCRIBE_TO_WORKFLOW_RUN, {
    variables: { runId },
    skip: !runId,
  });

  const { data: stepsData, loading: stepsLoading, error: stepsError } = useSubscription(SUBSCRIBE_TO_STEP_RUNS, {
    variables: { runId },
    skip: !runId,
  });

  const [approveStep, { loading: approving }] = useMutation(APPROVE_STEP);

  const [expandedStepIndex, setExpandedStepIndex] = useState<number | null>(null);

  const run = runData?.workflow_runs_by_pk;
  const stepRuns = stepsData?.step_runs || [];

  const handleApprove = async (stepRunId: string) => {
    try {
      const res = await approveStep({
        variables: { stepRunId },
      });
      if (res.data?.approveStep?.success) {
        alert('Step approved successfully! Resuming execution...');
      } else {
        alert(`Approval error: ${res.data?.approveStep?.message}`);
      }
    } catch (e: any) {
      console.error(e);
      alert(`Approval mutation failed: ${e.message}`);
    }
  };

  if (runLoading || stepsLoading) {
    return <div className="text-white min-h-screen bg-slate-950 flex items-center justify-center">Connecting subscription...</div>;
  }

  if (runError || stepsError) {
    return (
      <div className="max-w-md mx-auto mt-20 rounded-xl bg-red-950/40 border border-red-500/30 p-5 text-red-400">
        <h3 className="font-bold mb-2">Subscription Error</h3>
        <p className="text-xs">{runError?.message || stepsError?.message}</p>
        <Link href={`/workflows/${workflowId}`} className="text-xs text-indigo-400 hover:underline mt-4 block">Back to Builder</Link>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="text-center py-20 text-slate-500">
        Run ID not found. Verification failed.
      </div>
    );
  }

  // Find paused step run at approval gate
  const pausedStepRun = stepRuns.find((sr: any) => sr.status === 'paused' && sr.workflow_step?.step_type === 'approval_gate');

  // Check approval authorization
  const getApprovalAuth = (sr: any) => {
    if (activeRole === 'owner') return { authorized: true, reason: '' };
    if (activeRole === 'viewer') return { authorized: false, reason: 'Viewers cannot approve workflow steps' };
    
    // Editor role
    const requiredRole = sr.workflow_step?.config?.required_role || 'editor';
    if (requiredRole === 'owner') {
      return { authorized: false, reason: 'Only owners are authorized to approve this step' };
    }
    return { authorized: true, reason: '' };
  };

  const approvalAuth = pausedStepRun ? getApprovalAuth(pausedStepRun) : { authorized: false, reason: '' };

  return (
    <div className="space-y-6 max-w-4xl mx-auto text-slate-100 pb-16 font-sans">
      {/* Header Bar */}
      <div className="flex items-center gap-4 bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-xl justify-between">
        <div className="flex items-center gap-4">
          <Link
            href={`/workflows/${workflowId}`}
            className="p-2 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-400 hover:text-white transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              Workflow Run Details
            </h1>
            <p className="text-[10px] text-slate-400 font-mono mt-0.5">RUN ID: {runId}</p>
          </div>
        </div>

        <span
          className={`px-3 py-1 rounded-full text-xs font-bold capitalize border ${
            run.status === 'completed'
              ? 'bg-emerald-950/60 text-emerald-400 border-emerald-900/30'
              : run.status === 'failed'
              ? 'bg-red-950/60 text-red-400 border-red-900/30'
              : run.status === 'paused'
              ? 'bg-purple-950/60 text-purple-400 border-purple-900/30'
              : 'bg-blue-950/60 text-blue-400 border-blue-900/30'
          }`}
        >
          {run.status}
        </span>
      </div>

      {/* Approval Gate Alert Banner */}
      {pausedStepRun && (
        <div className="bg-purple-950/40 border border-purple-500/20 rounded-2xl p-6 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-md font-bold text-purple-300 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" />
              Workflow Paused — Approval Required
            </h3>
            <p className="text-xs text-slate-400">
              Execution has reached step <strong className="text-slate-200">[{pausedStepRun.workflow_step?.name}]</strong> and requires authorization to proceed.
            </p>
            <div className="text-[10px] text-slate-400">
              Required Role: <strong className="text-indigo-400 uppercase">{pausedStepRun.workflow_step?.config?.required_role || 'editor'}</strong> or higher.
            </div>
          </div>

          <div className="flex items-center gap-3">
            {approvalAuth.authorized ? (
              <button
                disabled={approving}
                onClick={() => handleApprove(pausedStepRun.id)}
                className="bg-purple-600 hover:bg-purple-500 text-white rounded-xl px-5 py-2.5 text-xs font-bold shadow-lg shadow-purple-600/20 active:scale-95 transition-all flex items-center gap-2"
              >
                {approving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Approve Action'}
              </button>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-xs font-semibold text-red-400">
                ⚠️ {approvalAuth.reason}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Error Alert Box */}
      {run.error && (
        <div className="bg-red-950/40 border border-red-500/20 rounded-2xl p-5 flex gap-3 text-red-400">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <div>
            <h4 className="font-bold text-sm">Execution Engine Failure</h4>
            <p className="text-xs mt-1 font-mono">{run.error}</p>
          </div>
        </div>
      )}

      {/* Steps Timeline Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <h3 className="text-md font-bold text-white border-b border-slate-800 pb-3">
          Step Execution Timeline
        </h3>

        <div className="relative border-l-2 border-slate-800 ml-4 pl-6 space-y-6">
          {stepRuns.map((sr: any, idx: number) => {
            const isCompleted = sr.status === 'completed';
            const isFailed = sr.status === 'failed';
            const isRunning = sr.status === 'running';
            const isPaused = sr.status === 'paused';
            const isSkipped = sr.status === 'skipped';
            const isExpanded = expandedStepIndex === idx;

            return (
              <div key={sr.id} className="relative group">
                {/* Timeline Icon Node */}
                <div className="absolute -left-[35px] top-1">
                  {isCompleted && <CheckCircle2 className="w-6 h-6 text-emerald-500 bg-slate-900" />}
                  {isFailed && <XCircle className="w-6 h-6 text-red-500 bg-slate-900" />}
                  {isRunning && <Loader2 className="w-6 h-6 text-blue-500 bg-slate-900 animate-spin" />}
                  {isPaused && <Clock className="w-6 h-6 text-purple-400 bg-slate-900 animate-pulse" />}
                  {isSkipped && <HelpCircle className="w-6 h-6 text-slate-650 bg-slate-900" />}
                  {sr.status === 'pending' && <Clock className="w-6 h-6 text-slate-600 bg-slate-900" />}
                </div>

                {/* Timeline Box Content */}
                <div className="bg-slate-950/60 border border-slate-850 rounded-xl p-4 space-y-2 hover:border-slate-800 transition-colors">
                  <div
                    onClick={() => setExpandedStepIndex(isExpanded ? null : idx)}
                    className="flex justify-between items-center cursor-pointer select-none"
                  >
                    <div>
                      <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                        {sr.workflow_step?.name}
                        {sr.attempt_count > 1 && (
                          <span className="text-[9px] bg-amber-950/50 text-amber-400 border border-amber-900/30 px-1 rounded">
                            {sr.attempt_count} attempts
                          </span>
                        )}
                      </h4>
                      <div className="text-[10px] text-slate-500 uppercase mt-0.5">
                        {sr.workflow_step?.step_type.replace('_', ' ')} •{' '}
                        <span
                          className={`font-semibold capitalize ${
                            isCompleted
                              ? 'text-emerald-400'
                              : isFailed
                              ? 'text-red-400'
                              : isRunning
                              ? 'text-blue-400'
                              : isPaused
                              ? 'text-purple-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {sr.status}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-400">
                      <span>
                        {sr.started_at
                          ? new Date(sr.started_at).toLocaleTimeString()
                          : 'Pending'}
                      </span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>

                  {/* Expanded Step Details */}
                  {isExpanded && (
                    <div className="mt-4 pt-4 border-t border-slate-900 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
                      <div>
                        <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">
                          Step Input Configuration
                        </div>
                        <pre className="bg-slate-900 border border-slate-850 p-2.5 rounded-lg text-[10px] text-slate-350 max-h-40 overflow-y-auto whitespace-pre-wrap">
                          {JSON.stringify(sr.input, null, 2)}
                        </pre>
                      </div>

                      <div>
                        <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">
                          Step Output / Result
                        </div>
                        {isFailed ? (
                          <pre className="bg-red-950/20 border border-red-500/20 p-2.5 rounded-lg text-[10px] text-red-400 whitespace-pre-wrap">
                            {sr.error}
                          </pre>
                        ) : (
                          <pre className="bg-slate-900 border border-slate-850 p-2.5 rounded-lg text-[10px] text-slate-350 max-h-40 overflow-y-auto whitespace-pre-wrap">
                            {JSON.stringify(sr.output, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
