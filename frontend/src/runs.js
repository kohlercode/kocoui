import { api } from './api.js';

const TERMINAL = new Set(['completed', 'failed', 'cancelled', 'interrupted', 'lost', 'unknown']);
export const isTerminal = (status) => TERMINAL.has(status);

function oneLine(value, max) {
  if (typeof value !== 'string') return '';
  const line = value.replace(/\s+/g, ' ').trim();
  if (!line || /[\u0000-\u001F\u007F]/.test(line)) return '';
  return line.length > max ? line.slice(0, max) : line;
}

/**
 * Notice for a finished run. `pending` is a late steer to put back in the composer.
 * Admission ids are included only so the UI can offer to discard a lost turn.
 */
export function finishNotice(final) {
  const terminal = final?.terminal && typeof final.terminal === 'object' ? final.terminal : {};
  const reason = oneLine(terminal.turn_exit_reason, 160);
  const error = oneLine(terminal.error, 400);
  const pending = typeof terminal.pending_steer === 'string' ? terminal.pending_steer.trim() : '';
  const status = final?.status;
  if (status === 'completed') {
    return pending ? { kind: 'pending_steer', error: '', pending } : null;
  }
  if (status === 'cancelled') {
    if (reason && !reason.startsWith('interrupted_by_user')) {
      return { kind: 'cancelled_service', error: reason, pending };
    }
    return { kind: 'cancelled', error: '', pending };
  }
  if (status === 'failed' && terminal.partial === true) {
    return { kind: 'failed_partial', error: reason || error, pending };
  }
  if (status === 'failed') {
    return { kind: 'failed', error: error || reason, pending };
  }
  if (status === 'interrupted') {
    return { kind: 'interrupted', error: error || reason, pending };
  }
  if (status === 'unknown') {
    const admission = typeof terminal.admission_id === 'string' ? terminal.admission_id : '';
    const generation = generationOf(terminal);
    const usable = /^[A-Za-z0-9._:-]{1,128}$/.test(admission) && generation != null;
    return {
      kind: 'unknown',
      error: '',
      pending,
      runId: final.runId || '',
      admission_id: usable ? admission : '',
      execution_generation: usable ? generation : undefined,
    };
  }
  return { kind: status, error, pending };
}

function generationOf(raw, fallback) {
  const n = raw?.execution_generation ?? fallback;
  if (Number.isInteger(n) && n >= 1) return n;
  if (typeof n === 'string' && /^\d+$/.test(n)) {
    const parsed = Number(n);
    return parsed >= 1 ? parsed : undefined;
  }
  return undefined;
}

function toolName(value) {
  return typeof value === 'string' && /^[\w.-]{1,80}$/.test(value) ? value : '';
}

function normalizeApproval(raw, fallbackGeneration) {
  if (!raw || typeof raw !== 'object') return null;
  const request_id = raw.request_id || raw.prompt_id || '';
  const execution_generation = generationOf(raw, fallbackGeneration);
  const command = typeof raw.command === 'string' && raw.command !== '' ? raw.command : toolName(raw.tool);
  const choices = Array.isArray(raw.choices) ? raw.choices.filter((c) => typeof c === 'string') : [];
  return {
    request_id,
    command,
    description: typeof raw.description === 'string' ? raw.description : '',
    choices,
    ...(execution_generation != null ? { execution_generation } : {}),
    ...(raw.smart_denied ? { smart_denied: true } : {}),
  };
}

function approvalFromStatus(st, prev) {
  if (st.status !== 'waiting_for_approval') return null;
  if (st.approval) return normalizeApproval(st.approval, st.execution_generation);
  const pending = Array.isArray(st.pending_controls) ? st.pending_controls : [];
  const prompt = pending.find((p) => p && p.kind === 'approval') || pending[0];
  if (prompt) return normalizeApproval(prompt, st.execution_generation);
  if (!prev) return null;
  const execution_generation = generationOf(prev, st.execution_generation);
  return execution_generation != null ? { ...prev, execution_generation } : prev;
}

const runKey = (sessionId) => `kocoui.run.${sessionId}`;
export const rememberRun = (sessionId, runId) => sessionStorage.setItem(runKey(sessionId), runId);
export const rememberedRun = (sessionId) => sessionStorage.getItem(runKey(sessionId));
export const forgetRun = (sessionId) => sessionStorage.removeItem(runKey(sessionId));

/**
 * Follows one run: live events over EventSource (which resumes with Last-Event-ID
 * whenever the PHP side closes its 50 s window), falling back to status polling
 * once the event stream is gone.
 */
