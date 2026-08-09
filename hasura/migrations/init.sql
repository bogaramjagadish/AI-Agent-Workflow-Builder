-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Table: users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    name TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Table: organizations
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    quota_allowed INTEGER NOT NULL DEFAULT 100,
    quota_used INTEGER NOT NULL DEFAULT 0,
    quota_period_start TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Table: org_members
CREATE TABLE IF NOT EXISTS org_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    created_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT unique_org_user UNIQUE (org_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_org ON org_members(org_id);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON org_members(user_id);

-- Table: workflows
CREATE TABLE IF NOT EXISTS workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workflows_org ON workflows(org_id);

-- Table: workflow_steps
CREATE TABLE IF NOT EXISTS workflow_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    step_type TEXT NOT NULL CHECK (
        step_type IN (
            'llm_call',
            'http_request',
            'db_write',
            'notify',
            'conditional_branch',
            'approval_gate'
        )
    ),
    step_order INTEGER NOT NULL,
    config JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT unique_workflow_step_order UNIQUE (workflow_id, step_order)
);

CREATE INDEX IF NOT EXISTS idx_workflow_steps_workflow ON workflow_steps(workflow_id);

-- Table: workflow_triggers
CREATE TABLE IF NOT EXISTS workflow_triggers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    trigger_type TEXT NOT NULL CHECK (
        trigger_type IN (
            'manual',
            'webhook',
            'scheduled',
            'database_event'
        )
    ),
    config JSONB NOT NULL DEFAULT '{}',
    enabled BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workflow_triggers_workflow ON workflow_triggers(workflow_id);

-- Table: workflow_runs
CREATE TABLE IF NOT EXISTS workflow_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    trigger_type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (
        status IN (
            'pending',
            'running',
            'paused',
            'completed',
            'failed',
            'cancelled'
        )
    ),
    input JSONB NOT NULL DEFAULT '{}',
    output JSONB DEFAULT NULL,
    error TEXT DEFAULT NULL,
    started_at TIMESTAMPTZ DEFAULT NULL,
    completed_at TIMESTAMPTZ DEFAULT NULL,
    created_by UUID DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow ON workflow_runs(workflow_id);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_org ON workflow_runs(org_id);

-- Table: step_runs
CREATE TABLE IF NOT EXISTS step_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
    workflow_step_id UUID NOT NULL REFERENCES workflow_steps(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (
        status IN (
            'pending',
            'running',
            'paused',
            'completed',
            'failed',
            'skipped'
        )
    ),
    input JSONB NOT NULL DEFAULT '{}',
    output JSONB DEFAULT NULL,
    error TEXT DEFAULT NULL,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    approved_by UUID DEFAULT NULL,
    approved_at TIMESTAMPTZ DEFAULT NULL,
    started_at TIMESTAMPTZ DEFAULT NULL,
    completed_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_step_runs_run ON step_runs(workflow_run_id);
CREATE INDEX IF NOT EXISTS idx_step_runs_step ON step_runs(workflow_step_id);

-- Table: workflow_outputs (safe db_write target)
CREATE TABLE IF NOT EXISTS workflow_outputs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
    workflow_step_id UUID NOT NULL REFERENCES workflow_steps(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workflow_outputs_run ON workflow_outputs(workflow_run_id);

-- Table: workflow_notifications (safe notify logs/triggers)
CREATE TABLE IF NOT EXISTS workflow_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
    workflow_step_id UUID NOT NULL REFERENCES workflow_steps(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    slack_url TEXT DEFAULT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    error TEXT DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workflow_notifications_run ON workflow_notifications(workflow_run_id);

-- Table: watched_events (database event triggers)
CREATE TABLE IF NOT EXISTS watched_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    event_name TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_watched_events_org ON watched_events(org_id);

-- Table: audit_logs (audit trial for actions)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id UUID NOT NULL,
    details JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON audit_logs(org_id);

-- View: org_usage_current_month
CREATE OR REPLACE VIEW org_usage_current_month AS
SELECT
    id AS organization_id,
    quota_allowed,
    quota_used,
    GREATEST(0, quota_allowed - quota_used) AS remaining_quota,
    CASE 
        WHEN quota_allowed = 0 THEN 0 
        ELSE ROUND((quota_used::numeric / quota_allowed::numeric) * 100, 2) 
    END AS usage_percentage
FROM organizations;

-- ----------------------------------------------------
-- LAYER 2 SECURITY: STEP LEVEL & TRIGGER LEVEL ROLE RESTRICTIONS
-- ----------------------------------------------------

CREATE OR REPLACE FUNCTION check_step_permissions()
RETURNS TRIGGER AS $$
DECLARE
    session_role TEXT;
    session_vars TEXT;
BEGIN
    session_vars := current_setting('hasura.session_variables', true);
    IF session_vars IS NOT NULL AND session_vars <> '' THEN
        session_role := (session_vars::jsonb) ->> 'x-hasura-role';
        
        -- Enforce step-type restrictions: db_write and notify restricted to owner
        IF NEW.step_type IN ('db_write', 'notify') AND (session_role IS NULL OR session_role <> 'owner') THEN
            RAISE EXCEPTION 'Forbidden: Only owners are permitted to configure db_write or notify steps. Caller role is %', COALESCE(session_role, 'anonymous');
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_step_permissions ON workflow_steps;
CREATE TRIGGER trg_check_step_permissions
BEFORE INSERT OR UPDATE ON workflow_steps
FOR EACH ROW EXECUTE FUNCTION check_step_permissions();

CREATE OR REPLACE FUNCTION check_trigger_permissions()
RETURNS TRIGGER AS $$
DECLARE
    session_role TEXT;
    session_vars TEXT;
BEGIN
    session_vars := current_setting('hasura.session_variables', true);
    IF session_vars IS NOT NULL AND session_vars <> '' THEN
        session_role := (session_vars::jsonb) ->> 'x-hasura-role';
        
        -- Enforce trigger-type restrictions: webhook restricted to owner
        IF NEW.trigger_type = 'webhook' AND (session_role IS NULL OR session_role <> 'owner') THEN
            RAISE EXCEPTION 'Forbidden: Only owners are permitted to configure webhook triggers. Caller role is %', COALESCE(session_role, 'anonymous');
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_trigger_permissions ON workflow_triggers;
CREATE TRIGGER trg_check_trigger_permissions
BEFORE INSERT OR UPDATE ON workflow_triggers
FOR EACH ROW EXECUTE FUNCTION check_trigger_permissions();

