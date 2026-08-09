'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation } from '@apollo/client';
import {
  GET_WORKFLOW_DETAIL,
  REPLACE_WORKFLOW_STEPS,
  REPLACE_WORKFLOW_TRIGGERS,
  TRIGGER_WORKFLOW_RUN,
} from '@/graphql/operations';
import { useAuth } from '@/lib/apollo';
import {
  ArrowLeft,
  Save,
  Play,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Settings,
  Zap,
  Activity,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react';
import Link from 'next/link';

export default function WorkflowBuilderPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const { activeRole } = useAuth();
  
  const isViewer = activeRole === 'viewer';
  const isOwner = activeRole === 'owner';

  const { data, loading, error, refetch } = useQuery(GET_WORKFLOW_DETAIL, {
    variables: { id },
    skip: !id,
  });

  const [replaceSteps, { loading: savingSteps }] = useMutation(REPLACE_WORKFLOW_STEPS);
  const [replaceTriggers, { loading: savingTriggers }] = useMutation(REPLACE_WORKFLOW_TRIGGERS);
  const [triggerRun, { loading: triggering }] = useMutation(TRIGGER_WORKFLOW_RUN);

  // Builder States
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [steps, setSteps] = useState<any[]>([]);
  const [triggers, setTriggers] = useState({
    manual: true,
    webhook: false,
    webhookSecret: 'my-secret-key',
    scheduled: false,
    cron: '0 0 * * *',
    database_event: false,
    eventName: 'customer_analyzer_event',
  });

  const [selectedStepIndex, setSelectedStepIndex] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [saveError, setSaveError] = useState('');

  const [runInput, setRunInput] = useState('{"feedback": "URGENT customer complaint: system is completely offline! Refund requested."}');

  // Hydrate state from database data
  useEffect(() => {
    if (data?.workflows_by_pk) {
      const wf = data.workflows_by_pk;
      setName(wf.name);
      setDescription(wf.description || '');
      
      // Hydrate steps
      setSteps(
        wf.steps.map((s: any) => ({
          id: s.id,
          name: s.name,
          step_type: s.step_type,
          step_order: s.step_order,
          config: typeof s.config === 'string' ? JSON.parse(s.config) : s.config,
        }))
      );

      // Hydrate triggers
      const defaultTriggers = {
        manual: true,
        webhook: false,
        webhookSecret: 'my-secret-key',
        scheduled: false,
        cron: '0 0 * * *',
        database_event: false,
        eventName: 'customer_analyzer_event',
      };

      wf.triggers.forEach((tr: any) => {
        const config = typeof tr.config === 'string' ? JSON.parse(tr.config) : tr.config;
        if (tr.trigger_type === 'webhook') {
          defaultTriggers.webhook = tr.enabled;
          defaultTriggers.webhookSecret = config.secret || 'my-secret-key';
        } else if (tr.trigger_type === 'scheduled') {
          defaultTriggers.scheduled = tr.enabled;
          defaultTriggers.cron = config.cron || '0 0 * * *';
        } else if (tr.trigger_type === 'database_event') {
          defaultTriggers.database_event = tr.enabled;
          defaultTriggers.eventName = config.event_name || 'customer_analyzer_event';
        }
      });
      setTriggers(defaultTriggers);
    }
  }, [data]);

  // ----------------------------------------------------
  // BUILDER METHODS
  // ----------------------------------------------------

  const addStep = (type: string) => {
    if (isViewer) return;
    if ((type === 'db_write' || type === 'notify') && !isOwner) {
      alert(`Forbidden: Only Owners are permitted to configure ${type} steps.`);
      return;
    }

    const defaultConfigs: Record<string, any> = {
      llm_call: { prompt: 'Classify this input: {{input.feedback}}', temperature: 0.5 },
      http_request: { method: 'GET', url: 'https://jsonplaceholder.typicode.com/todos/1', headers: {} },
      db_write: { key: 'customer_class', value_from: 'previous.output.classification' },
      notify: { message: 'Workflow notification Alert!' },
      conditional_branch: {
        condition: { path: 'response', operator: 'contains', value: 'HIGH' },
        if_true: 'continue',
        if_false: 'skip_next',
      },
      approval_gate: { required_role: 'editor' },
    };

    const newStep = {
      name: `New ${type.replace('_', ' ')}`,
      step_type: type,
      step_order: steps.length + 1,
      config: defaultConfigs[type] || {},
    };

    setSteps([...steps, newStep]);
    setSelectedStepIndex(steps.length);
  };

  const removeStep = (index: number) => {
    if (isViewer) return;
    const updated = steps.filter((_, i) => i !== index).map((s, i) => ({
      ...s,
      step_order: i + 1,
    }));
    setSteps(updated);
    if (selectedStepIndex === index) {
      setSelectedStepIndex(null);
    } else if (selectedStepIndex !== null && selectedStepIndex > index) {
      setSelectedStepIndex(selectedStepIndex - 1);
    }
  };

  const moveStep = (index: number, direction: 'up' | 'down') => {
    if (isViewer) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === steps.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const updated = [...steps];
    
    // Swap steps
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;

    // Fix orders
    const finalSteps = updated.map((s, i) => ({
      ...s,
      step_order: i + 1,
    }));

    setSteps(finalSteps);
    setSelectedStepIndex(targetIndex);
  };

  const updateSelectedStepConfig = (key: string, value: any) => {
    if (selectedStepIndex === null) return;
    const updated = [...steps];
    updated[selectedStepIndex] = {
      ...updated[selectedStepIndex],
      config: {
        ...updated[selectedStepIndex].config,
        [key]: value,
      },
    };
    setSteps(updated);
  };

  const updateSelectedStepName = (nameVal: string) => {
    if (selectedStepIndex === null) return;
    const updated = [...steps];
    updated[selectedStepIndex] = {
      ...updated[selectedStepIndex],
      name: nameVal,
    };
    setSteps(updated);
  };

  // ----------------------------------------------------
  // SAVE & RUN OPERATIONS
  // ----------------------------------------------------

  const handleSave = async () => {
    if (isViewer) return;
    setSaveStatus('saving');
    setSaveError('');

    try {
      // 1. Prepare steps objects
      const stepObjects = steps.map(s => ({
        workflow_id: id,
        name: s.name,
        step_type: s.step_type,
        step_order: s.step_order,
        config: s.config,
      }));

      // 2. Save steps
      await replaceSteps({
        variables: {
          workflowId: id,
          steps: stepObjects,
        },
      });

      // 3. Prepare triggers objects
      const triggerObjects = [];
      
      // Manual trigger is always active
      triggerObjects.push({
        workflow_id: id,
        trigger_type: 'manual',
        config: {},
        enabled: true,
      });

      // Webhook trigger
      triggerObjects.push({
        workflow_id: id,
        trigger_type: 'webhook',
        config: { secret: triggers.webhookSecret },
        enabled: triggers.webhook,
      });

      // Scheduled trigger
      triggerObjects.push({
        workflow_id: id,
        trigger_type: 'scheduled',
        config: { cron: triggers.cron },
        enabled: triggers.scheduled,
      });

      // DB event trigger
      triggerObjects.push({
        workflow_id: id,
        trigger_type: 'database_event',
        config: { event_name: triggers.eventName },
        enabled: triggers.database_event,
      });

      // 4. Save triggers
      await replaceTriggers({
        variables: {
          workflowId: id,
          triggers: triggerObjects,
        },
      });

      setSaveStatus('success');
      refetch();
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (e: any) {
      console.error(e);
      setSaveStatus('error');
      setSaveError(e.message || 'Error occurred while saving configurations');
    }
  };

  const handleRun = async () => {
    if (isViewer) return;
    try {
      let parsedInput = {};
      try {
        parsedInput = JSON.parse(runInput);
      } catch (err) {
        alert('Invalid Input JSON format');
        return;
      }

      const res = await triggerRun({
        variables: {
          workflowId: id,
          input: parsedInput,
        },
      });

      const runId = res.data?.triggerWorkflowRun?.run_id;
      if (runId) {
        router.push(`/workflows/${id}/runs/${runId}`);
      }
    } catch (err: any) {
      console.error(err);
      alert(`Trigger failed: ${err.message}`);
    }
  };

  if (loading && steps.length === 0) {
    return <div className="text-white min-h-screen bg-slate-950 flex items-center justify-center">Loading builder...</div>;
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto mt-20 rounded-xl bg-red-950/40 border border-red-500/30 p-5 text-red-400">
        <h3 className="font-bold mb-2">Access Error</h3>
        <p className="text-xs">{error.message}</p>
        <Link href="/workflows" className="text-xs text-indigo-400 hover:underline mt-4 block">Back to Workflows</Link>
      </div>
    );
  }

  const selectedStep = selectedStepIndex !== null ? steps[selectedStepIndex] : null;

  return (
    <div className="space-y-6 max-w-7xl mx-auto text-slate-100 pb-16 font-sans">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-xl">
        <div className="flex items-center gap-4">
          <Link
            href="/workflows"
            className="p-2 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-400 hover:text-white transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              {name || 'Loading Workflow'}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">{description || 'No description'}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {saveStatus === 'success' && (
            <span className="text-xs text-emerald-400 font-bold flex items-center gap-1">
              <CheckCircle className="w-3.5 h-3.5" /> Saved!
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="text-xs text-red-400 font-bold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Save Failed
            </span>
          )}

          <button
            disabled={isViewer || savingSteps || savingTriggers}
            onClick={handleSave}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-xl px-4 py-2 text-xs font-bold border border-slate-700 transition-all"
          >
            <Save className="w-3.5 h-3.5" />
            {savingSteps || savingTriggers ? 'Saving...' : 'Save Config'}
          </button>

          <button
            disabled={isViewer || triggering}
            onClick={handleRun}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl px-4 py-2 text-xs font-bold shadow-lg shadow-indigo-600/20 transition-all"
          >
            <Play className="w-3.5 h-3.5" />
            {triggering ? 'Running...' : 'Run Workflow'}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="text-xs bg-red-950/40 border border-red-500/20 text-red-400 p-3 rounded-xl text-center max-w-xl mx-auto">
          {saveError}
        </div>
      )}

      {/* Main Builder Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Side: Step List Timeline (cols: 5) */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div className="flex justify-between items-center">
            <h3 className="text-md font-bold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-400" />
              Execution Steps
            </h3>
            {!isViewer && (
              <div className="relative group">
                <button className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[10px] font-bold uppercase transition-all">
                  <Plus className="w-3 h-3 text-indigo-400" /> Add Step
                </button>
                <div className="absolute right-0 top-full mt-1.5 bg-slate-850 border border-slate-800 rounded-xl shadow-2xl py-1.5 w-44 z-40 hidden group-focus-within:block group-hover:block">
                  <button onClick={() => addStep('llm_call')} className="w-full text-left text-xs px-4 py-2 hover:bg-slate-800 text-slate-300">LLM Call</button>
                  <button onClick={() => addStep('http_request')} className="w-full text-left text-xs px-4 py-2 hover:bg-slate-800 text-slate-300">HTTP Request</button>
                  <button
                    onClick={() => addStep('db_write')}
                    disabled={!isOwner}
                    className="w-full text-left text-xs px-4 py-2 hover:bg-slate-800 text-slate-300 disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    DB Write {!isOwner && '🔒'}
                  </button>
                  <button
                    onClick={() => addStep('notify')}
                    disabled={!isOwner}
                    className="w-full text-left text-xs px-4 py-2 hover:bg-slate-800 text-slate-300 disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    Notify {!isOwner && '🔒'}
                  </button>
                  <button onClick={() => addStep('conditional_branch')} className="w-full text-left text-xs px-4 py-2 hover:bg-slate-800 text-slate-300">Condition Branch</button>
                  <button onClick={() => addStep('approval_gate')} className="w-full text-left text-xs px-4 py-2 hover:bg-slate-800 text-slate-300">Approval Gate</button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 relative">
            {steps.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                No steps added yet. Add a step using the selector above.
              </div>
            ) : (
              steps.map((step, idx) => (
                <div
                  key={idx}
                  onClick={() => setSelectedStepIndex(idx)}
                  className={`p-4 border rounded-xl flex items-center justify-between cursor-pointer transition-all duration-200 ${
                    selectedStepIndex === idx
                      ? 'bg-slate-850 border-indigo-500 shadow-md shadow-indigo-500/5'
                      : 'bg-slate-900/40 border-slate-800 hover:border-slate-700/80'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-bold text-slate-500 bg-slate-800 w-5 h-5 flex items-center justify-center rounded-full">
                      {step.step_order}
                    </span>
                    <div>
                      <h4 className="text-sm font-semibold text-white">{step.name}</h4>
                      <span className="text-[9px] uppercase font-black text-slate-400 bg-slate-800/50 border border-slate-800 px-1 rounded">
                        {step.step_type.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  {!isViewer && (
                    <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                      <button
                        onClick={() => moveStep(idx, 'up')}
                        disabled={idx === 0}
                        className="p-1 hover:bg-slate-800 disabled:opacity-30 rounded text-slate-400 hover:text-white"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => moveStep(idx, 'down')}
                        disabled={idx === steps.length - 1}
                        className="p-1 hover:bg-slate-800 disabled:opacity-30 rounded text-slate-400 hover:text-white"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => removeStep(idx)}
                        className="p-1 hover:bg-red-950/40 rounded text-slate-450 hover:text-red-400 ml-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Manual Run Test Input Box */}
          <div className="border-t border-slate-800/85 pt-5 space-y-2">
            <h4 className="text-xs font-bold text-slate-350 uppercase">Test Input JSON</h4>
            <textarea
              disabled={isViewer}
              value={runInput}
              onChange={e => setRunInput(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 bg-slate-850 border border-slate-700/60 rounded-xl text-xs font-mono text-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Right Side: Configuration Panels (cols: 7) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Selected Step Config Panel */}
          {selectedStep ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-md font-bold text-white flex items-center gap-1.5">
                    <Settings className="w-4 h-4 text-indigo-400" />
                    Step Settings
                  </h3>
                  <p className="text-[10px] text-slate-400 capitalize mt-0.5">{selectedStep.step_type.replace('_', ' ')} step</p>
                </div>
                <span className="text-xs font-black text-slate-400 bg-slate-800 px-2 py-0.5 rounded border border-slate-700/50">
                  Step {selectedStep.step_order}
                </span>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Step Name</label>
                  <input
                    type="text"
                    disabled={isViewer}
                    value={selectedStep.name}
                    onChange={e => updateSelectedStepName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Conditional Fields based on step type */}
                {selectedStep.step_type === 'llm_call' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Prompt Template</label>
                      <textarea
                        disabled={isViewer}
                        value={selectedStep.config.prompt}
                        onChange={e => updateSelectedStepConfig('prompt', e.target.value)}
                        rows={4}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-sans"
                        placeholder="Classify this request: {{input.text}}"
                      />
                      <span className="text-[10px] text-slate-500 block mt-1">Use {"{{input.field}}"} to inject workflow input values, or {"{{Step Name.output}}"} for previous output.</span>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Temperature</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="1"
                        disabled={isViewer}
                        value={selectedStep.config.temperature ?? 0.7}
                        onChange={e => updateSelectedStepConfig('temperature', parseFloat(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}

                {selectedStep.step_type === 'http_request' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-4 gap-3">
                      <div className="col-span-1">
                        <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Method</label>
                        <select
                          disabled={isViewer}
                          value={selectedStep.config.method || 'GET'}
                          onChange={e => updateSelectedStepConfig('method', e.target.value)}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="GET">GET</option>
                          <option value="POST">POST</option>
                          <option value="PUT">PUT</option>
                          <option value="PATCH">PATCH</option>
                          <option value="DELETE">DELETE</option>
                        </select>
                      </div>
                      <div className="col-span-3">
                        <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">URL</label>
                        <input
                          type="text"
                          disabled={isViewer}
                          value={selectedStep.config.url}
                          onChange={e => updateSelectedStepConfig('url', e.target.value)}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          placeholder="https://api.example.com/data"
                        />
                      </div>
                    </div>
                    {/* Headers & Body optional textareas */}
                  </div>
                )}

                {selectedStep.step_type === 'db_write' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Storage Key</label>
                      <input
                        type="text"
                        disabled={isViewer}
                        value={selectedStep.config.key}
                        onChange={e => updateSelectedStepConfig('key', e.target.value)}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        placeholder="customer_sentiment"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Value Path</label>
                      <input
                        type="text"
                        disabled={isViewer}
                        value={selectedStep.config.value_from}
                        onChange={e => updateSelectedStepConfig('value_from', e.target.value)}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        placeholder="previous.output.classification"
                      />
                    </div>
                  </div>
                )}

                {selectedStep.step_type === 'notify' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Alert Message Template</label>
                      <textarea
                        disabled={isViewer}
                        value={selectedStep.config.message}
                        onChange={e => updateSelectedStepConfig('message', e.target.value)}
                        rows={3}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}

                {selectedStep.step_type === 'conditional_branch' && (
                  <div className="space-y-4">
                    <div className="border border-slate-800 rounded-xl p-4 bg-slate-900/30 space-y-3">
                      <div className="text-xs font-bold text-slate-400 mb-2">IF CONDITION EVALUATION</div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-350 uppercase mb-1">Field Path</label>
                        <input
                          type="text"
                          disabled={isViewer}
                          value={selectedStep.config.condition?.path || ''}
                          onChange={e => updateSelectedStepConfig('condition', { ...selectedStep.config.condition, path: e.target.value })}
                          className="w-full px-3.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-xs font-mono"
                          placeholder="response"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-350 uppercase mb-1">Operator</label>
                          <select
                            disabled={isViewer}
                            value={selectedStep.config.condition?.operator || 'equals'}
                            onChange={e => updateSelectedStepConfig('condition', { ...selectedStep.config.condition, operator: e.target.value })}
                            className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-xs"
                          >
                            <option value="equals">equals</option>
                            <option value="not_equals">not equals</option>
                            <option value="contains">contains</option>
                            <option value="not_contains">not contains</option>
                            <option value="exists">exists</option>
                            <option value="greater_than">greater than</option>
                            <option value="less_than">less than</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-350 uppercase mb-1">Expected Value</label>
                          <input
                            type="text"
                            disabled={isViewer}
                            value={selectedStep.config.condition?.value || ''}
                            onChange={e => updateSelectedStepConfig('condition', { ...selectedStep.config.condition, value: e.target.value })}
                            className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {selectedStep.step_type === 'approval_gate' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-350 uppercase mb-1">Required Role to Resume</label>
                      <select
                        disabled={isViewer}
                        value={selectedStep.config.required_role || 'editor'}
                        onChange={e => updateSelectedStepConfig('required_role', e.target.value)}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="editor">Editor or Owner</option>
                        <option value="owner">Owner Only</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 border-dashed rounded-2xl p-12 text-center text-slate-500">
              Select an execution step on the left to configure its variable maps and prompt templates.
            </div>
          )}

          {/* Triggers Configuration Panel */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
            <h3 className="text-md font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
              <Zap className="w-4 h-4 text-indigo-400" />
              Configured Triggers
            </h3>

            <div className="space-y-4">
              {/* Webhook trigger */}
              <div className="border border-slate-800/80 rounded-xl p-4 bg-slate-900/30">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="trigger_webhook"
                      disabled={isViewer || !isOwner}
                      checked={triggers.webhook}
                      onChange={e => setTriggers({ ...triggers, webhook: e.target.checked })}
                      className="rounded bg-slate-800 border-slate-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <label htmlFor="trigger_webhook" className="text-sm font-bold text-slate-200 cursor-pointer">
                      HTTP Webhook Trigger {!isOwner && '🔒'}
                    </label>
                  </div>
                  <span className="text-[9px] font-bold text-slate-400 bg-slate-800 px-1.5 rounded uppercase border border-slate-700/50">
                    Restricted
                  </span>
                </div>
                {triggers.webhook && (
                  <div className="mt-4 pt-3 border-t border-slate-800 space-y-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase">Verification Secret Key</label>
                      <input
                        type="text"
                        disabled={isViewer}
                        value={triggers.webhookSecret}
                        onChange={e => setTriggers({ ...triggers, webhookSecret: e.target.value })}
                        className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none"
                      />
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Webhook endpoint URL: <code className="text-indigo-400">http://localhost:4000/webhooks/{id}</code>
                    </div>
                  </div>
                )}
              </div>

              {/* Scheduled trigger */}
              <div className="border border-slate-800/80 rounded-xl p-4 bg-slate-900/30">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="trigger_scheduled"
                    disabled={isViewer}
                    checked={triggers.scheduled}
                    onChange={e => setTriggers({ ...triggers, scheduled: e.target.checked })}
                    className="rounded bg-slate-800 border-slate-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <label htmlFor="trigger_scheduled" className="text-sm font-bold text-slate-200 cursor-pointer">
                    Scheduled Cron Trigger
                  </label>
                </div>
                {triggers.scheduled && (
                  <div className="mt-4 pt-3 border-t border-slate-800">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase">Cron Expression</label>
                    <input
                      type="text"
                      disabled={isViewer}
                      value={triggers.cron}
                      onChange={e => setTriggers({ ...triggers, cron: e.target.value })}
                      className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* DB Event trigger */}
              <div className="border border-slate-800/80 rounded-xl p-4 bg-slate-900/30">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="trigger_db"
                    disabled={isViewer}
                    checked={triggers.database_event}
                    onChange={e => setTriggers({ ...triggers, database_event: e.target.checked })}
                    className="rounded bg-slate-800 border-slate-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <label htmlFor="trigger_db" className="text-sm font-bold text-slate-200 cursor-pointer">
                    Database Event Trigger
                  </label>
                </div>
                {triggers.database_event && (
                  <div className="mt-4 pt-3 border-t border-slate-800">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase">Watched Event Name</label>
                    <input
                      type="text"
                      disabled={isViewer}
                      value={triggers.eventName}
                      onChange={e => setTriggers({ ...triggers, eventName: e.target.value })}
                      className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Execution Runs table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <h3 className="text-lg font-bold text-white mb-6">Workflow Run History</h3>
        {!data?.workflows_by_pk?.runs || data.workflows_by_pk.runs.length === 0 ? (
          <div className="text-center py-10 text-xs text-slate-500">
            No execution runs recorded for this workflow yet. Press "Run Workflow" to execute.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-xs uppercase font-bold tracking-wider pb-2">
                  <th className="pb-3">Run ID</th>
                  <th className="pb-3">Started At</th>
                  <th className="pb-3">Trigger</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {data.workflows_by_pk.runs.map((run: any) => (
                  <tr key={run.id} className="text-slate-300 hover:bg-slate-850/30 transition-colors">
                    <td className="py-4 font-mono text-xs text-white">{run.id}</td>
                    <td className="py-4 text-xs">
                      {new Date(run.created_at).toLocaleString()}
                    </td>
                    <td className="py-4">
                      <span className="bg-slate-850 text-slate-400 border border-slate-800 rounded px-1.5 py-0.5 text-[10px] uppercase font-bold">
                        {run.trigger_type}
                      </span>
                    </td>
                    <td className="py-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize border ${
                          run.status === 'completed'
                            ? 'bg-emerald-950/50 text-emerald-400 border-emerald-900/30'
                            : run.status === 'failed'
                            ? 'bg-red-950/50 text-red-400 border-red-900/30'
                            : run.status === 'paused'
                            ? 'bg-purple-950/50 text-purple-400 border-purple-900/30'
                            : 'bg-blue-950/50 text-blue-400 border-blue-900/30'
                        }`}
                      >
                        {run.status}
                      </span>
                    </td>
                    <td className="py-4">
                      <Link
                        href={`/workflows/${id}/runs/${run.id}`}
                        className="text-xs text-indigo-400 hover:text-indigo-300 font-bold hover:underline"
                      >
                        Timeline
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
