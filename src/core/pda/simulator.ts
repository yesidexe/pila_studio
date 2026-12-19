import {
  AcceptanceMode,
  FastRunResult,
  PDAAutomaton,
  PDAConfiguration,
  PDAState,
  PDATransition
} from './types';

let configCounter = 0;

function nextConfigId(): string {
  configCounter += 1;
  return `cfg-${configCounter}`;
}

/**
 * Push a string onto the stack with index 0 as the stack top,
 * with index 0 representing the top of stack.
 */
export function stackPush(stack: string, toPush: string): string {
  if (!toPush) return stack;
  return `${toPush}${stack}`;
}

/**
 * Pop a prefix string from the top of the stack (index 0).
 * Returns the remaining stack if matched, or null if the stack top does not match.
 */
export function stackPop(stack: string, toPop: string): string | null {
  if (!toPop) return stack;
  if (!stack.startsWith(toPop)) return null;
  return stack.slice(toPop.length);
}

/**
 * Checks for pure empty transitions (read='', pop='', push=''):
 * a PDA transition is a pure lambda transition only when read, pop, and push are all empty.
 */
export function isLambdaTransition(t: PDATransition): boolean {
  return t.read === '' && t.pop === '' && t.push === '';
}

/**
 * Computes the lambda-closure of a state using pure (lambda, lambda ; lambda) transitions.
 */
export function getClosure(automaton: PDAAutomaton, startStateId: number): number[] {
  const visited = new Set<number>([startStateId]);
  const queue: number[] = [startStateId];
  const ordered: number[] = [startStateId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    for (const t of automaton.transitions) {
      if (t.from === currentId && isLambdaTransition(t) && !visited.has(t.to)) {
        visited.add(t.to);
        queue.push(t.to);
        ordered.push(t.to);
      }
    }
  }
  return ordered;
}

export function isConfigurationAccepted(
  automaton: PDAAutomaton,
  config: Pick<PDAConfiguration, 'stateId' | 'unprocessedInput' | 'stack' | 'acceptanceMode'>
): boolean {
  if (config.unprocessedInput.length > 0) {
    return false;
  }
  if (config.acceptanceMode === 'empty_stack') {
    return config.stack.length === 0;
  }
  const state = automaton.states.find((s) => s.id === config.stateId);
  return Boolean(state?.final);
}

export function createInitialConfigurations(
  automaton: PDAAutomaton,
  input: string,
  acceptanceMode: AcceptanceMode,
  withClosure: boolean,
  initialStackSymbol = 'Z'
): PDAConfiguration[] {
  const initialState = automaton.states.find((s) => s.initial);
  if (!initialState) return [];

  const startStateIds = withClosure ? getClosure(automaton, initialState.id) : [initialState.id];

  return startStateIds.map((stateId) => {
    const base: PDAConfiguration = {
      id: nextConfigId(),
      stateId,
      parentId: null,
      input,
      unprocessedInput: input,
      stack: initialStackSymbol,
      status: 'normal',
      acceptanceMode
    };
    if (isConfigurationAccepted(automaton, base)) {
      base.status = 'accept';
    }
    return base;
  });
}

export function stepConfiguration(
  automaton: PDAAutomaton,
  config: PDAConfiguration,
  withClosure: boolean
): PDAConfiguration[] {
  const results: PDAConfiguration[] = [];
  const outgoing = automaton.transitions.filter((t) => t.from === config.stateId);

  for (const t of outgoing) {
    if (t.read.length > 0 && !config.unprocessedInput.startsWith(t.read)) {
      continue;
    }
    const poppedStack = stackPop(config.stack, t.pop);
    if (poppedStack === null) {
      continue;
    }

    const nextUnprocessed = config.unprocessedInput.slice(t.read.length);
    const nextStack = stackPush(poppedStack, t.push);
    const destStateIds = withClosure ? getClosure(automaton, t.to) : [t.to];

    for (const destStateId of destStateIds) {
      const nextCfg: PDAConfiguration = {
        id: nextConfigId(),
        stateId: destStateId,
        parentId: config.id,
        input: config.input,
        unprocessedInput: nextUnprocessed,
        stack: nextStack,
        status: 'normal',
        acceptanceMode: config.acceptanceMode,
        viaTransitionId: t.id
      };
      if (isConfigurationAccepted(automaton, nextCfg)) {
        nextCfg.status = 'accept';
      }
      results.push(nextCfg);
    }
  }

  return results;
}

/**
 * Advances one round of interactive step simulation, keeping frozen and already-accepted
 * configurations, clearing previous rejects, expanding normal ones, and marking dead ends red.
 */
export function advanceStepSimulation(
  automaton: PDAAutomaton,
  currentConfigs: PDAConfiguration[],
  withClosure: boolean
): { nextConfigs: PDAConfiguration[]; historyAdd: PDAConfiguration[] } {
  const nextConfigs: PDAConfiguration[] = [];
  const historyAdd: PDAConfiguration[] = [];

  for (const cfg of currentConfigs) {
    if (cfg.status === 'frozen' || cfg.status === 'accept') {
      nextConfigs.push(cfg);
      continue;
    }
    if (cfg.status === 'reject') {
      continue;
    }

    const children = stepConfiguration(automaton, cfg, withClosure);
    if (children.length === 0) {
      nextConfigs.push({ ...cfg, status: 'reject' });
    } else {
      for (const child of children) {
        nextConfigs.push(child);
        historyAdd.push(child);
      }
    }
  }

  return { nextConfigs, historyAdd };
}

