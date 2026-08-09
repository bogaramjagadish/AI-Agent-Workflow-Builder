import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { query, transaction } from './db';
import { executeWorkflow } from './engine';
import * as dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-jwt-key-minimum-32-chars-long-or-more';

app.use(cors());
app.use(express.json());

// Helper to sign JWT with Hasura claims
function generateHasuraToken(userId: string, role: string, orgId?: string) {
  const claims: any = {
    'x-hasura-allowed-roles': ['owner', 'editor', 'viewer'],
    'x-hasura-default-role': role,
    'x-hasura-user-id': userId,
  };
  if (orgId) {
    claims['x-hasura-org-id'] = orgId;
  }

  return jwt.sign(
    {
      'https://hasura.io/jwt/claims': claims,
      sub: userId,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60, // 24 hours
    },
    JWT_SECRET
  );
}

// ----------------------------------------------------
// AUTHENTICATION ENDPOINTS
// ----------------------------------------------------

// Login Endpoint
app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  try {
    const users = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (users.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const user = users[0];
    if (user.password !== password) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // Get org memberships
    const members = await query(
      `SELECT om.*, o.name as org_name 
       FROM org_members om 
       JOIN organizations o ON om.org_id = o.id 
       WHERE om.user_id = $1`,
      [user.id]
    );

    const defaultOrg = members[0] || null;
    const orgId = defaultOrg ? defaultOrg.org_id : null;
    const role = defaultOrg ? defaultOrg.role : 'viewer';

    const token = generateHasuraToken(user.id, role, orgId || undefined);

    res.json({
      session: {
        accessToken: token,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.name,
        },
      },
      organizations: members.map(m => ({
        id: m.org_id,
        name: m.org_name,
        role: m.role,
      })),
      activeOrgId: orgId,
      activeRole: role,
    });
  } catch (error: any) {
    console.error('Login error', error);
    res.status(500).json({ message: error.message });
  }
});

// Select Organization Endpoint
app.post('/auth/select-org', async (req, res) => {
  const { userId, orgId } = req.body;
  if (!userId || !orgId) {
    return res.status(400).json({ message: 'userId and orgId are required' });
  }

  try {
    const members = await query(
      'SELECT * FROM org_members WHERE user_id = $1 AND org_id = $2',
      [userId, orgId]
    );

    if (members.length === 0) {
      return res.status(403).json({ message: 'User is not a member of this organization' });
    }

    const member = members[0];
    const token = generateHasuraToken(userId, member.role, orgId);

    res.json({
      accessToken: token,
      activeOrgId: orgId,
      activeRole: member.role,
    });
  } catch (error: any) {
    console.error('Select org error', error);
    res.status(500).json({ message: error.message });
  }
});

// Register Endpoint (for seeding or new user creation)
app.post('/auth/register', async (req, res) => {
  const { email, password, name } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  try {
    const rows = await query(
      'INSERT INTO users (email, password, name) VALUES ($1, $2, $3) RETURNING id, email, name',
      [email, password, name || '']
    );
    res.json({ user: rows[0] });
  } catch (error: any) {
    console.error('Register error', error);
    res.status(500).json({ message: error.message });
  }
});

// ----------------------------------------------------
// HASURA ACTIONS
// ----------------------------------------------------

