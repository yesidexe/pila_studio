import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatTransitionLabel } from '../core/pda/simulator';
import {
  EditorTool,
  EmptyStringChar,
  PDAAutomaton,
  PDANote,
  PDAState,
  PDATransition
} from '../core/pda/types';

export const STATE_RADIUS = 22;

interface AutomatonCanvasProps {
  automaton: PDAAutomaton;
  emptyChar: EmptyStringChar;
  readOnly?: boolean;
  fitView?: boolean;
  activeTool?: EditorTool;
  singleInputPDA?: boolean;
  highlightedStateIds?: number[];
  highlightStateMode?: 'active' | 'nondet';
  highlightedTransitionIds?: string[];
  displayLabels?: boolean;
  onToggleDisplayLabels?: () => void;
  onChangeAutomaton?: (
    next: PDAAutomaton,
    recordUndo?: boolean,
    undoSnapshot?: PDAAutomaton
  ) => void;
  onPromptText?: (args: {
    title: string;
    label: string;
    initialValue: string;
    onSubmit: (val: string) => void;
  }) => void;
  onNotify?: (title: string, message: string) => void;
  onApplyDefaultLayout?: () => void;
  svgRefExternal?: React.RefObject<SVGSVGElement | null>;
}

interface EdgeGroup {
  key: string;
  from: number;
  to: number;
  transitions: PDATransition[];
  isSelfLoop: boolean;
  hasReverse: boolean;
}

interface InlineEditState {
  transitionId: string;
  isNew: boolean;
  from: number;
  to: number;
  read: string;
  pop: string;
  push: string;
  x: number;
  y: number;
}

type ContextMenuState =
  | { kind: 'state'; x: number; y: number; stateId: number }
  | { kind: 'canvas'; x: number; y: number; canvasX: number; canvasY: number }
  | null;

function computeEdgeGeometry(
  group: EdgeGroup,
  fromState: PDAState,
  toState: PDAState
): {
  pathD: string;
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'middle' | 'end';
  ctrlX: number;
  ctrlY: number;
} {
  const customTrans = group.transitions.find(
    (t) => t.controlX !== undefined && t.controlY !== undefined
  );

  if (group.isSelfLoop) {
    const cx = customTrans?.controlX ?? fromState.x;
    const cy = customTrans?.controlY ?? fromState.y - 82;
    const dx = cx - fromState.x;
    const dy = cy - fromState.y;
    const angle = Math.atan2(dy, dx);
    const spread = 0.48;
    const x1 = fromState.x + STATE_RADIUS * Math.cos(angle - spread);
    const y1 = fromState.y + STATE_RADIUS * Math.sin(angle - spread);
    const x2 = fromState.x + STATE_RADIUS * Math.cos(angle + spread);
    const y2 = fromState.y + STATE_RADIUS * Math.sin(angle + spread);

    const c1x = cx + Math.cos(angle - Math.PI / 2) * 30;
    const c1y = cy + Math.sin(angle - Math.PI / 2) * 30;
    const c2x = cx + Math.cos(angle + Math.PI / 2) * 30;
    const c2y = cy + Math.sin(angle + Math.PI / 2) * 30;

    return {
      pathD: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
      labelX: 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2,
      labelY: 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2 - 10,
      textAnchor: 'middle',
      ctrlX: cx,
      ctrlY: cy
    };
  }

  const dx = toState.x - fromState.x;
  const dy = toState.y - fromState.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const mx = (fromState.x + toState.x) / 2;
  const my = (fromState.y + toState.y) / 2;
  const nx = -dy / dist;
  const ny = dx / dist;

  let ctrlX = mx;
  let ctrlY = my;
  if (customTrans?.controlX !== undefined && customTrans?.controlY !== undefined) {
    ctrlX = customTrans.controlX;
    ctrlY = customTrans.controlY;
  } else if (group.hasReverse) {
    // Opposite bow offset for bidirectional transitions
    const offset = 36;
    ctrlX = mx + nx * offset;
    ctrlY = my + ny * offset;
  }

  const a1 = Math.atan2(ctrlY - fromState.y, ctrlX - fromState.x);
  const a2 = Math.atan2(ctrlY - toState.y, ctrlX - toState.x);

  const sx = fromState.x + STATE_RADIUS * Math.cos(a1);
  const sy = fromState.y + STATE_RADIUS * Math.sin(a1);
  const ex = toState.x + STATE_RADIUS * Math.cos(a2);
  const ey = toState.y + STATE_RADIUS * Math.sin(a2);

  const midX = 0.25 * sx + 0.5 * ctrlX + 0.25 * ex;
  const midY = 0.25 * sy + 0.5 * ctrlY + 0.25 * ey;

  let labelX = midX;
  let labelY = midY - 9;
  let textAnchor: 'start' | 'middle' | 'end' = 'middle';

  if (group.hasReverse) {
    if (Math.abs(nx) > 0.45) {
      // Vertical or steep bidirectional pair: place labels clearly outside left/right curves
      textAnchor = nx > 0 ? 'start' : 'end';
      labelX = midX + nx * 9;
      labelY = midY + 4;
    } else {
      // Horizontal bidirectional pair: top label above top arc, bottom label below bottom arc
      textAnchor = 'middle';
      labelX = midX;
      labelY = ny <= 0 ? midY - 10 : midY + 17;
    }
  } else if (Math.abs(dy) > Math.abs(dx) * 1.15) {
    // Steep single edge: place label cleanly beside the line
    textAnchor = nx >= 0 ? 'start' : 'end';
    labelX = midX + (nx >= 0 ? 8 : -8);
    labelY = midY + 4;
  } else {
    // Horizontal or gentle diagonal: keep label cleanly above the shaft
    textAnchor = 'middle';
    labelX = midX;
    labelY = midY - 10;
  }

  return {
    pathD: `M ${sx} ${sy} Q ${ctrlX} ${ctrlY} ${ex} ${ey}`,
    labelX,
    labelY,
    textAnchor,
    ctrlX,
    ctrlY
  };
}

