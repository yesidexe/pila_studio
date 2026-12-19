import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type EffortMode = 'none' | 'low' | 'high' | 'max';

export interface LLMSettings {
  apiKey: string;
  baseUrl: string;
  model: string;
  effort: EffortMode;
  sendReasoningControl: boolean;
  cacheEnabled: boolean;
  // Legacy fields kept optional only for graceful migration
  lowModel?: string;
  mediumModel?: string;
  highModel?: string;
  customReasoningEffort?: boolean;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface LLMUsage {
  promptTokens: number;
  completionTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  localCacheHit: boolean;
  model: string;
  mode: EffortMode;
}

export interface CachedReply {
  content: string;
  reasoning?: string;
  savedPromptTokens: number;
  savedCompletionTokens: number;
  createdAt: number;
}

export interface CacheStats {
  entries: number;
  localHits: number;
  totalServerCacheHitTokens: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalLocalSavedTokens: number;
}

/**
 * Immutable prefix prompt designed to stay 100% identical across all turns and effort modes
 * so DeepSeek's automatic Context Caching achieves maximal prefix cache hits.
 */
export const IMMUTABLE_SYSTEM_PROMPT = `You are a concise, mathematically rigorous Pushdown Automaton (PDA) and Formal Languages assistant inside Pila Studio.
Respond in the user's language (Spanish if asked in Spanish, English if asked in English).

PDA TECHNICAL RULES:
- Initial stack always starts with symbol "Z" (bottom of stack).
- Stack top is index 0 (leftmost char). Pushing "SZ" onto empty stack puts 'S' on top and 'Z' below. Pushing "aTb" puts 'a' on top, then 'T', then 'b'.
- Transition syntax: "from -> to : read, pop ; push". Use "λ" for empty string.
- Never put "|" or "," inside read, pop, or push; write separate transitions on separate lines.
- BREVITY & FORMATTING: Be direct, structured, and clear (no filler, no emojis, no step-by-step trace of test strings unless explicitly asked). NEVER use LaTeX delimiters (\\[, \\], \\(, \\), $) or LaTeX macros (\\mid, \\ge, \\le, \\to, \\lambda, \\varepsilon, \\{, \\}). Use clean Unicode math: L = { aⁿb | n ≥ 0 }, S → aTb | λ.

CASE A — WHEN USER GIVES A CONTEXT-FREE GRAMMAR / GLC (rules with -> or → and uppercase non-terminals like S, T, A...):
1. Pre-validation: First verify EVERY production has a SINGLE uppercase non-terminal symbol on the left-hand side (e.g., S -> aTb | b, T -> Ta | ε). If any rule has 2+ symbols or terminals on the LHS (e.g. AB -> ... or aS -> ...), STOP, explain why it is NOT a Context-Free Grammar (GLC), and do NOT emit a \`\`\`pda block.
2. Exact 3-state NPDA structure (q0, q1, q2) without infinite start loops:
   - Let S0 be the grammar's start symbol (first LHS non-terminal, usually S).
   - q0 (initial): ONLY one outgoing transition q0 -> q1 : λ, Z ; <S0>Z (e.g. λ, Z ; SZ). NEVER put "λ, λ ; S" in a loop.
   - q1 (worker): ONLY self-loops q1 -> q1:
     * One transition per production A -> α: Input = λ, Pop = A, Push = α (if α is empty/ε/λ, Push = λ).
     * One transition per distinct terminal symbol a (lowercase/digit/char appearing in RHS): Input = a, Pop = a, Push = λ.
   - q2 (dedicated final state): ONLY one incoming transition q1 -> q2 : λ, Z ; λ (works by both Final State and Empty Stack).
3. Output for Case A:
   - Write 1–2 clear summary sentences first, optionally followed by a blank line and a compact Markdown table (| Origen | Destino | Lee | Pop | Push | Regla |) if helpful.
   - Always include ONE fenced \`\`\`pda block + TEST_ACCEPT (3 valid strings) + TEST_REJECT (3 invalid strings).

CASE B — WHEN USER GIVES A LANGUAGE L = { ... } OR ASKS TO BUILD / FIX A PDA:
1. Optimal minimal states (1 state per logical phase): use the fewest states needed (e.g., q0 push, q1 pop, q2 final = 3 states for a^n b^{2n}, n > 0). Do NOT add redundant bridge states for the first symbol if phase transition already enforces n > 0, and do NOT cram distinct phases into 1-2 overloaded states.
2. Clean single label per loop: when pushing in a loop, use Pop = λ (e.g., "a, λ ; aa" instead of "a, Z ; aaZ" + "a, a ; aaa").
3. Standard stack convention: start with "Z" and close with "λ, Z ; λ" into a dedicated final state (if λ ∈ L, also add q0 -> q_final : λ, Z ; λ).
4. Output for Case B:
   - Keep explanation to 1–3 clear lines + ONE fenced \`\`\`pda block + TEST_ACCEPT (3 valid) + TEST_REJECT (3 invalid).

EXACT \`\`\`pda BLOCK FORMAT (never output XML):
\`\`\`pda
ACCEPT: final_state
STATES: q0(initial), q1, q2(final)
TRANSITIONS:
q0 -> q1 : λ, Z ; SZ
q1 -> q1 : λ, S ; aTb
q1 -> q1 : a, a ; λ
q1 -> q2 : λ, Z ; λ
TEST_ACCEPT: ab, aab, aaab
TEST_REJECT: λ, a, ba
\`\`\`
Double-check every pop/push and every test string before answering.`;

export const GENERAL_THEORY_SYSTEM_PROMPT = `You are a helpful, direct, and clear AI assistant for computer science, formal languages, automata theory, math, and programming.
Answer naturally and concisely without filler walls of text unless the user asks for a detailed explanation.
Respond in the user's language (Spanish if asked in Spanish, English if asked in English).
When writing math, never output raw LaTeX delimiters (\\[, \\], \\(, \\), $) or LaTeX macros (\\mid, \\ge, \\le, \\to, \\lambda); use clean Unicode instead (e.g. L = { aⁿbⁿ | n ≥ 1 }, S → aSb | λ).`;

export const DEFAULT_LLM_SETTINGS: LLMSettings = {
  apiKey: '',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  effort: 'low',
  sendReasoningControl: true,
  cacheEnabled: true
};

export function normalizeLoadedSettings(raw: Partial<LLMSettings>): LLMSettings {
  const migratedModel =
    raw.model?.trim() ||
    raw.highModel?.trim() ||
    raw.lowModel?.trim() ||
    DEFAULT_LLM_SETTINGS.model;

  return {
    apiKey: raw.apiKey ?? DEFAULT_LLM_SETTINGS.apiKey,
    baseUrl: raw.baseUrl?.trim() || DEFAULT_LLM_SETTINGS.baseUrl,
    model: migratedModel,
    effort: raw.effort ?? DEFAULT_LLM_SETTINGS.effort,
    sendReasoningControl:
      raw.sendReasoningControl ?? DEFAULT_LLM_SETTINGS.sendReasoningControl,
    cacheEnabled: raw.cacheEnabled ?? DEFAULT_LLM_SETTINGS.cacheEnabled
  };
}

/**
 * Resolves DeepSeek / OpenAI-compatible request parameters for the selected reasoning effort.
 * Thinking tokens count toward max_tokens, so thinking modes allocate generous budgets to prevent
 * mid-block truncation before closing ```pda fences.
 */
export function resolveModelAndParams(
  settings: LLMSettings,
  mode: EffortMode
): {
  model: string;
  maxTokens: number;
  temperature?: number;
  reasoningEffort?: EffortMode;
  thinking?: { type: 'enabled' | 'disabled' };
  modeHint: string;
} {
  const model = settings.model.trim() || DEFAULT_LLM_SETTINGS.model;
  const isLegacyReasoner = /reasoner|r1/i.test(model);
  const thinkingEnabled = mode !== 'none';

  const maxTokens =
    mode === 'none' ? 2048 : mode === 'low' ? 4096 : mode === 'high' ? 8192 : 16384;

  const temperature = !thinkingEnabled && !isLegacyReasoner ? 0.2 : undefined;

  const reasoningEffort =
    settings.sendReasoningControl && !isLegacyReasoner ? mode : undefined;
  const thinking =
    settings.sendReasoningControl && !isLegacyReasoner
      ? { type: thinkingEnabled ? ('enabled' as const) : ('disabled' as const) }
      : undefined;

  const modeHint =
    mode === 'none'
      ? '[EFFORT:NONE — concise explanation + direct PDA block]'
      : mode === 'low'
        ? '[EFFORT:LOW — clear brief explanation + verified PDA block]'
        : mode === 'high'
          ? '[EFFORT:HIGH — thorough verification of edge cases + PDA block]'
          : '[EFFORT:MAX — exhaustive formal verification + verified PDA block]';

  return { model, maxTokens, temperature, reasoningEffort, thinking, modeHint };
}

export function normalizeHistoryWindow(
  history: ChatTurn[],
  maxHistoryTurns = 6
): ChatTurn[] {
  return history.slice(-maxHistoryTurns).map((turn) => ({
    role: turn.role,
    content:
      turn.content.length > 1800
        ? `${turn.content.slice(0, 1800)}\n...(truncated)`
        : turn.content
  }));
}

export function buildMessagesForRequest(args: {
  history: ChatTurn[];
  userPrompt: string;
  currentPdaDsl: string;
  modeHint: string;
  channel?: 'pda' | 'general';
  maxHistoryTurns?: number;
}): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const recentHistory = normalizeHistoryWindow(args.history, args.maxHistoryTurns ?? 6);

