import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AutomatonCanvas } from './components/AutomatonCanvas';
import { ConvertGrammarPane } from './components/ConvertGrammarPane';
import {
  FastRunResultDialog,
  PreferencesDialog,
  SimulationInputDialog,
  TextPromptDialog
} from './components/Dialogs';
import { EditorToolbar } from './components/EditorToolbar';
import { LlmChatDrawer } from './components/LlmChatDrawer';
import { MenuBar } from './components/MenuBar';
import { MultipleRunPane, MultipleRunRow } from './components/MultipleRunPane';
import { StepSimulatorPane } from './components/StepSimulatorPane';
import { CompactPDASpec } from './core/pda/dsl';
import { SAMPLE_PDAS } from './core/pda/examples';
import { parseJffXml, serializeJffXml } from './core/pda/jffXml';
import {
  applyLayoutAlgorithm,
  LayoutAlgorithmType,
  reflectAutomaton,
  rotateAutomaton
} from './core/pda/layout';
import {
  detectNondeterministicStates,
  fastRun,
  findLambdaTransitions
} from './core/pda/simulator';
import {
  AcceptanceMode,
  EditorTool,
  FastRunResult,
  PDAAutomaton,
  PDAPreferences
} from './core/pda/types';

type WorkspaceTab =
  | { id: 'editor'; title: string; kind: 'editor' }
  | {
      id: string;
      title: string;
      kind: 'step';
      input: string;
      acceptanceMode: AcceptanceMode;
      withClosure: boolean;
      snapshot: PDAAutomaton;
    }
  | { id: string; title: string; kind: 'multiple' }
  | { id: string; title: string; kind: 'nondet' }
  | { id: string; title: string; kind: 'lambda' }
  | { id: string; title: string; kind: 'convert' };

const EMPTY_AUTOMATON: PDAAutomaton = {
  states: [],
  transitions: [],
  notes: []
};

