import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CacheStats, LLMSettings, LLMUsage } from '../../electron/llmCore';
import {
  automatonToCompactDsl,
  CompactPDASpec,
  extractRawPdaFence,
  parseCompactPdaBlock
} from '../core/pda/dsl';
import {
  formatReadableMath,
  getAutocompleteSuggestion,
  splitSummaryAndExtra,
  stripPdaBlockForDisplay
} from '../core/pda/mathText';
import { multipleRun } from '../core/pda/simulator';
import { AcceptanceMode, PDAAutomaton } from '../core/pda/types';
import { ChatMarkdown } from './ChatMarkdown';
import { LLMSettingsDialog } from './Dialogs';
import { PDAQuickPromptAction, SymbolKeypad } from './SymbolKeypad';

type ChatChannel = 'pda' | 'general';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  displayLabel?: string;
  reasoning?: string;
  usage?: LLMUsage;
  parsedPda?: CompactPDASpec | null;
  error?: string;
}

interface LlmChatDrawerProps {
  visible: boolean;
  width: number;
  currentAutomaton: PDAAutomaton;
  acceptanceMode: AcceptanceMode;
  onApplyPdaToCanvas: (spec: CompactPDASpec) => void;
  onSendTestsToMultipleRun: (tests: string[], acceptance: AcceptanceMode) => void;
}

const DEFAULT_BROWSER_SETTINGS: LLMSettings = {
  apiKey: '',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  effort: 'low',
  sendReasoningControl: true,
  cacheEnabled: true
};

