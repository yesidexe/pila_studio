import { describe, expect, it } from 'vitest';
import { automatonToCompactDsl, extractRawPdaFence, parseCompactPdaBlock } from '../dsl';
import { SAMPLE_PDAS } from '../examples';
import { fastRun } from '../simulator';

describe('Compact PDA DSL for LLM', () => {
  it('serializes automaton to token-compact DSL and parses LLM pda block cleanly', () => {
    const dsl = automatonToCompactDsl(SAMPLE_PDAS[0].automaton, 'final_state');
    expect(dsl).toContain('q0(initial)');
    expect(dsl).toContain('q3(final)');
    expect(dsl).toContain('q2 -> q3 : λ, Z ; λ');

    const llmReply = `Aquí tienes el PDA para $L = \\{a^n b^n \\mid n \\ge 1\\}$:
\`\`\`pda
ACCEPT: final_state
STATES: q0(initial), q1, q2, q3(final)
TRANSITIONS:
q0 -> q1 : a, Z ; AZ
q1 -> q1 : a, A ; AA
q1 -> q2 : b, A ; λ
q2 -> q2 : b, A ; λ
q2 -> q3 : λ, Z ; λ
TEST_ACCEPT: ab, aabb
TEST_REJECT: a, b, ba
\`\`\``;

    const parsed = parseCompactPdaBlock(llmReply);
    expect(parsed).not.toBeNull();
    expect(parsed!.acceptance).toBe('final_state');
    expect(parsed!.automaton.states).toHaveLength(4);
    expect(parsed!.automaton.transitions).toHaveLength(5);
    expect(parsed!.tests?.accept).toEqual(['ab', 'aabb']);
    expect(parsed!.tests?.reject).toEqual(['a', 'b', 'ba']);

    expect(fastRun(parsed!.automaton, 'aabb', parsed!.acceptance).accepted).toBe(true);
    expect(fastRun(parsed!.automaton, 'aba', parsed!.acceptance).accepted).toBe(false);
  });

  it('supports Unicode subscript state names like q₀ and q₁ in DSL blocks', () => {
    const unicodeReply = `\`\`\`pda
ACCEPT: final_state
STATES: q₀(initial), q₁(final)
TRANSITIONS:
q₀ -> q₁ : a, Z ; λ
\`\`\``;
    const parsed = parseCompactPdaBlock(unicodeReply);
    expect(parsed).not.toBeNull();
    expect(parsed!.automaton.states.map((s) => s.name)).toEqual(['q₀', 'q₁']);
    expect(fastRun(parsed!.automaton, 'a', 'final_state').accepted).toBe(true);
  });

  it('recovers truncated pda blocks missing the closing fence', () => {
    const truncated = `Explicación breve\n\`\`\`pda\nSTATES: q0(initial), q1(final)\nTRANSITIONS:\nq0 -> q1 : a, Z ; λ`;
    expect(extractRawPdaFence(truncated)).toContain('STATES:');
    const parsed = parseCompactPdaBlock(truncated);
    expect(parsed).not.toBeNull();
    expect(parsed!.automaton.transitions).toHaveLength(1);
  });
});