export const App: React.FC = () => {
  const [automaton, setAutomaton] = useState<PDAAutomaton>(EMPTY_AUTOMATON);
  const [undoStack, setUndoStack] = useState<PDAAutomaton[]>([]);
  const [redoStack, setRedoStack] = useState<PDAAutomaton[]>([]);
  const [savedLayout, setSavedLayout] = useState<PDAAutomaton | null>(null);

  const [filePath, setFilePath] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const [activeTool, setActiveTool] = useState<EditorTool>('attribute');
  const [displayLabels, setDisplayLabels] = useState(true);
  const [preferences, setPreferences] = useState<PDAPreferences>({
    emptyChar: 'λ',
    singleInputPDA: false,
    initialStackSymbol: 'Z'
  });

  const [tabs, setTabs] = useState<WorkspaceTab[]>([
    { id: 'editor', title: 'Lienzo PDA', kind: 'editor' }
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('editor');
  const [aiOpen, setAiOpen] = useState(true);
  const [aiWidth, setAiWidth] = useState(390);
  const [isResizingAi, setIsResizingAi] = useState(false);

  const [acceptanceMode, setAcceptanceMode] = useState<AcceptanceMode>('final_state');
  const [lastSimInput, setLastSimInput] = useState('');
  const [multipleRows, setMultipleRows] = useState<MultipleRunRow[]>([
    { id: 'row-init', input: '' }
  ]);

  const [simPrompt, setSimPrompt] = useState<{
    mode: 'closure' | 'state' | 'fast';
    title: string;
  } | null>(null);
  const [fastResultDialog, setFastResultDialog] = useState<{
    input: string;
    result: FastRunResult;
    snapshot: PDAAutomaton;
  } | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [noticeModal, setNoticeModal] = useState<{ title: string; message: string } | null>(null);
  const [confirmDiscardModal, setConfirmDiscardModal] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);
  const [textPrompt, setTextPrompt] = useState<{
    title: string;
    label: string;
    initialValue: string;
    onSubmit: (val: string) => void;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!isResizingAi) return;
    const onMove = (e: MouseEvent) => {
      const maxAllowed = Math.max(320, Math.floor(window.innerWidth * 0.62));
      const nextW = Math.min(maxAllowed, Math.max(290, window.innerWidth - e.clientX));
      setAiWidth(nextW);
    };
    const onUp = () => setIsResizingAi(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingAi]);

  useEffect(() => {
    const label = fileName ?? 'sin-titulo.jff';
    const title = `Pila Studio — ${label}${dirty ? ' •' : ''}`;
    document.title = title;
    void window.electronAPI?.setWindowTitle(title);
  }, [fileName, dirty]);

  const loadExternalJff = useCallback(
    (payload: { filePath: string; fileName: string; content: string }) => {
      try {
        const parsed = parseJffXml(payload.content);
        setAutomaton(parsed);
        setUndoStack([]);
        setRedoStack([]);
        setFilePath(payload.filePath);
        setFileName(payload.fileName);
        setDirty(false);
        setTabs([{ id: 'editor', title: 'Lienzo PDA', kind: 'editor' }]);
        setActiveTabId('editor');
      } catch (err) {
        setNoticeModal({
          title: 'Error al abrir archivo',
          message: err instanceof Error ? err.message : 'No se pudo interpretar el archivo .jff.'
        });
      }
    },
    []
  );

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    void api.getStartupFile().then((payload) => {
      if (payload) loadExternalJff(payload);
    });
    return api.onExternalFileOpen((payload) => {
      loadExternalJff(payload);
    });
  }, [loadExternalJff]);

  const updateAutomaton = useCallback(
    (next: PDAAutomaton, recordUndo = true, undoSnapshot?: PDAAutomaton) => {
      if (recordUndo) {
        setUndoStack((prev) => [...prev.slice(-49), undoSnapshot ?? automaton]);
        setRedoStack([]);
      }
      setAutomaton(next);
      setDirty(true);
    },
    [automaton]
  );

  const runWithDiscardGuard = useCallback(
    (action: () => void) => {
      if (dirty && automaton.states.length > 0) {
        setConfirmDiscardModal({
          message: 'Tienes cambios sin guardar en el autómata actual. ¿Descartar y continuar?',
          onConfirm: action
        });
      } else {
        action();
      }
    },
    [dirty, automaton.states.length]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, automaton]);
    setAutomaton(prev);
    setDirty(true);
  }, [undoStack, automaton]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, automaton]);
    setAutomaton(next);
    setDirty(true);
  }, [redoStack, automaton]);

  const handleNew = useCallback(() => {
    setAutomaton(EMPTY_AUTOMATON);
    setUndoStack([]);
    setRedoStack([]);
    setFilePath(null);
    setFileName(null);
    setDirty(false);
    setTabs([{ id: 'editor', title: 'Lienzo PDA', kind: 'editor' }]);
    setActiveTabId('editor');
  }, []);

  const handleLoadSample = useCallback(
    (id: string) => {
      const sample = SAMPLE_PDAS.find((s) => s.id === id);
      if (!sample) return;
      runWithDiscardGuard(() => {
        updateAutomaton(sample.automaton, true);
        setAcceptanceMode(sample.acceptance);
        setActiveTabId('editor');
      });
    },
    [runWithDiscardGuard, updateAutomaton]
  );

  const handleOpen = useCallback(async () => {
    try {
      if (window.electronAPI) {
        const res = await window.electronAPI.openJffFile();
        if (res.canceled || !res.content) return;
        const parsed = parseJffXml(res.content);
        setAutomaton(parsed);
        setUndoStack([]);
        setRedoStack([]);
        setFilePath(res.filePath ?? null);
        setFileName(res.fileName ?? null);
        setDirty(false);
        setTabs([{ id: 'editor', title: 'Lienzo PDA', kind: 'editor' }]);
        setActiveTabId('editor');
      } else {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.jff,.xml';
        input.onchange = async () => {
          const f = input.files?.[0];
          if (!f) return;
          const text = await f.text();
          const parsed = parseJffXml(text);
          setAutomaton(parsed);
          setUndoStack([]);
          setRedoStack([]);
          setFileName(f.name);
          setDirty(false);
        };
        input.click();
      }
    } catch (err) {
      setNoticeModal({
        title: 'Error al abrir archivo',
        message: err instanceof Error ? err.message : 'No se pudo interpretar el archivo .jff.'
      });
    }
  }, []);

  const handleSave = useCallback(
    async (forceSaveAs = false) => {
      const xml = serializeJffXml(automaton);
      if (window.electronAPI) {
        const res = await window.electronAPI.saveJffFile({
          filePath: forceSaveAs ? null : filePath,
          defaultName: fileName || 'pda.jff',
          content: xml
        });
        if (!res.canceled) {
          setFilePath(res.filePath ?? null);
          setFileName(res.fileName ?? null);
          setDirty(false);
        }
      } else {
        const blob = new Blob([xml], { type: 'application/xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName || 'pda.jff';
        a.click();
        URL.revokeObjectURL(url);
        setDirty(false);
      }
    },
    [automaton, filePath, fileName]
  );

  const handleSaveImage = async (format: 'png' | 'svg') => {
    const svgEl = svgRef.current;
    if (!svgEl) {
      setNoticeModal({
        title: 'Exportar imagen',
        message: 'Cambia primero a la pestaña del lienzo para exportar el grafo.'
      });
      return;
    }
    const rect = svgEl.getBoundingClientRect();
    const w = Math.max(400, Math.round(rect.width));
    const h = Math.max(300, Math.round(rect.height));

    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    clone.removeAttribute('style');

    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(clone);

    if (format === 'svg') {
      if (window.electronAPI) {
        await window.electronAPI.saveImageFile({
          defaultName: 'pda.svg',
          dataUrl: rawSvg,
          isSvg: true
        });
      }
      return;
    }

    const img = new Image();
    const svgBlob = new Blob([rawSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = w * 2;
      canvas.height = h * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        if (window.electronAPI) {
          await window.electronAPI.saveImageFile({
            defaultName: 'pda.png',
            dataUrl: pngUrl,
            isSvg: false
          });
        }
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const ensureInitialState = (): boolean => {
    if (!automaton.states.some((s) => s.initial)) {
      setNoticeModal({
        title: 'Falta estado inicial',
        message: 'La simulación requiere que el autómata tenga un estado inicial (clic derecho → Initial).'
      });
      return false;
    }
    return true;
  };

  const openStepSimDialog = (mode: 'closure' | 'state' | 'fast') => {
    if (!ensureInitialState()) return;
    const title =
      mode === 'closure'
        ? 'Simulación paso a paso (con clausura)'
        : mode === 'state'
          ? 'Simulación paso por estado'
          : 'Ejecución rápida (Fast Run)';
    setSimPrompt({ mode, title });
  };

  const openMultipleRunTab = () => {
    if (!ensureInitialState()) return;
    const existing = tabs.find((t) => t.kind === 'multiple');
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const id = 'tab-multiple';
    setTabs((prev) => [...prev, { id, title: 'Multiple Run', kind: 'multiple' }]);
    setActiveTabId(id);
  };

  const openTestTab = (kind: 'nondet' | 'lambda') => {
    const existing = tabs.find((t) => t.kind === kind);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const id = `tab-${kind}`;
    const title =
      kind === 'nondet' ? 'No determinismo' : `${preferences.emptyChar}-transiciones`;
    setTabs((prev) => [...prev, { id, title, kind }]);
    setActiveTabId(id);
  };

  const openConvertTab = () => {
    const existing = tabs.find((t) => t.kind === 'convert');
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const id = 'tab-convert';
    setTabs((prev) => [...prev, { id, title: 'PDA → GLC', kind: 'convert' }]);
    setActiveTabId(id);
  };

  const closeTab = (tabId: string) => {
    if (tabId === 'editor') return;
    setTabs((prev) => prev.filter((t) => t.id !== tabId));
    if (activeTabId === tabId) {
      setActiveTabId('editor');
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'o') {
          e.preventDefault();
          runWithDiscardGuard(() => void handleOpen());
          return;
        }
        if (key === 'q') {
          e.preventDefault();
          void window.electronAPI?.quitApp();
          return;
        }
        if (key === 'n') {
          e.preventDefault();
          runWithDiscardGuard(handleNew);
          return;
        }
        if (key === 'z') {
          e.preventDefault();
          handleUndo();
        } else if (key === 'y') {
          e.preventDefault();
          handleRedo();
        } else if (key === 's') {
          e.preventDefault();
          void handleSave(e.shiftKey);
        } else if (key === 'r') {
          e.preventDefault();
          openStepSimDialog(e.shiftKey ? 'state' : 'closure');
        } else if (key === 'f') {
          e.preventDefault();
          openStepSimDialog('fast');
        } else if (key === 'm') {
          e.preventDefault();
          openMultipleRunTab();
        } else if (key === 'l') {
          e.preventDefault();
          setAiOpen((v) => !v);
        }
        return;
      }

      if (e.key === 'F1') {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }

      if (isTyping || activeTabId !== 'editor') return;

      const k = e.key.toLowerCase();
      if (k === 'a') setActiveTool('attribute');
      else if (k === 's') setActiveTool('state');
      else if (k === 't') setActiveTool('transition');
      else if (k === 'd') setActiveTool('delete');
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const nondetStateIds = useMemo(
    () => detectNondeterministicStates(automaton).map((s) => s.id),
    [automaton]
  );
  const lambdaTransitionIds = useMemo(
    () => findLambdaTransitions(automaton).map((t) => t.id),
    [automaton]
  );

  const handleApplyAiPda = (spec: CompactPDASpec) => {
    updateAutomaton(spec.automaton, true);
    setAcceptanceMode(spec.acceptance);
    setActiveTabId('editor');
  };

  const handleSendTestsToMultipleRun = (tests: string[], mode: AcceptanceMode) => {
    setAcceptanceMode(mode);
    setMultipleRows([
      ...tests.map((t, i) => ({ id: `ai-row-${Date.now()}-${i}`, input: t })),
      { id: `ai-row-tail-${Date.now()}`, input: '' }
    ]);
    const existing = tabs.find((t) => t.kind === 'multiple');
    if (existing) {
      setActiveTabId(existing.id);
    } else {
      setTabs((prev) => [...prev, { id: 'tab-multiple', title: 'Multiple Run', kind: 'multiple' }]);
      setActiveTabId('tab-multiple');
    }
  };

  return (
    <div className="app-shell">
      <MenuBar
        emptyChar={preferences.emptyChar}
        hasSavedLayout={savedLayout !== null}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen((v) => !v)}
        onNew={() => runWithDiscardGuard(handleNew)}
        onLoadSample={handleLoadSample}
        onOpen={() => runWithDiscardGuard(() => void handleOpen())}
        onSave={() => void handleSave(false)}
        onSaveAs={() => void handleSave(true)}
        onSaveImage={(fmt) => void handleSaveImage(fmt)}
        onOpenPreferences={() => setPrefsOpen(true)}
        onQuit={() => void window.electronAPI?.quitApp()}
        onStepWithClosure={() => openStepSimDialog('closure')}
        onStepByState={() => openStepSimDialog('state')}
        onFastRun={() => openStepSimDialog('fast')}
        onMultipleRun={openMultipleRunTab}
        onHighlightNondeterminism={() => openTestTab('nondet')}
        onHighlightLambda={() => openTestTab('lambda')}
        onSaveLayout={() => setSavedLayout(automaton)}
        onRestoreLayout={() => {
          if (savedLayout) updateAutomaton(savedLayout, true);
        }}
        onReflect={(axis) => updateAutomaton(reflectAutomaton(automaton, axis), true)}
        onRotate={() => updateAutomaton(rotateAutomaton(automaton, 90), true)}
        onApplyLayout={(alg: LayoutAlgorithmType) => {
          const rect = svgRef.current?.getBoundingClientRect();
          updateAutomaton(
            applyLayoutAlgorithm(automaton, alg, rect?.width ?? 720, rect?.height ?? 420),
            true
          );
        }}
        onConvertToGrammar={openConvertTab}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
      />

      <div className="workspace-body">
        <main className="pila-main-area">
          <div className="pila-tabbar">
            <div className="pila-tablist">
              {tabs.map((tab) => (
                <div
                  key={tab.id}
                  className={`pila-tab ${activeTab.id === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveTabId(tab.id)}
                >
                  <span>{tab.title}</span>
                  {tab.kind !== 'editor' && (
                    <button
                      type="button"
                      className="pila-tab-close"
                      title="Cerrar pestaña"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.id);
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {activeTab.kind === 'editor' && (
            <>
              <EditorToolbar
                activeTool={activeTool}
                onSelectTool={setActiveTool}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onUndo={handleUndo}
                onRedo={handleRedo}
              />
              <div className="editor-canvas-stage">
                <AutomatonCanvas
                  automaton={automaton}
                  emptyChar={preferences.emptyChar}
                  activeTool={activeTool}
                  singleInputPDA={preferences.singleInputPDA}
                  displayLabels={displayLabels}
                  onToggleDisplayLabels={() => setDisplayLabels((d) => !d)}
                  onChangeAutomaton={updateAutomaton}
                  onPromptText={(args) => setTextPrompt(args)}
                  onNotify={(title, message) => setNoticeModal({ title, message })}
                  onApplyDefaultLayout={() => {
                    const rect = svgRef.current?.getBoundingClientRect();
                    updateAutomaton(
                      applyLayoutAlgorithm(
                        automaton,
                        'layered',
                        rect?.width ?? 720,
                        rect?.height ?? 420
                      ),
                      true
                    );
                  }}
                  svgRefExternal={svgRef}
                />

                {automaton.states.length === 0 && (
                  <div className="canvas-quickstart-card">
                    <div className="quickstart-title">Lienzo listo</div>
                    <p className="quickstart-desc">
                      Selecciona <strong>Estado (S)</strong> y haz clic en el lienzo para dibujar,
                      carga un ejemplo o pídele al asistente que genere y verifique un PDA.
                    </p>
                    <div className="quickstart-actions">
                      <button
                        type="button"
                        className="pila-push-btn primary"
                        onClick={() => setActiveTool('state')}
                      >
                        + Dibujar estados
                      </button>
                      <button
                        type="button"
                        className="pila-push-btn"
                        onClick={() => handleLoadSample('anbn')}
                      >
                        Ejemplo aⁿbⁿ
                      </button>
                      <button
                        type="button"
                        className="pila-push-btn"
                        onClick={() => handleLoadSample('wwr')}
                      >
                        Ejemplo wwᴿ
                      </button>
                      <button
                        type="button"
                        className="pila-push-btn"
                        onClick={() => void handleOpen()}
                      >
                        Abrir .jff
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab.kind === 'step' && (
            <StepSimulatorPane
              key={activeTab.id}
              automaton={activeTab.snapshot}
              input={activeTab.input}
              acceptanceMode={activeTab.acceptanceMode}
              withClosure={activeTab.withClosure}
              emptyChar={preferences.emptyChar}
              initialStackSymbol={preferences.initialStackSymbol}
            />
          )}

          {activeTab.kind === 'multiple' && (
            <MultipleRunPane
              automaton={automaton}
              emptyChar={preferences.emptyChar}
              acceptanceMode={acceptanceMode}
              onChangeAcceptanceMode={setAcceptanceMode}
              rows={multipleRows}
              onChangeRows={setMultipleRows}
            />
          )}

          {activeTab.kind === 'nondet' && (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="analysis-banner amber">
                {nondetStateIds.length > 0
                  ? `Se resaltaron ${nondetStateIds.length} estado(s) con transiciones no deterministas.`
                  : 'No se detectaron estados no deterministas.'}
              </div>
              <AutomatonCanvas
                automaton={automaton}
                emptyChar={preferences.emptyChar}
                readOnly
                highlightedStateIds={nondetStateIds}
                highlightStateMode="nondet"
              />
            </div>
          )}

          {activeTab.kind === 'lambda' && (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="analysis-banner blue">
                {lambdaTransitionIds.length > 0
                  ? `Se resaltaron ${lambdaTransitionIds.length} transición(es) vacías (${preferences.emptyChar}, ${preferences.emptyChar} ; ${preferences.emptyChar}).`
                  : `No se encontraron ${preferences.emptyChar}-transiciones puras.`}
              </div>
              <AutomatonCanvas
                automaton={automaton}
                emptyChar={preferences.emptyChar}
                readOnly
                highlightedTransitionIds={lambdaTransitionIds}
              />
            </div>
          )}

          {activeTab.kind === 'convert' && (
            <ConvertGrammarPane automaton={automaton} emptyChar={preferences.emptyChar} />
          )}
        </main>

        <div
          className={`ai-vsplitter ${isResizingAi ? 'dragging' : ''}`}
          style={{ display: aiOpen ? 'block' : 'none' }}
          title="Arrastra para redimensionar el panel"
          onMouseDown={(e) => {
            e.preventDefault();
            setIsResizingAi(true);
          }}
        />
        <LlmChatDrawer
          visible={aiOpen}
          width={aiWidth}
          currentAutomaton={automaton}
          acceptanceMode={acceptanceMode}
          onApplyPdaToCanvas={handleApplyAiPda}
          onSendTestsToMultipleRun={handleSendTestsToMultipleRun}
        />
      </div>

      {simPrompt && (
        <SimulationInputDialog
          title={simPrompt.title}
          emptyChar={preferences.emptyChar}
          initialInput={lastSimInput}
          initialAcceptance={acceptanceMode}
          onCancel={() => setSimPrompt(null)}
          onConfirm={(inputVal, chosenAcceptance) => {
            const mode = simPrompt.mode;
            setSimPrompt(null);
            setLastSimInput(inputVal);
            setAcceptanceMode(chosenAcceptance);

            if (mode === 'fast') {
              const res = fastRun(automaton, inputVal, chosenAcceptance, {
                findAllAccepting: true
              });
              setFastResultDialog({ input: inputVal, result: res, snapshot: automaton });
              return;
            }

            const tabId = `sim-${Date.now()}`;
            const label = inputVal || preferences.emptyChar;
            setTabs((prev) => [
              ...prev,
              {
                id: tabId,
                title: `Simular: ${label}`,
                kind: 'step',
                input: inputVal,
                acceptanceMode: chosenAcceptance,
                withClosure: mode === 'closure',
                snapshot: automaton
              }
            ]);
            setActiveTabId(tabId);
          }}
        />
      )}

      {fastResultDialog && (
        <FastRunResultDialog
          input={fastResultDialog.input}
          result={fastResultDialog.result}
          automaton={fastResultDialog.snapshot}
          emptyChar={preferences.emptyChar}
          onClose={() => setFastResultDialog(null)}
        />
      )}

      {prefsOpen && (
        <PreferencesDialog
          preferences={preferences}
          onCancel={() => setPrefsOpen(false)}
          onSave={(next) => {
            setPreferences(next);
            setPrefsOpen(false);
          }}
        />
      )}

      {textPrompt && (
        <TextPromptDialog
          title={textPrompt.title}
          label={textPrompt.label}
          initialValue={textPrompt.initialValue}
          onCancel={() => setTextPrompt(null)}
          onSubmit={(val) => {
            const cb = textPrompt.onSubmit;
            setTextPrompt(null);
            cb(val);
          }}
        />
      )}

      {confirmDiscardModal && (
        <div className="modal-backdrop" onClick={() => setConfirmDiscardModal(null)}>
          <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="pila-dialog-title">Confirmar acción</div>
            <div className="pila-dialog-body">{confirmDiscardModal.message}</div>
            <div className="pila-dialog-footer">
              <button
                type="button"
                className="pila-push-btn"
                onClick={() => setConfirmDiscardModal(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="pila-push-btn primary"
                onClick={() => {
                  const fn = confirmDiscardModal.onConfirm;
                  setConfirmDiscardModal(null);
                  fn();
                }}
              >
                Descartar y continuar
              </button>
            </div>
          </div>
        </div>
      )}

      {noticeModal && (
        <div className="modal-backdrop" onClick={() => setNoticeModal(null)}>
          <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="pila-dialog-title">{noticeModal.title}</div>
            <div className="pila-dialog-body">{noticeModal.message}</div>
            <div className="pila-dialog-footer">
              <button
                type="button"
                className="pila-push-btn primary"
                onClick={() => setNoticeModal(null)}
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {helpOpen && (
        <div className="modal-backdrop" onClick={() => setHelpOpen(false)}>
          <div
            className="pila-dialog"
            style={{ maxWidth: 540 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pila-dialog-title">
              <span>Guía rápida de Pila Studio</span>
              <button type="button" className="pila-tab-close" onClick={() => setHelpOpen(false)}>
                ✕
              </button>
            </div>
            <div className="pila-dialog-body" style={{ fontSize: 13, lineHeight: 1.55 }}>
              <strong>Herramientas del lienzo:</strong>
              <ul style={{ margin: '2px 0 6px 0', paddingLeft: 18 }}>
                <li>
                  <code>A</code> (Seleccionar): Mover estados, curvar aristas, editar transiciones o
                  clic derecho para marcar estado Inicial / Final / Etiqueta.
                </li>
                <li>
                  <code>S</code> (Estado): Clic sobre el lienzo para añadir nuevos estados.
                </li>
                <li>
                  <code>T</code> (Transición): Arrastrar de un estado a otro (o sobre sí mismo).
                  Formato: <code>Lee , Desapila ; Apila</code> (vacío = {preferences.emptyChar}).
                </li>
                <li>
                  <code>D</code> (Eliminar): Clic sobre un estado, transición o nota para borrarlo.
                </li>
              </ul>
              <strong>Semántica de la pila:</strong>
              <div>
                La pila inicia con el símbolo <code>{preferences.initialStackSymbol}</code>. El tope
                es el carácter más a la izquierda (índice 0): apilar <code>AZ</code> coloca{' '}
                <code>A</code> en el tope y <code>Z</code> debajo.
              </div>
              <strong>Asistente IA + Verificación formal (Ctrl+L):</strong>
              <div>
                Pide un lenguaje o gramática en el panel derecho. Pila Studio ejecuta el autómata
                propuesto contra sus casos de prueba en tiempo real; si alguno falla, usa{' '}
                <strong>Corregir con simulador</strong> para que el modelo repare las transiciones
                con los contraejemplos exactos.
              </div>
            </div>
            <div className="pila-dialog-footer">
              <button
                type="button"
                className="pila-push-btn primary"
                onClick={() => setHelpOpen(false)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {aboutOpen && (
        <div className="modal-backdrop" onClick={() => setAboutOpen(false)}>
          <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="pila-dialog-title">Acerca de Pila Studio</div>
            <div className="pila-dialog-body" style={{ lineHeight: 1.55 }}>
              <strong>Pila Studio v1.0</strong>
              <div>
                Entorno interactivo para diseño, simulación formal y conversión de Autómatas con Pila
                (PDA), con asistente IA integrado y bucle de verificación automática de casos de
                prueba. Incluye compatibilidad opcional de lectura/escritura con archivos{' '}
                <code>.jff</code>.
              </div>
            </div>
            <div className="pila-dialog-footer">
              <button
                type="button"
                className="pila-push-btn primary"
                onClick={() => setAboutOpen(false)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