export class RunTracker {
  constructor(runId, onChange, onFinish) {
    this.runId = runId;
    this.onChange = onChange;
    this.onFinish = onFinish;
    this.closed = false;
    this.es = null;
    this.timer = null;
    this.state = {
      runId,
      status: 'running',
      text: '',
      interim: [],
      tools: [],
      approval: null,
      terminal: null,
      steers: 0,
    };
  }

  start() {
    this.emit();
    this.connect();
  }

  dispose() {
    this.closed = true;
    this.es?.close();
    clearTimeout(this.timer);
  }

  async stop() {
    this.update({ status: 'stopping' });
    const res = await api('POST', `/api/runs/${encodeURIComponent(this.runId)}/stop`);
    if (isTerminal(res.status)) this.finishWith(res.status, res);
  }

  async approve(choice) {
    const approval = this.state.approval || {};
    const requestId = approval.request_id || approval.prompt_id;
    const generation = generationOf(approval);
    try {
      await api('POST', `/api/runs/${encodeURIComponent(this.runId)}/approval`, {
        choice,
        ...(requestId ? { request_id: requestId } : {}),
        ...(generation != null ? { execution_generation: generation } : {}),
      });
      this.update({ approval: null, status: 'running' });
    } catch (e) {
      if (e.code === 'approval_not_pending' || e.code === 'approval_not_active') {
        this.update({ approval: null });
      }
      throw e;
    }
  }

  async steer(text) {
    await api('POST', `/api/runs/${encodeURIComponent(this.runId)}/steer`, { input: text });
  }

  connect() {
    const url = `/api/runs/${encodeURIComponent(this.runId)}/events`;
    if (import.meta.env.VITE_DEMO) {
      import('../../demo/run-stream.js').then(({ DemoEventSource }) => {
        if (this.closed) return;
        this.attachSource(new DemoEventSource(url));
      });
      return;
    }
    this.attachSource(new EventSource(url));
  }

  attachSource(es) {
    this.es = es;
    es.onmessage = (e) => {
      let ev;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      this.handle(ev);
    };
    es.addEventListener('gone', () => {
      es.close();
      this.es = null;
      this.poll();
    });
    es.onerror = () => {
      // A normal window close reconnects on its own; CLOSED means the response was not an event stream.
      if (es.readyState === EventSource.CLOSED && !this.closed) {
        this.es = null;
        this.poll();
      }
    };
  }

  handle(ev) {
    const s = this.state;
    switch (ev.event) {
      case 'message.delta':
        this.update({ text: s.text + (ev.delta || '') });
        break;
      case 'message.interim':
        if (!ev.already_streamed && ev.text) this.update({ interim: [...s.interim, ev.text] });
        break;
      case 'tool.started':
      case 'subagent.start':
        this.update({
          tools: [...s.tools, { tool: ev.tool || 'subagent', preview: ev.preview || '', running: true }],
        });
        break;
      case 'tool.completed':
      case 'subagent.complete': {
        const name = ev.tool || 'subagent';
        const tools = [...s.tools];
        for (let i = tools.length - 1; i >= 0; i--) {
          if (tools[i].running && tools[i].tool === name) {
            tools[i] = { ...tools[i], running: false, duration: ev.duration, error: !!ev.error, result: ev.preview || '' };
            break;
          }
        }
        this.update({ tools });
        break;
      }
      case 'approval.request':
        this.update({ approval: normalizeApproval(ev), status: 'waiting_for_approval' });
        break;
      case 'approval.responded':
        this.update({ approval: null, status: 'running' });
        break;
      case 'run.steered':
        this.update({ steers: s.steers + 1 });
        break;
      default:
        if (typeof ev.event === 'string' && ev.event.startsWith('run.')) {
          const status = ev.event.slice(4);
          if (isTerminal(status)) this.finishWith(status, ev);
        }
    }
  }

  async poll() {
    if (this.closed) return;
    try {
      const st = await api('GET', `/api/runs/${encodeURIComponent(this.runId)}`);
      if (isTerminal(st.status)) {
        this.finishWith(st.status, st);
        return;
      }
      this.update({
        status: st.status,
        approval: approvalFromStatus(st, this.state.approval),
      });
    } catch (e) {
      if (e.status === 404) {
        this.finishWith('lost', {});
        return;
      }
      if (e.status === 401) return;
    }
    this.timer = setTimeout(() => this.poll(), 1500);
  }

  finishWith(status, terminal) {
    if (this.closed) return;
    this.update({ status, terminal, approval: null });
    this.dispose();
    this.onFinish(this.state);
  }

  update(patch) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  emit() {
    if (!this.closed) this.onChange(this.state);
  }
}
