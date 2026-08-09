import { query, transaction } from './db';
import { WorkflowStep, RunStatus, StepStatus } from './types';
import * as dotenv from 'dotenv';

dotenv.config();

// Helper to resolve nested object path
function getValueByPath(obj: any, path: string): any {
  if (!path) return undefined;
  const parts = path.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

// Simple template replacing for {{variable}}
export function replaceTemplateVariables(
  template: any,
  runInput: any,
  stepOutputs: Record<string, any>,
  lastOutput: any
): any {
  if (typeof template === 'string') {
    return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (match, path) => {
      const trimmedPath = path.trim();
      if (trimmedPath.startsWith('input.')) {
        const val = getValueByPath(runInput, trimmedPath.substring(6));
        return val !== undefined ? (typeof val === 'object' ? JSON.stringify(val) : String(val)) : '';
      }
      if (trimmedPath.startsWith('previous.output')) {
        const val = getValueByPath(lastOutput, trimmedPath.substring(15));
        return val !== undefined ? (typeof val === 'object' ? JSON.stringify(val) : String(val)) : '';
      }
      if (trimmedPath.startsWith('previous_step.output')) {
        const val = getValueByPath(lastOutput, trimmedPath.substring(20));
        return val !== undefined ? (typeof val === 'object' ? JSON.stringify(val) : String(val)) : '';
      }
      // Or search by step name, e.g. {{Step Name.output}}
      const val = getValueByPath(stepOutputs, trimmedPath);
      return val !== undefined ? (typeof val === 'object' ? JSON.stringify(val) : String(val)) : match;
    });
  } else if (Array.isArray(template)) {
    return template.map(item => replaceTemplateVariables(item, runInput, stepOutputs, lastOutput));
  } else if (typeof template === 'object' && template !== null) {
    const resolved: any = {};
    for (const key of Object.keys(template)) {
      resolved[key] = replaceTemplateVariables(template[key], runInput, stepOutputs, lastOutput);
    }
    return resolved;
  }
  return template;
}