// Action: triggerWorkflowRun
app.post('/actions/trigger-workflow', async (req, res) => {
  const args = req.body.input?.input || req.body.input || {};
  const workflow_id = args.workflow_id;
  const input = args.input;
  const session = req.body.session_variables || {};
  const userId = session['x-hasura-user-id'];
  const role = session['x-hasura-role'];
  const orgId = session['x-hasura-org-id'];

  if (!userId || !orgId) {
    return res.status(401).json({ message: 'Unauthorized: missing session variables' });
  }

  console.log('trigger-workflow Action called', { workflow_id, userId, role, orgId });

  try {
    // 1. Load workflow
    const workflows = await query('SELECT * FROM workflows WHERE id = $1', [workflow_id]);
    console.log('Database workflows query result length:', workflows.length);
    if (workflows.length === 0) {
      return res.status(404).json({ message: 'Workflow not found' });
    }
    const workflow = workflows[0];

    // 2. Cross-org check: Ensure workflow belongs to session organization
    if (workflow.org_id !== orgId) {
      return res.status(403).json({ message: 'Access denied: workflow belongs to another organization' });
    }

    // 3. Verify user membership in this organization
    const members = await query(
      'SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2',
      [orgId, userId]
    );
    if (members.length === 0) {
      return res.status(403).json({ message: 'Access denied: user is not a member of this organization' });
    }

    const callerRole = members[0].role;
    // Viewer cannot trigger workflows
    if (callerRole === 'viewer') {
      return res.status(403).json({ message: 'Forbidden: Viewer role cannot trigger workflows' });
    }

    // 4. Quota enforcement: atomic increment with quota limit check
    const quotaUpdates = await query(
      `UPDATE organizations 
       SET quota_used = quota_used + 1 
       WHERE id = $1 AND quota_used < quota_allowed 
       RETURNING quota_used, quota_allowed`,
      [orgId]
    );

    if (quotaUpdates.length === 0) {
      return res.status(400).json({ message: 'Quota limit exceeded for this organization' });
    }

    // 5. Create workflow run in pending state
    const runRows = await query(
      `INSERT INTO workflow_runs (workflow_id, org_id, trigger_type, status, input, created_by)
       VALUES ($1, $2, 'manual', 'pending', $3, $4)
       RETURNING id, status`,
      [workflow_id, orgId, JSON.stringify(input || {}), userId]
    );
    const run = runRows[0];

    // 6. Asynchronously execute execution engine
    executeWorkflow(run.id).catch(err => {
      console.error(`Async execution failed for run ${run.id}`, err);
    });

    res.json({
      run_id: run.id,
      status: 'pending',
      message: 'Workflow triggered successfully',
    });
  } catch (error: any) {
    console.error('Trigger workflow run error', error);
    res.status(500).json({ message: error.message });
  }
});

// Action: approveStep
app.post('/actions/approve-step', async (req, res) => {
  const { step_run_id } = req.body.input;
  const session = req.body.session_variables || {};
  const userId = session['x-hasura-user-id'];
  const orgId = session['x-hasura-org-id'];

  if (!userId || !orgId) {
    return res.status(401).json({ message: 'Unauthorized: missing session variables' });
  }

  try {
    // 1. Fetch step_run details including associated run/workflow
    const steps = await query(
      `SELECT sr.*, wr.org_id as run_org_id, ws.config 
       FROM step_runs sr
       JOIN workflow_runs wr ON sr.workflow_run_id = wr.id
       JOIN workflow_steps ws ON sr.workflow_step_id = ws.id
       WHERE sr.id = $1`,
      [step_run_id]
    );

    if (steps.length === 0) {
      return res.status(404).json({ message: 'Step run not found' });
    }
    const stepRun = steps[0];

    // 2. Cross-org check: Ensure the step run belongs to the active organization
    if (stepRun.run_org_id !== orgId) {
      return res.status(403).json({ message: 'Access denied: step run belongs to another organization' });
    }

    // 3. Verify user membership in this organization
    const members = await query(
      'SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2',
      [orgId, userId]
    );
    if (members.length === 0) {
      return res.status(403).json({ message: 'Access denied: user is not a member of this organization' });
    }

    const callerRole = members[0].role;
    if (callerRole === 'viewer') {
      return res.status(403).json({ message: 'Forbidden: Viewers cannot approve gates' });
    }

    // 4. Check step config role requirement
    const requiredRole = stepRun.config?.required_role || 'editor'; // default to editor
    if (requiredRole === 'owner' && callerRole !== 'owner') {
      return res.status(403).json({ message: `Forbidden: Only owner role can approve this step, user is ${callerRole}` });
    }

    // 5. Check if step is paused
    if (stepRun.status !== 'paused') {
      return res.status(400).json({ message: `Invalid state: step run status is ${stepRun.status}, must be paused` });
    }

    // 6. Update step run and resume workflow run in an atomic transaction
    await transaction(async (client) => {
      // Update step run
      await client.query(
        `UPDATE step_runs 
         SET status = 'completed', approved_by = $1, approved_at = now(), completed_at = now()
         WHERE id = $2`,
        [userId, step_run_id]
      );

      // Reset workflow status to running
      await client.query(
        `UPDATE workflow_runs 
         SET status = 'running' 
         WHERE id = $1`,
        [stepRun.workflow_run_id]
      );
    });

    // 7. Resume workflow execution engine asynchronously in the background
    executeWorkflow(stepRun.workflow_run_id).catch(err => {
      console.error(`Async resumption failed for run ${stepRun.workflow_run_id}`, err);
    });

    res.json({
      success: true,
      message: 'Step approved and workflow resumed successfully',
    });
  } catch (error: any) {
    console.error('Approve step error', error);
    res.status(500).json({ message: error.message });
  }
});

