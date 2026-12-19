export type EmptyStringChar = 'λ' | 'ε';

export type AcceptanceMode = 'final_state' | 'empty_stack';

export type EditorTool = 'attribute' | 'state' | 'transition' | 'delete';

export type ConfigurationStatus = 'normal' | 'accept' | 'reject' | 'frozen';

export interface PDAState {
  id: number;
  name: string;
  x: number;
  y: number;
  initial?: boolean;
  final?: boolean;
  label?: string;
}

export interface PDATransition {
  id: string;
  from: number;
  to: number;
  read: string;
  pop: string;
  push: string;
  controlX?: number;
  controlY?: number;
}

export interface PDANote {
  id: string;
  text: string;
  x: number;
  y: number;
}

export interface PDAAutomaton {
  states: PDAState[];
  transitions: PDATransition[];
  notes: PDANote[];
}

export interface PDAPreferences {
  emptyChar: EmptyStringChar;
  singleInputPDA: boolean;
  initialStackSymbol: string;
}

export interface PDAConfiguration {
  id: string;
  stateId: number;
  parentId: string | null;
  input: string;
  unprocessedInput: string;
  stack: string;
  status: ConfigurationStatus;
  acceptanceMode: AcceptanceMode;
  viaTransitionId?: string;
}

export interface FastRunResult {
  accepted: boolean;
  hitLimit: boolean;
  configurationsGenerated: number;
  acceptingTrace: PDAConfiguration[];
  allAcceptingTraces: PDAConfiguration[][];
  lastTrace: PDAConfiguration[];
}

export interface GrammarProduction {
  lhs: string;
  rhs: string;
}

export interface PDAToCFGResult {
  ok: boolean;
  errorTitle?: string;
  errorMessage?: string;
  highlightedStateIds?: number[];
  highlightedTransitionIds?: string[];
  productions?: GrammarProduction[];
}

export type EffortMode = 'none' | 'low' | 'high' | 'max';

export interface LLMSettings {
  apiKey: string;
  baseUrl: string;
  model: string;
  effort: EffortMode;
  sendReasoningControl: boolean;
  cacheEnabled: boolean;
}
