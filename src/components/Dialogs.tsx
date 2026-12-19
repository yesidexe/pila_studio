import React, { useState } from 'react';
import {
  AcceptanceMode,
  EffortMode,
  EmptyStringChar,
  FastRunResult,
  LLMSettings,
  PDAAutomaton,
  PDAPreferences
} from '../core/pda/types';

/* 1. Input Prompt for Simulation / Fast Run */
export const SimulationInputDialog: React.FC<{
  title: string;
  emptyChar: EmptyStringChar;
  initialInput: string;
  initialAcceptance: AcceptanceMode;
  onCancel: () => void;
  onConfirm: (input: string, acceptance: AcceptanceMode) => void;
}> = ({ title, emptyChar, initialInput, initialAcceptance, onCancel, onConfirm }) => {
  const [value, setValue] = useState(initialInput);
  const [acceptance, setAcceptance] = useState<AcceptanceMode>(initialAcceptance);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="pila-dialog-title">
          <span>{title}</span>
          <button type="button" className="pila-tab-close" onClick={onCancel}>
            ✕
          </button>
        </div>
        <div className="pila-dialog-body">
          <label style={{ fontWeight: 600 }}>Cadena de entrada</label>
          <input
            autoFocus
            className="pila-text-input"
            value={value}
            placeholder={`Dejar vacío para ${emptyChar}`}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onConfirm(value, acceptance);
              if (e.key === 'Escape') onCancel();
            }}
          />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
            <button
              type="button"
              className="pila-mini-btn"
              onClick={() => setValue('')}
              title="Usar cadena vacía"
            >
              Vacía ({emptyChar})
            </button>
            <span style={{ color: 'var(--text-muted)' }}>Símbolos rápidos:</span>
            {['a', 'b', '0', '1', 'c', '(', ')'].map((ch) => (
              <button
                key={ch}
                type="button"
                className="symbol-key-btn"
                style={{ minWidth: 26, height: 24, fontSize: 11.5 }}
                onClick={() => setValue((v) => v + ch)}
              >
                {ch}
              </button>
            ))}
          </div>

          <div className="dialog-group-box">
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Modo de aceptación</div>
            <div style={{ display: 'flex', gap: 18 }}>
              <label style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="radio"
                  checked={acceptance === 'final_state'}
                  onChange={() => setAcceptance('final_state')}
                />
                Estado final
              </label>
              <label style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="radio"
                  checked={acceptance === 'empty_stack'}
                  onChange={() => setAcceptance('empty_stack')}
                />
                Pila vacía
              </label>
            </div>
          </div>
        </div>
        <div className="pila-dialog-footer">
          <button type="button" className="pila-push-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="button"
            className="pila-push-btn primary"
            onClick={() => onConfirm(value, acceptance)}
          >
            Simular
          </button>
        </div>
      </div>
    </div>
  );
};

