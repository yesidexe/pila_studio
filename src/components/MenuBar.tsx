import React, { useEffect, useRef, useState } from 'react';
import { LayoutAlgorithmType } from '../core/pda/layout';
import { EmptyStringChar } from '../core/pda/types';

interface MenuBarProps {
  emptyChar: EmptyStringChar;
  hasSavedLayout: boolean;
  aiOpen: boolean;
  onToggleAi: () => void;
  onNew: () => void;
  onLoadSample: (id: string) => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onSaveImage: (format: 'png' | 'svg') => void;
  onOpenPreferences: () => void;
  onQuit: () => void;
  onStepWithClosure: () => void;
  onStepByState: () => void;
  onFastRun: () => void;
  onMultipleRun: () => void;
  onHighlightNondeterminism: () => void;
  onHighlightLambda: () => void;
  onSaveLayout: () => void;
  onRestoreLayout: () => void;
  onReflect: (axis: 'horizontal' | 'vertical') => void;
  onRotate: () => void;
  onApplyLayout: (alg: LayoutAlgorithmType) => void;
  onConvertToGrammar: () => void;
  onOpenHelp: () => void;
  onOpenAbout: () => void;
}

type RootMenuId = 'file' | 'input' | 'test' | 'view' | 'convert' | 'help' | null;

