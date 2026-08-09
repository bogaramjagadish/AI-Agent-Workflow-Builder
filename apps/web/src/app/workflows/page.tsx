'use client';

import React, { useState } from 'react';
import { useQuery, useMutation } from '@apollo/client';
import { GET_ORGANIZATION_WORKFLOWS, CREATE_WORKFLOW } from '@/graphql/operations';
import { useAuth } from '@/lib/apollo';
import { Plus, Workflow, ChevronRight, AlertCircle } from 'lucide-react';
import Link from 'next/link';

export default function WorkflowsPage() {
  const { activeOrgId, activeRole, userId } = useAuth();
  const [newWorkflowName, setNewWorkflowName] = useState('');
  const [newWorkflowDesc, setNewWorkflowDesc] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createError, setCreateError] = useState('');

  const { data, loading, error, refetch } = useQuery(GET_ORGANIZATION_WORKFLOWS, {
    variables: { orgId: activeOrgId },
    skip: !activeOrgId,
  });

  const [createWorkflow, { loading: creating }] = useMutation(CREATE_WORKFLOW);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (!newWorkflowName.trim()) return;

    try {
      await createWorkflow({
        variables: {
          name: newWorkflowName,
          description: newWorkflowDesc,
          orgId: activeOrgId,
          createdBy: userId,
        },
      });
      setNewWorkflowName('');
      setNewWorkflowDesc('');
      setShowCreateModal(false);
      refetch();
    } catch (e: any) {
      setCreateError(e.message || 'Failed to create workflow');
    }
  };

  const isViewer = activeRole === 'viewer';
  const workflows = data?.workflows || [];

  return (
    <div className="space-y-8 max-w-5xl mx-auto text-slate-100">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Workflows</h1>
          <p className="text-slate-400 text-sm mt-1">Design and automate your background tasks and AI pipelines</p>
        </div>

        <button
          disabled={isViewer}
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl px-4 py-2.5 text-sm font-semibold shadow-lg shadow-indigo-600/20 transition-all duration-200 active:scale-95"
        >
          <Plus className="w-4 h-4" />
          Create Workflow
        </button>
      </div>

      {loading ? (
        <div className="animate-pulse space-y-4">
          <div className="h-20 bg-slate-900 rounded-2xl"></div>
          <div className="h-20 bg-slate-900 rounded-2xl"></div>
          <div className="h-20 bg-slate-900 rounded-2xl"></div>
        </div>
      ) : error ? (
        <div className="rounded-xl bg-red-950/40 border border-red-500/25 p-4 flex gap-3 text-red-400">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <div>
            <h4 className="font-bold">Error loading workflows</h4>
            <p className="text-xs mt-1">{error.message}</p>
          </div>
        </div>
      ) : workflows.length === 0 ? (
        <div className="text-center py-20 text-slate-500 border border-dashed border-slate-800 rounded-2xl bg-slate-900/10">
          <Workflow className="w-12 h-12 text-slate-600 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-slate-400">No workflows here</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Get started by creating your first automated pipeline with trigger options and steps.
          </p>
          {!isViewer && (
            <button
              onClick={() => setShowCreateModal(true)}
              className="mt-6 inline-flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2 rounded-xl text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Workflow
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {workflows.map((wf: any) => (
            <Link
              key={wf.id}
              href={`/workflows/${wf.id}`}
              className="group block bg-slate-900 border border-slate-800 hover:border-slate-700/80 rounded-2xl p-6 shadow-xl hover:shadow-2xl transition-all duration-300 relative overflow-hidden"
            >
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-lg font-bold text-white group-hover:text-indigo-400 transition-colors">
                      {wf.name}
                    </h3>
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700/50">
                      {wf.steps?.length || 0} Steps
                    </span>
                  </div>
                  <p className="text-slate-400 text-sm max-w-2xl line-clamp-2">
                    {wf.description || 'No description provided.'}
                  </p>
                </div>

                <div className="flex items-center gap-4 self-end sm:self-center">
                  <div className="text-right hidden sm:block">
                    <span className="text-[10px] text-slate-500 block uppercase font-bold">Created at</span>
                    <span className="text-xs text-slate-400">
                      {new Date(wf.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-slate-350 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Create Workflow Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6 relative">
            <h3 className="text-lg font-bold text-white mb-2">Create New Workflow</h3>
            <p className="text-slate-400 text-xs mb-4">Set a name and brief description for your workflow builder</p>

            <form onSubmit={handleCreate} className="space-y-4">
              {createError && (
                <div className="text-xs bg-red-950/40 border border-red-500/20 text-red-400 p-2.5 rounded-lg text-center">
                  {createError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Workflow Name</label>
                <input
                  type="text"
                  required
                  value={newWorkflowName}
                  onChange={e => setNewWorkflowName(e.target.value)}
                  placeholder="e.g. Sales Followup Pipeline"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Description (Optional)</label>
                <textarea
                  value={newWorkflowDesc}
                  onChange={e => setNewWorkflowDesc(e.target.value)}
                  placeholder="Explain what this automation workflow does..."
                  rows={3}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-slate-700 text-slate-300 rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !newWorkflowName.trim()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-600/20 disabled:opacity-50 transition-all"
                >
                  {creating ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
