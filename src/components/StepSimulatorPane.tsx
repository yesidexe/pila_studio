import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceStepSimulation,
  buildTraceFromRegistry,
  createInitialConfigurations
} from '../core/pda/simulator';
import {
  AcceptanceMode,
  EmptyStringChar,
  PDAAutomaton,
  PDAConfiguration
} from '../core/pda/types';
import { AutomatonCanvas } from './AutomatonCanvas';

interface StepSimulatorPaneProps {
  automaton: PDAAutomaton;
  input: string;
  acceptanceMode: AcceptanceMode;
  withClosure: boolean;
  emptyChar: EmptyStringChar;
  initialStackSymbol: string;
}

export const StepSimulatorPane: React.FC<StepSimulatorPaneProps> = ({
  automaton,
  input,
  acceptanceMode,
  withClosure,
  emptyChar,
  initialStackSymbol
}) => {
  const initialData = useMemo(() => {
    const init = createInitialConfigurations(
      automaton,
      input,
      acceptanceMode,
      withClosure,
      initialStackSymbol
    );
    const map = new Map<string, PDAConfiguration>();
    for (const c of init) map.set(c.id, c);
    return { init, map };
  }, [automaton, input, acceptanceMode, withClosure, initialStackSymbol]);

  const [configs, setConfigs] = useState<PDAConfiguration[]>(initialData.init);
  const [registry, setRegistry] = useState<Map<string, PDAConfiguration>>(initialData.map);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [traceView, setTraceView] = useState<PDAConfiguration[] | null>(null);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [topPct, setTopPct] = useState(58);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const paneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: MouseEvent) => {
      const rect = paneRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      const pct = ((e.clientY - rect.top) / rect.height) * 100;
      setTopPct(Math.min(78, Math.max(25, pct)));
    };
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSplit]);

  const stateById = useMemo(
    () => new Map(automaton.states.map((s) => [s.id, s])),
    [automaton.states]
  );

  const activeStateIds = useMemo(
    () => [...new Set(configs.map((c) => c.stateId))],
    [configs]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStep = () => {
    const { nextConfigs, historyAdd } = advanceStepSimulation(automaton, configs, withClosure);
    setConfigs(nextConfigs);
    setRegistry((prev) => {
      const next = new Map(prev);
      for (const c of historyAdd) next.set(c.id, c);
      return next;
    });
    setSelectedIds(new Set());
  };

  const handleReset = () => {
    const fresh = createInitialConfigurations(
      automaton,
      input,
      acceptanceMode,
      withClosure,
      initialStackSymbol
    );
    const map = new Map<string, PDAConfiguration>();
    for (const c of fresh) map.set(c.id, c);
    setConfigs(fresh);
    setRegistry(map);
    setSelectedIds(new Set());
    setTraceView(null);
  };

  const handleFreeze = () => {
    if (selectedIds.size === 0) {
      setAlertMessage('Select at least one configuration!');
      return;
    }
    setConfigs((prev) =>
      prev.map((c) => {
        if (!selectedIds.has(c.id)) return c;
        if (c.status === 'accept' || c.status === 'reject') return c;
        return { ...c, status: 'frozen' };
      })
    );
    setSelectedIds(new Set());
  };

  const handleThaw = () => {
    if (selectedIds.size === 0) {
      setAlertMessage('Select at least one configuration!');
      return;
    }
    setConfigs((prev) =>
      prev.map((c) => (selectedIds.has(c.id) && c.status === 'frozen' ? { ...c, status: 'normal' } : c))
    );
    setSelectedIds(new Set());
  };

  const handleTrace = () => {
    if (selectedIds.size === 0) {
      setAlertMessage('Select at least one configuration!');
      return;
    }
    const firstId = [...selectedIds][0];
    setTraceView(buildTraceFromRegistry(registry, firstId));
  };

  const handleRemove = () => {
    if (selectedIds.size === 0) {
      setAlertMessage('Select at least one configuration!');
      return;
    }
    setConfigs((prev) => prev.filter((c) => !selectedIds.has(c.id)));
    setSelectedIds(new Set());
  };

  return (
    <div className="step-sim-pane" ref={paneRef}>
      {/* Top: Automaton Canvas */}
      <div className="step-sim-canvas-box" style={{ height: `${topPct}%`, flex: 'none' }}>
        <AutomatonCanvas
          automaton={automaton}
          emptyChar={emptyChar}
          readOnly
          fitView
          highlightedStateIds={activeStateIds}
          highlightStateMode="active"
        />
      </div>

      <div
        className="step-sim-splitter"
        title="Drag to resize"
        onMouseDown={(e) => {
          e.preventDefault();
          setDraggingSplit(true);
        }}
      />

      {/* Middle: Configuration Cards */}
      <div className="step-config-strip">
        {configs.length === 0 ? (
          <div style={{ color: '#666', padding: '12px', fontSize: 12.5 }}>
            No active configurations remain (all removed or none reachable). Press{' '}
            <strong>Reset</strong> to restart.
          </div>
        ) : (
          configs.map((cfg) => {
            const st = stateById.get(cfg.stateId);
            const selected = selectedIds.has(cfg.id);
            return (
              <div
                key={cfg.id}
                className={`pda-config-card status-${cfg.status} ${selected ? 'selected' : ''}`}
                onClick={() => toggleSelect(cfg.id)}
                title={`State: ${st?.name ?? cfg.stateId} | Unprocessed: "${cfg.unprocessedInput || emptyChar}" | Stack (top→bottom): "${cfg.stack || emptyChar}"`}
              >
                <div className="pda-config-top">
                  <div className={`pda-mini-state ${st?.final ? 'final' : ''}`}>
                    {st?.name ?? `q${cfg.stateId}`}
                  </div>
                  <div className="pda-torn-tape">
                    {cfg.unprocessedInput || (
                      <span style={{ color: '#999' }}>{emptyChar}</span>
                    )}
                  </div>
                </div>
                <div className="pda-stack-row">
                  <span className="pda-stack-tag">Stack:</span>
                  <span>
                    {cfg.stack ? (
                      <>
                        <strong style={{ color: '#1a4a8f' }}>{cfg.stack[0]}</strong>
                        {cfg.stack.slice(1)}
                      </>
                    ) : (
                      <span style={{ color: '#888' }}>{emptyChar} (empty)</span>
                    )}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom: Simulation Step Control Bar */}
      <div className="step-control-bar">
        <div className="step-control-buttons">
          <button className="pila-push-btn primary" onClick={handleStep}>
            Step
          </button>
          <button className="pila-push-btn" onClick={handleReset}>
            Reset
          </button>
          <button className="pila-push-btn" onClick={handleFreeze}>
            Freeze
          </button>
          <button className="pila-push-btn" onClick={handleThaw}>
            Thaw
          </button>
          <button className="pila-push-btn" onClick={handleTrace}>
            Trace
          </button>
          <button className="pila-push-btn" onClick={handleRemove}>
            Remove
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, fontSize: 11.5, color: '#333' }}>
          <span className="pila-mini-pill">
            {withClosure ? 'Step with Closure' : 'Step by State'}
          </span>
          <span className="pila-mini-pill">
            Accept: <strong>{acceptanceMode === 'final_state' ? 'Final State' : 'Empty Stack'}</strong>
          </span>
        </div>
      </div>

      {/* Alert modal */}
      {alertMessage && (
        <div className="modal-backdrop" onClick={() => setAlertMessage(null)}>
          <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="pila-dialog-title">
              <span>Configuration Notice</span>
            </div>
            <div className="pila-dialog-body">{alertMessage}</div>
            <div className="pila-dialog-footer">
              <button className="pila-push-btn primary" onClick={() => setAlertMessage(null)}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trace Window Modal */}
      {traceView && (
        <div className="modal-backdrop" onClick={() => setTraceView(null)}>
          <div
            className="pila-dialog"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pila-dialog-title">
              <span>Configuration Trace</span>
              <button className="pila-tab-close" onClick={() => setTraceView(null)}>
                ✕
              </button>
            </div>
            <div className="pila-dialog-body">
              {traceView.map((stepCfg, idx) => {
                const st = stateById.get(stepCfg.stateId);
                return (
                  <div
                    key={stepCfg.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '6px 8px',
                      border: '1px solid #b5b5b5',
                      borderRadius: 4,
                      background:
                        stepCfg.status === 'accept'
                          ? '#d6f7d6'
                          : stepCfg.status === 'reject'
                            ? '#fbdcdc'
                            : '#ffffff'
                    }}
                  >
                    <span style={{ fontWeight: 700, minWidth: 22 }}>#{idx}</span>
                    <div className={`pda-mini-state ${st?.final ? 'final' : ''}`}>
                      {st?.name ?? `q${stepCfg.stateId}`}
                    </div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      <div>
                        Input: <strong>{stepCfg.unprocessedInput || emptyChar}</strong>
                      </div>
                      <div>
                        Stack: <strong>{stepCfg.stack || `${emptyChar} (empty)`}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="pila-dialog-footer">
              <button className="pila-push-btn primary" onClick={() => setTraceView(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
