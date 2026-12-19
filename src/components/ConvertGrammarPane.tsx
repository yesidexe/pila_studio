import React, { useMemo } from 'react';
import { convertPdaToCfg } from '../core/pda/pdaToCfg';
import { EmptyStringChar, PDAAutomaton } from '../core/pda/types';
import { AutomatonCanvas } from './AutomatonCanvas';

interface ConvertGrammarPaneProps {
  automaton: PDAAutomaton;
  emptyChar: EmptyStringChar;
}

export const ConvertGrammarPane: React.FC<ConvertGrammarPaneProps> = ({
  automaton,
  emptyChar
}) => {
  const result = useMemo(() => convertPdaToCfg(automaton), [automaton]);

  return (
    <div className="convert-pane">
      <div className="convert-preview-box">
        <AutomatonCanvas
          automaton={automaton}
          emptyChar={emptyChar}
          readOnly
          fitView
          highlightedStateIds={result.highlightedStateIds}
          highlightStateMode="nondet"
          highlightedTransitionIds={result.highlightedTransitionIds}
        />
      </div>

      <div className="convert-table-panel">
        <div className="convert-header">
          {result.ok ? 'Gramática Libre de Contexto Equivalente' : result.errorTitle}
        </div>
        <div style={{ padding: 12, overflowY: 'auto', flex: 1, userSelect: 'text' }}>
          {!result.ok ? (
            <div style={{ color: '#b91c1c', lineHeight: 1.5 }}>
              <p style={{ marginTop: 0 }}>
                <strong>{result.errorMessage}</strong>
              </p>
              <p style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                La construcción formal por tripletas requiere que el PDA cumpla estas tres condiciones:
              </p>
              <ul style={{ color: 'var(--text-muted)', fontSize: 12, paddingLeft: 18 }}>
                <li>Exactamente un estado final.</li>
                <li>Las transiciones que entran al estado final solo desapilan &apos;Z&apos;.</li>
                <li>Cada transición desapila 1 símbolo y apila 0 o 2 símbolos.</li>
              </ul>
            </div>
          ) : result.productions && result.productions.length > 0 ? (
            <table className="multiple-run-table">
              <thead>
                <tr>
                  <th>No terminal</th>
                  <th>→</th>
                  <th>Producción</th>
                </tr>
              </thead>
              <tbody>
                {result.productions.map((p, idx) => (
                  <tr key={idx}>
                    <td
                      style={{
                        padding: '5px 8px',
                        textAlign: 'center',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700
                      }}
                    >
                      {p.lhs}
                    </td>
                    <td style={{ padding: '5px 6px', textAlign: 'center' }}>→</td>
                    <td
                      style={{
                        padding: '5px 8px',
                        fontFamily: 'var(--font-mono)'
                      }}
                    >
                      {p.rhs || emptyChar}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>
              No se encontraron producciones alcanzables y generadoras.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
