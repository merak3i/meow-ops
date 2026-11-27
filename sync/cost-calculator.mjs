// Historical estimate table (April 2026), per 1M tokens. Not observed charges.
// Claude rows: platform.claude.com/docs/about-claude/pricing (checked 2026-11-27).
// cacheCreate is the 5-minute cache write rate.
const PRICING = {
  // Claude models
  'claude-fable-5-2':         { input: 8,    output: 40,   cacheCreate: 10,    cacheRead: 0.2   },
  'claude-mythos-5-2':        { input: 8,    output: 40,   cacheCreate: 10,    cacheRead: 0.2   },
  'claude-fable-5-1':         { input: 10,   output: 50,   cacheCreate: 12.5,  cacheRead: 0.25  },
  'claude-mythos-5-1':        { input: 10,   output: 50,   cacheCreate: 12.5,  cacheRead: 0.25  },
  'claude-fable-5':           { input: 10,   output: 50,   cacheCreate: 12.5,  cacheRead: 1     },
  'claude-mythos-5':          { input: 10,   output: 50,   cacheCreate: 12.5,  cacheRead: 1     },
  'claude-opus-5-5':          { input: 4,    output: 20,   cacheCreate: 5,     cacheRead: 0.2   },
  'claude-opus-5':            { input: 5,    output: 25,   cacheCreate: 6.25,  cacheRead: 0.5   },
  'claude-opus-4-8':          { input: 5,    output: 25,   cacheCreate: 6.25,  cacheRead: 0.5   },
  'claude-opus-4-7':          { input: 5,    output: 25,   cacheCreate: 6.25,  cacheRead: 0.5   },
  'claude-opus-4-6':          { input: 5,    output: 25,   cacheCreate: 6.25,  cacheRead: 0.5   },
  'claude-opus-4-5':          { input: 5,    output: 25,   cacheCreate: 6.25,  cacheRead: 0.5   },
  'claude-opus-4-1':          { input: 15,   output: 75,   cacheCreate: 18.75, cacheRead: 1.5   },
  'claude-opus-4':            { input: 15,   output: 75,   cacheCreate: 18.75, cacheRead: 1.5   },
  'claude-sonnet-5-5':        { input: 2,    output: 10,   cacheCreate: 2.5,   cacheRead: 0.1   },
  'claude-sonnet-5':          { input: 2,    output: 10,   cacheCreate: 2.5,   cacheRead: 0.2   },
  'claude-sonnet-4-6':        { input: 3,    output: 15,   cacheCreate: 3.75,  cacheRead: 0.3   },
  'claude-sonnet-4-5':        { input: 3,    output: 15,   cacheCreate: 3.75,  cacheRead: 0.3   },
  'claude-sonnet-4':          { input: 3,    output: 15,   cacheCreate: 3.75,  cacheRead: 0.3   },
  // Haiku 5.5 is tiered per request: prompts over 100K tokens (input + cache) pay the higher row.
  'claude-haiku-5-5':         { input: 0.1,  output: 0.5,  cacheCreate: 0.125, cacheRead: 0.01,
    longPrompt: { over: 100_000, input: 0.5, output: 2.5, cacheCreate: 0.625, cacheRead: 0.05 } },
  'claude-haiku-4-5':         { input: 1,    output: 5,    cacheCreate: 1.25,  cacheRead: 0.1   },
  // OpenAI rows: developers.openai.com/api/docs (checked 2026-11-27).
  'gpt-6.2-astra':            { input: 8,    output: 40,   cacheCreate: 0,     cacheRead: 0.4   },
  'gpt-6.2-sol':              { input: 2,    output: 10,   cacheCreate: 0,     cacheRead: 0.1   },
  'gpt-6-astra':              { input: 10,   output: 50,   cacheCreate: 0,     cacheRead: 1     },
  'gpt-6.1-sol':              { input: 2,    output: 10,   cacheCreate: 0,     cacheRead: 0.1   },
  'gpt-6.1-terra':            { input: 0.5,  output: 2.5,  cacheCreate: 0,     cacheRead: 0.025 },
  'gpt-6-luna':               { input: 0.05, output: 0.25, cacheCreate: 0,     cacheRead: 0.005 },
  'gpt-5.5':                  { input: 5,    output: 30,   cacheCreate: 0,     cacheRead: 0.5   },
  // OpenAI models (Codex Desktop)
  'gpt-4o':                   { input: 2.5,  output: 10,   cacheCreate: 0,     cacheRead: 1.25  },
  'gpt-4o-mini':              { input: 0.15, output: 0.6,  cacheCreate: 0,     cacheRead: 0.075 },
  'gpt-5':                    { input: 2.5,  output: 10,   cacheCreate: 0,     cacheRead: 1.25  },
  'o3':                       { input: 10,   output: 40,   cacheCreate: 0,     cacheRead: 2.5   },
  'o4-mini':                  { input: 1.1,  output: 4.4,  cacheCreate: 0,     cacheRead: 0.275 },
  // Google Gemini models
  'gemini-3-pro':             { input: 2.0,  output: 12,   cacheCreate: 0,     cacheRead: 0.20  },
  'gemini-3-flash':           { input: 0.15, output: 0.60, cacheCreate: 0,     cacheRead: 0.04  },
  'gemini-2.5-pro':           { input: 1.25, output: 10,   cacheCreate: 0,     cacheRead: 0.31  },
  'gemini-2.5-flash':         { input: 0.30, output: 2.50, cacheCreate: 0,     cacheRead: 0.075 },
  'gemini-2.0-flash':         { input: 0.10, output: 0.40, cacheCreate: 0,     cacheRead: 0.025 },
  'gemini-1.5-pro':           { input: 1.25, output: 5,    cacheCreate: 0,     cacheRead: 0.31  },
  'gemini-1.5-flash':         { input: 0.075,output: 0.30, cacheCreate: 0,     cacheRead: 0.01  },
  // Mistral models
  'mistral-large':            { input: 2.0,  output: 6.0,  cacheCreate: 0,     cacheRead: 0     },
  'mistral-small':            { input: 0.1,  output: 0.3,  cacheCreate: 0,     cacheRead: 0     },
  // Llama (local inference — cost = $0, electricity excluded)
  'llama-3.3-70b':            { input: 0,    output: 0,    cacheCreate: 0,     cacheRead: 0     },

  // DeepSeek (deepseek.com) — as of April 2026
  'deepseek-chat':            { input: 0.27, output: 1.10, cacheCreate: 0,     cacheRead: 0.07  },
  'deepseek-v3':              { input: 0.27, output: 1.10, cacheCreate: 0,     cacheRead: 0.07  },
  'deepseek-r1':              { input: 0.55, output: 2.19, cacheCreate: 0,     cacheRead: 0.14  },

  // Qwen / Alibaba DashScope
  'qwen-max':                 { input: 1.60, output: 6.40, cacheCreate: 0,     cacheRead: 0     },
  'qwen-plus':                { input: 0.40, output: 1.20, cacheCreate: 0,     cacheRead: 0     },
  'qwen-turbo':               { input: 0.05, output: 0.15, cacheCreate: 0,     cacheRead: 0     },

  // Moonshot / Kimi
  'kimi-k2':                  { input: 0.60, output: 2.50, cacheCreate: 0,     cacheRead: 0     },

  // Zhipu GLM
  'glm-4':                    { input: 0.07, output: 0.07, cacheCreate: 0,     cacheRead: 0     },
  'glm-4-flash':              { input: 0,    output: 0,    cacheCreate: 0,     cacheRead: 0     },

  // ByteDance Doubao
  'doubao-pro':               { input: 0.008,output: 0.025,cacheCreate: 0,     cacheRead: 0     },

  // xAI Grok
  'grok-3':                   { input: 3.0,  output: 15.0, cacheCreate: 0,     cacheRead: 0     },
  'grok-3-mini':              { input: 0.30, output: 0.50, cacheCreate: 0,     cacheRead: 0     },
  'grok-2':                   { input: 2.0,  output: 10.0, cacheCreate: 0,     cacheRead: 0     },

  // Cohere Command R
  'command-r-plus':           { input: 2.50, output: 10.0, cacheCreate: 0,     cacheRead: 0     },
  'command-r':                { input: 0.15, output: 0.60, cacheCreate: 0,     cacheRead: 0     },

  // Amazon Nova
  'amazon-nova-pro':          { input: 0.80, output: 3.20, cacheCreate: 0,     cacheRead: 0     },
  'amazon-nova-lite':         { input: 0.06, output: 0.24, cacheCreate: 0,     cacheRead: 0     },
  'amazon-nova-micro':        { input: 0.035,output: 0.14, cacheCreate: 0,     cacheRead: 0     },

  // Perplexity Sonar
  'sonar-pro':                { input: 3.0,  output: 15.0, cacheCreate: 0,     cacheRead: 0     },
  'sonar':                    { input: 1.0,  output: 1.0,  cacheCreate: 0,     cacheRead: 0     },
};