// ----------------------------------------------------
// WEBHOOKS AND TRIGGERS
// ----------------------------------------------------

// Inbound Webhook Trigger for Workflows
app.post('/webhooks/:workflowId', async (req, res) => {
  const { workflowId } = req.params;
  const input = req.body || {};

  try {
    // 1. Fetch workflow and its active webhook trigger
    const triggers = await query(
      `SELECT wt.*, w.org_id 
       FROM workflow_triggers wt
       JOIN workflows w ON wt.workflow_id = w.id
       WHERE wt.workflow_id = $1 AND wt.trigger_type = 'webhook' AND wt.enabled = true`,
      [workflowId]
    );

    if (triggers.length === 0) {
      return res.status(404).json({ message: 'Active webhook trigger not found for this workflow' });
    }
    const trigger = triggers[0];
    const orgId = trigger.org_id;

    // 2. Validate webhook secrets if set
    const configuredSecret = trigger.config?.secret;
    const clientSecret = req.headers['x-webhook-secret'];
    if (configuredSecret && clientSecret !== configuredSecret) {
      return res.status(401).json({ message: 'Invalid webhook secret' });
    }

    // 3. Check and increment quota atomically
    const quotaUpdates = await query(
      `UPDATE organizations 
       SET quota_used = quota_used + 1 
       WHERE id = $1 AND quota_used < quota_allowed 
       RETURNING quota_used, quota_allowed`,
      [orgId]
    );

    if (quotaUpdates.length === 0) {
      return res.status(400).json({ message: 'Quota limit exceeded' });
    }

    // 4. Create workflow run
    const runRows = await query(
      `INSERT INTO workflow_runs (workflow_id, org_id, trigger_type, status, input)
       VALUES ($1, $2, 'webhook', 'pending', $3)
       RETURNING id`,
      [workflowId, orgId, JSON.stringify(input)]
    );
    const run = runRows[0];

    // 5. Trigger execution in background
    executeWorkflow(run.id).catch(err => {
      console.error(`Async webhook execution failed for run ${run.id}`, err);
    });

    res.json({
      run_id: run.id,
      status: 'pending',
      message: 'Workflow triggered via webhook',
    });
  } catch (error: any) {
    console.error('Webhook execution error', error);
    res.status(500).json({ message: error.message });
  }
});

// Event Trigger: Watched Events (Trigger workflows when a db record is inserted)
app.post('/events/watched-event', async (req, res) => {
  const event = req.body;
  
  // Hasura Event trigger payload format:
  // event.data.new contains the new inserted row
  const newRow = event.event?.data?.new;
  if (!newRow) {
    return res.status(400).json({ message: 'Invalid event trigger payload' });
  }

  const orgId = newRow.org_id;
  const eventName = newRow.event_name;

  try {
    // Find all triggers matching this organization and database_event
    const triggers = await query(
      `SELECT wt.*, w.id as workflow_id 
       FROM workflow_triggers wt
       JOIN workflows w ON wt.workflow_id = w.id
       WHERE wt.trigger_type = 'database_event' AND wt.enabled = true AND w.org_id = $1`,
      [orgId]
    );

    for (const trigger of triggers) {
      // Optionally filter by configured event name in config
      const targetEvent = trigger.config?.event_name;
      if (targetEvent && targetEvent !== eventName) {
        continue;
      }

      // Check and increment quota
      const quotaUpdates = await query(
        `UPDATE organizations 
         SET quota_used = quota_used + 1 
         WHERE id = $1 AND quota_used < quota_allowed 
         RETURNING quota_used`,
        [orgId]
      );
      if (quotaUpdates.length === 0) {
        console.warn(`Quota limit exceeded: database event trigger skipped for workflow ${trigger.workflow_id}`);
        continue;
      }

      // Create workflow run
      const runRows = await query(
        `INSERT INTO workflow_runs (workflow_id, org_id, trigger_type, status, input)
         VALUES ($1, $2, 'database_event', 'pending', $3)
         RETURNING id`,
        [trigger.workflow_id, orgId, JSON.stringify(newRow.payload || {})]
      );
      const run = runRows[0];

      // Run execution
      executeWorkflow(run.id).catch(err => {
        console.error(`Async db_event execution failed for run ${run.id}`, err);
      });
    }

    res.json({ message: 'Processed database events successfully' });
  } catch (error: any) {
    console.error('Watched event trigger error', error);
    res.status(500).json({ message: error.message });
  }
});