/* 2. Fast Run Result Dialog */
export const FastRunResultDialog: React.FC<{
  input: string;
  result: FastRunResult;
  automaton: PDAAutomaton;
  emptyChar: EmptyStringChar;
  onClose: () => void;
}> = ({ input, result, automaton, emptyChar, onClose }) => {
  const [traceIdx, setTraceIdx] = useState(0);
  const stateById = new Map(automaton.states.map((s) => [s.id, s]));
  const traces = result.allAcceptingTraces;
  const activeTrace = traces[traceIdx] ?? result.acceptingTrace;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="pila-dialog" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="pila-dialog-title">
          <span>{result.accepted ? 'Cadena aceptada' : 'Cadena rechazada'}</span>
          <button type="button" className="pila-tab-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="pila-dialog-body">
          <div style={{ fontSize: 13 }}>
            Entrada: <code style={{ fontFamily: 'var(--font-mono)' }}>{input || emptyChar}</code> —{' '}
            <strong style={{ color: result.accepted ? '#15803d' : '#b91c1c' }}>
              {result.accepted ? 'ACEPTADA' : 'RECHAZADA'}
            </strong>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
              Configuraciones exploradas: {result.configurationsGenerated}
              {result.hitLimit ? ' (límite de búsqueda alcanzado)' : ''}
            </div>
          </div>

          {result.accepted && activeTrace.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 290, overflowY: 'auto' }}>
              {traces.length > 1 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Ruta de aceptación {traceIdx + 1} de {traces.length}
                </div>
              )}
              {activeTrace.map((cfg, i) => {
                const st = stateById.get(cfg.stateId);
                return (
                  <div
                    key={cfg.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '6px 10px',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 6,
                      background: cfg.status === 'accept' ? '#f0fdf4' : '#ffffff'
                    }}
                  >
                    <span style={{ fontWeight: 700, minWidth: 22, color: 'var(--text-muted)' }}>#{i}</span>
                    <div className={`pda-mini-state ${st?.final ? 'final' : ''}`}>
                      {st?.name ?? `q${cfg.stateId}`}
                    </div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      Restante: <strong>{cfg.unprocessedInput || emptyChar}</strong> · Pila:{' '}
                      <strong>{cfg.stack || `${emptyChar} (vacía)`}</strong>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="pila-dialog-footer">
          {result.accepted && traces.length > 1 && (
            <button
              type="button"
              className="pila-push-btn"
              onClick={() => setTraceIdx((i) => (i + 1) % traces.length)}
            >
              Siguiente ruta
            </button>
          )}
          <button type="button" className="pila-push-btn primary" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

/* 3. Preferences Dialog */
export const PreferencesDialog: React.FC<{
  preferences: PDAPreferences;
  onCancel: () => void;
  onSave: (prefs: PDAPreferences) => void;
}> = ({ preferences, onCancel, onSave }) => {
  const [draft, setDraft] = useState<PDAPreferences>(preferences);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="pila-dialog-title">
          <span>Preferencias de Pila Studio</span>
          <button type="button" className="pila-tab-close" onClick={onCancel}>
            ✕
          </button>
        </div>
        <div className="pila-dialog-body">
          <div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Símbolo de cadena vacía</div>
            <div style={{ display: 'flex', gap: 18 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="radio"
                  checked={draft.emptyChar === 'λ'}
                  onChange={() => setDraft({ ...draft, emptyChar: 'λ' })}
                />
                Lambda (λ)
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="radio"
                  checked={draft.emptyChar === 'ε'}
                  onChange={() => setDraft({ ...draft, emptyChar: 'ε' })}
                />
                Épsilon (ε)
              </label>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={draft.singleInputPDA}
              onChange={(e) => setDraft({ ...draft, singleInputPDA: e.target.checked })}
            />
            <span>Modo estricto de 1 solo carácter en lectura y pop</span>
          </label>

          <div>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>Símbolo inicial en fondo de pila</div>
            <input
              className="pila-text-input"
              style={{ width: 100 }}
              maxLength={4}
              value={draft.initialStackSymbol}
              onChange={(e) => setDraft({ ...draft, initialStackSymbol: e.target.value || 'Z' })}
            />
          </div>
        </div>
        <div className="pila-dialog-footer">
          <button type="button" className="pila-push-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="pila-push-btn primary" onClick={() => onSave(draft)}>
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
};

/* 4. Simple Text Prompt Dialog */
export const TextPromptDialog: React.FC<{
  title: string;
  label: string;
  initialValue: string;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}> = ({ title, label, initialValue, onCancel, onSubmit }) => {
  const [val, setVal] = useState(initialValue);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="pila-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="pila-dialog-title">
          <span>{title}</span>
          <button type="button" className="pila-tab-close" onClick={onCancel}>
            ✕
          </button>
        </div>
        <div className="pila-dialog-body">
          <label style={{ fontWeight: 600 }}>{label}</label>
          <input
            autoFocus
            className="pila-text-input"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSubmit(val);
              if (e.key === 'Escape') onCancel();
            }}
          />
        </div>
        <div className="pila-dialog-footer">
          <button type="button" className="pila-push-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="pila-push-btn primary" onClick={() => onSubmit(val)}>
            Aceptar
          </button>
        </div>
      </div>
    </div>
  );
};

/* 5. LLM API & Reasoning Settings Dialog */
export const LLMSettingsDialog: React.FC<{
  settings: LLMSettings;
  onCancel: () => void;
  onSave: (s: LLMSettings) => void;
}> = ({ settings, onCancel, onSave }) => {
  const [draft, setDraft] = useState<LLMSettings>(settings);

  const modelPresets = [
    { id: 'deepseek-flash', label: 'deepseek-flash (Rápido)' },
    { id: 'deepseek-v4-pro', label: 'deepseek-v4-pro (Avanzado)' },
    { id: 'deepseek-chat', label: 'deepseek-chat' },
    { id: 'deepseek-reasoner', label: 'deepseek-reasoner' }
  ];

  const effortLevels: Array<{ id: EffortMode; label: string; desc: string }> = [
    { id: 'none', label: 'Off', desc: 'Respuesta directa sin cadena de pensamiento (más veloz).' },
    { id: 'low', label: 'Low', desc: 'Razonamiento ligero antes de emitir el autómata (recomendado).' },
    { id: 'high', label: 'High', desc: 'Verificación profunda para lenguajes con casos borde.' },
    { id: 'max', label: 'Max', desc: 'Máximo presupuesto de razonamiento formal.' }
  ];

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div
        className="pila-dialog"
        style={{ maxWidth: 490 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pila-dialog-title">
          <span>Configuración del Asistente IA</span>
          <button type="button" className="pila-tab-close" onClick={onCancel}>
            ✕
          </button>
        </div>
        <div className="pila-dialog-body">
          <div className="dialog-info-note">
            Por privacidad, tu API Key se mantiene únicamente en la memoria de la aplicación durante la
            sesión activa.
          </div>

          <div>
            <label style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
              API Key (DeepSeek o proveedor compatible con OpenAI)
            </label>
            <input
              type="password"
              className="pila-text-input"
              value={draft.apiKey}
              placeholder="sk-..."
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
            />
          </div>

          <div>
            <label style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
              Base URL
            </label>
            <input
              className="pila-text-input"
              value={draft.baseUrl}
              placeholder="https://api.deepseek.com"
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
            />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              DeepSeek: <code>https://api.deepseek.com</code> · Ollama local:{' '}
              <code>http://127.0.0.1:11434/v1</code>
            </div>
          </div>

          <div>
            <label style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
              Modelo
            </label>
            <input
              className="pila-text-input"
              value={draft.model}
              placeholder="deepseek-flash"
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {modelPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`preset-pill ${draft.model === p.id ? 'active' : ''}`}
                  onClick={() => setDraft({ ...draft, model: p.id })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
              Nivel de razonamiento (<code>reasoning_effort</code>)
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {effortLevels.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  title={lvl.desc}
                  className={`preset-pill ${draft.effort === lvl.id ? 'active' : ''}`}
                  style={{ minWidth: 62 }}
                  onClick={() => setDraft({ ...draft, effort: lvl.id })}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              {effortLevels.find((l) => l.id === draft.effort)?.desc}
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              style={{ marginTop: 3 }}
              checked={draft.sendReasoningControl}
              onChange={(e) => setDraft({ ...draft, sendReasoningControl: e.target.checked })}
            />
            <span style={{ fontSize: 12, lineHeight: 1.4 }}>
              Enviar parámetros de control de pensamiento (<code>reasoning_effort</code> y{' '}
              <code>thinking</code>). Desactívalo si usas un modelo local que no los soporte.
            </span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={draft.cacheEnabled}
              onChange={(e) => setDraft({ ...draft, cacheEnabled: e.target.checked })}
            />
            <span style={{ fontSize: 12 }}>
              Activar caché de sesión en memoria (evita gastar tokens en consultas idénticas)
            </span>
          </label>
        </div>
        <div className="pila-dialog-footer">
          <button type="button" className="pila-push-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="pila-push-btn primary" onClick={() => onSave(draft)}>
            Guardar cambios
          </button>
        </div>
      </div>
    </div>
  );
};
