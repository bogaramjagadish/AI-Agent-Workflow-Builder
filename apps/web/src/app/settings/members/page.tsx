'use client';

import React, { useState } from 'react';
import { useQuery } from '@apollo/client';
import { GET_ORG_MEMBERS } from '@/graphql/operations';
import { useAuth } from '@/lib/apollo';
import { Users, UserPlus, ShieldAlert, Award } from 'lucide-react';

export default function MembersPage() {
  const { activeOrgId, activeRole } = useAuth();
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('viewer');

  const { data, loading, error, refetch } = useQuery(GET_ORG_MEMBERS, {
    variables: { orgId: activeOrgId },
    skip: !activeOrgId,
  });

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeRole !== 'owner') {
      alert('Forbidden: Only organization owners can add members');
      return;
    }
    // For a fully functional demo, we would insert into org_members / users, but since we are demonstrating permission checking:
    alert('Simulating member invitation (enforced via Owner role check)');
    setNewEmail('');
  };

  const isOwner = activeRole === 'owner';
  const members = data?.org_members || [];

  return (
    <div className="space-y-8 max-w-4xl mx-auto text-slate-100">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Organization Members</h1>
        <p className="text-slate-400 text-sm mt-1">Manage team access and roles for your current organization</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Left column: members list */}
        <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-400" />
            Active Team
          </h3>

          {loading ? (
            <div className="animate-pulse space-y-3">
              <div className="h-10 bg-slate-800 rounded-xl"></div>
              <div className="h-10 bg-slate-800 rounded-xl"></div>
            </div>
          ) : error ? (
            <div className="text-xs bg-red-950/40 border border-red-500/25 p-3 rounded-xl text-red-400">
              {error.message}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {members.map((member: any) => (
                <div key={member.id} className="py-4 flex items-center justify-between first:pt-0 last:pb-0">
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-semibold text-white">
                      {member.user?.name || 'Unnamed User'}
                    </h4>
                    <p className="text-xs text-slate-400">{member.user?.email}</p>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                      member.role === 'owner'
                        ? 'bg-blue-950/40 text-blue-400 border-blue-900/30'
                        : member.role === 'editor'
                        ? 'bg-indigo-950/40 text-indigo-400 border-indigo-900/30'
                        : 'bg-slate-850 text-slate-400 border-slate-700/50'
                    }`}
                  >
                    {member.role}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right column: Add Member control */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl h-fit">
          <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
            <UserPlus className="w-5 h-5 text-indigo-400" />
            Invite Member
          </h3>

          {isOwner ? (
            <form onSubmit={handleAddMember} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  placeholder="colleague@company.com"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Assign Role</label>
                <select
                  value={newRole}
                  onChange={e => setNewRole(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="viewer">Viewer (Read-only)</option>
                  <option value="editor">Editor (Modify Workflows)</option>
                  <option value="owner">Owner (Full Admin)</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-600/20 active:scale-95 transition-all"
              >
                Send Invite
              </button>
            </form>
          ) : (
            <div className="rounded-xl bg-slate-850 border border-slate-800 p-4 text-center space-y-3">
              <ShieldAlert className="w-10 h-10 text-amber-500/80 mx-auto" />
              <div className="text-xs font-semibold text-slate-300">Insufficient Permissions</div>
              <p className="text-[11px] text-slate-400">
                Only organization <span className="text-indigo-400 font-bold uppercase">Owners</span> can invite and manage members. Editors and viewers are restricted.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