  if (args.channel === 'general') {
    return [
      { role: 'system', content: GENERAL_THEORY_SYSTEM_PROMPT },
      ...recentHistory,
      { role: 'user', content: args.userPrompt.trim() }
    ];
  }

  const trailingUser = `${args.modeHint}
CURRENT_CANVAS_PDA:
${args.currentPdaDsl}

USER_REQUEST:
${args.userPrompt.trim()}`;

  return [
    { role: 'system', content: IMMUTABLE_SYSTEM_PROMPT },
    ...recentHistory,
    { role: 'user', content: trailingUser }
  ];
}

export function computeCacheKey(args: {
  baseUrl: string;
  model: string;
  mode: EffortMode;
  channel?: 'pda' | 'general';
  currentPdaDsl: string;
  userPrompt: string;
  history?: ChatTurn[];
}): string {
  const channel = args.channel ?? 'pda';
  const sysText = channel === 'general' ? GENERAL_THEORY_SYSTEM_PROMPT : IMMUTABLE_SYSTEM_PROMPT;
  const recentHistory = normalizeHistoryWindow(args.history ?? [], 6).map((t) => ({
    role: t.role,
    content: t.content.trim().replace(/\s+/g, ' ')
  }));

  const normalized = JSON.stringify({
    v: 4,
    channel,
    sysHash: crypto.createHash('sha256').update(sysText).digest('hex').slice(0, 12),
    baseUrl: args.baseUrl.trim().replace(/\/+$/, ''),
    model: args.model,
    mode: args.mode,
    pda: channel === 'general' ? '' : args.currentPdaDsl.trim(),
    history: recentHistory,
    prompt: args.userPrompt.trim().replace(/\s+/g, ' ')
  });
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export interface PersistentCacheStore {
  entries: Record<string, CachedReply>;
  stats: Omit<CacheStats, 'entries'>;
}

export class MemoryLLMCache {
  protected store: PersistentCacheStore = {
    entries: {},
    stats: {
      localHits: 0,
      totalServerCacheHitTokens: 0,
      totalPromptTokens: 0,
      totalCompletionTokens: 0,
      totalLocalSavedTokens: 0
    }
  };

  get(key: string): CachedReply | undefined {
    return this.store.entries[key];
  }

  recordLocalHit(entry: CachedReply): void {
    this.store.stats.localHits += 1;
    this.store.stats.totalLocalSavedTokens += entry.savedPromptTokens + entry.savedCompletionTokens;
  }

  set(
    key: string,
    reply: CachedReply,
    serverUsage: { promptTokens: number; completionTokens: number; cacheHitTokens: number }
  ): void {
    const keys = Object.keys(this.store.entries);
    if (keys.length >= 200) {
      keys
        .sort((a, b) => this.store.entries[a].createdAt - this.store.entries[b].createdAt)
        .slice(0, keys.length - 199)
        .forEach((k) => {
          delete this.store.entries[k];
        });
    }

    this.store.entries[key] = reply;
    this.store.stats.totalPromptTokens += serverUsage.promptTokens;
    this.store.stats.totalCompletionTokens += serverUsage.completionTokens;
    this.store.stats.totalServerCacheHitTokens += serverUsage.cacheHitTokens;
  }

  recordServerUsageOnly(serverUsage: {
    promptTokens: number;
    completionTokens: number;
    cacheHitTokens: number;
  }): void {
    this.store.stats.totalPromptTokens += serverUsage.promptTokens;
    this.store.stats.totalCompletionTokens += serverUsage.completionTokens;
    this.store.stats.totalServerCacheHitTokens += serverUsage.cacheHitTokens;
  }

  clear(): CacheStats {
    this.store.entries = {};
    return this.getStats();
  }

  getStats(): CacheStats {
    return {
      entries: Object.keys(this.store.entries).length,
      ...this.store.stats
    };
  }
}

export class DiskLLMCache extends MemoryLLMCache {
  private readonly filePath: string;

  constructor(cacheFilePath: string) {
    super();
    this.filePath = cacheFilePath;
    this.store = this.load();
  }

  private load(): PersistentCacheStore {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.entries && parsed.stats) {
          return parsed as PersistentCacheStore;
        }
      }
    } catch {
      // Ignore corrupt cache and reinitialize cleanly
    }
    return {
      entries: {},
      stats: {
        localHits: 0,
        totalServerCacheHitTokens: 0,
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
        totalLocalSavedTokens: 0
      }
    };
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.store, null, 2), 'utf8');
  }

  override recordLocalHit(entry: CachedReply): void {
    super.recordLocalHit(entry);
    this.save();
  }

  override set(
    key: string,
    reply: CachedReply,
    serverUsage: { promptTokens: number; completionTokens: number; cacheHitTokens: number }
  ): void {
    super.set(key, reply, serverUsage);
    this.save();
  }

  override recordServerUsageOnly(serverUsage: {
    promptTokens: number;
    completionTokens: number;
    cacheHitTokens: number;
  }): void {
    super.recordServerUsageOnly(serverUsage);
    this.save();
  }

  override clear(): CacheStats {
    const res = super.clear();
    this.save();
    return res;
  }
}

