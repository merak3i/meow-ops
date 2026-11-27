import { calculateCostDetailed } from './cost-calculator.mjs';
import { createSession, extractUserText, makeSnippet, snippetsDisabled } from './session-utils.mjs';
import { readJsonlWithCheckpoint } from './incremental-jsonl.mjs';

// First-message snippet extraction, project decoding, and session classification.
// Snippet/default-session helpers live in session-utils.mjs (shared by every
// parser); this file keeps the Claude-specific JSONL walk and cat-type logic.

export function classifyCatType(toolCounts) {
  if (!toolCounts || typeof toolCounts !== 'object') return 'ghost';
  const total = Object.values(toolCounts).reduce((a, b) => a + b, 0);
  if (total === 0) return 'ghost';

  const ratio = (tool) => (toolCounts[tool] || 0) / total;

  if (ratio('Write') + ratio('Edit') > 0.4) return 'builder';
  if (ratio('Read') + ratio('Grep') + ratio('Glob') > 0.5) return 'detective';
  if (ratio('Bash') > 0.4) return 'commander';
  if (ratio('Agent') + ratio('EnterPlanMode') > 0.2) return 'architect';

  const top = Object.entries(toolCounts).sort((a, b) => b[1] - a[1])[0];
  if (top && ['Bash', 'Write', 'Edit'].includes(top[0])) return 'builder';
  return 'detective';
}

// Decode the directory names Claude Code uses for projects.
// Claude Code stores sessions at ~/.claude/projects/<encoded-cwd>/...
// where the encoded form is the full filesystem path with "/" replaced by "-".
//
// Examples (with HOME=/Users/alice):
//   "-Users-alice"                              → "home"
//   "-Users-alice-projects-my-app"              → "my-app"  (when refined via cwd)
//   "-Users-alice--claude-worktrees-feature-x"  → "worktree/feature-x"
//   "-Applications-Foo-app"                     → "Foo"
//
// Better project names come from the `cwd` field captured per-session
// (see export-local.mjs `projectFromCwd`). This function is the fallback
// when cwd is missing.
export function decodeProjectPath(dirName) {
  const home = (process.env.HOME || '').replace(/\//g, '-');
  let path = dirName;

  // Strip the "-Users-<user>" prefix derived from $HOME
  if (home && path.startsWith(home)) {
    path = path.slice(home.length).replace(/^-/, '');
  }

  if (!path) return 'home';

  if (path.startsWith('-Applications-') || path.startsWith('Applications-')) {
    return path.replace(/^-?Applications-/, '').replace(/-app$/, '');
  }
  if (path.startsWith('-claude-worktrees-')) {
    return 'worktree/' + path.replace('-claude-worktrees-', '');
  }
  // Handle nested worktrees under any subfolder (e.g. "Foo--claude-worktrees-bar")
  const wtMatch = path.match(/--claude-worktrees-(.+)$/);
  if (wtMatch) return 'worktree/' + wtMatch[1];

  // "<Folder>--<Inner>-" pattern (a dash separator wrapping a nested folder name)
  const inner = path.match(/--([^-]+)-?$/);
  if (inner) return inner[1];

  return path.replace(/^-/, '');
}

export function parseSessionLines(lines, projectDir) {
  const state = createClaudeState(projectDir);
  let malformed = 0;
  for (const line of lines) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      malformed++;
      continue;
    }
    consumeClaudeEntry(state, entry);
  }
  if (malformed > 0) {
    console.warn(`Claude parser skipped ${malformed} malformed JSONL line(s).`);
  }
  const sessions = finishClaudeState(state);
  for (const s of sessions) delete s.message_ledger;
  return sessions;
}

const count = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function createClaudeState(projectDir) {
  return { projectDir, sessions: new Map(), hierarchy: null };
}

function consumeClaudeEntry(state, entry) {
    if (!state.hierarchy) {
      state.hierarchy = {
        parent_session_id: entry?.parentUuid ?? null,
        agent_id: entry?.agentId ?? null,
        agent_slug: entry?.slug ?? null,
        is_sidechain: entry?.isSidechain ?? false,
      };
    }

    if (!entry?.sessionId) return;
    const sid = entry.sessionId;

    if (!state.sessions.has(sid)) {
      state.sessions.set(sid, createSession({
        session_id: sid,
        source: 'claude',
        project: decodeProjectPath(state.projectDir),
        ...state.hierarchy,
      }));
    }

    const s = state.sessions.get(sid);
    s.message_usage ??= {};
    const ts = entry.timestamp;

    if (ts) {
      if (!s.started_at || ts < s.started_at) s.started_at = ts;
      if (!s.ended_at || ts > s.ended_at) s.ended_at = ts;
    }

    if (entry.type === 'user') {
      s.user_message_count++;
      s.message_count++;
      if (!s.entrypoint && entry.entrypoint) s.entrypoint = entry.entrypoint;
      if (!s.version && entry.version) s.version = entry.version;
      if (!s.git_branch && entry.gitBranch) s.git_branch = entry.gitBranch;
      if (!s.cwd && entry.cwd) s.cwd = entry.cwd;

      // Capture the first real user-typed message (skip auto-injected blocks
      // like <system-reminder> and tool-result echoes that aren't user intent).
      // makeSnippet returns null when snippets are disabled (MEOW_NO_SNIPPETS).
      if (!s.first_user_message) {
        const snip = makeSnippet(extractUserText(entry.message?.content));
        if (snip) {
          s.first_user_message = snip;
          s.session_title = snip;
        }
      }
    }

    if (entry.type === 'assistant') {
      s.assistant_message_count++;
      s.message_count++;

      // Claude Code writes one line per content block (thinking, text,
      // tool_use) and every line repeats the message's usage. Count each API
      // message once, keyed by message id + request id, keeping the largest
      // value seen for each field (streamed lines can carry partial counts).
      const usage = entry.message?.usage;
      const model = entry.message?.model;
      if (usage && model !== '<synthetic>') {
        const key = entry.message?.id
          ? `${entry.message.id}:${entry.requestId ?? ''}`
          : `line:${entry.uuid ?? Object.keys(s.message_usage).length}`;
        const prev = s.message_usage[key] ?? { model: null, i: 0, o: 0, cc: 0, cr: 0 };
        s.message_usage[key] = {
          model: typeof model === 'string' ? model : prev.model,
          i: Math.max(prev.i, count(usage.input_tokens)),
          o: Math.max(prev.o, count(usage.output_tokens)),
          cc: Math.max(prev.cc, count(usage.cache_creation_input_tokens)),
          cr: Math.max(prev.cr, count(usage.cache_read_input_tokens)),
        };
      }

      const content = entry.message?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === 'tool_use' && block.name) {
            s.tools[block.name] = (s.tools[block.name] || 0) + 1;
          }
        }
      }
    }
}