export const LlmChatDrawer: React.FC<LlmChatDrawerProps> = ({
  visible,
  width,
  currentAutomaton,
  acceptanceMode,
  onApplyPdaToCanvas,
  onSendTestsToMultipleRun
}) => {
  const [activeChannel, setActiveChannel] = useState<ChatChannel>('pda');
  const [sessions, setSessions] = useState<Record<ChatChannel, ChatMessage[]>>({
    pda: [],
    general: []
  });
  const [drafts, setDrafts] = useState<Record<ChatChannel, string>>({
    pda: '',
    general: ''
  });
  const [cursorPos, setCursorPos] = useState<number>(0);

  const [showKeypad, setShowKeypad] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<LLMSettings>(DEFAULT_BROWSER_SETTINGS);
  const [stats, setStats] = useState<CacheStats>({
    entries: 0,
    localHits: 0,
    totalServerCacheHitTokens: 0,
    totalPromptTokens: 0,
    totalCompletionTokens: 0,
    totalLocalSavedTokens: 0
  });
  const [streamingByRequest, setStreamingByRequest] = useState<Record<string, ChatChannel>>({});

  const requestChannelRef = useRef<Map<string, ChatChannel>>(new Map());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const messages = sessions[activeChannel];
  const inputText = drafts[activeChannel];
  const activeStreamingReqId = useMemo(
    () =>
      Object.entries(streamingByRequest).find(([, ch]) => ch === activeChannel)?.[0] ?? null,
    [streamingByRequest, activeChannel]
  );

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    void api.getLLMSettings().then(setSettings);
    void api.getCacheStats().then(setStats);
  }, []);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;

    const unsubChunk = api.onLLMChunk(({ requestId, contentDelta, reasoningDelta }) => {
      const ch = requestChannelRef.current.get(requestId) ?? 'pda';
      setSessions((prev) => ({
        ...prev,
        [ch]: prev[ch].map((m) =>
          m.id === requestId
            ? {
                ...m,
                content: m.content + (contentDelta ?? ''),
                reasoning: (m.reasoning ?? '') + (reasoningDelta ?? '')
              }
            : m
        )
      }));
    });

    const unsubDone = api.onLLMDone(({ requestId, usage, stats: newStats }) => {
      const ch = requestChannelRef.current.get(requestId) ?? 'pda';
      requestChannelRef.current.delete(requestId);
      setStats(newStats);
      setStreamingByRequest((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
      setSessions((prev) => ({
        ...prev,
        [ch]: prev[ch].map((m) =>
          m.id === requestId
            ? {
                ...m,
                usage,
                parsedPda: ch === 'pda' ? parseCompactPdaBlock(m.content) : null
              }
            : m
        )
      }));
    });

    const unsubErr = api.onLLMError(({ requestId, error }) => {
      const ch = requestChannelRef.current.get(requestId) ?? 'pda';
      requestChannelRef.current.delete(requestId);
      setStreamingByRequest((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
      setSessions((prev) => ({
        ...prev,
        [ch]: prev[ch].map((m) => (m.id === requestId ? { ...m, error } : m))
      }));
    });

    return () => {
      unsubChunk();
      unsubDone();
      unsubErr();
    };
  }, []);

  useEffect(() => {
    if (visible && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, visible, activeChannel]);

  const suggestion = useMemo(() => {
    if (activeChannel !== 'pda') return null;
    return getAutocompleteSuggestion(inputText.slice(0, cursorPos));
  }, [activeChannel, inputText, cursorPos]);

  const setCurrentDraft = (val: string, newCursor?: number) => {
    setDrafts((prev) => ({ ...prev, [activeChannel]: val }));
    if (newCursor !== undefined) {
      setCursorPos(newCursor);
    }
  };

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      const next = inputText + snippet;
      setCurrentDraft(next, next.length);
      return;
    }
    const start = el.selectionStart ?? inputText.length;
    const end = el.selectionEnd ?? inputText.length;
    const next = inputText.slice(0, start) + snippet + inputText.slice(end);
    const pos = start + snippet.length;
    setCurrentDraft(next, pos);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const sendMessage = async (
    overridePrompt?: string,
    bypassCache = false,
    forcedChannel?: ChatChannel,
    displayLabel?: string
  ) => {
    const targetChannel = forcedChannel ?? activeChannel;
    const text = (overridePrompt ?? drafts[targetChannel]).trim();
    if (!text) return;

    const channelBusy = Object.values(streamingByRequest).includes(targetChannel);
    if (channelBusy) return;

    const api = window.electronAPI;
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      displayLabel
    };
    const assistantMsg: ChatMessage = {
      id: requestId,
      role: 'assistant',
      content: '',
      reasoning: ''
    };

    const historyForApi = sessions[targetChannel]
      .filter((m) => !m.error && m.content.trim().length > 0)
      .map((m) => ({ role: m.role, content: m.content }));

    setSessions((prev) => ({
      ...prev,
      [targetChannel]: [...prev[targetChannel], userMsg, assistantMsg]
    }));

    if (!overridePrompt) {
      setDrafts((prev) => ({ ...prev, [targetChannel]: '' }));
      setCursorPos(0);
    }

    if (!api) {
      setSessions((prev) => ({
        ...prev,
        [targetChannel]: prev[targetChannel].map((m) =>
          m.id === requestId
            ? {
                ...m,
                error:
                  'El asistente IA requiere ejecutar Pila Studio como aplicación de escritorio (npm start).'
              }
            : m
        )
      }));
      return;
    }

    requestChannelRef.current.set(requestId, targetChannel);
    setStreamingByRequest((prev) => ({ ...prev, [requestId]: targetChannel }));
    const currentPdaDsl =
      targetChannel === 'pda'
        ? automatonToCompactDsl(currentAutomaton, acceptanceMode)
        : 'NONE';

    await api.streamLLMChat({
      requestId,
      userPrompt: text,
      currentPdaDsl,
      history: historyForApi,
      mode: targetChannel === 'general' ? 'none' : settings.effort,
      channel: targetChannel,
      bypassCache
    });
  };

  const handleQuickAction = (action: PDAQuickPromptAction) => {
    setActiveChannel('pda');
    if (currentAutomaton.states.length === 0) {
      void sendMessage('Primero dibuja o carga un PDA en el lienzo.', false, 'pda');
      return;
    }

    if (action === 'language') {
      void sendMessage(
        'En 1–2 líneas claras (Unicode legible, sin relleno), dime el lenguaje formal L = { ... } que reconoce el PDA actual del lienzo.',
        false,
        'pda',
        'Deducir lenguaje formal L del PDA actual'
      );
    } else if (action === 'grammar') {
      void sendMessage(
        'Dame únicamente las producciones de la Gramática Libre de Contexto (S → ...) equivalente al PDA actual del lienzo, sin texto extra.',
        false,
        'pda',
        'Generar GLC equivalente al PDA actual'
      );
    } else if (action === 'tests') {
      void sendMessage(
        'Responde únicamente con el bloque ```pda del autómata actual incluyendo 4 TEST_ACCEPT y 4 TEST_REJECT verificados, sin texto adicional.',
        false,
        'pda',
        'Generar cadenas de prueba para el PDA actual'
      );
    }
  };

  const handleAutoRepairWithSimulator = (
    spec: CompactPDASpec,
    failedAccept: string[],
    failedReject: string[]
  ) => {
    const generatedDsl = automatonToCompactDsl(spec.automaton, spec.acceptance);
    const fmt = (arr: string[]) => arr.map((s) => (s === '' ? 'λ' : `"${s}"`)).join(', ');
    const lines: string[] = [
      'El simulador formal de Pila Studio ejecutó tu PDA propuesto y detectó fallos en los casos de prueba:',
      '',
      'PDA PROPUESTO:',
      generatedDsl,
      ''
    ];
    if (failedAccept.length > 0) {
      lines.push(`- FALLO DE ACEPTACIÓN (debía ACEPTAR, pero el simulador RECHAZÓ): ${fmt(failedAccept)}`);
    }
    if (failedReject.length > 0) {
      lines.push(`- FALLO DE RECHAZO (debía RECHAZAR, pero el simulador ACEPTÓ): ${fmt(failedReject)}`);
    }
    lines.push(
      '',
      'Explica en 1–2 líneas cuál transición o condición de pila causó el fallo y entrega el bloque ```pda corregido con sus TEST_ACCEPT y TEST_REJECT.'
    );

    setActiveChannel('pda');
    void sendMessage(
      lines.join('\n'),
      true,
      'pda',
      `Corregir fallos detectados por el simulador (${failedAccept.length + failedReject.length} casos)`
    );
  };

  const handleRepairMalformedBlock = (rawFence: string) => {
    setActiveChannel('pda');
    void sendMessage(
      `Tu respuesta anterior dejó un bloque \`\`\`pda incompleto o con sintaxis inválida:\n\n${rawFence.slice(0, 800)}\n\nReenvía el bloque \`\`\`pda completo siguiendo estrictamente el formato STATES / TRANSITIONS / TEST_ACCEPT / TEST_REJECT.`,
      true,
      'pda',
      'Reenviar bloque PDA con formato válido'
    );
  };

  const handleStop = () => {
    if (activeStreamingReqId && window.electronAPI) {
      void window.electronAPI.abortLLM(activeStreamingReqId);
    }
  };

  return (
    <aside
      className="ai-drawer"
      style={{
        width,
        display: visible ? 'flex' : 'none'
      }}
    >
      {/* Header: Mode switcher + Settings */}
      <div className="ai-drawer-header">
        <div className="ai-channel-tabs" role="tablist" aria-label="Modo de asistente">
          <button
            type="button"
            role="tab"
            aria-selected={activeChannel === 'pda'}
            className={`ai-channel-tab ${activeChannel === 'pda' ? 'active' : ''}`}
            onClick={() => setActiveChannel('pda')}
            title="Diseñar, analizar y verificar autómatas con pila"
          >
            Constructor PDA
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeChannel === 'general'}
            className={`ai-channel-tab ${activeChannel === 'general' ? 'active' : ''}`}
            onClick={() => setActiveChannel('general')}
            title="Consultas de teoría de autómatas, gramáticas y lenguajes formales"
          >
            Chat Teórico
          </button>
        </div>

        <button
          type="button"
          className="ai-gear-btn"
          onClick={() => setShowSettings(true)}
          title="Configurar API Key, modelo y nivel de razonamiento"
          aria-label="Configurar API LLM"
        >
          ⚙
        </button>
      </div>

      {/* Subbar: Quick Action & Cache indicator */}
      <div className="ai-quick-chips">
        {activeChannel === 'pda' ? (
          <button
            type="button"
            className="ai-chip"
            disabled={Boolean(activeStreamingReqId)}
            title="Analizar el autómata dibujado actualmente en el lienzo"
            onClick={() => {
              if (currentAutomaton.states.length === 0) {
                void sendMessage(
                  'Explica brevemente cómo puedo empezar a diseñar un PDA o pídeme un lenguaje L = { ... } para generarlo.',
                  false,
                  'pda',
                  '¿Cómo empiezo a diseñar un PDA?'
                );
                return;
              }
              void sendMessage(
                'Analiza brevemente el PDA actual del lienzo (máximo 3 líneas): qué lenguaje acepta y si hay algún error en transiciones o manejo de la pila.',
                false,
                'pda',
                'Analizar mi PDA del lienzo'
              );
            }}
          >
            Analizar lienzo
          </button>
        ) : (
          <span className="ai-channel-hint">Sesión teórica independiente del lienzo</span>
        )}

        <div className="ai-cache-strip">
          <span title="Tokens ahorrados por caché del servidor y caché local">
            Caché: {stats.totalServerCacheHitTokens} srv • {stats.localHits} loc
          </span>
          {stats.entries > 0 && (
            <button
              type="button"
              className="ai-link-btn"
              title="Limpiar caché en memoria de esta sesión"
              onClick={() => window.electronAPI?.clearCache().then(setStats)}
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Messages area */}
      <div className="ai-messages" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="ai-empty-state">
            <div className="ai-empty-title">
              {activeChannel === 'pda' ? 'Asistente de Autómatas con Pila' : 'Consultas de Teoría'}
            </div>
            <p className="ai-empty-desc">
              {activeChannel === 'pda'
                ? 'Escribe un lenguaje formal o una gramática libre de contexto. El asistente construirá el PDA y el simulador verificará automáticamente las cadenas de prueba.'
                : 'Haz preguntas sobre lenguajes libres de contexto, lema de bombeo, determinismo o equivalencia GLC ↔ PDA.'}
            </p>
            {activeChannel === 'pda' && (
              <div className="ai-example-prompts">
                <button
                  type="button"
                  className="ai-example-btn"
                  onClick={() => setCurrentDraft('L = { aⁿb²ⁿ | n ≥ 1 }')}
                >
                  L = &#123; aⁿb²ⁿ | n ≥ 1 &#125;
                </button>
                <button
                  type="button"
                  className="ai-example-btn"
                  onClick={() => setCurrentDraft('S → aSb | SS | λ')}
                >
                  S → aSb | SS | λ
                </button>
              </div>
            )}
          </div>
        )}

        {messages.map((msg) => {
          const isStreamingThis = Boolean(streamingByRequest[msg.id]);
          const unparsedRawFence =
            msg.role === 'assistant' && !isStreamingThis && !msg.parsedPda && activeChannel === 'pda'
              ? extractRawPdaFence(msg.content)
              : null;

          const rawForDisplay =
            msg.role === 'assistant'
              ? msg.parsedPda || unparsedRawFence
                ? stripPdaBlockForDisplay(msg.content)
                : msg.content
              : msg.displayLabel ?? msg.content;

          const displayContent =
            msg.role === 'assistant' ? formatReadableMath(rawForDisplay) : rawForDisplay;
          const displayReasoning = msg.reasoning ? formatReadableMath(msg.reasoning) : '';
          const split =
            msg.role === 'assistant' && !isStreamingThis
              ? splitSummaryAndExtra(displayContent, Boolean(msg.parsedPda))
              : { summary: displayContent, extra: '' };

          const verification =
            msg.parsedPda?.tests &&
            (() => {
              const acc = msg.parsedPda.tests.accept;
              const rej = msg.parsedPda.tests.reject;
              const accRes = multipleRun(msg.parsedPda.automaton, acc, msg.parsedPda.acceptance);
              const rejRes = multipleRun(msg.parsedPda.automaton, rej, msg.parsedPda.acceptance);
              const failedAccept = accRes.filter((r) => !r.result.accepted).map((r) => r.input);
              const failedReject = rejRes.filter((r) => r.result.accepted).map((r) => r.input);
              const passed = failedAccept.length === 0 && failedReject.length === 0;
              return {
                passed,
                accCount: acc.length,
                rejCount: rej.length,
                failedAccept,
                failedReject
              };
            })();

          return (
            <div key={msg.id} className={`ai-msg ${msg.role}`}>
              <div className="ai-msg-role">
                <span>
                  {msg.role === 'user'
                    ? 'Tú'
                    : activeChannel === 'general'
                      ? 'Asistente Teórico'
                      : 'Pila IA'}
                </span>
                {msg.usage && (
                  <span className="ai-msg-meta">
                    {msg.usage.mode.toUpperCase()} • {msg.usage.model}
                  </span>
                )}
              </div>

              {displayReasoning && (
                <details className="ai-reasoning-box">
                  <summary>
                    Proceso de razonamiento ({displayReasoning.length.toLocaleString()} caracteres)
                  </summary>
                  <pre className="ai-reasoning-pre">{displayReasoning}</pre>
                </details>
              )}

              {msg.error ? (
                <div className="ai-error-banner">{msg.error}</div>
              ) : msg.role === 'user' ? (
                <div className="ai-user-text">{displayContent}</div>
              ) : (
                <>
                  {(split.summary || (!msg.parsedPda && !split.extra)) && (
                    <div className="ai-assistant-body">
                      {split.summary ? (
                        <ChatMarkdown content={split.summary} />
                      ) : isStreamingThis ? (
                        <span className="ai-streaming-dots">Generando respuesta…</span>
                      ) : null}
                    </div>
                  )}

                  {split.extra && (
                    <details className="ai-details-box">
                      <summary>
                        {split.extra.trim().startsWith('|')
                          ? 'Ver tabla de transiciones y notas'
                          : 'Ver explicación detallada'}
                      </summary>
                      <div className="ai-details-content">
                        <ChatMarkdown content={split.extra} />
                      </div>
                    </details>
                  )}
                </>
              )}

              {unparsedRawFence && (
                <div className="ai-pda-card warning">
                  <div className="ai-pda-card-title">
                    <span>Bloque PDA incompleto o con formato inválido</span>
                  </div>
                  <details className="ai-details-box">
                    <summary>Ver bloque recibido</summary>
                    <pre className="ai-reasoning-pre">{unparsedRawFence}</pre>
                  </details>
                  <div className="ai-card-actions">
                    <button
                      type="button"
                      className="ai-btn-primary"
                      disabled={Boolean(activeStreamingReqId)}
                      onClick={() => handleRepairMalformedBlock(unparsedRawFence)}
                    >
                      Reintentar formato válido
                    </button>
                  </div>
                </div>
              )}

              {msg.parsedPda && (
                <div
                  className={`ai-pda-card ${verification ? (verification.passed ? 'verified' : 'failed') : ''}`}
                >
                  <div className="ai-pda-card-title">
                    <span>
                      Autómata ({msg.parsedPda.automaton.states.length} estados,{' '}
                      {msg.parsedPda.automaton.transitions.length} transiciones)
                    </span>
                    {verification && (
                      <span
                        className={`ai-verify-badge ${verification.passed ? 'ok' : 'warn'}`}
                      >
                        {verification.passed
                          ? `✓ Verificado (${verification.accCount + verification.rejCount}/${verification.accCount + verification.rejCount})`
                          : `⚠ Falló ${verification.failedAccept.length + verification.failedReject.length} prueba(s)`}
                      </span>
                    )}
                  </div>

                  {msg.parsedPda.tests && (
                    <div className="ai-test-summary">
                      {msg.parsedPda.tests.accept.length > 0 && (
                        <div>
                          <strong>Aceptar:</strong>{' '}
                          {msg.parsedPda.tests.accept.map((s) => s || 'λ').join(', ')}
                        </div>
                      )}
                      {msg.parsedPda.tests.reject.length > 0 && (
                        <div>
                          <strong>Rechazar:</strong>{' '}
                          {msg.parsedPda.tests.reject.map((s) => s || 'λ').join(', ')}
                        </div>
                      )}
                    </div>
                  )}

                  {verification && !verification.passed && (
                    <div className="ai-verify-failures">
                      {verification.failedAccept.length > 0 && (
                        <div>
                          Rechazó indebidamente:{' '}
                          <code>
                            {verification.failedAccept.map((s) => s || 'λ').join(', ')}
                          </code>
                        </div>
                      )}
                      {verification.failedReject.length > 0 && (
                        <div>
                          Aceptó indebidamente:{' '}
                          <code>
                            {verification.failedReject.map((s) => s || 'λ').join(', ')}
                          </code>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="ai-card-actions">
                    <button
                      type="button"
                      className="ai-btn-primary"
                      onClick={() => onApplyPdaToCanvas(msg.parsedPda!)}
                    >
                      Aplicar al lienzo
                    </button>
                    {msg.parsedPda.tests && (
                      <button
                        type="button"
                        className="ai-btn-subtle"
                        onClick={() =>
                          onSendTestsToMultipleRun(
                            [
                              ...msg.parsedPda!.tests!.accept,
                              ...msg.parsedPda!.tests!.reject
                            ],
                            msg.parsedPda!.acceptance
                          )
                        }
                      >
                        Abrir en Multiple Run
                      </button>
                    )}
                    {verification && !verification.passed && (
                      <button
                        type="button"
                        className="ai-btn-repair"
                        disabled={Boolean(activeStreamingReqId)}
                        onClick={() =>
                          handleAutoRepairWithSimulator(
                            msg.parsedPda!,
                            verification.failedAccept,
                            verification.failedReject
                          )
                        }
                      >
                        Corregir con simulador
                      </button>
                    )}
                  </div>
                </div>
              )}

              {msg.usage && (
                <div className="ai-usage-strip">
                  {msg.usage.localCacheHit ? (
                    <span>
                      Caché local (0 tokens consumidos • ~{msg.usage.cacheHitTokens} ahorrados)
                    </span>
                  ) : (
                    <>
                      <span>In: {msg.usage.promptTokens}</span>
                      <span>Out: {msg.usage.completionTokens}</span>
                      <span>Cache hit: {msg.usage.cacheHitTokens}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Collapsible Formal Symbol Keypad */}
      {showKeypad && (
        <SymbolKeypad onInsert={insertAtCursor} onQuickAction={handleQuickAction} />
      )}

      {/* Composer */}
      <div className="ai-composer">
        <textarea
          ref={textareaRef}
          className="ai-textarea"
          placeholder={
            activeChannel === 'pda'
              ? 'Ej: L = { aⁿbⁿ | n ≥ 1 } o pega una gramática S → aSb | λ...'
              : 'Escribe tu pregunta sobre teoría de autómatas...'
          }
          value={inputText}
          onChange={(e) => {
            setCurrentDraft(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onClick={(e) => {
            setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? 0);
          }}
          onKeyUp={(e) => {
            setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? 0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && suggestion) {
              e.preventDefault();
              insertAtCursor(suggestion.insert);
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
        />
        <div className="ai-composer-actions">
          <div className="ai-composer-left">
            <button
              type="button"
              className="ai-btn-subtle"
              onClick={() => setShowKeypad((s) => !s)}
              title="Mostrar/ocultar teclado de símbolos formales"
            >
              {showKeypad ? '▼ Símbolos' : '▲ Símbolos'}
            </button>
            <button
              type="button"
              className="ai-btn-subtle"
              onClick={() =>
                setSessions((prev) => ({
                  ...prev,
                  [activeChannel]: []
                }))
              }
              disabled={messages.length === 0 || Boolean(activeStreamingReqId)}
            >
              Vaciar chat
            </button>
            {suggestion && (
              <button
                type="button"
                className="ai-tab-hint"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertAtCursor(suggestion.insert)}
                title="Presiona Tab para insertar"
              >
                {suggestion.label}
              </button>
            )}
          </div>

          {activeStreamingReqId ? (
            <button type="button" className="ai-btn-subtle" onClick={handleStop}>
              Detener
            </button>
          ) : (
            <div className="ai-composer-right">
              <button
                type="button"
                className="ai-btn-subtle"
                title="Regenerar ignorando la caché en memoria"
                disabled={!inputText.trim()}
                onClick={() => void sendMessage(undefined, true)}
              >
                ↻ Sin caché
              </button>
              <button
                type="button"
                className="ai-btn-primary"
                disabled={!inputText.trim()}
                onClick={() => void sendMessage()}
              >
                Enviar
              </button>
            </div>
          )}
        </div>
      </div>

      {showSettings && (
        <LLMSettingsDialog
          settings={settings}
          onCancel={() => setShowSettings(false)}
          onSave={async (next) => {
            if (window.electronAPI) {
              const saved = await window.electronAPI.saveLLMSettings(next);
              setSettings(saved);
            } else {
              setSettings(next);
            }
            setShowSettings(false);
          }}
        />
      )}
    </aside>
  );
};
