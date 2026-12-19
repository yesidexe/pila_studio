import { describe, expect, it } from 'vitest';
import { SAMPLE_PDAS } from '../examples';
import { parseJffXml, serializeJffXml } from '../jffXml';

describe('Pila Studio .jff XML round-trip', () => {
  it('serializes and parses states, transitions, control points, labels, and notes losslessly', () => {
    const original = {
      ...SAMPLE_PDAS[0].automaton,
      states: SAMPLE_PDAS[0].automaton.states.map((s, idx) =>
        idx === 0 ? { ...s, label: 'Start here & test <1>' } : s
      ),
      transitions: SAMPLE_PDAS[0].automaton.transitions.map((t, idx) =>
        idx === 1 ? { ...t, controlX: 280, controlY: 95 } : t
      ),
      notes: [{ id: 'n1', text: 'Push A for each a', x: 60, y: 40 }]
    };

    const xml = serializeJffXml(original);
    expect(xml).toContain('<type>pda</type>');
    expect(xml).toContain('<initial/>');
    expect(xml).toContain('<final/>');
    expect(xml).toContain('<read/>');
    expect(xml).toContain('<push/>');
    expect(xml).toContain('<controlx>280</controlx>');

    const parsed = parseJffXml(xml);
    expect(parsed.states).toHaveLength(original.states.length);
    expect(parsed.states[0].label).toBe('Start here & test <1>');
    expect(parsed.states[0].initial).toBe(true);
    expect(parsed.states[3].final).toBe(true);
    expect(parsed.transitions).toHaveLength(original.transitions.length);
    expect(parsed.transitions[1].controlX).toBe(280);
    expect(parsed.transitions[1].controlY).toBe(95);
    expect(parsed.transitions[4].read).toBe('');
    expect(parsed.transitions[4].pop).toBe('Z');
    expect(parsed.transitions[4].push).toBe('');
    expect(parsed.notes).toHaveLength(1);
    expect(parsed.notes[0].text).toBe('Push A for each a');
  });

  it('rejects non-PDA .jff files clearly', () => {
    const faXml = '<?xml version="1.0"?><structure><type>fa</type><automaton></automaton></structure>';
    expect(() => parseJffXml(faXml)).toThrow(/Unsupported \.jff file type "fa"/);
  });
});
