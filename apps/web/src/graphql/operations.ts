import { gql } from '@apollo/client';

// ----------------------------------------------------
// QUERIES
// ----------------------------------------------------

export const GET_ORGANIZATION_WORKFLOWS = gql`
  query getOrganizationWorkflows($orgId: uuid!) {
    workflows(where: { org_id: { _eq: $orgId } }, order_by: { created_at: desc }) {
      id
      name
      description
      created_at
      steps(order_by: { step_order: asc }) {
        id
        name
        step_type
        step_order
        config
      }
      triggers {
        id
        trigger_type
        config
        enabled
      }
      runs(order_by: { created_at: desc }, limit: 1) {
        id
        status
        created_at
        error
      }
    }
  }
`;

export const GET_WORKFLOW_DETAIL = gql`
  query getWorkflowDetail($id: uuid!) {
    workflows_by_pk(id: $id) {
      id
      name
      description
      org_id
      created_at
      steps(order_by: { step_order: asc }) {
        id
        name
        step_type
        step_order
        config
      }
      triggers {
        id
        trigger_type
        config
        enabled
      }
      runs(order_by: { created_at: desc }) {
        id
        status
        trigger_type
        created_at
        completed_at
        error
      }
    }
  }
`;

export const GET_ORG_USAGE = gql`
  query getOrgUsage($orgId: uuid!) {
    org_usage_current_month(where: { organization_id: { _eq: $orgId } }) {
      organization_id
      quota_allowed
      quota_used
      remaining_quota
      usage_percentage
    }
  }
`;

export const GET_ORG_MEMBERS = gql`
  query getOrgMembers($orgId: uuid!) {
    org_members(where: { org_id: { _eq: $orgId } }, order_by: { created_at: asc }) {
      id
      role
      user_id
      user {
        id
        email
        name
      }
    }
  }
`;

// ----------------------------------------------------
// MUTATIONS
// ----------------------------------------------------

export const CREATE_WORKFLOW = gql`
  mutation createWorkflow($name: String!, $description: String, $orgId: uuid!, $createdBy: uuid!) {
    insert_workflows_one(object: { name: $name, description: $description, org_id: $orgId, created_by: $createdBy }) {
      id
      name
      description
      org_id
    }
  }
`;

export const UPDATE_WORKFLOW = gql`
  mutation updateWorkflow($id: uuid!, $name: String!, $description: String) {
    update_workflows_by_pk(pk_columns: { id: $id }, _set: { name: $name, description: $description, updated_at: "now()" }) {
      id
      name
    }
  }
`;

export const DELETE_WORKFLOW = gql`
  mutation deleteWorkflow($id: uuid!) {
    delete_workflows_by_pk(id: $id) {
      id
    }
  }
`;

export const REPLACE_WORKFLOW_STEPS = gql`
  mutation replaceWorkflowSteps($workflowId: uuid!, $steps: [workflow_steps_insert_input!]!) {
    delete_workflow_steps(where: { workflow_id: { _eq: $workflowId } }) {
      affected_rows
    }
    insert_workflow_steps(objects: $steps) {
      affected_rows
    }
  }
`;

export const REPLACE_WORKFLOW_TRIGGERS = gql`
  mutation replaceWorkflowTriggers($workflowId: uuid!, $triggers: [workflow_triggers_insert_input!]!) {
    delete_workflow_triggers(where: { workflow_id: { _eq: $workflowId } }) {
      affected_rows
    }
    insert_workflow_triggers(objects: $triggers) {
      affected_rows
    }
  }
`;

// Actions
export const TRIGGER_WORKFLOW_RUN = gql`
  mutation triggerWorkflowRun($workflowId: uuid!, $input: json!) {
    triggerWorkflowRun(input: { workflow_id: $workflowId, input: $input }) {
      run_id
      status
      message
    }
  }
`;

export const APPROVE_STEP = gql`
  mutation approveStep($stepRunId: uuid!) {
    approveStep(step_run_id: $stepRunId) {
      success
      message
    }
  }
`;

// ----------------------------------------------------
// SUBSCRIPTIONS
// ----------------------------------------------------

export const SUBSCRIBE_TO_STEP_RUNS = gql`
  subscription subscribeToStepRuns($runId: uuid!) {
    step_runs(where: { workflow_run_id: { _eq: $runId } }, order_by: { step_order: asc }) {
      id
      step_order
      status
      input
      output
      error
      attempt_count
      approved_by
      approved_at
      started_at
      completed_at
      workflow_step {
        name
        step_type
        config
      }
    }
  }
`;

export const SUBSCRIBE_TO_WORKFLOW_RUN = gql`
  subscription subscribeToWorkflowRun($runId: uuid!) {
    workflow_runs_by_pk(id: $runId) {
      id
      status
      output
      error
      started_at
      completed_at
    }
  }
`;