export const AutomatonCanvas: React.FC<AutomatonCanvasProps> = ({
  automaton,
  emptyChar,
  readOnly = false,
  fitView = false,
  activeTool = 'attribute',
  singleInputPDA = false,
  highlightedStateIds = [],
  highlightStateMode = 'active',
  highlightedTransitionIds = [],
  displayLabels = true,
  onToggleDisplayLabels,
  onChangeAutomaton,
  onPromptText,
  onNotify,
  onApplyDefaultLayout,
  svgRefExternal
}) => {
  const localSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = svgRefExternal ?? localSvgRef;

  const [dragState, setDragState] = useState<{
    stateId: number;
    offsetX: number;
    offsetY: number;
    snapshot: PDAAutomaton;
    moved: boolean;
  } | null>(null);

  const [dragCurve, setDragCurve] = useState<{
    from: number;
    to: number;
    snapshot: PDAAutomaton;
    moved: boolean;
  } | null>(null);

  const [dragNote, setDragNote] = useState<{
    noteId: string;
    offsetX: number;
    offsetY: number;
    snapshot: PDAAutomaton;
    moved: boolean;
  } | null>(null);

  const [rubberBand, setRubberBand] = useState<{
    fromId: number;
    toX: number;
    toY: number;
    hoverStateId: number | null;
  } | null>(null);

  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [activeField, setActiveField] = useState<'read' | 'pop' | 'push'>('read');

  // Interactive Zoom & Pan (only used when !fitView)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [svgSize, setSvgSize] = useState({ width: 760, height: 520 });
  const [panDrag, setPanDrag] = useState<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);

  const readInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setSvgSize({ width: r.width, height: r.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [svgRef]);

  useEffect(() => {
    if (readOnly || fitView) return;
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        setSpaceDown(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [readOnly, fitView]);

  useEffect(() => {
    if (inlineEdit && readInputRef.current) {
      readInputRef.current.focus();
      readInputRef.current.select();
    }
  }, [inlineEdit?.transitionId]);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const stateById = useMemo(
    () => new Map<number, PDAState>(automaton.states.map((s) => [s.id, s])),
    [automaton.states]
  );

  const edgeGroups = useMemo<EdgeGroup[]>(() => {
    const groups = new Map<string, EdgeGroup>();
    for (const t of automaton.transitions) {
      const key = `${t.from}->${t.to}`;
      const existing = groups.get(key);
      if (existing) {
        existing.transitions.push(t);
      } else {
        groups.set(key, {
          key,
          from: t.from,
          to: t.to,
          transitions: [t],
          isSelfLoop: t.from === t.to,
          hasReverse: false
        });
      }
    }
    for (const g of groups.values()) {
      if (!g.isSelfLoop && groups.has(`${g.to}->${g.from}`)) {
        g.hasReverse = true;
      }
    }
    return [...groups.values()];
  }, [automaton.transitions]);

  const toCanvasCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    if (fitView) {
      return {
        x: clientX - rect.left,
        y: clientY - rect.top
      };
    }
    return {
      x: pan.x + (clientX - rect.left) / zoom,
      y: pan.y + (clientY - rect.top) / zoom
    };
  };

  const findStateAt = (x: number, y: number): PDAState | undefined => {
    for (let i = automaton.states.length - 1; i >= 0; i--) {
      const s = automaton.states[i];
      if (Math.hypot(s.x - x, s.y - y) <= STATE_RADIUS + 2) {
        return s;
      }
    }
    return undefined;
  };

  const nextAvailableStateIdentity = (): { id: number; name: string } => {
    const usedIds = new Set(automaton.states.map((s) => s.id));
    const usedNames = new Set(automaton.states.map((s) => s.name));
    let id = 0;
    while (usedIds.has(id)) id += 1;
    let nameIdx = id;
    while (usedNames.has(`q${nameIdx}`)) nameIdx += 1;
    return { id, name: `q${nameIdx}` };
  };

  const openTransitionInlineEditor = (t: PDATransition, isNew: boolean) => {
    const fromState = stateById.get(t.from);
    const toState = stateById.get(t.to);
    if (!fromState || !toState) return;
    const group = edgeGroups.find((g) => g.from === t.from && g.to === t.to) ?? {
      key: `${t.from}->${t.to}`,
      from: t.from,
      to: t.to,
      transitions: [t],
      isSelfLoop: t.from === t.to,
      hasReverse: edgeGroups.some((g) => g.from === t.to && g.to === t.from)
    };
    const geom = computeEdgeGeometry(group, fromState, toState);
    const screenX = (geom.labelX - pan.x) * zoom;
    const screenY = (geom.labelY - 12 - pan.y) * zoom;
    const clampedX = Math.max(125, Math.min(svgSize.width - 125, screenX));
    const clampedY = Math.max(45, Math.min(svgSize.height - 38, screenY));

    setInlineEdit({
      transitionId: t.id,
      isNew,
      from: t.from,
      to: t.to,
      read: t.read,
      pop: t.pop,
      push: t.push,
      x: clampedX,
      y: clampedY
    });
    setActiveField('read');
  };

  const commitInlineEdit = (createFollowup = false): boolean => {
    if (!inlineEdit || !onChangeAutomaton) return false;
    const cleanRead = inlineEdit.read.trim() === emptyChar ? '' : inlineEdit.read.trim();
    const cleanPop = inlineEdit.pop.trim() === emptyChar ? '' : inlineEdit.pop.trim();
    const cleanPush = inlineEdit.push.trim() === emptyChar ? '' : inlineEdit.push.trim();

    if (singleInputPDA) {
      if (cleanPop.length > 1) {
        onNotify?.('Invalid Transition', 'Pop string must have no more than one character!');
        return false;
      }
      if (cleanPush.length > 1) {
        onNotify?.('Invalid Transition', 'Push string must have no more than one character!');
        return false;
      }
    }

    const updatedTransitions = automaton.transitions.map((t) =>
      t.id === inlineEdit.transitionId
        ? { ...t, read: cleanRead, pop: cleanPop, push: cleanPush }
        : t
    );

    const committedAutomaton = { ...automaton, transitions: updatedTransitions };
    onChangeAutomaton(committedAutomaton, true);

    if (createFollowup) {
      const newId = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newTrans: PDATransition = {
        id: newId,
        from: inlineEdit.from,
        to: inlineEdit.to,
        read: '',
        pop: '',
        push: ''
      };
      onChangeAutomaton(
        { ...committedAutomaton, transitions: [...committedAutomaton.transitions, newTrans] },
        false
      );
      setInlineEdit({
        ...inlineEdit,
        transitionId: newId,
        isNew: true,
        read: '',
        pop: '',
        push: ''
      });
      setActiveField('read');
    } else {
      setInlineEdit(null);
    }
    return true;
  };

  const cancelInlineEdit = () => {
    if (!inlineEdit) return;
    if (inlineEdit.isNew && onChangeAutomaton) {
      onChangeAutomaton(
        {
          ...automaton,
          transitions: automaton.transitions.filter((t) => t.id !== inlineEdit.transitionId)
        },
        false
      );
    }
    setInlineEdit(null);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!fitView && (e.button === 1 || (e.button === 0 && (e.altKey || spaceDown)))) {
      e.preventDefault();
      setPanDrag({
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y
      });
      return;
    }

    if (readOnly || e.button !== 0) return;
    setContextMenu(null);

    if (inlineEdit) {
      commitInlineEdit(false);
    }

    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    const hitState = findStateAt(x, y);

    if (activeTool === 'state' && !hitState && onChangeAutomaton) {
      const { id, name } = nextAvailableStateIdentity();
      const newState: PDAState = {
        id,
        name,
        x: Math.round(x),
        y: Math.round(y),
        initial: automaton.states.length === 0
      };
      onChangeAutomaton({ ...automaton, states: [...automaton.states, newState] }, true);
      return;
    }

    if (activeTool === 'transition' && hitState) {
      setRubberBand({ fromId: hitState.id, toX: x, toY: y, hoverStateId: hitState.id });
      return;
    }

    if (activeTool === 'attribute' && hitState) {
      setDragState({
        stateId: hitState.id,
        offsetX: hitState.x - x,
        offsetY: hitState.y - y,
        snapshot: automaton,
        moved: false
      });
      return;
    }

    if (activeTool === 'delete' && hitState && onChangeAutomaton) {
      onChangeAutomaton(
        {
          ...automaton,
          states: automaton.states.filter((s) => s.id !== hitState.id),
          transitions: automaton.transitions.filter(
            (t) => t.from !== hitState.id && t.to !== hitState.id
          )
        },
        true
      );
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (panDrag) {
      setPan({
        x: panDrag.origPanX - (e.clientX - panDrag.startX) / zoom,
        y: panDrag.origPanY - (e.clientY - panDrag.startY) / zoom
      });
      return;
    }
    if (readOnly) return;
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);

    if (dragState && onChangeAutomaton) {
      const nx = Math.round(x + dragState.offsetX);
      const ny = Math.round(y + dragState.offsetY);
      setDragState((prev) => (prev ? { ...prev, moved: true } : null));
      onChangeAutomaton(
        {
          ...automaton,
          states: automaton.states.map((s) =>
            s.id === dragState.stateId ? { ...s, x: nx, y: ny } : s
          )
        },
        false
      );
      return;
    }

    if (dragCurve && onChangeAutomaton) {
      setDragCurve((prev) => (prev ? { ...prev, moved: true } : null));
      onChangeAutomaton(
        {
          ...automaton,
          transitions: automaton.transitions.map((t) =>
            t.from === dragCurve.from && t.to === dragCurve.to
              ? { ...t, controlX: Math.round(x), controlY: Math.round(y) }
              : t
          )
        },
        false
      );
      return;
    }

    if (dragNote && onChangeAutomaton) {
      const nx = Math.round(x + dragNote.offsetX);
      const ny = Math.round(y + dragNote.offsetY);
      setDragNote((prev) => (prev ? { ...prev, moved: true } : null));
      onChangeAutomaton(
        {
          ...automaton,
          notes: automaton.notes.map((n) =>
            n.id === dragNote.noteId ? { ...n, x: nx, y: ny } : n
          )
        },
        false
      );
      return;
    }

    if (rubberBand) {
      const hover = findStateAt(x, y);
      setRubberBand({
        ...rubberBand,
        toX: x,
        toY: y,
        hoverStateId: hover ? hover.id : null
      });
    }
  };

  const handleCanvasMouseUp = (e: React.MouseEvent<SVGSVGElement>) => {
    if (panDrag) {
      setPanDrag(null);
      return;
    }
    if (readOnly) return;

    if (dragState && onChangeAutomaton) {
      if (dragState.moved) {
        onChangeAutomaton(automaton, true, dragState.snapshot);
      }
      setDragState(null);
    }

    if (dragCurve && onChangeAutomaton) {
      if (dragCurve.moved) {
        onChangeAutomaton(automaton, true, dragCurve.snapshot);
      }
      setDragCurve(null);
    }

    if (dragNote && onChangeAutomaton) {
      if (dragNote.moved) {
        onChangeAutomaton(automaton, true, dragNote.snapshot);
      }
      setDragNote(null);
    }

    if (rubberBand && onChangeAutomaton) {
      const { x, y } = toCanvasCoords(e.clientX, e.clientY);
      const targetState = findStateAt(x, y);
      setRubberBand(null);

      if (targetState) {
        const newTrans: PDATransition = {
          id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          from: rubberBand.fromId,
          to: targetState.id,
          read: '',
          pop: '',
          push: ''
        };
        const nextAuto = {
          ...automaton,
          transitions: [...automaton.transitions, newTrans]
        };
        onChangeAutomaton(nextAuto, false);

        const fromS = stateById.get(newTrans.from);
        const toS = stateById.get(newTrans.to);
        if (fromS && toS) {
          const fakeGroup: EdgeGroup = {
            key: `${newTrans.from}->${newTrans.to}`,
            from: newTrans.from,
            to: newTrans.to,
            transitions: [newTrans],
            isSelfLoop: newTrans.from === newTrans.to,
            hasReverse: automaton.transitions.some(
              (t) => t.from === newTrans.to && t.to === newTrans.from
            )
          };
          const geom = computeEdgeGeometry(fakeGroup, fromS, toS);
          const screenX = (geom.labelX - pan.x) * zoom;
          const screenY = (geom.labelY - 12 - pan.y) * zoom;
          setInlineEdit({
            transitionId: newTrans.id,
            isNew: true,
            from: newTrans.from,
            to: newTrans.to,
            read: '',
            pop: '',
            push: '',
            x: Math.max(125, Math.min(svgSize.width - 125, screenX)),
            y: Math.max(45, Math.min(svgSize.height - 38, screenY))
          });
          setActiveField('read');
        }
      }
    }
  };

  const handleContextMenu = (e: React.MouseEvent<SVGSVGElement>) => {
    if (readOnly) return;
    e.preventDefault();
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    const hitState = findStateAt(x, y);
    if (hitState) {
      setContextMenu({ kind: 'state', x: e.clientX, y: e.clientY, stateId: hitState.id });
    } else {
      setContextMenu({ kind: 'canvas', x: e.clientX, y: e.clientY, canvasX: x, canvasY: y });
    }
  };

  const cursorStyle =
    panDrag || spaceDown
      ? 'grab'
      : readOnly
        ? 'default'
        : activeTool === 'state'
          ? 'crosshair'
          : activeTool === 'delete'
            ? 'not-allowed'
            : activeTool === 'transition'
              ? 'crosshair'
              : 'default';

  const contextState =
    contextMenu?.kind === 'state' ? stateById.get(contextMenu.stateId) : undefined;

  const computedViewBox = useMemo(() => {
    if (fitView) {
      if (automaton.states.length === 0) return undefined;
      const xs = automaton.states.map((s) => s.x);
      const ys = automaton.states.map((s) => s.y);
      let maxSelfLoopStack = 0;
      const selfLoopCounts = new Map<number, number>();
      for (const t of automaton.transitions) {
        if (t.from === t.to) {
          const next = (selfLoopCounts.get(t.from) ?? 0) + 1;
          selfLoopCounts.set(t.from, next);
          if (next > maxSelfLoopStack) maxSelfLoopStack = next;
        }
        if (t.controlX !== undefined) xs.push(t.controlX);
        if (t.controlY !== undefined) ys.push(t.controlY);
      }
      const minX = Math.min(...xs) - 85;
      const maxX = Math.max(...xs) + 75;
      const minY = Math.min(...ys) - 95 - Math.max(0, maxSelfLoopStack - 1) * 18;
      const maxY = Math.max(...ys) + 65;
      const w = Math.max(260, maxX - minX);
      const h = Math.max(200, maxY - minY);
      return `${minX} ${minY} ${w} ${h}`;
    }

    return `${pan.x} ${pan.y} ${svgSize.width / zoom} ${svgSize.height / zoom}`;
  }, [fitView, automaton.states, automaton.transitions, pan.x, pan.y, svgSize.width, svgSize.height, zoom]);

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (fitView) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Math.min(2.4, Math.max(0.45, zoom * factor));
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;
    const worldX = pan.x + cursorX / zoom;
    const worldY = pan.y + cursorY / zoom;
    setZoom(nextZoom);
    setPan({
      x: worldX - cursorX / nextZoom,
      y: worldY - cursorY / nextZoom
    });
  };

  return (
    <div className="canvas-wrapper">
      <svg
        ref={svgRef}
        className="pda-svg-canvas"
        viewBox={computedViewBox}
        preserveAspectRatio="xMidYMid meet"
        style={{ cursor: cursorStyle }}
        onWheel={handleWheel}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onContextMenu={handleContextMenu}
      >
        <defs>
          <marker
            id="pila-arrow"
            markerWidth="11"
            markerHeight="11"
            refX="9.5"
            refY="5"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            <path d="M 1 1.5 L 10 5 L 1 8.5 L 3.3 5 Z" fill="#1e293b" />
          </marker>
          <marker
            id="pila-arrow-highlight"
            markerWidth="11"
            markerHeight="11"
            refX="9.5"
            refY="5"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            <path d="M 1 1.5 L 10 5 L 1 8.5 L 3.3 5 Z" fill="#2563eb" />
          </marker>
        </defs>

        {/* Transitions */}
        {edgeGroups.map((group) => {
          const fromState = stateById.get(group.from);
          const toState = stateById.get(group.to);
          if (!fromState || !toState) return null;

          const geom = computeEdgeGeometry(group, fromState, toState);
          const anyHighlighted = group.transitions.some((t) =>
            highlightedTransitionIds.includes(t.id)
          );

          return (
            <g key={group.key}>
              {/* Invisible thick hit path for dragging curve or deleting */}
              <path
                d={geom.pathD}
                fill="none"
                stroke="transparent"
                strokeWidth="14"
                style={{ cursor: activeTool === 'attribute' && !readOnly ? 'grab' : undefined }}
                onMouseDown={(e) => {
                  if (readOnly) return;
                  if (activeTool === 'attribute' && e.button === 0) {
                    e.stopPropagation();
                    setDragCurve({
                      from: group.from,
                      to: group.to,
                      snapshot: automaton,
                      moved: false
                    });
                  } else if (activeTool === 'delete' && e.button === 0 && onChangeAutomaton) {
                    e.stopPropagation();
                    const first = group.transitions[0];
                    if (first) {
                      onChangeAutomaton(
                        {
                          ...automaton,
                          transitions: automaton.transitions.filter((t) => t.id !== first.id)
                        },
                        true
                      );
                    }
                  }
                }}
              />

              {/* Visible edge */}
              <path
                d={geom.pathD}
                fill="none"
                stroke={anyHighlighted ? '#2563eb' : '#1e293b'}
                strokeWidth={anyHighlighted ? '2.3' : '1.5'}
                markerEnd={anyHighlighted ? 'url(#pila-arrow-highlight)' : 'url(#pila-arrow)'}
                pointerEvents="none"
              />

              {/* Stacked transition labels */}
              {group.transitions.map((t, idx) => {
                const label = formatTransitionLabel(t, emptyChar);
                const yOffset = (group.transitions.length - 1 - idx) * -17;
                const ly = geom.labelY + yOffset;
                const isHl = highlightedTransitionIds.includes(t.id);
                const boxW = Math.max(46, label.length * 7.8 + 6);
                const boxX =
                  geom.textAnchor === 'start'
                    ? geom.labelX - 3
                    : geom.textAnchor === 'end'
                      ? geom.labelX - boxW + 3
                      : geom.labelX - boxW / 2;
                return (
                  <g
                    key={t.id}
                    style={{ cursor: readOnly ? 'default' : 'pointer' }}
                    onMouseDown={(e) => {
                      if (readOnly || e.button !== 0) return;
                      e.stopPropagation();
                      if (activeTool === 'delete' && onChangeAutomaton) {
                        onChangeAutomaton(
                          {
                            ...automaton,
                            transitions: automaton.transitions.filter((item) => item.id !== t.id)
                          },
                          true
                        );
                      } else if (activeTool === 'attribute') {
                        openTransitionInlineEditor(t, false);
                      }
                    }}
                  >
                    <rect
                      x={boxX}
                      y={ly - 12}
                      width={boxW}
                      height="15"
                      rx="3"
                      fill={isHl ? 'rgba(219, 234, 254, 0.96)' : 'rgba(255, 255, 255, 0.92)'}
                    />
                    <text
                      x={geom.labelX}
                      y={ly}
                      textAnchor={geom.textAnchor}
                      fontSize="12.5"
                      fontWeight={isHl ? '700' : '500'}
                      fill={isHl ? '#1d4ed8' : '#0f172a'}
                      fontFamily="'JetBrains Mono', 'DejaVu Sans Mono', monospace"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* Rubber band preview during Transition creation */}
        {rubberBand &&
          (() => {
            const fromS = stateById.get(rubberBand.fromId);
            if (!fromS) return null;
            return (
              <line
                x1={fromS.x}
                y1={fromS.y}
                x2={rubberBand.toX}
                y2={rubberBand.toY}
                stroke="#2b5797"
                strokeWidth="1.6"
                strokeDasharray="5,4"
                markerEnd="url(#pila-arrow)"
                pointerEvents="none"
              />
            );
          })()}

        {/* States */}
        {automaton.states.map((s) => {
          const isHighlighted = highlightedStateIds.includes(s.id);
          const fill = isHighlighted
            ? highlightStateMode === 'nondet'
              ? '#ffedd5'
              : '#2563eb'
            : s.initial
              ? '#eff6ff'
              : '#ffffff';
          const textFill = isHighlighted && highlightStateMode === 'active' ? '#ffffff' : '#0f172a';
          const strokeColor =
            rubberBand?.hoverStateId === s.id
              ? '#2563eb'
              : isHighlighted && highlightStateMode === 'nondet'
                ? '#ea580c'
                : isHighlighted && highlightStateMode === 'active'
                  ? '#1d4ed8'
                  : '#1e293b';

          return (
            <g key={s.id}>
              {/* Clean modern incoming start arrow */}
              {s.initial && (
                <line
                  x1={s.x - STATE_RADIUS - 26}
                  y1={s.y}
                  x2={s.x - STATE_RADIUS - 1.5}
                  y2={s.y}
                  stroke="#1e293b"
                  strokeWidth="1.75"
                  markerEnd="url(#pila-arrow)"
                />
              )}

              {/* Outer circle */}
              <circle
                cx={s.x}
                cy={s.y}
                r={STATE_RADIUS}
                fill={fill}
                stroke={strokeColor}
                strokeWidth={rubberBand?.hoverStateId === s.id ? '2.5' : '1.75'}
              />

              {/* Final inner concentric circle */}
              {s.final && (
                <circle
                  cx={s.x}
                  cy={s.y}
                  r={STATE_RADIUS - 4.5}
                  fill="none"
                  stroke={isHighlighted && highlightStateMode === 'active' ? '#ffffff' : strokeColor}
                  strokeWidth="1.4"
                />
              )}

              {/* State name */}
              <text
                x={s.x}
                y={s.y + 4.5}
                textAnchor="middle"
                fontSize="13"
                fontWeight="600"
                fill={textFill}
                fontFamily="system-ui, -apple-system, sans-serif"
                pointerEvents="none"
              >
                {s.name}
              </text>

              {/* Tooltip when label hidden */}
              {s.label && !displayLabels && <title>{s.label}</title>}

              {/* Visible label pill under state */}
              {s.label && displayLabels && (
                <g pointerEvents="none">
                  <rect
                    x={s.x - Math.max(24, s.label.length * 4)}
                    y={s.y + STATE_RADIUS + 5}
                    width={Math.max(48, s.label.length * 8)}
                    height="18"
                    rx="5"
                    fill="#f1f5f9"
                    stroke="#cbd5e1"
                    strokeWidth="1"
                  />
                  <text
                    x={s.x}
                    y={s.y + STATE_RADIUS + 17}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#334155"
                  >
                    {s.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Floating Notes */}
        {automaton.notes.map((n: PDANote) => (
          <g
            key={n.id}
            style={{ cursor: readOnly ? 'default' : activeTool === 'delete' ? 'not-allowed' : 'move' }}
            onMouseDown={(e) => {
              if (readOnly || e.button !== 0) return;
              e.stopPropagation();
              if (activeTool === 'delete' && onChangeAutomaton) {
                onChangeAutomaton(
                  { ...automaton, notes: automaton.notes.filter((x) => x.id !== n.id) },
                  true
                );
              } else if (activeTool === 'attribute') {
                const { x, y } = toCanvasCoords(e.clientX, e.clientY);
                setDragNote({
                  noteId: n.id,
                  offsetX: n.x - x,
                  offsetY: n.y - y,
                  snapshot: automaton,
                  moved: false
                });
              }
            }}
            onDoubleClick={(e) => {
              if (readOnly || !onPromptText || !onChangeAutomaton) return;
              e.stopPropagation();
              onPromptText({
                title: 'Edit Note',
                label: 'Note text:',
                initialValue: n.text,
                onSubmit: (val) => {
                  onChangeAutomaton(
                    {
                      ...automaton,
                      notes: automaton.notes.map((x) => (x.id === n.id ? { ...x, text: val } : x))
                    },
                    true
                  );
                }
              });
            }}
          >
            <rect
              x={n.x}
              y={n.y}
              width={Math.max(84, n.text.length * 7.2 + 16)}
              height="24"
              rx="3"
              fill="#fff8c5"
              stroke="#c9b458"
            />
            <text x={n.x + 8} y={n.y + 16} fontSize="12" fill="#2b2b2b">
              {n.text}
            </text>
          </g>
        ))}
      </svg>

      {/* Tiny zoom reset indicator only when zoomed/panned */}
      {!fitView && (Math.abs(zoom - 1) > 0.02 || Math.abs(pan.x) > 2 || Math.abs(pan.y) > 2) && (
        <button
          type="button"
          className="ai-btn-subtle"
          style={{
            position: 'absolute',
            right: 6,
            bottom: 6,
            fontSize: 10.5,
            opacity: 0.85,
            zIndex: 10
          }}
          title="Restablecer zoom y vista (100%)"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          {Math.round(zoom * 100)}% ↺
        </button>
      )}

      {/* Inline 3-cell PDA transition editor: Read | Pop | Push */}
      {inlineEdit && !readOnly && (
        <div
          className="pda-inline-editor"
          style={{ left: inlineEdit.x, top: inlineEdit.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="pda-inline-cell" title="Input symbol to read (leave empty for λ)">
            <label>Read</label>
            <input
              ref={readInputRef}
              value={inlineEdit.read}
              placeholder={emptyChar}
              onFocus={() => setActiveField('read')}
              onChange={(e) => setInlineEdit({ ...inlineEdit, read: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitInlineEdit(e.shiftKey);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelInlineEdit();
                }
              }}
            />
          </div>
          <span className="pda-inline-sep">,</span>
          <div className="pda-inline-cell" title="Stack prefix to pop (leave empty for λ)">
            <label>Pop</label>
            <input
              value={inlineEdit.pop}
              placeholder={emptyChar}
              onFocus={() => setActiveField('pop')}
              onChange={(e) => setInlineEdit({ ...inlineEdit, pop: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitInlineEdit(e.shiftKey);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelInlineEdit();
                }
              }}
            />
          </div>
          <span className="pda-inline-sep">;</span>
          <div className="pda-inline-cell" title="Stack string to push (leave empty for λ)">
            <label>Push</label>
            <input
              value={inlineEdit.push}
              placeholder={emptyChar}
              onFocus={() => setActiveField('push')}
              onChange={(e) => setInlineEdit({ ...inlineEdit, push: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitInlineEdit(e.shiftKey);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelInlineEdit();
                }
              }}
            />
          </div>
          <div className="pda-inline-actions">
            <button
              className="pda-inline-mini"
              title={`Clear "${activeField}" to empty (${emptyChar})`}
              onClick={() => setInlineEdit({ ...inlineEdit, [activeField]: '' })}
            >
              {emptyChar}
            </button>
            <button
              className="pda-inline-mini"
              title="Commit (Enter)"
              onClick={() => commitInlineEdit(false)}
            >
              ✓
            </button>
          </div>
        </div>
      )}

      {/* Right-click Context Menus */}
      {contextMenu?.kind === 'state' && contextState && onChangeAutomaton && (
        <div
          className="pda-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="pda-context-item"
            onClick={() => {
              onChangeAutomaton(
                {
                  ...automaton,
                  states: automaton.states.map((s) =>
                    s.id === contextState.id ? { ...s, final: !s.final } : s
                  )
                },
                true
              );
              setContextMenu(null);
            }}
          >
            <span>{contextState.final ? '☑' : '☐'} Final</span>
          </button>

          <button
            className="pda-context-item"
            onClick={() => {
              onChangeAutomaton(
                {
                  ...automaton,
                  states: automaton.states.map((s) =>
                    s.id === contextState.id
                      ? { ...s, initial: !s.initial }
                      : { ...s, initial: false }
                  )
                },
                true
              );
              setContextMenu(null);
            }}
          >
            <span>{contextState.initial ? '☑' : '☐'} Initial</span>
          </button>

          <div className="pila-dropdown-sep" />

          <button
            className="pda-context-item"
            onClick={() => {
              setContextMenu(null);
              onPromptText?.({
                title: 'Change Label',
                label: `Label for ${contextState.name}:`,
                initialValue: contextState.label ?? '',
                onSubmit: (val) => {
                  onChangeAutomaton(
                    {
                      ...automaton,
                      states: automaton.states.map((s) =>
                        s.id === contextState.id ? { ...s, label: val.trim() || undefined } : s
                      )
                    },
                    true
                  );
                }
              });
            }}
          >
            <span>Change Label</span>
          </button>

          <button
            className="pda-context-item"
            disabled={!contextState.label}
            onClick={() => {
              onChangeAutomaton(
                {
                  ...automaton,
                  states: automaton.states.map((s) =>
                    s.id === contextState.id ? { ...s, label: undefined } : s
                  )
                },
                true
              );
              setContextMenu(null);
            }}
          >
            <span>Clear Label</span>
          </button>

          <button
            className="pda-context-item"
            onClick={() => {
              onChangeAutomaton(
                {
                  ...automaton,
                  states: automaton.states.map((s) => ({ ...s, label: undefined }))
                },
                true
              );
              setContextMenu(null);
            }}
          >
            <span>Clear All Labels</span>
          </button>

          <div className="pila-dropdown-sep" />

          <button
            className="pda-context-item"
            onClick={() => {
              setContextMenu(null);
              onPromptText?.({
                title: 'Set Name',
                label: 'New state name:',
                initialValue: contextState.name,
                onSubmit: (val) => {
                  const trimmed = val.trim();
                  if (!trimmed) return;
                  onChangeAutomaton(
                    {
                      ...automaton,
                      states: automaton.states.map((s) =>
                        s.id === contextState.id ? { ...s, name: trimmed } : s
                      )
                    },
                    true
                  );
                }
              });
            }}
          >
            <span>Set Name</span>
          </button>
        </div>
      )}

      {contextMenu?.kind === 'canvas' && onChangeAutomaton && (
        <div
          className="pda-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="pda-context-item"
            onClick={() => {
              onToggleDisplayLabels?.();
              setContextMenu(null);
            }}
          >
            <span>{displayLabels ? '☑' : '☐'} Display State Labels</span>
          </button>
          <button
            className="pda-context-item"
            onClick={() => {
              const cx = contextMenu.canvasX;
              const cy = contextMenu.canvasY;
              setContextMenu(null);
              onPromptText?.({
                title: 'Add Note',
                label: 'Note text:',
                initialValue: '',
                onSubmit: (val) => {
                  if (!val.trim()) return;
                  onChangeAutomaton(
                    {
                      ...automaton,
                      notes: [
                        ...automaton.notes,
                        { id: `note-${Date.now()}`, text: val.trim(), x: cx, y: cy }
                      ]
                    },
                    true
                  );
                }
              });
            }}
          >
            <span>Add Note...</span>
          </button>
          <button
            className="pda-context-item"
            onClick={() => {
              setContextMenu(null);
              onApplyDefaultLayout?.();
            }}
          >
            <span>Layout Graph</span>
          </button>
        </div>
      )}
    </div>
  );
};
