import React from 'react';
import { EditorTool } from '../core/pda/types';

interface EditorToolbarProps {
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  activeTool,
  onSelectTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo
}) => {
  return (
    <div className="pila-toolbar">
      <div className="pila-toolgroup">
        {/* Pointer / Attribute Tool (A) */}
        <button
          type="button"
          className={`pila-tool-btn ${activeTool === 'attribute' ? 'active' : ''}`}
          onClick={() => onSelectTool('attribute')}
          title="Seleccionar y editar atributos (A)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 4 7.07 17 2.51-7.39L21 11.07z" />
          </svg>
          <span className="tool-label">Seleccionar</span>
        </button>

        {/* State Creator Tool (S) */}
        <button
          type="button"
          className={`pila-tool-btn ${activeTool === 'state' ? 'active' : ''}`}
          onClick={() => onSelectTool('state')}
          title="Crear estado (S)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="8" />
            <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
          </svg>
          <span className="tool-label">Estado</span>
        </button>

        {/* Transition Creator Tool (T) */}
        <button
          type="button"
          className={`pila-tool-btn ${activeTool === 'transition' ? 'active' : ''}`}
          onClick={() => onSelectTool('transition')}
          title="Crear transición (T)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 19 19 5" />
            <path d="M10 5h9v9" />
          </svg>
          <span className="tool-label">Transición</span>
        </button>

        {/* Delete Tool (D) — Clean modern trash icon */}
        <button
          type="button"
          className={`pila-tool-btn ${activeTool === 'delete' ? 'active' : ''}`}
          onClick={() => onSelectTool('delete')}
          title="Eliminar estado, transición o nota (D)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18" />
            <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
          </svg>
          <span className="tool-label">Eliminar</span>
        </button>

        <div className="pila-toolbar-sep" />

        {/* Undo / Redo */}
        <button
          type="button"
          className="pila-tool-btn icon-only"
          disabled={!canUndo}
          onClick={onUndo}
          title="Deshacer (Ctrl+Z)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 7v6h6" />
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
          </svg>
        </button>

        <button
          type="button"
          className="pila-tool-btn icon-only"
          disabled={!canRedo}
          onClick={onRedo}
          title="Rehacer (Ctrl+Y)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 7v6h-6" />
            <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
          </svg>
        </button>
      </div>

      <div className="toolbar-hint">
        Atajos: <kbd>A</kbd> Seleccionar · <kbd>S</kbd> Estado · <kbd>T</kbd> Transición · <kbd>D</kbd> Eliminar
      </div>
    </div>
  );
};
