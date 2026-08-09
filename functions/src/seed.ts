import { query, transaction } from './db';
import { setupHasura } from './setupMetadata';
import * as fs from 'fs';
import * as path from 'path';

async function runSQLMigration() {
  console.log('Reading migration SQL file...');
  // The path is hasura/migrations/init.sql
  const initSqlPath = path.join(__dirname, '../../hasura/migrations/init.sql');
  const sql = fs.readFileSync(initSqlPath, 'utf8');

  console.log('Running SQL initialization on PostgreSQL...');
  await query(sql);
  console.log('SQL migration completed!');
}

export async function seedData() {
  console.log('Seeding demo data...');

  // 1. Clean existing data in order
  await query('TRUNCATE audit_logs, watched_events, workflow_notifications, workflow_outputs, step_runs, workflow_runs, workflow_triggers, workflow_steps, workflows, org_members, organizations, users CASCADE');

  // 2. Insert Users
  const userAOwner = (await query(
    "INSERT INTO users (email, password, name) VALUES ('orga-owner@example.com', 'password', 'Org A Owner') RETURNING id"
  ))[0].id;
  const userAEditor = (await query(
    "INSERT INTO users (email, password, name) VALUES ('orga-editor@example.com', 'password', 'Org A Editor') RETURNING id"
  ))[0].id;
  const userAViewer = (await query(
    "INSERT INTO users (email, password, name) VALUES ('orga-viewer@example.com', 'password', 'Org A Viewer') RETURNING id"
  ))[0].id;

  const userBOwner = (await query(
    "INSERT INTO users (email, password, name) VALUES ('orgb-owner@example.com', 'password', 'Org B Owner') RETURNING id"
  ))[0].id;
  const userBEditor = (await query(
    "INSERT INTO users (email, password, name) VALUES ('orgb-editor@example.com', 'password', 'Org B Editor') RETURNING id"
  ))[0].id;
  const userBViewer = (await query(
    "INSERT INTO users (email, password, name) VALUES ('orgb-viewer@example.com', 'password', 'Org B Viewer') RETURNING id"
  ))[0].id;

  console.log('Seeded users.');

  // 3. Insert Organizations
  const orgA = (await query(
    "INSERT INTO organizations (name, quota_allowed, quota_used) VALUES ('Organization A', 100, 0) RETURNING id"
  ))[0].id;
  const orgB = (await query(
    "INSERT INTO organizations (name, quota_allowed, quota_used) VALUES ('Organization B', 100, 0) RETURNING id"
  ))[0].id;

  console.log('Seeded organizations.');

  // 4. Insert Org Memberships
  await query("INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'owner')", [orgA, userAOwner]);
  await query("INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'editor')", [orgA, userAEditor]);
  await query("INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'viewer')", [orgA, userAViewer]);

  await query("INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'owner')", [orgB, userBOwner]);
  await query("INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'editor')", [orgB, userBEditor]);
  await query("INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'viewer')", [orgB, userBViewer]);

  console.log('Seeded memberships.');

  // 5. Seed Workflow for Org A
  const workflowA = (await query(
    `INSERT INTO workflows (org_id, name, description, created_by)
     VALUES ($1, 'AI Customer Analyzer', 'Analyzes customer feedback priority, fetches extra info, branches dynamically, and alert stakeholders.', $2)
     RETURNING id`,
    [orgA, userAOwner]
  ))[0].id;

  console.log(`Seeded workflow [AI Customer Analyzer]: ${workflowA}`);

  // 6. Seed Workflow Steps
  // Step 1: LLM Call
  const s1 = (await query(
    `INSERT INTO workflow_steps (workflow_id, name, step_type, step_order, config)
     VALUES ($1, 'Analyze Sentiment', 'llm_call', 1, $2)
     RETURNING id`,
    [workflowA, JSON.stringify({
      prompt: "Classify the priority of this customer request as HIGH or LOW. Request: {{input.feedback}}",
      temperature: 0.2
    })]
  ))[0].id;

  // Step 2: HTTP Request
  const s2 = (await query(
    `INSERT INTO workflow_steps (workflow_id, name, step_type, step_order, config)
     VALUES ($1, 'Fetch Extra Customer Data', 'http_request', 2, $2)
     RETURNING id`,
    [workflowA, JSON.stringify({
      method: 'GET',
      url: 'https://jsonplaceholder.typicode.com/users/1',
      headers: { 'Accept': 'application/json' }
    })]
  ))[0].id;

  // Step 3: Conditional Branch
  const s3 = (await query(
    `INSERT INTO workflow_steps (workflow_id, name, step_type, step_order, config)
     VALUES ($1, 'Check High Priority', 'conditional_branch', 3, $2)
     RETURNING id`,
    [workflowA, JSON.stringify({
      condition: {
        path: 'Analyze Sentiment.output.classification',
        operator: 'equals',
        value: 'HIGH'
      },
      if_true: 'continue',
      if_false: 'skip_next'
    })]
  ))[0].id;

  // Step 4: Approval Gate
  const s4 = (await query(
    `INSERT INTO workflow_steps (workflow_id, name, step_type, step_order, config)
     VALUES ($1, 'Approve High Priority Action', 'approval_gate', 4, $2)
     RETURNING id`,
    [workflowA, JSON.stringify({
      required_role: 'editor'
    })]
  ))[0].id;

  // Step 5: Notify
  const s5 = (await query(
    `INSERT INTO workflow_steps (workflow_id, name, step_type, step_order, config)
     VALUES ($1, 'Send High Priority Alert', 'notify', 5, $2)
     RETURNING id`,
    [workflowA, JSON.stringify({
      message: 'High priority issue detected! Sentiment: {{Analyze Sentiment.output.response}}. Customer: {{Fetch Extra Customer Data.output.body.name}} ({{Fetch Extra Customer Data.output.body.email}})'
    })]
  ))[0].id;

  console.log('Seeded steps.');

  // 7. Seed Workflow Triggers
  // Manual Trigger
  await query(
    `INSERT INTO workflow_triggers (workflow_id, trigger_type, config, enabled)
     VALUES ($1, 'manual', '{}', true)`,
    [workflowA]
  );

  // Webhook Trigger
  await query(
    `INSERT INTO workflow_triggers (workflow_id, trigger_type, config, enabled)
     VALUES ($1, 'webhook', $2, true)`,
    [workflowA, JSON.stringify({ secret: 'my-secret-key' })]
  );

  // Database Event Trigger
  await query(
    `INSERT INTO workflow_triggers (workflow_id, trigger_type, config, enabled)
     VALUES ($1, 'database_event', $2, true)`,
    [workflowA, JSON.stringify({ event_name: 'customer_analyzer_event' })]
  );

  // Scheduled Trigger
  await query(
    `INSERT INTO workflow_triggers (workflow_id, trigger_type, config, enabled)
     VALUES ($1, 'scheduled', $2, true)`,
    [workflowA, JSON.stringify({ cron: '0 0 * * *' })]
  );

  console.log('Seeded triggers.');

  // 8. Seed Workflow for Org B (to test cross-org isolation)
  const workflowB = (await query(
    `INSERT INTO workflows (org_id, name, description, created_by)
     VALUES ($1, 'Org B Secrets', 'Private workflow of Org B.', $2)
     RETURNING id`,
    [orgB, userBOwner]
  ))[0].id;

  await query(
    `INSERT INTO workflow_steps (workflow_id, name, step_type, step_order, config)
     VALUES ($1, 'Org B Step 1', 'llm_call', 1, $2)`,
    [workflowB, JSON.stringify({ prompt: 'Private prompt B' })]
  );

  console.log('Seeded Org B private workflow.');
  console.log('Demo database seeding successful!');
}

async function main() {
  try {
    await runSQLMigration();
    await seedData();
    // Connect to Hasura and setup metadata
    await setupHasura();
    console.log('Database and Hasura setup complete!');
    process.exit(0);
  } catch (e) {
    console.error('Setup/Seed script failed:', e);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