export const MenuBar: React.FC<MenuBarProps> = (props) => {
  const [openMenu, setOpenMenu] = useState<RootMenuId>(null);
  const [openSub, setOpenSub] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setOpenSub(null);
      }
    };
    window.addEventListener('mousedown', onDocDown);
    return () => window.removeEventListener('mousedown', onDocDown);
  }, []);

  const trigger = (fn: () => void) => {
    setOpenMenu(null);
    setOpenSub(null);
    fn();
  };

  const toggleMenu = (id: Exclude<RootMenuId, null>) => {
    setOpenMenu((prev) => (prev === id ? null : id));
    setOpenSub(null);
  };

  const hoverMenu = (id: Exclude<RootMenuId, null>) => {
    if (openMenu !== null) {
      setOpenMenu(id);
      setOpenSub(null);
    }
  };

  return (
    <header className="pila-menubar" ref={barRef}>
      <div className="pila-menu-list">
        <div className="brand-badge" aria-label="Pila Studio">
          <span className="brand-dot" />
          <span>Pila Studio</span>
        </div>

        {/* ARCHIVO */}
        <div className="pila-menu-root">
          <button
            type="button"
            className={`pila-menu-btn ${openMenu === 'file' ? 'open' : ''}`}
            onClick={() => toggleMenu('file')}
            onMouseEnter={() => hoverMenu('file')}
          >
            Archivo
          </button>
          {openMenu === 'file' && (
            <div className="pila-dropdown">
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onNew)}>
                <span>Nuevo autómata</span>
                <span className="pila-shortcut">Ctrl+N</span>
              </button>
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onOpen)}>
                <span>Abrir (.jff)…</span>
                <span className="pila-shortcut">Ctrl+O</span>
              </button>
              <div
                className="pila-submenu-wrap"
                onMouseEnter={() => setOpenSub('examples')}
                onMouseLeave={() => setOpenSub(null)}
              >
                <button type="button" className="pila-dropdown-item">
                  <span>Cargar ejemplo</span>
                  <span>▸</span>
                </button>
                {openSub === 'examples' && (
                  <div className="pila-submenu">
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onLoadSample('anbn'))}
                    >
                      <span>L = &#123; aⁿbⁿ | n ≥ 1 &#125;</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onLoadSample('wwr'))}
                    >
                      <span>L = &#123; w wᴿ &#125;</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="pila-dropdown-sep" />
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onSave)}>
                <span>Guardar</span>
                <span className="pila-shortcut">Ctrl+S</span>
              </button>
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onSaveAs)}>
                <span>Guardar como (.jff)…</span>
                <span className="pila-shortcut">Ctrl+Shift+S</span>
              </button>
              <div
                className="pila-submenu-wrap"
                onMouseEnter={() => setOpenSub('saveimg')}
                onMouseLeave={() => setOpenSub(null)}
              >
                <button type="button" className="pila-dropdown-item">
                  <span>Exportar imagen</span>
                  <span>▸</span>
                </button>
                {openSub === 'saveimg' && (
                  <div className="pila-submenu">
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onSaveImage('png'))}
                    >
                      <span>Exportar PNG…</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onSaveImage('svg'))}
                    >
                      <span>Exportar SVG…</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="pila-dropdown-sep" />
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onOpenPreferences)}
              >
                <span>Preferencias…</span>
              </button>
              <div className="pila-dropdown-sep" />
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onQuit)}>
                <span>Salir</span>
                <span className="pila-shortcut">Ctrl+Q</span>
              </button>
            </div>
          )}
        </div>

        {/* SIMULAR */}
        <div className="pila-menu-root">
          <button
            type="button"
            className={`pila-menu-btn ${openMenu === 'input' ? 'open' : ''}`}
            onClick={() => toggleMenu('input')}
            onMouseEnter={() => hoverMenu('input')}
          >
            Simular
          </button>
          {openMenu === 'input' && (
            <div className="pila-dropdown">
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onStepWithClosure)}
              >
                <span>Paso a paso (con clausura)…</span>
                <span className="pila-shortcut">Ctrl+R</span>
              </button>
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onStepByState)}
              >
                <span>Paso por estado…</span>
                <span className="pila-shortcut">Ctrl+Shift+R</span>
              </button>
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onFastRun)}>
                <span>Ejecución rápida (Fast Run)…</span>
                <span className="pila-shortcut">Ctrl+F</span>
              </button>
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onMultipleRun)}
              >
                <span>Ejecución múltiple (Multiple Run)</span>
                <span className="pila-shortcut">Ctrl+M</span>
              </button>
            </div>
          )}
        </div>

        {/* ANALIZAR */}
        <div className="pila-menu-root">
          <button
            type="button"
            className={`pila-menu-btn ${openMenu === 'test' ? 'open' : ''}`}
            onClick={() => toggleMenu('test')}
            onMouseEnter={() => hoverMenu('test')}
          >
            Analizar
          </button>
          {openMenu === 'test' && (
            <div className="pila-dropdown">
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onHighlightNondeterminism)}
              >
                <span>Resaltar no determinismo</span>
              </button>
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onHighlightLambda)}
              >
                <span>Resaltar {props.emptyChar}-transiciones</span>
              </button>
            </div>
          )}
        </div>

        {/* VISTA */}
        <div className="pila-menu-root">
          <button
            type="button"
            className={`pila-menu-btn ${openMenu === 'view' ? 'open' : ''}`}
            onClick={() => toggleMenu('view')}
            onMouseEnter={() => hoverMenu('view')}
          >
            Disposición
          </button>
          {openMenu === 'view' && (
            <div className="pila-dropdown">
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onSaveLayout)}
              >
                <span>Guardar posiciones actuales</span>
              </button>
              <button
                type="button"
                className="pila-dropdown-item"
                disabled={!props.hasSavedLayout}
                onClick={() => trigger(props.onRestoreLayout)}
              >
                <span>Restaurar posiciones guardadas</span>
              </button>
              <div className="pila-dropdown-sep" />
              <div
                className="pila-submenu-wrap"
                onMouseEnter={() => setOpenSub('reflect')}
                onMouseLeave={() => setOpenSub(null)}
              >
                <button type="button" className="pila-dropdown-item">
                  <span>Transformar grafo</span>
                  <span>▸</span>
                </button>
                {openSub === 'reflect' && (
                  <div className="pila-submenu">
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onReflect('horizontal'))}
                    >
                      <span>Reflejar horizontalmente</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onReflect('vertical'))}
                    >
                      <span>Reflejar verticalmente</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(props.onRotate)}
                    >
                      <span>Rotar 90°</span>
                    </button>
                  </div>
                )}
              </div>
              <div
                className="pila-submenu-wrap"
                onMouseEnter={() => setOpenSub('layout')}
                onMouseLeave={() => setOpenSub(null)}
              >
                <button type="button" className="pila-dropdown-item">
                  <span>Auto-organizar grafo</span>
                  <span>▸</span>
                </button>
                {openSub === 'layout' && (
                  <div className="pila-submenu">
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onApplyLayout('layered'))}
                    >
                      <span>Jerárquico (capas)</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onApplyLayout('circle'))}
                    >
                      <span>Circular</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onApplyLayout('spiral'))}
                    >
                      <span>Espiral</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onApplyLayout('tree'))}
                    >
                      <span>Árbol</span>
                    </button>
                    <button
                      type="button"
                      className="pila-dropdown-item"
                      onClick={() => trigger(() => props.onApplyLayout('force'))}
                    >
                      <span>Fuerzas (GEM)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* CONVERTIR */}
        <div className="pila-menu-root">
          <button
            type="button"
            className={`pila-menu-btn ${openMenu === 'convert' ? 'open' : ''}`}
            onClick={() => toggleMenu('convert')}
            onMouseEnter={() => hoverMenu('convert')}
          >
            Convertir
          </button>
          {openMenu === 'convert' && (
            <div className="pila-dropdown">
              <button
                type="button"
                className="pila-dropdown-item"
                onClick={() => trigger(props.onConvertToGrammar)}
              >
                <span>PDA → Gramática Libre de Contexto</span>
              </button>
            </div>
          )}
        </div>

        {/* AYUDA */}
        <div className="pila-menu-root">
          <button
            type="button"
            className={`pila-menu-btn ${openMenu === 'help' ? 'open' : ''}`}
            onClick={() => toggleMenu('help')}
            onMouseEnter={() => hoverMenu('help')}
          >
            Ayuda
          </button>
          {openMenu === 'help' && (
            <div className="pila-dropdown">
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onOpenHelp)}>
                <span>Guía rápida…</span>
                <span className="pila-shortcut">F1</span>
              </button>
              <button type="button" className="pila-dropdown-item" onClick={() => trigger(props.onOpenAbout)}>
                <span>Acerca de Pila Studio…</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Prominent AI Studio Toggle */}
      <button
        type="button"
        className={`ai-star-toggle ${props.aiOpen ? 'active' : ''}`}
        onClick={props.onToggleAi}
        title={props.aiOpen ? 'Ocultar asistente IA (Ctrl+L)' : 'Mostrar asistente IA (Ctrl+L)'}
      >
        <span>✦</span>
        <span>Asistente IA</span>
      </button>
    </header>
  );
};
