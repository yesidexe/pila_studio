import { describe, expect, it } from 'vitest';
import { SAMPLE_PDAS } from '../examples';
import {
  advanceStepSimulation,
  createInitialConfigurations,
  detectNondeterministicStates,
  fastRun,
  findLambdaTransitions,
  multipleRun,
  stackPop,
  stackPush
} from '../simulator';

describe('PDA stack and simulator', () => {
  it('pushes and pops with index 0 as top of stack', () => {
    let stack = 'Z';
    stack = stackPop(stack, 'Z')!;
    expect(stack).toBe('');
    stack = stackPush(stack, 'AZ');
    expect(stack).toBe('AZ');
    stack = stackPop(stack, 'A')!;
    expect(stack).toBe('Z');
    stack = stackPush(stack, 'BA');
    expect(stack).toBe('BAZ');
    expect(stackPop(stack, 'C')).toBeNull();
  });

  it('simulates a^n b^n accurately with fastRun and multipleRun', () => {
    const pda = SAMPLE_PDAS[0].automaton;
    const results = multipleRun(pda, ['', 'ab', 'aabb', 'aaabbb', 'a', 'abb', 'aab', 'ba'], 'final_state');

    expect(results.map((r) => r.result.accepted)).toEqual([
      false,
      true,
      true,
      true,
      false,
      false,
      false,
      false
    ]);

    const trace = results[2].result.acceptingTrace;
    expect(trace.length).toBeGreaterThan(0);
    expect(trace[0].stack).toBe('Z');
    expect(trace[trace.length - 1].status).toBe('accept');
  });

  it('simulates nondeterministic w w^R palindromes with step-with-closure', () => {
    const pda = SAMPLE_PDAS[1].automaton;
    const run = multipleRun(pda, ['', 'aa', 'abba', 'aba', 'abab', 'baab'], 'final_state');
    expect(run.map((r) => r.result.accepted)).toEqual([true, true, true, false, false, true]);

    // Step with closure from initial state should immediately enter q0 and q1 via (λ, λ ; λ)
    const initialClosure = createInitialConfigurations(pda, 'aa', 'final_state', true);
    expect(initialClosure.map((c) => c.stateId)).toEqual([0, 1]);

    // Advance one step on "aa": q0 pushes 'a', q1 transitions via (λ, Z ; Z) to q2
    const step1 = advanceStepSimulation(pda, initialClosure, true);
    expect(step1.nextConfigs.some((c) => c.stateId === 0 && c.stack === 'aZ')).toBe(true);
    expect(step1.nextConfigs.some((c) => c.stateId === 2 && c.unprocessedInput === 'aa')).toBe(true);

    // Step 2: q2 has no outgoing transitions -> marked reject
    const step2 = advanceStepSimulation(pda, step1.nextConfigs, true);
    expect(step2.nextConfigs.some((c) => c.stateId === 2 && c.status === 'reject')).toBe(true);
  });

  it('supports empty_stack acceptance mode', () => {
    const emptyStackPda = {
      states: [
        { id: 0, name: 'q0', x: 100, y: 100, initial: true },
        { id: 1, name: 'q1', x: 250, y: 100 }
      ],
      transitions: [
        { id: 't1', from: 0, to: 0, read: 'a', pop: 'Z', push: 'AZ' },
        { id: 't2', from: 0, to: 0, read: 'a', pop: 'A', push: 'AA' },
        { id: 't3', from: 0, to: 1, read: 'b', pop: 'A', push: '' },
        { id: 't4', from: 1, to: 1, read: 'b', pop: 'A', push: '' },
        { id: 't5', from: 1, to: 1, read: '', pop: 'Z', push: '' }
      ],
      notes: []
    };

    expect(fastRun(emptyStackPda, 'aabb', 'empty_stack').accepted).toBe(true);
    expect(fastRun(emptyStackPda, 'aab', 'empty_stack').accepted).toBe(false);
    expect(fastRun(emptyStackPda, 'aabb', 'final_state').accepted).toBe(false);
  });

  it('detects nondeterministic states and pure lambda transitions', () => {
    const pda = SAMPLE_PDAS[1].automaton;
    const nondet = detectNondeterministicStates(pda);
    expect(nondet.map((s) => s.name)).toContain('q0');

    const lambdas = findLambdaTransitions(pda);
    expect(lambdas.map((t) => t.id)).toEqual(['w7']);
  });
});
