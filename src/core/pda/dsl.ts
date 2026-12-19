import { applyLayoutAlgorithm } from './layout';
import { AcceptanceMode, PDAAutomaton, PDAState, PDATransition } from './types';

export interface CompactPDASpec {
  acceptance: AcceptanceMode;
  automaton: PDAAutomaton;
  tests?: {
    accept: string[];
    reject: string[];
  };
}

function normalizeEmptySymbol(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    trimmed === 'λ' ||
    trimmed === 'ε' ||
    trimmed.toLowerCase() === 'lambda' ||
    trimmed.toLowerCase() === 'epsilon'
  ) {
    return '';
  }
  return trimmed;
}

/**
 * Serializes the current canvas PDA into a token-minimal compact DSL for LLM context.
 * Saves ~75-85% tokens compared to sending raw .jff XML.
 */
export function automatonToCompactDsl(
  automaton: PDAAutomaton,
  acceptance: AcceptanceMode = 'final_state'
): string {
  if (automaton.states.length === 0) {
    return 'EMPTY_PDA';
  }
  const byId = new Map<number, PDAState>(automaton.states.map((s) => [s.id, s]));
  const stateTokens = automaton.states.map((s) => {
    const flags: string[] = [];
    if (s.initial) flags.push('initial');
    if (s.final) flags.push('final');
    return flags.length > 0 ? `${s.name}(${flags.join(',')})` : s.name;
  });

  const transLines = automaton.transitions.map((t) => {
    const from = byId.get(t.from)?.name ?? `q${t.from}`;
    const to = byId.get(t.to)?.name ?? `q${t.to}`;
    const r = t.read || 'λ';
    const p = t.pop || 'λ';
    const u = t.push || 'λ';
    return `${from} -> ${to} : ${r}, ${p} ; ${u}`;
  });

  return [
    `ACCEPT: ${acceptance}`,
    `STATES: ${stateTokens.join(', ')}`,
    'TRANSITIONS:',
    ...(transLines.length > 0 ? transLines : ['(none)'])
  ].join('\n');
}

/**
 * Extracts raw ```pda block text (even if the closing fence was truncated), or null if absent.
 */
export function extractRawPdaFence(content: string): string | null {
  const closedMatch = content.match(/```(?:pda|pila-pda)\s*\n([\s\S]*?)```/i);
  if (closedMatch) return closedMatch[1].trim();

  const openOnlyMatch = content.match(/```(?:pda|pila-pda)\s*\n([\s\S]+)$/i);
  if (openOnlyMatch) return openOnlyMatch[1].trim();

  const genericWithKeywords = content.match(/```\s*\n([\s\S]*?STATES\s*:[\s\S]*?)(?:```|$)/i);
  if (genericWithKeywords) return genericWithKeywords[1].trim();

  return null;
}

/**
 * Extracts and parses a ```pda ... ``` block (or compact DSL) from an LLM response
 * into a ready-to-render PDAAutomaton with auto-calculated coordinates.
 */
export function parseCompactPdaBlock(content: string): CompactPDASpec | null {
  const fencedBody = extractRawPdaFence(content);
  const body = fencedBody ?? content;

  if (!/STATES\s*:/i.test(body) || !/TRANSITIONS\s*:/i.test(body)) {
    return null;
  }

  let acceptance: AcceptanceMode = 'final_state';
  const acceptMatch = body.match(/ACCEPT\s*:\s*(final_state|empty_stack)/i);
  if (acceptMatch) {
    acceptance = acceptMatch[1].toLowerCase() as AcceptanceMode;
  }

  const statesMatch = body.match(/STATES\s*:\s*(.+)/i);
  if (!statesMatch) return null;

  const states: PDAState[] = [];
  const nameToId = new Map<string, number>();

  // Split by comma outside parentheses
  const rawStateEntries = statesMatch[1]
    .split(/,(?![^(]*\))/)
    .map((s) => s.trim())
    .filter(Boolean);

  rawStateEntries.forEach((entry, idx) => {
    const m = entry.match(/^([^\s(),:;→>-]+)(?:\(([^)]*)\))?$/);
    if (!m) return;
    const name = m[1];
    const flags = (m[2] || '')
      .toLowerCase()
      .split(',')
      .map((f) => f.trim());
    const id = idx;
    nameToId.set(name, id);
    states.push({
      id,
      name,
      x: 120 + idx * 110,
      y: 200,
      initial: flags.includes('initial') || flags.includes('start'),
      final: flags.includes('final') || flags.includes('accept')
    });
  });

  if (states.length === 0) return null;
  if (!states.some((s) => s.initial)) {
    states[0].initial = true;
  }

  const transitionsSection = body.split(/TRANSITIONS\s*:/i)[1] ?? '';
  const transitions: PDATransition[] = [];
  const acceptTests: string[] = [];
  const rejectTests: string[] = [];

  for (const rawLine of transitionsSection.split('\n')) {
    const line = rawLine.trim().replace(/^[-*]\s*/, '');
    if (!line || line === '(none)' || line.startsWith('```')) continue;

    const testAcc = line.match(/^TEST_ACCEPT\s*:\s*(.*)$/i);
    if (testAcc) {
      acceptTests.push(
        ...testAcc[1]
          .split(',')
          .map((x) => normalizeEmptySymbol(x))
      );
      continue;
    }

    const testRej = line.match(/^TEST_REJECT\s*:\s*(.*)$/i);
    if (testRej) {
      rejectTests.push(
        ...testRej[1]
          .split(',')
          .map((x) => normalizeEmptySymbol(x))
      );
      continue;
    }

    // Format: q0 -> q1 : a, Z ; aZ (supports Unicode state names like q₀, q_f)
    const tm = line.match(
      /^([^\s(),:;→>-]+)\s*(?:->|→)\s*([^\s(),:;→>-]+)\s*:\s*([^,;]+)\s*,\s*([^;]+)\s*;\s*(.+)$/
    );
    if (!tm) continue;

    const fromName = tm[1].trim();
    const toName = tm[2].trim();

    let fromId = nameToId.get(fromName);
    if (fromId === undefined) {
      fromId = states.length;
      nameToId.set(fromName, fromId);
      states.push({ id: fromId, name: fromName, x: 120 + fromId * 100, y: 200 });
    }
    let toId = nameToId.get(toName);
    if (toId === undefined) {
      toId = states.length;
      nameToId.set(toName, toId);
      states.push({ id: toId, name: toName, x: 120 + toId * 100, y: 200 });
    }

    transitions.push({
      id: `dsl-t-${transitions.length + 1}`,
      from: fromId,
      to: toId,
      read: normalizeEmptySymbol(tm[3]),
      pop: normalizeEmptySymbol(tm[4]),
      push: normalizeEmptySymbol(tm[5])
    });
  }

  const laidOut = applyLayoutAlgorithm({ states, transitions, notes: [] }, 'layered');

  return {
    acceptance,
    automaton: laidOut,
    tests:
      acceptTests.length > 0 || rejectTests.length > 0
        ? { accept: acceptTests, reject: rejectTests }
        : undefined
  };
}
