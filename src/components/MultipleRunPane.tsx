import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fastRun, multipleRun } from '../core/pda/simulator';
import {
  AcceptanceMode,
  EmptyStringChar,
  FastRunResult,
  PDAAutomaton,
  PDAConfiguration
} from '../core/pda/types';
import { AutomatonCanvas } from './AutomatonCanvas';

export interface MultipleRunRow {
  id: string;
  input: string;
  result?: 'Accept' | 'Reject';
  fastResult?: FastRunResult;
}

interface MultipleRunPaneProps {
  automaton: PDAAutomaton;
  emptyChar: EmptyStringChar;
  acceptanceMode: AcceptanceMode;
  onChangeAcceptanceMode: (mode: AcceptanceMode) => void;
  rows: MultipleRunRow[];
  onChangeRows: (rows: MultipleRunRow[]) => void;
}

export const MultipleRunPane: React.FC<MultipleRunPaneProps> = ({
  automaton,
  emptyChar,
  acceptanceMode,
  onChangeAcceptanceMode,
  rows,
  onChangeRows
}) => {
  const [selectedRowId, setSelectedRowId] = useState<string | null>(rows[0]?.id ?? null);
  const [tableFontSize, setTableFontSize] = useState<number>(13);
  const [traceModal, setTraceModal] = useState<PDAConfiguration[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [leftPct, setLeftPct] = useState(46);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const paneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: MouseEvent) => {
      const rect = paneRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.min(72, Math.max(25, pct)));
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

  const ensureTrailingBlank = (list: MultipleRunRow[]): MultipleRunRow[] => {
    if (
      list.length === 0 ||
      list[list.length - 1].input !== '' ||
      list[list.length - 1].result !== undefined
    ) {
      return [
        ...list,
        { id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, input: '' }
      ];
    }
    return list;
  };

  const handleEditRow = (id: string, value: string) => {
    const updated = rows.map((r) =>
      r.id === id ? { ...r, input: value, result: undefined, fastResult: undefined } : r
    );
    onChangeRows(ensureTrailingBlank(updated));
  };

  const handleLoadInputs = async () => {
    if (window.electronAPI) {
      const res = await window.electronAPI.openInputsTxtFile();
      if (res.canceled || !res.lines) return;
      const loaded: MultipleRunRow[] = res.lines.map((line, idx) => ({
        id: `loaded-${Date.now()}-${idx}`,
        input: line.trim() === emptyChar ? '' : line
      }));
      onChangeRows([...loaded, { id: `loaded-tail-${Date.now()}`, input: '' }]);
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.txt';
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        const raw = await f.text();
        const lines = raw.split(/\r?\n/);
        if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
        const loaded: MultipleRunRow[] = lines.map((line, idx) => ({
          id: `loaded-${Date.now()}-${idx}`,
          input: line.trim() === emptyChar ? '' : line
        }));
        onChangeRows([...loaded, { id: `loaded-tail-${Date.now()}`, input: '' }]);
      };
      input.click();
    }
  };

  const handleRunInputs = () => {
    if (!automaton.states.some((s) => s.initial)) {
      setNotice('Simulation requires an automaton with an initial state!');
      return;
    }

    const nonTrailing =
      rows.length > 1 &&
      rows[rows.length - 1].input === '' &&
      rows[rows.length - 1].result === undefined
        ? rows.slice(0, -1)
        : rows;

    const outputs = multipleRun(
      automaton,
      nonTrailing.map((r) => r.input),
      acceptanceMode
    );

    const nextRows = nonTrailing.map((r, idx) => ({
      ...r,
      result: outputs[idx].result.accepted ? ('Accept' as const) : ('Reject' as const),
      fastResult: outputs[idx].result
    }));

    onChangeRows([...nextRows, { id: `row-${Date.now()}-tail`, input: '' }]);
  };

  const handleClear = () => {
    const blank: MultipleRunRow = { id: `row-${Date.now()}`, input: '' };
    onChangeRows([blank]);
    setSelectedRowId(blank.id);
  };

  const handleEnterLambda = () => {
    const targetId = selectedRowId ?? rows[0]?.id;
    if (!targetId) return;
    const updated = rows.map((r) =>
      r.id === targetId ? { ...r, input: '', result: undefined, fastResult: undefined } : r
    );
    onChangeRows(ensureTrailingBlank(updated));
  };

  const handleViewTrace = () => {
    const row = rows.find((r) => r.id === selectedRowId);
    if (!row) {
      setNotice('Select a row first to view its trace.');
      return;
    }
    const res = row.fastResult ?? fastRun(automaton, row.input, acceptanceMode);
    setTraceModal(res.lastTrace);
  };

  return (
    <div className="multiple-run-pane">
      <div className="multiple-run-split-row" ref={paneRef}>
        {/* Left: Automaton Preview (full height, auto-fit, resizable) */}
        <div className="multiple-run-preview" style={{ width: `${leftPct}%`, flex: 'none' }}>
          <AutomatonCanvas automaton={automaton} emptyChar={emptyChar} readOnly fitView />
        </div>

        {/* Draggable vertical splitter */}
        <div
          className="multiple-run-vsplitter"
          title="Drag to resize"
          onMouseDown={(e) => {
            e.preventDefault();
            setDraggingSplit(true);
          }}
        />

        {/* Right: Table Text Size + Input/Result Table */}
        <div className="multiple-run-right">
          <div className="multiple-run-slider-box">
            <span className="multiple-run-slider-label">Table Text Size</span>
            <input
              type="range"
              className="pila-metal-slider"
              min={11}
              max={22}
              value={tableFontSize}
              onChange={(e) => setTableFontSize(Number(e.target.value))}
            />
          </div>

          <div className="multiple-run-table-wrap">
            <table className="multiple-run-table" style={{ fontSize: tableFontSize }}>
              <thead>
                <tr>
                  <th style={{ width: '50%' }}>Input</th>
                  <th style={{ width: '50%' }}>Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => {
                  const isTrailingBlank =
                    idx === rows.length - 1 && r.input === '' && r.result === undefined;
                  return (
                    <tr
                      key={r.id}
                      className={selectedRowId === r.id ? 'selected-row' : ''}
                      onClick={() => setSelectedRowId(r.id)}
                    >
                      <td>
                        <input
                          className="multiple-run-input"
                          value={r.input}
                          placeholder={!isTrailingBlank && r.input === '' ? emptyChar : ''}
                          onFocus={() => setSelectedRowId(r.id)}
                          onChange={(e) => handleEditRow(r.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleRunInputs();
                            }
                          }}
                        />
                      </td>
                      <td
                        className={`multiple-run-result-cell ${
                          r.result === 'Accept' ? 'accept' : r.result === 'Reject' ? 'reject' : ''
                        }`}
                      >
                        {r.result ?? ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Full-width bottom batch control bar */}
      <div className="multiple-run-footer">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
          <div className="pila-grip" style={{ height: 20 }} />
          <span>Accept:</span>
          <label style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <input
              type="radio"
              checked={acceptanceMode === 'final_state'}
              onChange={() => onChangeAcceptanceMode('final_state')}
            />{' '}
            Final
          </label>
          <label style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <input
              type="radio"
              checked={acceptanceMode === 'empty_stack'}
              onChange={() => onChangeAcceptanceMode('empty_stack')}
            />{' '}
            Empty Stack
          </label>
        </div>

        <div className="step-control-buttons" style={{ flexWrap: 'nowrap' }}>
          <button className="pila-push-btn" onClick={() => void handleLoadInputs()}>
            Load Inputs
          </button>
          <button className="pila-push-btn" onClick={handleRunInputs}>
            Run Inputs
          </button>
          <button className="pila-push-btn" onClick={handleClear}>
            Clear
          </button>
          <button className="pila-push-btn" onClick={handleEnterLambda}>
            Enter {emptyChar === 'λ' ? 'Lambda' : 'Epsilon'}
          </button>
          <button className="pila-push-btn" onClick={handleViewTrace}>
            View Trace
          </button>
        </div>
      </div>

      {notice && (
        <div className="modal-backdrop" onClick={() => setNotice(null)}>
          <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="pila-dialog-title">Multiple Run</div>
            <div className="pila-dialog-body">{notice}</div>
            <div className="pila-dialog-footer">
              <button className="pila-push-btn primary" onClick={() => setNotice(null)}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {traceModal && (
        <div className="modal-backdrop" onClick={() => setTraceModal(null)}>
          <div className="pila-dialog" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="pila-dialog-title">
              <span>Execution Trace</span>
              <button className="pila-tab-close" onClick={() => setTraceModal(null)}>
                ✕
              </button>
            </div>
            <div className="pila-dialog-body">
              {traceModal.length === 0 ? (
                <div>No configurations generated.</div>
              ) : (
                traceModal.map((stepCfg, idx) => {
                  const st = stateById.get(stepCfg.stateId);
                  return (
                    <div
                      key={stepCfg.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '6px 8px',
                        border: '1px solid #7a8a99',
                        background: stepCfg.status === 'accept' ? '#d6f7d6' : '#ffffff'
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
                })
              )}
            </div>
            <div className="pila-dialog-footer">
              <button className="pila-push-btn primary" onClick={() => setTraceModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
