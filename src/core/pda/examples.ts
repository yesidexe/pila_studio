import { AcceptanceMode, PDAAutomaton } from './types';

export interface SamplePDA {
  id: string;
  name: string;
  description: string;
  acceptance: AcceptanceMode;
  automaton: PDAAutomaton;
}

export const SAMPLE_PDAS: SamplePDA[] = [
  {
    id: 'anbn',
    name: 'L = { aⁿbⁿ | n ≥ 1 }',
    description: 'Pushes A for each a, pops A for each b, accepts on Z at q3.',
    acceptance: 'final_state',
    automaton: {
      states: [
        { id: 0, name: 'q0', x: 110, y: 190, initial: true },
        { id: 1, name: 'q1', x: 280, y: 190 },
        { id: 2, name: 'q2', x: 450, y: 190 },
        { id: 3, name: 'q3', x: 610, y: 190, final: true }
      ],
      transitions: [
        { id: 't1', from: 0, to: 1, read: 'a', pop: 'Z', push: 'AZ' },
        { id: 't2', from: 1, to: 1, read: 'a', pop: 'A', push: 'AA' },
        { id: 't3', from: 1, to: 2, read: 'b', pop: 'A', push: '' },
        { id: 't4', from: 2, to: 2, read: 'b', pop: 'A', push: '' },
        { id: 't5', from: 2, to: 3, read: '', pop: 'Z', push: '' }
      ],
      notes: []
    }
  },
  {
    id: 'wwr',
    name: 'L = { w wᴿ | w ∈ {a,b}* }',
    description: 'Nondeterministic even-length palindromes over {a, b}.',
    acceptance: 'final_state',
    automaton: {
      states: [
        { id: 0, name: 'q0', x: 150, y: 200, initial: true },
        { id: 1, name: 'q1', x: 350, y: 200 },
        { id: 2, name: 'q2', x: 540, y: 200, final: true }
      ],
      transitions: [
        { id: 'w1', from: 0, to: 0, read: 'a', pop: 'Z', push: 'aZ' },
        { id: 'w2', from: 0, to: 0, read: 'b', pop: 'Z', push: 'bZ' },
        { id: 'w3', from: 0, to: 0, read: 'a', pop: 'a', push: 'aa' },
        { id: 'w4', from: 0, to: 0, read: 'a', pop: 'b', push: 'ab' },
        { id: 'w5', from: 0, to: 0, read: 'b', pop: 'a', push: 'ba' },
        { id: 'w6', from: 0, to: 0, read: 'b', pop: 'b', push: 'bb' },
        { id: 'w7', from: 0, to: 1, read: '', pop: '', push: '' },
        { id: 'w8', from: 1, to: 1, read: 'a', pop: 'a', push: '' },
        { id: 'w9', from: 1, to: 1, read: 'b', pop: 'b', push: '' },
        { id: 'w10', from: 1, to: 2, read: '', pop: 'Z', push: 'Z' }
      ],
      notes: []
    }
  }
];