// Artificial delay helper
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Execute a single step
async function executeStep(
  step: WorkflowStep,
  resolvedConfig: any,
  runId: string,
  lastOutput: any,
  stepOutputs: Record<string, any>
): Promise<any> {
  console.log(`Executing step [${step.name}] of type [${step.step_type}]`);

  switch (step.step_type) {
    case 'llm_call': {
      const prompt = resolvedConfig.prompt || '';
      const temperature = resolvedConfig.temperature ?? 0.7;

      const isStub = process.env.LLM_STUB === 'true' || !process.env.LLM_API_KEY;
      if (isStub) {
        await delay(500); // Artificial delay
        // Deterministic stub classification response
        const p = prompt.toLowerCase();
        let classification = 'LOW';
        if (p.includes('urgent') || p.includes('high') || p.includes('complain') || p.includes('refund')) {
          classification = 'HIGH';
        }
        return {
          response: `STUB LLM RESPONSE: Analyzed prompt. Classification determined: ${classification}. Prompt length: ${prompt.length}`,
          classification,
          temperature,
          stub: true
        };
      } else {
        const apiKey = process.env.LLM_API_KEY!;
        const model = process.env.LLM_MODEL || 'gemini-2.5-flash';
        
        // Simple fetch request to Gemini API
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s timeout

        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature }
            }),
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          if (!res.ok) {
            const errText = await res.text();
            throw new Error(`LLM API returned status ${res.status}: ${errText}`);
          }

          const data = await res.json();
          const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          
          return {
            response: textResponse,
            model,
            raw: data
          };
        } catch (error: any) {
          clearTimeout(timeoutId);
          throw new Error(`LLM Call failed: ${error.message}`);
        }
      }
    }

    case 'http_request': {
      const url = resolvedConfig.url;
      const method = (resolvedConfig.method || 'GET').toUpperCase();
      const headers = resolvedConfig.headers || {};
      const body = resolvedConfig.body;
      const timeout = resolvedConfig.timeout || 10000; // default 10s

      if (!url) throw new Error('HTTP Step Configuration missing URL');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeout);

      try {
        const fetchOptions: RequestInit = {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...headers
          },
          signal: controller.signal
        };

        if (body && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
          fetchOptions.body = typeof body === 'object' ? JSON.stringify(body) : body;
        }

        const res = await fetch(url, fetchOptions);
        clearTimeout(timeoutId);

        let responseBody: any;
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          responseBody = await res.json();
        } else {
          responseBody = await res.text();
        }

        const headersObj: Record<string, string> = {};
        res.headers.forEach((value, key) => {
          headersObj[key] = value;
        });

        if (!res.ok) {
          throw new Error(`HTTP Request failed with status ${res.status}: ${typeof responseBody === 'object' ? JSON.stringify(responseBody) : responseBody}`);
        }

        return {
          status: res.status,
          body: responseBody,
          headers: headersObj
        };
      } catch (error: any) {
        clearTimeout(timeoutId);
        throw error;
      }
    }

    case 'db_write': {
      const key = resolvedConfig.key;
      const value = resolvedConfig.value_from;
      if (!key) throw new Error('DB Write Step configuration missing target key');

      // Write target value into the database
      const rows = await query(
        `INSERT INTO workflow_outputs (workflow_run_id, workflow_step_id, key, value)
         VALUES ($1, $2, $3, $4)
         RETURNING id, key, value, created_at`,
        [runId, step.id, key, JSON.stringify(value !== undefined ? value : lastOutput)]
      );

      return {
        message: 'Database write completed successfully',
        output_id: rows[0].id,
        key: rows[0].key,
        value: rows[0].value
      };
    }

    case 'notify': {
      const message = resolvedConfig.message || 'Workflow notification';
      const slackUrl = process.env.SLACK_WEBHOOK_URL || resolvedConfig.slack_webhook_url;

      // Insert notification row
      const rows = await query(
        `INSERT INTO workflow_notifications (workflow_run_id, workflow_step_id, message, slack_url, status)
         VALUES ($1, $2, $3, $4, 'pending')
         RETURNING id, message, status`,
        [runId, step.id, message, slackUrl || null]
      );

      return {
        message: 'Notification queued',
        notification_id: rows[0].id,
        status: rows[0].status
      };
    }

    case 'conditional_branch': {
      const condition = resolvedConfig.condition;
      const if_true = resolvedConfig.if_true || 'continue';
      const if_false = resolvedConfig.if_false || 'skip_next';

      if (!condition) throw new Error('Conditional branch configuration missing condition');

      // Condition template evaluation: operator, value, and path.
      // Condition config path is compared against last step output
      const path = condition.path || '';
      const operator = condition.operator || 'equals';
      const expectedValue = condition.value;

      // Obtain value from previous step or specific step output
      let actualValue = lastOutput;
      if (path) {
        if (path.includes('.output')) {
          const idx = path.indexOf('.output');
          const stepName = path.substring(0, idx);
          const fieldPath = path.substring(idx + 7).replace(/^\./, '');
          actualValue = fieldPath ? getValueByPath(stepOutputs[stepName], fieldPath) : stepOutputs[stepName];
        } else {
          const cleanPath = path.startsWith('previous.output.') 
            ? path.substring(16) 
            : path.startsWith('previous_step.output.') 
              ? path.substring(21) 
              : path;
          actualValue = getValueByPath(lastOutput, cleanPath);
        }
      }

      console.log('Evaluating condition', { actualValue, operator, expectedValue });

      let branchResult = false;
      const actualStr = String(actualValue ?? '').toLowerCase();
      const expectedStr = String(expectedValue ?? '').toLowerCase();

      switch (operator) {
        case 'equals':
          branchResult = actualStr === expectedStr;
          break;
        case 'not_equals':
          branchResult = actualStr !== expectedStr;
          break;
        case 'contains':
          branchResult = actualStr.includes(expectedStr);
          break;
        case 'not_contains':
          branchResult = !actualStr.includes(expectedStr);
          break;
        case 'exists':
          branchResult = actualValue !== undefined && actualValue !== null;
          break;
        case 'greater_than':
          branchResult = Number(actualValue) > Number(expectedValue);
          break;
        case 'less_than':
          branchResult = Number(actualValue) < Number(expectedValue);
          break;
        default:
          throw new Error(`Unsupported condition operator: ${operator}`);
      }

      return {
        condition_evaluated: true,
        passed: branchResult,
        actual_value: actualValue,
        operator,
        expected_value: expectedValue,
        action: branchResult ? if_true : if_false
      };
    }

    case 'approval_gate':
      // Approval gate pauses, handled at the caller loop level
      return { paused: true };

    default:
      throw new Error(`Unsupported step type: ${step.step_type}`);
  }
}

