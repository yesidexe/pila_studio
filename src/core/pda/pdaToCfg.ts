import { GrammarProduction, PDAAutomaton, PDAToCFGResult, PDATransition } from './types';

function tripleKey(pName: string, symbol: string, qName: string): string {
  return `(${pName},${symbol},${qName})`;
}

/**
 * Converts a Pushdown Automaton to a Context-Free Grammar using standard
 * triple-construction preconditions and reachability pruning:
 * 1. Exactly one final state.
 * 2. All transitions entering the final state pop only "Z".
 * 3. Every transition pops 1 symbol and pushes either 0 or 2 symbols.
 */
export function convertPdaToCfg(automaton: PDAAutomaton): PDAToCFGResult {
  const finalStates = automaton.states.filter((s) => s.final);
  if (finalStates.length !== 1) {
    return {
      ok: false,
      errorTitle: 'Final State Error',
      errorMessage: 'There must be exactly one final state!',
      highlightedStateIds: finalStates.map((s) => s.id)
    };
  }

  const finalState = finalStates[0];
  const initialState = automaton.states.find((s) => s.initial);
  if (!initialState) {
    return {
      ok: false,
      errorTitle: 'Initial State Error',
      errorMessage: 'There must be an initial state!'
    };
  }

  const toFinal = automaton.transitions.filter((t) => t.to === finalState.id);
  const badFinalTransitions = toFinal.filter((t) => t.pop !== 'Z');
  if (badFinalTransitions.length > 0) {
    return {
      ok: false,
      errorTitle: 'Final Transitions Error',
      errorMessage: "Transitions to final must pop only 'Z'.",
      highlightedTransitionIds: badFinalTransitions.map((t) => t.id)
    };
  }

  const badShapeTransitions: PDATransition[] = automaton.transitions.filter(
    (t) => t.pop.length !== 1 || (t.push.length !== 0 && t.push.length !== 2)
  );
  if (badShapeTransitions.length > 0) {
    return {
      ok: false,
      errorTitle: 'Transitions Error',
      errorMessage: 'Transitions must pop 1 and push 0 or 2.',
      highlightedTransitionIds: badShapeTransitions.map((t) => t.id)
    };
  }

  const stateName = new Map(automaton.states.map((s) => [s.id, s.name]));
  const rawProductions: GrammarProduction[] = [];

  for (const t of automaton.transitions) {
    const p = stateName.get(t.from)!;
    const q = stateName.get(t.to)!;
    const a = t.read;
    const X = t.pop;

    if (t.push.length === 0) {
      rawProductions.push({
        lhs: tripleKey(p, X, q),
        rhs: a
      });
    } else if (t.push.length === 2) {
      const Y = t.push[0];
      const Z2 = t.push[1];
      for (const rk of automaton.states) {
        for (const rm of automaton.states) {
          rawProductions.push({
            lhs: tripleKey(p, X, rk.name),
            rhs: `${a}${tripleKey(q, Y, rm.name)}${tripleKey(rm.name, Z2, rk.name)}`
          });
        }
      }
    }
  }

  // Purge non-generating & unreachable triple variables (classic CFG cleanup)
  const startTriple = tripleKey(initialState.name, 'Z', finalState.name);
  const generating = new Set<string>();
  let changed = true;
  const triplePattern = /\([^,()]+,[^,()]+,[^,()]+\)/g;

  while (changed) {
    changed = false;
    for (const prod of rawProductions) {
      if (generating.has(prod.lhs)) continue;
      const refs = prod.rhs.match(triplePattern) ?? [];
      if (refs.every((r) => generating.has(r))) {
        generating.add(prod.lhs);
        changed = true;
      }
    }
  }

  const genProductions = rawProductions.filter((prod) => {
    if (!generating.has(prod.lhs)) return false;
    const refs = prod.rhs.match(triplePattern) ?? [];
    return refs.every((r) => generating.has(r));
  });

  const reachable = new Set<string>([startTriple]);
  const queue = [startTriple];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const prod of genProductions) {
      if (prod.lhs !== cur) continue;
      const refs = prod.rhs.match(triplePattern) ?? [];
      for (const ref of refs) {
        if (!reachable.has(ref)) {
          reachable.add(ref);
          queue.push(ref);
        }
      }
    }
  }

  const filtered = genProductions.filter((p) => reachable.has(p.lhs));

  // Map triples to single-letter variables (S for start triple, then A..Z skipping S)
  const varMap = new Map<string, string>();
  varMap.set(startTriple, 'S');
  const pool = 'ABCDEFGHIJKLMNOPQRTUVWXYZ'.split('');
  let poolIdx = 0;

  const getVar = (triple: string): string => {
    const existing = varMap.get(triple);
    if (existing) return existing;
    const label = poolIdx < pool.length ? pool[poolIdx++] : `V${poolIdx++}`;
    varMap.set(triple, label);
    return label;
  };

  const productions = filtered.map((prod) => ({
    lhs: getVar(prod.lhs),
    rhs: prod.rhs.replace(triplePattern, (m) => getVar(m))
  }));

  return { ok: true, productions };
}
