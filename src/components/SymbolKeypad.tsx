import React from 'react';

export type PDAQuickPromptAction = 'language' | 'grammar' | 'tests';

interface SymbolKeypadProps {
  onInsert: (text: string) => void;
  onQuickAction?: (action: PDAQuickPromptAction) => void;
  compact?: boolean;
}

interface SymbolItem {
  label: string;
  insert: string;
  title: string;
}

const GRAMMAR_AND_PDA_GROUPS: Array<{ title: string; items: SymbolItem[] }> = [
  {
    title: 'Gramática (CFG) y Derivaciones',
    items: [
      { label: 'S', insert: 'S', title: 'Símbolo inicial S' },
      { label: '→', insert: ' → ', title: 'Flecha de producción (S → aSb)' },
      { label: '|', insert: ' | ', title: 'Alternativa OR (aSb | λ)' },
      { label: '⇒', insert: ' ⇒ ', title: 'Derivación en un paso' },
      { label: '⇒*', insert: ' ⇒* ', title: 'Derivación en cero o más pasos' },
      { label: 'A', insert: 'A', title: 'No terminal A' },
      { label: 'B', insert: 'B', title: 'No terminal B' },
      { label: 'C', insert: 'C', title: 'No terminal C' }
    ]
  },
  {
    title: 'Autómatas de Pila (PDA) y Vacío',
    items: [
      { label: 'λ', insert: 'λ', title: 'Cadena vacía Lambda' },
      { label: 'ε', insert: 'ε', title: 'Cadena vacía Épsilon' },
      { label: 'Z', insert: 'Z', title: 'Símbolo inicial de fondo de pila' },
      { label: 'Z₀', insert: 'Z₀', title: 'Fondo de pila Z₀' },
      { label: '$', insert: '$', title: 'Marcador de fondo $' },
      { label: '#', insert: '#', title: 'Separador #' },
      { label: '⊢', insert: ' ⊢ ', title: 'Paso de configuración PDA' },
      { label: '⊢*', insert: ' ⊢* ', title: 'Cómputo multi-paso PDA' },
      { label: ',', insert: ', ', title: 'Separador lectura, pop' },
      { label: ';', insert: ' ; ', title: 'Separador pop ; push' }
    ]
  },
  {
    title: 'Lenguajes, Conjuntos y Superíndices',
    items: [
      { label: 'L={', insert: 'L = { ', title: 'Definición de lenguaje' },
      { label: '}', insert: ' }', title: 'Cerrar llave' },
      { label: '∈', insert: ' ∈ ', title: 'Pertenece a' },
      { label: '∉', insert: ' ∉ ', title: 'No pertenece a' },
      { label: '∅', insert: '∅', title: 'Conjunto vacío' },
      { label: '∪', insert: ' ∪ ', title: 'Unión' },
      { label: '∩', insert: ' ∩ ', title: 'Intersección' },
      { label: 'Σ', insert: 'Σ', title: 'Alfabeto de entrada Σ' },
      { label: 'Γ', insert: 'Γ', title: 'Alfabeto de pila Γ' },
      { label: 'δ', insert: 'δ', title: 'Función de transición δ' }
    ]
  },
  {
    title: 'Exponentes, Subíndices y Condiciones',
    items: [
      { label: '^', insert: '^', title: 'Potencia / superíndice general (ej. a^2, a^n)' },
      { label: 'ⁿ', insert: 'ⁿ', title: 'Exponente n (aⁿbⁿ)' },
      { label: 'ᵐ', insert: 'ᵐ', title: 'Exponente m (aⁿbᵐ)' },
      { label: 'ⁱ', insert: 'ⁱ', title: 'Exponente i' },
      { label: 'ʲ', insert: 'ʲ', title: 'Exponente j' },
      { label: 'ᵏ', insert: 'ᵏ', title: 'Exponente k' },
      { label: 'ᴿ', insert: 'ᴿ', title: 'Reverso (wᴿ)' },
      { label: '*', insert: '*', title: 'Clausura de Kleene *' },
      { label: '+', insert: '+', title: 'Clausura positiva +' },
      { label: '>', insert: ' > ', title: 'Mayor que (>)' },
      { label: '<', insert: ' < ', title: 'Menor que (<)' },
      { label: '≥', insert: ' ≥ ', title: 'Mayor o igual (≥)' },
      { label: '≤', insert: ' ≤ ', title: 'Menor o igual (≤)' },
      { label: '≠', insert: ' ≠ ', title: 'Diferente de (≠)' },
      { label: '₀', insert: '₀', title: 'Subíndice 0' },
      { label: '₁', insert: '₁', title: 'Subíndice 1' },
      { label: '₂', insert: '₂', title: 'Subíndice 2' }
    ]
  }
];

export const SymbolKeypad: React.FC<SymbolKeypadProps> = ({
  onInsert,
  onQuickAction,
  compact = false
}) => {
  const groups = compact ? GRAMMAR_AND_PDA_GROUPS.slice(0, 3) : GRAMMAR_AND_PDA_GROUPS;

  return (
    <div className="symbol-keypad">
      {groups.map((grp) => (
        <div key={grp.title}>
          <div style={{ fontSize: 10, color: '#666666', marginBottom: 2 }}>{grp.title}</div>
          <div className="symbol-group-row">
            {grp.items.map((item) => (
              <button
                key={item.label}
                type="button"
                className="symbol-key-btn"
                title={item.title}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => onInsert(item.insert)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ))}

      {onQuickAction && (
        <div>
          <div style={{ fontSize: 10, color: '#666666', marginBottom: 2 }}>
            Generar sobre el autómata actual
          </div>
          <div className="symbol-group-row">
            <button
              type="button"
              className="symbol-key-btn action"
              title="Deducir y escribir el lenguaje formal L = { ... } del autómata actual"
              onClick={() => onQuickAction('language')}
            >
              Lenguaje
            </button>
            <button
              type="button"
              className="symbol-key-btn action"
              title="Generar la gramática libre de contexto (S → ...) del autómata actual"
              onClick={() => onQuickAction('grammar')}
            >
              Gramática
            </button>
            <button
              type="button"
              className="symbol-key-btn action"
              title="Generar cadenas válidas e inválidas para probar en Multiple Run"
              onClick={() => onQuickAction('tests')}
            >
              Cadenas de prueba
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