function finishClaudeState(state) {
  const sessions = structuredClone([...state.sessions.values()]);
  // Post-process
  for (const s of sessions) {
    // Sum once per API message and price each message at its own model, so a
    // session that mixes Opus and Haiku (subagents, /model) is costed right.
    const byModel = new Map();
    let cost = 0;
    let unpriced = 0;
    const ledger = [];
    for (const [key, m] of Object.entries(s.message_usage ?? {})) {
      s.input_tokens += m.i;
      s.output_tokens += m.o;
      s.cache_creation_tokens += m.cc;
      s.cache_read_tokens += m.cr;
      if (m.model) byModel.set(m.model, (byModel.get(m.model) ?? 0) + m.i + m.o + m.cc + m.cr);
      const priced = calculateCostDetailed(m.model, m.i, m.o, m.cc, m.cr, { perRequest: true });
      if (priced.cost == null) unpriced += m.i + m.o + m.cc + m.cr;
      else cost += priced.cost;
      if (!key.startsWith('line:')) ledger.push([key, m.i, m.o, m.cc, m.cr, priced.cost ?? 0, priced.cost == null ? 1 : 0]);
    }
    delete s.message_usage;
    // Message ledger for cross-file dedupe (a resumed session can repeat
    // earlier messages in a new file). dedupeClaudeMessages strips it.
    s.message_ledger = ledger;
    s.model = [...byModel.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? s.model ?? null;
    // Include cache tokens in the total: users pay for cache creation and
    // cache read, and cache_read can be enormous on long sessions.
    s.total_tokens = s.input_tokens + s.output_tokens
      + s.cache_creation_tokens + s.cache_read_tokens;
    const pricedTokens = s.total_tokens - unpriced;
    s.estimated_cost_usd = pricedTokens > 0 || s.total_tokens === 0 ? parseFloat(cost.toFixed(6)) : null;
    s.pricing_source = s.total_tokens === 0 ? calculateCostDetailed(s.model, 0, 0).pricingSource
      : unpriced === 0 ? 'exact' : pricedTokens > 0 ? 'partial' : (s.model ? 'unknown' : 'unavailable');
    if (byModel.size > 1) s.models = [...byModel.keys()];
    s.cat_type = classifyCatType(s.tools);
    s.is_ghost = s.cat_type === 'ghost' || s.message_count < 3;

    if (s.started_at && s.ended_at) {
      // Clamp to >= 0: timestamps are chosen lexically, so a mixed-offset log
      // could otherwise yield a negative duration that poisons summary buckets.
      s.duration_seconds = Math.max(0, Math.floor(
        (new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 1000
      ));
    } else {
      s.duration_seconds = 0;
    }
  }

  return sessions.filter((s) => s.started_at);
}

export function parseClaudeFile(filePath, projectDir, options = {}) {
  return readJsonlWithCheckpoint(filePath, {
    ...options,
    version: `claude-v3:${process.env.HOME || ''}:${projectDir}:snippets-${snippetsDisabled() ? 'off' : 'on'}`,
    createState: () => createClaudeState(projectDir),
    reduceEntry: consumeClaudeEntry,
    finish: finishClaudeState,
    hydrate: value => {
      if (!value || !Array.isArray(value.sessions)) throw new Error('Invalid checkpoint state.');
      return { ...value, sessions: new Map(value.sessions) };
    },
    dehydrate: value => ({ ...value, sessions: [...value.sessions] }),
  });
}

// Count each Claude API message once across every file. Sessions are taken
// oldest first, so the file that first logged a message keeps it.
export function dedupeClaudeMessages(sessions) {
  const seen = new Set();
  let removed = 0;
  const ordered = [...sessions].sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)));
  for (const s of ordered) {
    const ledger = s.message_ledger;
    delete s.message_ledger;
    if (!Array.isArray(ledger)) continue;
    for (const [key, i, o, cc, cr, cost, unpricedFlag] of ledger) {
      if (!seen.has(key)) { seen.add(key); continue; }
      removed++;
      s.input_tokens -= i; s.output_tokens -= o;
      s.cache_creation_tokens -= cc; s.cache_read_tokens -= cr;
      s.total_tokens -= i + o + cc + cr;
      if (!unpricedFlag && typeof s.estimated_cost_usd === 'number') s.estimated_cost_usd = parseFloat(Math.max(0, s.estimated_cost_usd - cost).toFixed(6));
    }
  }
  return removed;
}
