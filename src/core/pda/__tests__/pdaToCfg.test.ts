import { describe, expect, it } from 'vitest';
import { convertPdaToCfg } from '../pdaToCfg';
import { PDAAutomaton } from '../types';

describe('PDA to CFG converter', () => {
  it('validates structural preconditions before converting', () => {
    const noFinal: PDAAutomaton = {
      states: [{ id: 0, name: 'q0', x: 0, y: 0, initial: true }],
      transitions: [],
      notes: []
    };
    expect(convertPdaToCfg(noFinal).ok).toBe(false);

    const validShape: PDAAutomaton = {
      states: [
        { id: 0, name: 'q0', x: 100, y: 100, initial: true },
        { id: 1, name: 'q1', x: 250, y: 100, final: true }
      ],
      transitions: [
        { id: 't1', from: 0, to: 0, read: 'a', pop: 'Z', push: 'AZ' },
        { id: 't2', from: 0, to: 0, read: 'a', pop: 'A', push: 'AA' },
        { id: 't3', from: 0, to: 0, read: 'b', pop: 'A', push: '' },
        { id: 't4', from: 0, to: 1, read: '', pop: 'Z', push: '' }
      ],
      notes: []
    };

    const res = convertPdaToCfg(validShape);
    expect(res.ok).toBe(true);
    expect(res.productions?.some((p) => p.lhs === 'S')).toBe(true);
  });
});