export function buildTraceFromRegistry(
  registry: Map<string, PDAConfiguration>,
  targetId: string
): PDAConfiguration[] {
  const trace: PDAConfiguration[] = [];
  let cursor: PDAConfiguration | undefined = registry.get(targetId);
  const guard = new Set<string>();

  while (cursor && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    trace.unshift(cursor);
    cursor = cursor.parentId ? registry.get(cursor.parentId) : undefined;
  }
  return trace;
}

function configVisitKey(cfg: PDAConfiguration): string {
  return `${cfg.stateId}|${cfg.unprocessedInput}|${cfg.stack}`;
}

export interface FastRunOptions {
  maxConfigurations?: number;
  maxStackLength?: number;
  findAllAccepting?: boolean;
}

/**
 * Non-interactive BFS simulator for Fast Run and Multiple Run verification.
 * Uses visited (stateId, unprocessedInput, stack) deduplication and safety limits
 * to handle cyclic lambda/push loops cleanly.
 */
export function fastRun(
  automaton: PDAAutomaton,
  input: string,
  acceptanceMode: AcceptanceMode,
  options: FastRunOptions = {}
): FastRunResult {
  const maxConfigurations = options.maxConfigurations ?? 10000;
  const maxStackLength = options.maxStackLength ?? 256;
  const findAllAccepting = options.findAllAccepting ?? false;
  const initial = createInitialConfigurations(automaton, input, acceptanceMode, false, 'Z');

  if (initial.length === 0) {
    return {
      accepted: false,
      hitLimit: false,
      configurationsGenerated: 0,
      acceptingTrace: [],
      allAcceptingTraces: [],
      lastTrace: []
    };
  }

  const registry = new Map<string, PDAConfiguration>();
  const visited = new Set<string>();
  const queue: PDAConfiguration[] = [];
  const allAcceptingTraces: PDAConfiguration[][] = [];
  let lastConfig: PDAConfiguration = initial[0];

  for (const cfg of initial) {
    registry.set(cfg.id, cfg);
    visited.add(configVisitKey(cfg));
    if (cfg.status === 'accept') {
      const trace = buildTraceFromRegistry(registry, cfg.id);
      allAcceptingTraces.push(trace);
      if (!findAllAccepting) {
        return {
          accepted: true,
          hitLimit: false,
          configurationsGenerated: registry.size,
          acceptingTrace: trace,
          allAcceptingTraces,
          lastTrace: trace
        };
      }
    }
    queue.push(cfg);
  }

  let hitLimit = false;
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];
    lastConfig = current;

    if (registry.size >= maxConfigurations) {
      hitLimit = true;
      break;
    }

    const children = stepConfiguration(automaton, current, false);
    for (const child of children) {
      if (child.stack.length > maxStackLength) {
        continue;
      }
      const key = configVisitKey(child);
      if (visited.has(key) && child.status !== 'accept') {
        continue;
      }

      registry.set(child.id, child);
      lastConfig = child;

      if (child.status === 'accept') {
        const trace = buildTraceFromRegistry(registry, child.id);
        allAcceptingTraces.push(trace);
        if (!findAllAccepting) {
          return {
            accepted: true,
            hitLimit: false,
            configurationsGenerated: registry.size,
            acceptingTrace: trace,
            allAcceptingTraces,
            lastTrace: trace
          };
        }
      }

      if (!visited.has(key)) {
        visited.add(key);
        queue.push(child);
      }

      if (registry.size >= maxConfigurations) {
        hitLimit = true;
        break;
      }
    }
  }

  const firstAccepting = allAcceptingTraces[0] ?? [];
  return {
    accepted: allAcceptingTraces.length > 0,
    hitLimit,
    configurationsGenerated: registry.size,
    acceptingTrace: firstAccepting,
    allAcceptingTraces,
    lastTrace: firstAccepting.length > 0 ? firstAccepting : buildTraceFromRegistry(registry, lastConfig.id)
  };
}

export function multipleRun(
  automaton: PDAAutomaton,
  inputs: string[],
  acceptanceMode: AcceptanceMode,
  maxConfigurations = 10000
): Array<{ input: string; result: FastRunResult }> {
  return inputs.map((input) => ({
    input,
    result: fastRun(automaton, input, acceptanceMode, { maxConfigurations })
  }));
}

function arePrefixesOfEachOther(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a);
}

/**
 * Static nondeterminism detector across outgoing state transitions:
 * two outgoing transitions from the same state are nondeterministic iff their read inputs
 * are prefixes of each other AND their pop strings are prefixes of each other.
 */
export function detectNondeterministicStates(automaton: PDAAutomaton): PDAState[] {
  const result: PDAState[] = [];
  for (const state of automaton.states) {
    const outgoing = automaton.transitions.filter((t) => t.from === state.id);
    let nondet = false;
    for (let i = 0; i < outgoing.length && !nondet; i++) {
      for (let j = i + 1; j < outgoing.length; j++) {
        const t1 = outgoing[i];
        const t2 = outgoing[j];
        if (arePrefixesOfEachOther(t1.read, t2.read) && arePrefixesOfEachOther(t1.pop, t2.pop)) {
          nondet = true;
          break;
        }
      }
    }
    if (nondet) result.push(state);
  }
  return result;
}

export function findLambdaTransitions(automaton: PDAAutomaton): PDATransition[] {
  return automaton.transitions.filter(isLambdaTransition);
}

export function formatTransitionLabel(
  t: Pick<PDATransition, 'read' | 'pop' | 'push'>,
  emptyChar: 'λ' | 'ε'
): string {
  const r = t.read === '' ? emptyChar : t.read;
  const p = t.pop === '' ? emptyChar : t.pop;
  const u = t.push === '' ? emptyChar : t.push;
  return `${r} , ${p} ; ${u}`;
}