export interface ParsedSseDelta {
  contentDelta?: string;
  reasoningDelta?: string;
  finishReason?: string;
  errorMessage?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    cacheHitTokens: number;
    cacheMissTokens: number;
  };
}

export function parseOpenAiSseDataLine(dataPayload: string): ParsedSseDelta | null {
  const trimmed = dataPayload.trim();
  if (!trimmed || trimmed === '[DONE]') return null;

  let json: Record<string, unknown>;
  try {
    json = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return null;
  }

  const out: ParsedSseDelta = {};

  if (json.error) {
    if (typeof json.error === 'string') {
      out.errorMessage = json.error;
    } else if (typeof json.error === 'object' && json.error !== null) {
      const errObj = json.error as Record<string, unknown>;
      out.errorMessage = String(errObj.message ?? errObj.code ?? JSON.stringify(errObj));
    }
  }

  const choices = json.choices as
    | Array<{ delta?: Record<string, unknown>; finish_reason?: string | null }>
    | undefined;
  if (Array.isArray(choices) && choices[0]) {
    const first = choices[0];
    if (typeof first.finish_reason === 'string' && first.finish_reason) {
      out.finishReason = first.finish_reason;
    }
    if (first.delta) {
      const delta = first.delta;
      if (typeof delta.content === 'string') {
        out.contentDelta = delta.content;
      }
      if (typeof delta.reasoning_content === 'string') {
        out.reasoningDelta = delta.reasoning_content;
      }
    }
  }

  const usage = json.usage as Record<string, unknown> | undefined;
  if (usage) {
    const promptTokens = Number(usage.prompt_tokens ?? 0);
    const completionTokens = Number(usage.completion_tokens ?? 0);
    const promptDetails = usage.prompt_tokens_details as Record<string, unknown> | undefined;
    const cacheHitTokens = Number(
      usage.prompt_cache_hit_tokens ?? promptDetails?.cached_tokens ?? 0
    );
    const cacheMissTokens = Number(
      usage.prompt_cache_miss_tokens ?? Math.max(0, promptTokens - cacheHitTokens)
    );
    out.usage = {
      promptTokens,
      completionTokens,
      cacheHitTokens,
      cacheMissTokens
    };
  }

  return out;
}

export function formatApiHttpError(status: number, rawBody: string): string {
  let detail = rawBody.trim();
  try {
    const parsed = JSON.parse(detail) as { error?: { message?: string } | string };
    if (typeof parsed.error === 'string') {
      detail = parsed.error;
    } else if (parsed.error?.message) {
      detail = parsed.error.message;
    }
  } catch {
    // Keep raw text snippet
  }
  const cleanDetail = detail.slice(0, 280);

  if (status === 401) {
    return `API Key inválida o no autorizada (HTTP 401). Revisa tu clave en Ajustes. ${cleanDetail}`;
  }
  if (status === 402) {
    return `Saldo insuficiente en la cuenta del proveedor LLM (HTTP 402). ${cleanDetail}`;
  }
  if (status === 429) {
    return `Límite de peticiones o servidor saturado (HTTP 429). Espera unos segundos y reintenta. ${cleanDetail}`;
  }
  if (status >= 500) {
    return `El servidor del modelo tuvo un fallo temporal (HTTP ${status}). Reintenta en unos segundos. ${cleanDetail}`;
  }
  return `Error HTTP ${status}: ${cleanDetail}`;
}
