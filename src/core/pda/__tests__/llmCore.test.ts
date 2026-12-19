import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildMessagesForRequest,
  computeCacheKey,
  DEFAULT_LLM_SETTINGS,
  DiskLLMCache,
  formatApiHttpError,
  IMMUTABLE_SYSTEM_PROMPT,
  MemoryLLMCache,
  normalizeLoadedSettings,
  parseOpenAiSseDataLine,
  resolveModelAndParams
} from '../../../../electron/llmCore';

describe('LLM core caching, modes, and SSE parsing', () => {
  it('keeps system prompt prefix invariant and routes DeepSeek reasoning_effort + thinking', () => {
    const none = resolveModelAndParams(DEFAULT_LLM_SETTINGS, 'none');
    const low = resolveModelAndParams(DEFAULT_LLM_SETTINGS, 'low');
    const high = resolveModelAndParams(DEFAULT_LLM_SETTINGS, 'high');
    const max = resolveModelAndParams(DEFAULT_LLM_SETTINGS, 'max');

    expect(none.model).toBe('deepseek-flash');
    expect(none.thinking).toEqual({ type: 'disabled' });
    expect(none.reasoningEffort).toBe('none');
    expect(none.temperature).toBe(0.2);
    expect(none.maxTokens).toBe(2048);
    expect(low.maxTokens).toBe(4096);

    expect(high.thinking).toEqual({ type: 'enabled' });
    expect(high.reasoningEffort).toBe('high');
    expect(high.temperature).toBeUndefined();
    expect(max.maxTokens).toBeGreaterThan(high.maxTokens);
    expect(high.maxTokens).toBeGreaterThan(low.maxTokens);

    const mNone = buildMessagesForRequest({
      history: [],
      userPrompt: 'S -> aSb | λ',
      currentPdaDsl: 'EMPTY_PDA',
      modeHint: none.modeHint
    });
    const mMax = buildMessagesForRequest({
      history: [],
      userPrompt: 'S -> aSb | λ',
      currentPdaDsl: 'EMPTY_PDA',
      modeHint: max.modeHint
    });

    expect(mNone[0].content).toBe(IMMUTABLE_SYSTEM_PROMPT);
    expect(mMax[0].content).toBe(IMMUTABLE_SYSTEM_PROMPT);
    expect(IMMUTABLE_SYSTEM_PROMPT).not.toContain('JFLAP 7.1');
    expect(IMMUTABLE_SYSTEM_PROMPT).toContain('CASE A');
    expect(IMMUTABLE_SYSTEM_PROMPT).toContain('CASE B');
    expect(IMMUTABLE_SYSTEM_PROMPT).toContain('q0 -> q1 : λ, Z ; <S0>Z');

    // General chat channel sends user text cleanly without PDA block hints
    const mGen = buildMessagesForRequest({
      history: [],
      userPrompt: 'hola',
      currentPdaDsl: 'EMPTY_PDA',
      modeHint: none.modeHint,
      channel: 'general'
    });
    expect(mGen[1].content).toBe('hola');
    expect(mGen[0].content).not.toContain('PDA block');

    // Migrates legacy model fields gracefully
    const migrated = normalizeLoadedSettings({
      highModel: 'deepseek-v4-pro'
    });
    expect(migrated.model).toBe('deepseek-v4-pro');
    expect(migrated.effort).toBe('low');

    // Legacy deepseek-reasoner does not send incompatible reasoning_effort or temperature
    const legacyReasoner = resolveModelAndParams(
      { ...DEFAULT_LLM_SETTINGS, model: 'deepseek-reasoner' },
      'none'
    );
    expect(legacyReasoner.reasoningEffort).toBeUndefined();
    expect(legacyReasoner.thinking).toBeUndefined();
    expect(legacyReasoner.temperature).toBeUndefined();

    // MemoryLLMCache works purely in RAM without touching disk
    const memCache = new MemoryLLMCache();
    memCache.set(
      'k1',
      { content: 'ok', savedPromptTokens: 100, savedCompletionTokens: 50, createdAt: 1 },
      { promptTokens: 100, completionTokens: 50, cacheHitTokens: 80 }
    );
    const memHit = memCache.get('k1');
    expect(memHit?.content).toBe('ok');
    memCache.recordLocalHit(memHit!);
    expect(memCache.getStats().localHits).toBe(1);
    expect(memCache.getStats().totalLocalSavedTokens).toBe(150);
  });

  it('includes conversation history in cache keys so follow-up turns never collide', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pila-studio-cache-'));
    const cacheFile = path.join(tmpDir, 'cache.json');
    const cache = new DiskLLMCache(cacheFile);

    const key = computeCacheKey({
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      mode: 'low',
      currentPdaDsl: 'EMPTY_PDA',
      userPrompt: 'S ->   aSb | λ'
    });

    const sameNormalizedKey = computeCacheKey({
      baseUrl: 'https://api.deepseek.com/',
      model: 'deepseek-flash',
      mode: 'low',
      currentPdaDsl: 'EMPTY_PDA',
      userPrompt: 'S -> aSb | λ',
      history: []
    });
    expect(key).toBe(sameNormalizedKey);

    const followUpKey = computeCacheKey({
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      mode: 'low',
      currentPdaDsl: 'EMPTY_PDA',
      userPrompt: 'S -> aSb | λ',
      history: [
        { role: 'user', content: 'Hola' },
        { role: 'assistant', content: '¿Qué lenguaje deseas construir?' }
      ]
    });
    expect(followUpKey).not.toBe(key);

    cache.set(
      key,
      { content: 'ok', savedPromptTokens: 400, savedCompletionTokens: 120, createdAt: Date.now() },
      { promptTokens: 400, completionTokens: 120, cacheHitTokens: 320 }
    );

    const reloaded = new DiskLLMCache(cacheFile);
    const hit = reloaded.get(key);
    expect(hit?.content).toBe('ok');
    reloaded.recordLocalHit(hit!);

    const stats = reloaded.getStats();
    expect(stats.localHits).toBe(1);
    expect(stats.totalServerCacheHitTokens).toBe(320);
    expect(stats.totalLocalSavedTokens).toBe(520);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('parses DeepSeek SSE reasoning_content, content, mid-stream errors, and HTTP error messages', () => {
    const r = parseOpenAiSseDataLine(
      JSON.stringify({ choices: [{ delta: { reasoning_content: 'step 1' } }] })
    );
    expect(r?.reasoningDelta).toBe('step 1');

    const c = parseOpenAiSseDataLine(
      JSON.stringify({
        choices: [{ delta: { content: 'hello' }, finish_reason: 'stop' }],
        usage: {
          prompt_tokens: 500,
          completion_tokens: 100,
          prompt_cache_hit_tokens: 420,
          prompt_cache_miss_tokens: 80
        }
      })
    );
    expect(c?.contentDelta).toBe('hello');
    expect(c?.finishReason).toBe('stop');
    expect(c?.usage?.cacheHitTokens).toBe(420);
    expect(c?.usage?.cacheMissTokens).toBe(80);

    const errDelta = parseOpenAiSseDataLine(
      JSON.stringify({ error: { message: 'Context limit exceeded' } })
    );
    expect(errDelta?.errorMessage).toBe('Context limit exceeded');

    expect(formatApiHttpError(401, '{"error":{"message":"Invalid key"}}')).toContain('401');
    expect(formatApiHttpError(429, 'Too many requests')).toContain('429');
  });
});