// Event Trigger: Notify (Sends a Slack webhook or logs when a row is inserted in workflow_notifications)
app.post('/events/notify', async (req, res) => {
  const event = req.body;
  const newRow = event.event?.data?.new;
  if (!newRow) {
    return res.status(400).json({ message: 'Invalid event trigger payload' });
  }

  const notificationId = newRow.id;
  const message = newRow.message;
  const slackUrl = newRow.slack_url;

  try {
    const isStub = process.env.NOTIFY_STUB === 'true' || !slackUrl;

    if (isStub) {
      console.log(`[NOTIFY STUB LOG] Sending Slack notification. Message: "${message}"`);
      await query(
        `UPDATE workflow_notifications 
         SET status = 'sent', error = NULL 
         WHERE id = $1`,
        [notificationId]
      );
    } else {
      console.log(`Sending real Slack webhook to ${slackUrl}...`);
      const res = await fetch(slackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Slack webhook returned status ${res.status}: ${errText}`);
      }

      await query(
        `UPDATE workflow_notifications 
         SET status = 'sent', error = NULL 
         WHERE id = $1`,
        [notificationId]
      );
    }

    res.json({ success: true, message: 'Notification event processed successfully' });
  } catch (error: any) {
    console.error('Notify event handler error', error);
    await query(
      `UPDATE workflow_notifications 
       SET status = 'failed', error = $1 
       WHERE id = $2`,
      [error.message, notificationId]
    );
    res.status(500).json({ message: error.message });
  }
});

// Scheduled Triggers Endpoint
// A simple endpoint that can be hit via a cron or by Hasura Scheduled Events
app.post('/events/scheduled-trigger', async (req, res) => {
  const { workflow_id, payload } = req.body;
  if (!workflow_id) {
    return res.status(400).json({ message: 'workflow_id is required' });
  }

  try {
    const workflows = await query('SELECT org_id FROM workflows WHERE id = $1', [workflow_id]);
    if (workflows.length === 0) {
      return res.status(404).json({ message: 'Workflow not found' });
    }
    const orgId = workflows[0].org_id;

    // Check if scheduled trigger is enabled
    const triggers = await query(
      `SELECT * FROM workflow_triggers 
       WHERE workflow_id = $1 AND trigger_type = 'scheduled' AND enabled = true`,
      [workflow_id]
    );
    if (triggers.length === 0) {
      return res.status(400).json({ message: 'Scheduled trigger is disabled or not configured' });
    }

    // Atomic quota check
    const quotaUpdates = await query(
      `UPDATE organizations 
       SET quota_used = quota_used + 1 
       WHERE id = $1 AND quota_used < quota_allowed 
       RETURNING quota_used`,
      [orgId]
    );
    if (quotaUpdates.length === 0) {
      return res.status(400).json({ message: 'Quota limit exceeded' });
    }

    // Create workflow run
    const runRows = await query(
      `INSERT INTO workflow_runs (workflow_id, org_id, trigger_type, status, input)
       VALUES ($1, $2, 'scheduled', 'pending', $3)
       RETURNING id`,
      [workflow_id, orgId, JSON.stringify(payload || {})]
    );
    const run = runRows[0];

    // Execute in background
    executeWorkflow(run.id).catch(err => {
      console.error(`Async scheduled execution failed for run ${run.id}`, err);
    });

    res.json({
      run_id: run.id,
      status: 'pending',
      message: 'Workflow triggered by scheduled trigger',
    });
  } catch (error: any) {
    console.error('Scheduled trigger error', error);
    res.status(500).json({ message: error.message });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date() });
});

// Start Server
app.listen(PORT, () => {
  console.log(`Backend server listening at http://localhost:${PORT}`);
});
