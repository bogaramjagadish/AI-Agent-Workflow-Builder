import * as dotenv from 'dotenv';

dotenv.config();

const HASURA_URL = process.env.HASURA_URL || 'http://localhost:8080';
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'admin-secret';
const BACKEND_URL = process.env.BACKEND_URL || 'http://host.docker.internal:4000';

async function hasuraMetadataAPI(type: string, args: any) {
  const res = await fetch(`${HASURA_URL}/v1/metadata`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Hasura-Admin-Secret': ADMIN_SECRET,
    },
    body: JSON.stringify({ type, args }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Hasura Metadata API error (${type}): ${JSON.stringify(data)}`);
  }
  return data;
}

export async function setupHasura() {
  console.log('Configuring Hasura metadata...');

  const tables = [
    'users',
    'organizations',
    'org_members',
    'workflows',
    'workflow_steps',
    'workflow_triggers',
    'workflow_runs',
    'step_runs',
    'workflow_outputs',
    'workflow_notifications',
    'watched_events',
    'audit_logs',
  ];

  // 1. Track Tables
  for (const table of tables) {
    try {
      await hasuraMetadataAPI('pg_track_table', {
        source: 'default',
        table: { schema: 'public', name: table },
      });
      console.log(`Tracked table: ${table}`);
    } catch (e: any) {
      if (e.message.includes('already tracked')) {
        console.log(`Table ${table} is already tracked.`);
      } else {
        console.error(`Failed to track table ${table}`, e.message);
      }
    }
  }

  // 2. Track View
  try {
    await hasuraMetadataAPI('pg_track_table', {
      source: 'default',
      table: { schema: 'public', name: 'org_usage_current_month' },
    });
    console.log('Tracked view: org_usage_current_month');
  } catch (e: any) {
    if (e.message.includes('already tracked')) {
      console.log('View org_usage_current_month is already tracked.');
    } else {
      console.error('Failed to track view org_usage_current_month', e.message);
    }
  }

  // 3. Setup Relationships
  const relationships = [
    // org_members
    { type: 'pg_create_object_relationship', table: 'org_members', name: 'user', using: { foreign_key_constraint_on: 'user_id' } },
    { type: 'pg_create_object_relationship', table: 'org_members', name: 'organization', using: { foreign_key_constraint_on: 'org_id' } },
    
    // users
    { type: 'pg_create_array_relationship', table: 'users', name: 'org_members', using: { foreign_key_constraint_on: { table: 'org_members', column: 'user_id' } } },
    
    // organizations
    { type: 'pg_create_array_relationship', table: 'organizations', name: 'members', using: { foreign_key_constraint_on: { table: 'org_members', column: 'org_id' } } },
    { type: 'pg_create_array_relationship', table: 'organizations', name: 'workflows', using: { foreign_key_constraint_on: { table: 'workflows', column: 'org_id' } } },
    
    // workflows
    { type: 'pg_create_object_relationship', table: 'workflows', name: 'org', using: { foreign_key_constraint_on: 'org_id' } },
    { type: 'pg_create_array_relationship', table: 'workflows', name: 'steps', using: { foreign_key_constraint_on: { table: 'workflow_steps', column: 'workflow_id' } } },
    { type: 'pg_create_array_relationship', table: 'workflows', name: 'triggers', using: { foreign_key_constraint_on: { table: 'workflow_triggers', column: 'workflow_id' } } },
    { type: 'pg_create_array_relationship', table: 'workflows', name: 'runs', using: { foreign_key_constraint_on: { table: 'workflow_runs', column: 'workflow_id' } } },

    // workflow_steps
    { type: 'pg_create_object_relationship', table: 'workflow_steps', name: 'workflow', using: { foreign_key_constraint_on: 'workflow_id' } },
    { type: 'pg_create_array_relationship', table: 'workflow_steps', name: 'step_runs', using: { foreign_key_constraint_on: { table: 'step_runs', column: 'workflow_step_id' } } },

    // workflow_triggers
    { type: 'pg_create_object_relationship', table: 'workflow_triggers', name: 'workflow', using: { foreign_key_constraint_on: 'workflow_id' } },

    // workflow_runs
    { type: 'pg_create_object_relationship', table: 'workflow_runs', name: 'workflow', using: { foreign_key_constraint_on: 'workflow_id' } },
    { type: 'pg_create_object_relationship', table: 'workflow_runs', name: 'organization', using: { foreign_key_constraint_on: 'org_id' } },
    { type: 'pg_create_array_relationship', table: 'workflow_runs', name: 'step_runs', using: { foreign_key_constraint_on: { table: 'step_runs', column: 'workflow_run_id' } } },

    // step_runs
    { type: 'pg_create_object_relationship', table: 'step_runs', name: 'workflow_run', using: { foreign_key_constraint_on: 'workflow_run_id' } },
    { type: 'pg_create_object_relationship', table: 'step_runs', name: 'workflow_step', using: { foreign_key_constraint_on: 'workflow_step_id' } },

    // workflow_outputs
    { type: 'pg_create_object_relationship', table: 'workflow_outputs', name: 'workflow_run', using: { foreign_key_constraint_on: 'workflow_run_id' } },
    { type: 'pg_create_object_relationship', table: 'workflow_outputs', name: 'workflow_step', using: { foreign_key_constraint_on: 'workflow_step_id' } },

    // workflow_notifications
    { type: 'pg_create_object_relationship', table: 'workflow_notifications', name: 'workflow_run', using: { foreign_key_constraint_on: 'workflow_run_id' } },

    // watched_events
    { type: 'pg_create_object_relationship', table: 'watched_events', name: 'organization', using: { foreign_key_constraint_on: 'org_id' } },

    // audit_logs
    { type: 'pg_create_object_relationship', table: 'audit_logs', name: 'organization', using: { foreign_key_constraint_on: 'org_id' } }
  ];

  for (const rel of relationships) {
    try {
      await hasuraMetadataAPI(rel.type, {
        source: 'default',
        table: rel.table,
        name: rel.name,
        using: rel.using,
      });
      console.log(`Created relationship: ${rel.table} -> ${rel.name}`);
    } catch (e: any) {
      if (e.message.includes('already exists') || e.message.includes('Relation already exists')) {
        // console.log(`Relationship ${rel.table} -> ${rel.name} already exists.`);
      } else {
        console.error(`Failed to create relationship ${rel.table} -> ${rel.name}`, e.message);
      }
    }
  }

  // 4. Setup Row Level and Role Based Security Permissions
  // Organization Isolation and Roles (owner, editor, viewer)
  const tablesWithPermissions = [
    {
      name: 'users',
      selectFilter: { org_members: { org_id: { _eq: 'X-Hasura-Org-Id' } } }
    },
    {
      name: 'organizations',
      selectFilter: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } }
    },
    {
      name: 'org_members',
      selectFilter: { organization: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } }
    },
    {
      name: 'workflows',
      selectFilter: { org: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } },
      writeFilter: { org: { members: { _and: [{ user_id: { _eq: 'X-Hasura-User-Id' } }, { role: { _in: ['owner', 'editor'] } }] } } },
      deleteFilter: { org: { members: { _and: [{ user_id: { _eq: 'X-Hasura-User-Id' } }, { role: { _eq: 'owner' } }] } } }
    },
    {
      name: 'workflow_steps',
      selectFilter: { workflow: { org: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } } },
      writeFilter: { workflow: { org: { members: { _and: [{ user_id: { _eq: 'X-Hasura-User-Id' } }, { role: { _in: ['owner', 'editor'] } }] } } } }
    },
    {
      name: 'workflow_triggers',
      selectFilter: { workflow: { org: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } } },
      writeFilter: { workflow: { org: { members: { _and: [{ user_id: { _eq: 'X-Hasura-User-Id' } }, { role: { _in: ['owner', 'editor'] } }] } } } }
    },
    {
      name: 'workflow_runs',
      selectFilter: { organization: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } },
      writeFilter: { organization: { members: { _and: [{ user_id: { _eq: 'X-Hasura-User-Id' } }, { role: { _in: ['owner', 'editor'] } }] } } }
    },
    {
      name: 'step_runs',
      selectFilter: { workflow_run: { organization: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } } }
    },
    {
      name: 'workflow_outputs',
      selectFilter: { workflow_run: { organization: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } } }
    },
    {
      name: 'workflow_notifications',
      selectFilter: { workflow_run: { organization: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } } }
    },
    {
      name: 'watched_events',
      selectFilter: { organization: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } },
      writeFilter: { organization: { members: { _and: [{ user_id: { _eq: 'X-Hasura-User-Id' } }, { role: { _in: ['owner', 'editor'] } }] } } }
    },
    {
      name: 'audit_logs',
      selectFilter: { organization: { members: { user_id: { _eq: 'X-Hasura-User-Id' } } } }
    },
    {
      name: 'org_usage_current_month',
      selectFilter: { organization_id: { _eq: 'X-Hasura-Org-Id' } }
    }
  ];

  for (const perm of tablesWithPermissions) {
    const roles = ['owner', 'editor', 'viewer'];
    for (const role of roles) {
      // 1. SELECT permissions
      try {
        await hasuraMetadataAPI('pg_create_select_permission', {
          source: 'default',
          table: perm.name,
          role,
          permission: {
            columns: '*',
            filter: perm.selectFilter,
          },
        });
        console.log(`Created SELECT permission on ${perm.name} for ${role}`);
      } catch (e: any) {
        if (!e.message.includes('already exists')) {
          console.error(`Failed SELECT permission on ${perm.name} for ${role}`, e.message);
        }
      }

      // 2. INSERT / UPDATE permissions
      if (perm.writeFilter && (role === 'owner' || role === 'editor')) {
        try {
          await hasuraMetadataAPI('pg_create_insert_permission', {
            source: 'default',
            table: perm.name,
            role,
            permission: {
              check: perm.writeFilter,
              columns: '*',
            },
          });
          console.log(`Created INSERT permission on ${perm.name} for ${role}`);
        } catch (e: any) {
          if (!e.message.includes('already exists')) {
            console.error(`Failed INSERT permission on ${perm.name} for ${role}`, e.message);
          }
        }

        try {
          await hasuraMetadataAPI('pg_create_update_permission', {
            source: 'default',
            table: perm.name,
            role,
            permission: {
              filter: perm.writeFilter,
              columns: '*',
            },
          });
          console.log(`Created UPDATE permission on ${perm.name} for ${role}`);
        } catch (e: any) {
          if (!e.message.includes('already exists')) {
            console.error(`Failed UPDATE permission on ${perm.name} for ${role}`, e.message);
          }
        }
      }

      // 3. DELETE permissions
      const canDelete = perm.deleteFilter ? (role === 'owner') : (role === 'owner' || role === 'editor');
      const delFilter = perm.deleteFilter || perm.writeFilter;
      if (delFilter && canDelete) {
        try {
          await hasuraMetadataAPI('pg_create_delete_permission', {
            source: 'default',
            table: perm.name,
            role,
            permission: {
              filter: delFilter,
            },
          });
          console.log(`Created DELETE permission on ${perm.name} for ${role}`);
        } catch (e: any) {
          if (!e.message.includes('already exists')) {
            console.error(`Failed DELETE permission on ${perm.name} for ${role}`, e.message);
          }
        }
      }
    }
  }

  // 5. Track custom Actions in Hasura metadata
  // Action: triggerWorkflowRun
  try {
    await hasuraMetadataAPI('set_custom_types', {
      input_objects: [
        {
          name: 'TriggerWorkflowInput',
          fields: [
            { name: 'workflow_id', type: 'uuid!' },
            { name: 'input', type: 'json' },
          ],
        },
      ],
      objects: [
        {
          name: 'TriggerWorkflowOutput',
          fields: [
            { name: 'run_id', type: 'uuid' },
            { name: 'status', type: 'String!' },
            { name: 'message', type: 'String!' },
          ],
        },
        {
          name: 'ApproveStepOutput',
          fields: [
            { name: 'success', type: 'Boolean!' },
            { name: 'message', type: 'String!' },
          ],
        },
      ],
    });
    console.log('Created Custom Types for Actions');
  } catch (e: any) {
    console.log('Custom types configuration warning:', e.message);
  }

  // Define Action: triggerWorkflowRun
  try {
    await hasuraMetadataAPI('create_action', {
      name: 'triggerWorkflowRun',
      definition: {
        kind: 'synchronous',
        handler: `${BACKEND_URL}/actions/trigger-workflow`,
        arguments: [
          { name: 'input', type: 'TriggerWorkflowInput!' },
        ],
        output_type: 'TriggerWorkflowOutput',
      },
    });
    console.log('Created Action: triggerWorkflowRun');
  } catch (e: any) {
    if (!e.message.includes('already exists')) {
      console.error('Failed to create Action triggerWorkflowRun', e.message);
    }
  }

  // Define Action: approveStep
  try {
    await hasuraMetadataAPI('create_action', {
      name: 'approveStep',
      definition: {
        kind: 'synchronous',
        handler: `${BACKEND_URL}/actions/approve-step`,
        arguments: [
          { name: 'step_run_id', type: 'uuid!' },
        ],
        output_type: 'ApproveStepOutput',
      },
    });
    console.log('Created Action: approveStep');
  } catch (e: any) {
    if (!e.message.includes('already exists')) {
      console.error('Failed to create Action approveStep', e.message);
    }
  }

  // Action Permissions (allow owner and editor to call Actions)
  const actions = ['triggerWorkflowRun', 'approveStep'];
  const actionRoles = ['owner', 'editor'];
  for (const action of actions) {
    for (const role of actionRoles) {
      try {
        await hasuraMetadataAPI('create_action_permission', {
          action,
          role,
        });
        console.log(`Created action permission for ${action} to ${role}`);
      } catch (e: any) {
        if (!e.message.includes('already exists')) {
          console.error(`Failed to create permission for action ${action} to ${role}`, e.message);
        }
      }
    }
  }

  // 6. Setup Event Triggers
  // Event Trigger: watched_events_trigger
  try {
    await hasuraMetadataAPI('pg_create_event_trigger', {
      name: 'watched_events_trigger',
      source: 'default',
      table: 'watched_events',
      webhook: `${BACKEND_URL}/events/watched-event`,
      insert: { columns: '*' },
    });
    console.log('Created Event Trigger: watched_events_trigger');
  } catch (e: any) {
    if (!e.message.includes('already exists')) {
      console.error('Failed to create Event Trigger watched_events_trigger', e.message);
    }
  }

  // Event Trigger: notify_trigger
  try {
    await hasuraMetadataAPI('pg_create_event_trigger', {
      name: 'notify_trigger',
      source: 'default',
      table: 'workflow_notifications',
      webhook: `${BACKEND_URL}/events/notify`,
      insert: { columns: '*' },
    });
    console.log('Created Event Trigger: notify_trigger');
  } catch (e: any) {
    if (!e.message.includes('already exists')) {
      console.error('Failed to create Event Trigger notify_trigger', e.message);
    }
  }

  console.log('Hasura configuration complete!');
}