// Only exact table keys have a price. A family name, future version or mixed
// session is insufficient evidence to select another model's rate.
//
// What logs write is often the same model under another spelling: a dated
// snapshot (claude-sonnet-4-5-20250929, gpt-5.5-2026-04-23), a provider prefix
// (anthropic/claude-opus-5.5, openai.gpt-5.5), a context tag (claude-opus-4-6[1m])
// or dots for Claude versions. Those normalise to the same row; nothing else does.
export function normalizeModelId(model) {
  if (typeof model !== 'string') return null;
  let id = model.trim().toLowerCase();
  if (!id) return null;
  id = id.replace(/\[[^\]]*\]$/, '');
  id = id.replace(/^(?:anthropic|openai|us\.anthropic|eu\.anthropic|global\.anthropic)[./]/, '');
  id = id.replace(/-v\d+:\d+$/, '');
  id = id.replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2})$/, '');
  if (id.startsWith('claude-')) id = id.replace(/(\d)\.(\d)/g, '$1-$2');
  return id;
}

export function resolvePricing(model) {
  if (typeof model === 'string' && Object.hasOwn(PRICING, model)) {
    return { pricing: PRICING[model], source: 'exact', key: model };
  }
  const key = normalizeModelId(model);
  if (key && Object.hasOwn(PRICING, key)) return { pricing: PRICING[key], source: 'exact', key };
  return { pricing: null, source: model ? 'unknown' : 'unavailable', key: null };
}

