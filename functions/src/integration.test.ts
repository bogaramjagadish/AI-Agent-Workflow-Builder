import * as dotenv from 'dotenv';

dotenv.config();

const HASURA_URL = process.env.HASURA_URL || 'http://localhost:8080';
const BACKEND_URL = 'http://localhost:4000';

async function graphqlRequest(token: string | null, query: string, variables: any = {}): Promise<any> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${HASURA_URL}/v1/graphql`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  });

  const data = await res.json() as any;
  return data;
}

async function loginUser(email: string) {
  const res = await fetch(`${BACKEND_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password' }),
  });
  if (!res.ok) {
    throw new Error(`Login failed for ${email}`);
  }
  const data = await res.json() as any;
  return data.session.accessToken;
}

// Artificial delay helper
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function runTests() {
  console.log('=== STARTING AUTOMATED SECURITY & PERMISSION TESTS ===');

  try {
    // 1. Obtain tokens for different users
    console.log('Logging in demo users...');
    const tokenAOwner = await loginUser('orga-owner@example.com');
    const tokenAEditor = await loginUser('orga-editor@example.com');
    const tokenAViewer = await loginUser('orga-viewer@example.com');
    const tokenBOwner = await loginUser('orgb-owner@example.com');

    // 2. Fetch seeded Workflows of Org A
    console.log('\nTesting Workflows Query scoping (Layer 1 Isolation)...');
    const getWorkflowsQuery = `
      query {
        workflows {
          id
          name
          org_id
        }
      }
    `;

    const resA = await graphqlRequest(tokenAOwner, getWorkflowsQuery);
    const workflowsA = resA.data?.workflows || [];
    console.log(`Org A Owner queries workflows. Found: ${workflowsA.length} workflows`);
    
    // Ensure all workflows found belong to Org A
    const orgAId = workflowsA[0]?.org_id;
    console.log(`Seeded Org A ID: ${orgAId}`);

    const resB = await graphqlRequest(tokenBOwner, getWorkflowsQuery);
    const workflowsB = resB.data?.workflows || [];
    console.log(`Org B Owner queries workflows. Found: ${workflowsB.length} workflows`);
    const orgBId = workflowsB[0]?.org_id;
    console.log(`Seeded Org B ID: ${orgBId}`);

    // Verify cross-org isolation: Org B user cannot see Org A workflows in list
    const hasCrossOrgWorkflow = workflowsB.some((w: any) => w.org_id === orgAId);
    if (hasCrossOrgWorkflow) {
      throw new Error('TEST FAILED: Org B user saw Org A workflows in listing!');
    }
    console.log('✅ PASS: Workflows query correctly scoped to user organization');

    // 3. Guessing UUID (Direct UUID Query)
    console.log('\nTesting direct UUID guessing (Layer 1 Isolation)...');
    const orgAWorkflowId = workflowsA.find((w: any) => w.name === 'AI Customer Analyzer')?.id;
    if (!orgAWorkflowId) {
      throw new Error('TEST FAILED: Seeded workflow A not found!');
    }

    const getWorkflowByIdQuery = `
      query GetWf($id: uuid!) {
        workflows_by_pk(id: $id) {
          id
          name
        }
      }
    `;

    const resGuess = await graphqlRequest(tokenBOwner, getWorkflowByIdQuery, { id: orgAWorkflowId });
    if (resGuess.data?.workflows_by_pk !== null && resGuess.data?.workflows_by_pk !== undefined) {
      throw new Error('TEST FAILED: Org B user bypassed security and read Org A workflow via direct ID querying!');
    }
    console.log('✅ PASS: Direct ID query correctly blocked for cross-tenant access');

    // 4. Role Permissions: Viewer cannot trigger workflows
    console.log('\nTesting Viewer role constraints...');
    const triggerMutation = `
      mutation Trigger($workflowId: uuid!, $input: json!) {
        triggerWorkflowRun(input: { workflow_id: $workflowId, input: $input }) {
          run_id
          status
        }
      }
    `;

    const triggerInput = { feedback: 'URGENT database issues, need help' };
    const resViewerTrigger = await graphqlRequest(tokenAViewer, triggerMutation, {
      workflowId: orgAWorkflowId,
      input: triggerInput,
    });

    if (!resViewerTrigger.errors) {
      throw new Error('TEST FAILED: Viewer user successfully triggered a workflow run!');
    }
    console.log('✅ PASS: Viewer role successfully blocked from triggering runs');

    // 5. Cross-Org Trigger Check: Org B user tries to trigger Org A workflow
    console.log('\nTesting cross-org triggering prevention...');
    const resCrossTrigger = await graphqlRequest(tokenBOwner, triggerMutation, {
      workflowId: orgAWorkflowId,
      input: triggerInput,
    });

    if (!resCrossTrigger.errors) {
      throw new Error('TEST FAILED: Org B user triggered Org A workflow run!');
    }
    console.log('✅ PASS: Cross-tenant workflow execution trigger blocked');

    // 6. Workflow execution, approval pause, and resume
    console.log('\nTesting execution engine and approval gate logic...');
    // Trigger run as Org A Owner
    const triggerRes = await graphqlRequest(tokenAOwner, triggerMutation, {
      workflowId: orgAWorkflowId,
      input: triggerInput,
    });

    if (triggerRes.errors) {
      throw new Error(`TEST FAILED: Owner failed to trigger workflow: ${JSON.stringify(triggerRes.errors)}`);
    }

    const runId = triggerRes.data.triggerWorkflowRun.run_id;
    console.log(`Workflow triggered. Run ID: ${runId}`);

    // Wait for the engine to execute the steps and pause at approval gate
    console.log('Waiting for engine to reach the approval gate...');
    await sleep(2500);

    // Fetch step runs for this run
    const getStepRunsQuery = `
      query GetSteps($runId: uuid!) {
        step_runs(where: { workflow_run_id: { _eq: $runId } }, order_by: { step_order: asc }) {
          id
          status
          step_order
          workflow_step {
            step_type
            name
          }
        }
      }
    `;

    const stepRunsRes = await graphqlRequest(tokenAOwner, getStepRunsQuery, { runId });
    const stepRuns = stepRunsRes.data?.step_runs || [];
    
    const llmStep = stepRuns.find((sr: any) => sr.workflow_step.step_type === 'llm_call');
    const condStep = stepRuns.find((sr: any) => sr.workflow_step.step_type === 'conditional_branch');
    const approvalStep = stepRuns.find((sr: any) => sr.workflow_step.step_type === 'approval_gate');
    
    console.log(`Step 1 (LLM Call) Status: ${llmStep?.status}`);
    console.log(`Step 3 (Condition Branch) Status: ${condStep?.status}`);
    console.log(`Step 4 (Approval Gate) Status: ${approvalStep?.status}`);

    if (approvalStep?.status !== 'paused') {
      throw new Error(`TEST FAILED: Workflow execution did not pause at approval gate! Status: ${approvalStep?.status}`);
    }
    console.log('✅ PASS: Execution engine paused correctly at approval gate');

    // 7. Cross-Org Approval: Org B tries to approve Org A's paused step run
    console.log('\nTesting cross-org approval gate security...');
    const approveMutation = `
      mutation Approve($stepRunId: uuid!) {
        approveStep(step_run_id: $stepRunId) {
          success
          message
        }
      }
    `;

    const crossApproveRes = await graphqlRequest(tokenBOwner, approveMutation, {
      stepRunId: approvalStep.id,
    });

    if (!crossApproveRes.errors) {
      throw new Error('TEST FAILED: Org B user approved Org A paused step run!');
    }
    console.log('✅ PASS: Cross-tenant approval request blocked');

    // 8. Editor Approval: Org A Editor approves the step run
    console.log('\nTesting authorized Editor approval resume...');
    const editorApproveRes = await graphqlRequest(tokenAEditor, approveMutation, {
      stepRunId: approvalStep.id,
    });

    if (editorApproveRes.errors || !editorApproveRes.data?.approveStep?.success) {
      throw new Error(`TEST FAILED: Org A Editor failed to approve the step run: ${JSON.stringify(editorApproveRes.errors)}`);
    }
    console.log('✅ PASS: Authorized Editor approved the gate and resumed execution');

    // Wait for the workflow to complete remaining steps
    console.log('Waiting for engine to finish remaining steps...');
    await sleep(2500);

    // Verify workflow run status is now completed
    const getWorkflowRunQuery = `
      query GetRun($runId: uuid!) {
        workflow_runs_by_pk(id: $runId) {
          status
          error
        }
      }
    `;
    const runStatusRes = await graphqlRequest(tokenAOwner, getWorkflowRunQuery, { runId });
    const finalStatus = runStatusRes.data?.workflow_runs_by_pk?.status;
    console.log(`Workflow run final status: ${finalStatus}`);
    if (finalStatus !== 'completed') {
      throw new Error(`TEST FAILED: Workflow did not complete successfully after approval! Status: ${finalStatus}, Error: ${runStatusRes.data?.workflow_runs_by_pk?.error}`);
    }
    console.log('✅ PASS: Workflow resumed and completed execution successfully');

    console.log('\n=== ALL SECURITY & PERMISSION INTEGRATION TESTS PASSED SUCCESSFULLY! ===');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ INTEGRATION TESTS FAILED:', err);
    process.exit(1);
  }
}

runTests();