// Resumes or runs workflow steps in order
export async function executeWorkflow(runId: string): Promise<void> {
  console.log(`Starting execution engine for run: ${runId}`);

  // Fetch workflow run metadata
  const runs = await query(
    `SELECT r.*, w.name as workflow_name 
     FROM workflow_runs r 
     JOIN workflows w ON r.workflow_id = w.id 
     WHERE r.id = $1`,
    [runId]
  );
  if (runs.length === 0) {
    console.error(`Workflow run not found: ${runId}`);
    return;
  }
  const run = runs[0];

  // Fetch steps
  const steps: WorkflowStep[] = await query(
    `SELECT * FROM workflow_steps 
     WHERE workflow_id = $1 
     ORDER BY step_order ASC`,
    [run.workflow_id]
  );
  if (steps.length === 0) {
    await query(
      `UPDATE workflow_runs 
       SET status = 'completed', completed_at = now() 
       WHERE id = $1`,
      [runId]
    );
    return;
  }

  // Update run status to running if currently pending
  if (run.status === 'pending') {
    await query(
      `UPDATE workflow_runs 
       SET status = 'running', started_at = now() 
       WHERE id = $1`,
      [runId]
    );
  }

  // Ensure step_runs exist for all steps. If not, insert them
  const existingStepRuns = await query(
    `SELECT * FROM step_runs 
     WHERE workflow_run_id = $1 
     ORDER BY step_order ASC`,
    [runId]
  );

  if (existingStepRuns.length === 0) {
    for (const step of steps) {
      await query(
        `INSERT INTO step_runs (workflow_run_id, workflow_step_id, step_order, status)
         VALUES ($1, $2, $3, 'pending')`,
        [runId, step.id, step.step_order]
      );
    }
  }

  // Reload all step runs
  const stepRuns = await query(
    `SELECT sr.*, ws.name, ws.step_type, ws.config 
     FROM step_runs sr
     JOIN workflow_steps ws ON sr.workflow_step_id = ws.id
     WHERE sr.workflow_run_id = $1 
     ORDER BY sr.step_order ASC`,
    [runId]
  );

  // Keep track of step outputs for variable interpolation
  const stepOutputs: Record<string, any> = {};
  let lastOutput: any = run.input || {};

  // Hydrate outputs from previously completed steps
  for (const sr of stepRuns) {
    if (sr.status === 'completed') {
      stepOutputs[sr.name] = sr.output;
      lastOutput = sr.output;
    }
  }

  let skippedNext = false;

  for (let i = 0; i < stepRuns.length; i++) {
    const sr = stepRuns[i];
    const step: WorkflowStep = {
      id: sr.workflow_step_id,
      workflow_id: run.workflow_id,
      name: sr.name,
      step_type: sr.step_type,
      step_order: sr.step_order,
      config: sr.config
    };

    // If step is already completed, skipped or failed, skip executing it
    if (sr.status === 'completed') {
      continue;
    }

    if (sr.status === 'skipped') {
      continue;
    }

    // Handle skip_next logic from previous conditional branch
    if (skippedNext) {
      await query(
        `UPDATE step_runs 
         SET status = 'skipped', completed_at = now() 
         WHERE id = $1`,
        [sr.id]
      );
      skippedNext = false;
      continue;
    }

    // Check if the current step type is approval_gate.
    if (step.step_type === 'approval_gate') {
      // Set to paused and halt execution
      await query(
        `UPDATE step_runs 
         SET status = 'paused', input = $1, started_at = now() 
         WHERE id = $2`,
        [JSON.stringify(lastOutput), sr.id]
      );

      await query(
        `UPDATE workflow_runs 
         SET status = 'paused' 
         WHERE id = $1`,
        [runId]
      );
      console.log(`Workflow run [${runId}] paused at Approval Gate [${step.name}]`);
      return;
    }

    // Resolve template variables in the configuration
    const resolvedConfig = replaceTemplateVariables(
      step.config,
      run.input,
      stepOutputs,
      lastOutput
    );

    // Execute step with retry logic
    let attempts = 0;
    const maxAttempts = 2; // Initial attempt + 1 retry
    let success = false;
    let finalOutput: any = null;
    let finalError: string | null = null;

    // Transition step status to running
    await query(
      `UPDATE step_runs 
       SET status = 'running', input = $1, started_at = now() 
       WHERE id = $2`,
      [JSON.stringify(resolvedConfig), sr.id]
    );

    while (attempts < maxAttempts && !success) {
      attempts++;
      try {
        // Record attempts
        await query(
          `UPDATE step_runs SET attempt_count = $1 WHERE id = $2`,
          [attempts, sr.id]
        );

        finalOutput = await executeStep(step, resolvedConfig, runId, lastOutput, stepOutputs);
        success = true;
      } catch (err: any) {
        finalError = err.message || 'Unknown error occurred';
        console.warn(`Step [${step.name}] attempt ${attempts} failed: ${finalError}`);
        
        if (attempts < maxAttempts) {
          // Exponential backoff wait (e.g. 1000ms * attempts)
          await delay(1000 * attempts);
        }
      }
    }

    if (success) {
      // Update step run to completed
      await query(
        `UPDATE step_runs 
         SET status = 'completed', output = $1, completed_at = now(), error = NULL
         WHERE id = $2`,
        [JSON.stringify(finalOutput), sr.id]
      );

      stepOutputs[step.name] = finalOutput;
      lastOutput = finalOutput;

      // Handle conditional branch logic
      if (step.step_type === 'conditional_branch' && finalOutput.action === 'skip_next') {
        skippedNext = true;
      }
    } else {
      // Update step run to failed
      await query(
        `UPDATE step_runs 
         SET status = 'failed', error = $1, completed_at = now() 
         WHERE id = $2`,
        [finalError, sr.id]
      );

      // Update workflow run to failed
      await query(
        `UPDATE workflow_runs 
         SET status = 'failed', error = $1, completed_at = now() 
         WHERE id = $2`,
        [`Step [${step.name}] failed: ${finalError}`, runId]
      );

      console.error(`Workflow run [${runId}] failed at Step [${step.name}]`);
      return;
    }
  }

  // If we reach here, all steps completed successfully
  await query(
    `UPDATE workflow_runs 
     SET status = 'completed', output = $1, completed_at = now() 
     WHERE id = $2`,
    [JSON.stringify(lastOutput), runId]
  );
  console.log(`Workflow run [${runId}] completed successfully`);
}