// Clamp a token count to a finite, non-negative number. A malformed log line
// (negative split, NaN parse) must never poison a downstream sum.
function safeTokens(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

// Returns true only when the exact model has a historical estimate row.
export function isKnownModel(model) {
  const { source } = resolvePricing(model);
  return source === 'exact';
}

// Detailed variant: cost plus how the price was resolved. Prefer this in the
// pipeline so unknown-model sessions can be flagged rather than silently
// priced at Claude rates.
// perRequest: the counts are one API request, so per-request tiers (Haiku 5.5's
// long-prompt rate) can apply. Session totals never trigger a tier.
export function calculateCostDetailed(model, inputTokens, outputTokens, cacheCreation = 0, cacheRead = 0, { perRequest = false } = {}) {
  const { pricing, source } = resolvePricing(model);
  if (!pricing) return { cost: null, pricingSource: source };
  const i = safeTokens(inputTokens);
  const o = safeTokens(outputTokens);
  const cc = safeTokens(cacheCreation);
  const cr = safeTokens(cacheRead);
  const rates = perRequest && pricing.longPrompt && i + cc + cr > pricing.longPrompt.over ? pricing.longPrompt : pricing;
  const cost =
    (i / 1_000_000) * rates.input +
    (o / 1_000_000) * rates.output +
    (cc / 1_000_000) * rates.cacheCreate +
    (cr / 1_000_000) * rates.cacheRead;
  return { cost: parseFloat(cost.toFixed(6)), pricingSource: source };
}

export function calculateCost(model, inputTokens, outputTokens, cacheCreation = 0, cacheRead = 0) {
  return calculateCostDetailed(model, inputTokens, outputTokens, cacheCreation, cacheRead).cost;
}
