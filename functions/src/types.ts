export type Role = 'owner' | 'editor' | 'viewer';

export interface UserContext {
  userId: string;
  role: Role;
  orgId: string;
}

export type StepType = 
  | 'llm_call'
  | 'http_request'
  | 'db_write'
  | 'notify'
  | 'conditional_branch'
  | 'approval_gate';

export type TriggerType = 
  | 'manual'
  | 'webhook'
  | 'scheduled'
  | 'database_event';

export type RunStatus = 
  | 'pending'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type StepStatus = 
  | 'pending'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'skipped';

export interface WorkflowStep {
  id: string;
  workflow_id: string;
  name: string;
  step_type: StepType;
  step_order: number;
  config: any;
}

export interface WorkflowTrigger {
  id: string;
  workflow_id: string;
  trigger_type: TriggerType;
  config: any;
  enabled: boolean;
}

export interface WorkflowRun {
  id: string;
  workflow_id: string;
  org_id: string;
  trigger_type: TriggerType;
  status: RunStatus;
  input: any;
  output: any;
  error?: string;
  started_at?: Date;
  completed_at?: Date;
  created_by?: string;
  created_at: Date;
}

export interface StepRun {
  id: string;
  workflow_run_id: string;
  workflow_step_id: string;
  step_order: number;
  status: StepStatus;
  input: any;
  output: any;
  error?: string;
  attempt_count: number;
  approved_by?: string;
  approved_at?: Date;
  started_at?: Date;
  completed_at?: Date;
}
