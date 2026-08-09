# System Architecture & Technical Specifications

This document outlines the detailed system architecture, database schema, security parameters, and engine execution flows for the AI Agent Workflow Builder.

---

## 1. System Components & Data Flow

```mermaid
graph TD
    Client[Next.js Client v16] <-->|GraphQL Queries / Subs| Hasura[Hasura GraphQL Engine]
    Hasura <-->|Reads/Writes| Postgres[(PostgreSQL v15)]
    Hasura --->|Custom Actions / Event Triggers| Express[Express Backend API]
    Express <-->|Execution & DB Writes| Postgres
```

- **GraphQL Layer (Hasura)**: Acts as the primary data gateway. Exposes tables, custom views, custom actions, and live subscriptions directly to the frontend client. Enforces Row-Level Security based on JWT claims.
- **Backend API & Engine (Express)**: Manages authentication, switch org claims, quota validations, and the workflow execution loop. Handles external webhooks, DB event callbacks, and approval gate resumes.
- **Database (PostgreSQL)**: Serves as the single source of truth, executing atomic query transactions, index checks, and trigger-level role security validations.

---

## 2. Database Schema (ERD Representation)

The PostgreSQL schema is structured as follows:

```mermaid
erDiagram
    organizations ||--o{ org_members : contains
    organizations ||--o{ workflows : owns
    users ||--o{ org_members : member_of
    workflows ||--o{ workflow_steps : contains
    workflows ||--o{ workflow_triggers : contains
    workflows ||--o{ workflow_runs : runs
    workflow_runs ||--o{ step_runs : records
    workflow_runs ||--o{ workflow_outputs : contains
    workflow_runs ||--o{ workflow_notifications : triggers
```

### Table Definitions
- **`organizations`**: Stores tenant identity, billing states, and quota parameters (`quota_allowed`, `quota_used`).
- **`org_members`**: Bridges `users` and `organizations` mapping roles (`owner`, `editor`, `viewer`).
- **`workflows`**: Workflow definitions, owned by a specific organization.
- **`workflow_steps`**: Configures individual actions (`llm_call`, `http_request`, `approval_gate`, `notify`, `db_write`). Holds JSON configuration payloads.
- **`workflow_triggers`**: Event-based trigger triggers (e.g. `webhook` or `db_event`).
- **`workflow_runs`**: Records historical executions of a workflow, overall run status (`pending`, `running`, `paused`, `completed`, `failed`), and error stack traces.
- **`step_runs`**: Records status, inputs, outputs, errors, and attempt counters for each step in a workflow run.
- **`workflow_outputs`**: Safe target where `db_write` steps store analytical records.
- **`workflow_notifications`**: Stores generated messages from workflow notify steps.
- **`watched_events`**: Stores incoming payloads received via database event triggers.

---

## 3. Dual-Layer Security Model

### Layer 1: Row-Level Security (Hasura Permissions)
Tenant isolation is enforced natively at the Hasura GraphQL Engine layer. Every role (`owner`, `editor`, `viewer`) is restricted using session claims:
- **`x-hasura-org-id`**: Ensures a user can only select, insert, or update rows that match their active organization.
- **`x-hasura-user-id`**: Validates membership permissions for sensitive actions (e.g. invite rules).

Example filter configuration for `workflows` select permission:
```json
{
  "org_id": {
    "_eq": "X-Hasura-Org-Id"
  }
}
```

### Layer 2: Role-Based Step & Trigger Restriction (Postgres Triggers)
To protect structural and external integrations, we implement database-level security triggers. When a user attempts to insert or update `workflow_steps` or `workflow_triggers`, the trigger intercepts the query, parses Hasura's session claims, and rejects non-owner configuration changes:
- **`db_write` and `notify` steps**: Restricted to `owner` roles.
- **`webhook` triggers**: Restricted to `owner` roles.

```sql
CREATE OR REPLACE FUNCTION check_step_permissions()
RETURNS TRIGGER AS $$
DECLARE
    session_role TEXT;
    session_vars TEXT;
BEGIN
    session_vars := current_setting('hasura.session_variables', true);
    IF session_vars IS NOT NULL AND session_vars <> '' THEN
        session_role := (session_vars::jsonb) ->> 'x-hasura-role';
        IF NEW.step_type IN ('db_write', 'notify') AND (session_role IS NULL OR session_role <> 'owner') THEN
            RAISE EXCEPTION 'Forbidden: Only owners are permitted to configure db_write or notify steps.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

---

## 4. Workflow Execution & Engine Lifecycle

### Execution Loop Details
1. **Triggering**: A run is registered via the custom Hasura action `triggerWorkflowRun` or an external webhook/database trigger.
2. **Quota Check**: An atomic transaction checks if the organization has remaining quota. If `quota_used < quota_allowed`, it increments the counter and permits execution. If not, it fails immediately.
3. **Step Iteration**: The engine processes steps sequentially based on `step_order`.
4. **Variable Interpolation**: Before executing a node, the engine dynamically resolves template variables (e.g. `{{Analyze Sentiment.output.classification}}`) by retrieving historical values from the current run's `stepOutputs` cache.
5. **Node Evaluation**:
   - **`llm_call`**: Calls the Gemini API (or falls back to a deterministic stub).
   - **`http_request`**: Performs an HTTP call with an exponential backoff retry configuration.
   - **`conditional_branch`**: Resolves custom conditions (e.g. checking output values). If conditions fail, it sets downstream dependent branches to `skipped`.
   - **`approval_gate`**: Stops the execution, updates the run state to `paused`, and halts database updates.
6. **Resuming**: When an authorized user calls `approveStep` Action, the backend transitions the step run to `completed` and reactivates the execution engine starting at the next sequential step.
