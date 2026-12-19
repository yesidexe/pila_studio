import { PDAAutomaton, PDAState } from './types';

export type LayoutAlgorithmType = 'layered' | 'circle' | 'spiral' | 'tree' | 'force';

export function applyLayoutAlgorithm(
  automaton: PDAAutomaton,
  algorithm: LayoutAlgorithmType,
  width = 720,
  height = 420
): PDAAutomaton {
  if (automaton.states.length === 0) return automaton;

  const states = automaton.states.map((s) => ({ ...s }));
  const byId = new Map<number, PDAState>(states.map((s) => [s.id, s]));
  const cx = width / 2;
  const cy = height / 2;

  if (algorithm === 'circle') {
    const r = Math.min(width, height) * 0.34;
    states.forEach((s, idx) => {
      const angle = (2 * Math.PI * idx) / states.length - Math.PI;
      s.x = Math.round(cx + r * Math.cos(angle));
      s.y = Math.round(cy + r * Math.sin(angle));
    });
  } else if (algorithm === 'spiral') {
    const n = states.length;
    states.forEach((s, idx) => {
      const angle = idx * 0.95;
      const radius = 35 + (Math.min(width, height) * 0.36 * idx) / Math.max(1, n - 1);
      s.x = Math.round(cx + radius * Math.cos(angle));
      s.y = Math.round(cy + radius * Math.sin(angle));
    });
  } else if (algorithm === 'layered' || algorithm === 'tree') {
    const start = states.find((s) => s.initial) ?? states[0];
    const levels = new Map<number, number>();
    const queue: number[] = [start.id];
    levels.set(start.id, 0);

    while (queue.length > 0) {
      const id = queue.shift()!;
      const lvl = levels.get(id)!;
      for (const t of automaton.transitions) {
        if (t.from === id && !levels.has(t.to)) {
          levels.set(t.to, lvl + 1);
          queue.push(t.to);
        }
      }
    }

    let maxLevel = Math.max(0, ...levels.values());
    for (const s of states) {
      if (!levels.has(s.id)) {
        maxLevel += 1;
        levels.set(s.id, maxLevel);
      }
    }

    const buckets = new Map<number, PDAState[]>();
    for (const s of states) {
      const lvl = levels.get(s.id)!;
      const list = buckets.get(lvl) ?? [];
      list.push(s);
      buckets.set(lvl, list);
    }

    const numLevels = Math.max(1, buckets.size);
    const padX = 95;
    const usableW = Math.max(220, width - padX * 2);
    const stepX = numLevels > 1 ? Math.min(185, usableW / (numLevels - 1)) : 0;
    const totalSpan = stepX * (numLevels - 1);
    const startX = numLevels === 1 ? cx : Math.max(padX, Math.round((width - totalSpan) / 2));

    const maxSelfLoopCount = states.reduce((acc, s) => {
      const cnt = automaton.transitions.filter((t) => t.from === s.id && t.to === s.id).length;
      return Math.max(acc, cnt);
    }, 0);

    const sortedLevels = [...buckets.keys()].sort((a, b) => a - b);
    sortedLevels.forEach((lvl, colIdx) => {
      const group = buckets.get(lvl)!;
      const verticalBase =
        group.length === 1 && maxSelfLoopCount >= 3
          ? Math.min(height - 90, Math.round(height * 0.52 + maxSelfLoopCount * 11))
          : null;
      const stepY = height / (group.length + 1);
      group.forEach((s, rowIdx) => {
        if (algorithm === 'tree') {
          s.x = Math.round((width / (group.length + 1)) * (rowIdx + 1));
          s.y = Math.round(80 + colIdx * Math.min(115, (height - 140) / Math.max(1, numLevels - 1)));
        } else {
          s.x = Math.round(numLevels === 1 ? cx : startX + colIdx * stepX);
          s.y = verticalBase ?? Math.round(stepY * (rowIdx + 1));
        }
      });
    });
  } else if (algorithm === 'force') {
    // Simple deterministic GEM/Fruchterman-Reingold style layout
    const n = states.length;
    const area = width * height;
    const k = Math.sqrt(area / Math.max(1, n)) * 0.72;
    states.forEach((s, i) => {
      const a = (2 * Math.PI * i) / n;
      s.x = cx + 110 * Math.cos(a);
      s.y = cy + 90 * Math.sin(a);
    });

    for (let iter = 0; iter < 65; iter++) {
      const disp = new Map<number, { dx: number; dy: number }>();
      for (const s of states) disp.set(s.id, { dx: 0, dy: 0 });

      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const u = states[i];
          const v = states[j];
          const dx = u.x - v.x;
          const dy = u.y - v.y;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const repulse = (k * k) / dist;
          const ux = (dx / dist) * repulse;
          const uy = (dy / dist) * repulse;
          disp.get(u.id)!.dx += ux;
          disp.get(u.id)!.dy += uy;
          disp.get(v.id)!.dx -= ux;
          disp.get(v.id)!.dy -= uy;
        }
      }

      for (const t of automaton.transitions) {
        if (t.from === t.to) continue;
        const u = byId.get(t.from);
        const v = byId.get(t.to);
        if (!u || !v) continue;
        const dx = u.x - v.x;
        const dy = u.y - v.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const attract = (dist * dist) / k;
        const ax = (dx / dist) * attract;
        const ay = (dy / dist) * attract;
        disp.get(u.id)!.dx -= ax;
        disp.get(u.id)!.dy -= ay;
        disp.get(v.id)!.dx += ax;
        disp.get(v.id)!.dy += ay;
      }

      const temp = Math.max(3, 32 * (1 - iter / 65));
      for (const s of states) {
        const d = disp.get(s.id)!;
        const mag = Math.max(1, Math.hypot(d.dx, d.dy));
        s.x += (d.dx / mag) * Math.min(mag, temp);
        s.y += (d.dy / mag) * Math.min(mag, temp);
        s.x = Math.round(Math.min(width - 70, Math.max(70, s.x)));
        s.y = Math.round(Math.min(height - 70, Math.max(70, s.y)));
      }
    }
  }

  return {
    ...automaton,
    states,
    transitions: automaton.transitions.map((t) => ({ ...t, controlX: undefined, controlY: undefined }))
  };
}

export function reflectAutomaton(
  automaton: PDAAutomaton,
  axis: 'horizontal' | 'vertical'
): PDAAutomaton {
  if (automaton.states.length === 0) return automaton;
  const xs = automaton.states.map((s) => s.x);
  const ys = automaton.states.map((s) => s.y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;

  return {
    ...automaton,
    states: automaton.states.map((s) => ({
      ...s,
      x: axis === 'vertical' ? Math.round(2 * midX - s.x) : s.x,
      y: axis === 'horizontal' ? Math.round(2 * midY - s.y) : s.y
    })),
    transitions: automaton.transitions.map((t) => ({ ...t, controlX: undefined, controlY: undefined }))
  };
}

export function rotateAutomaton(automaton: PDAAutomaton, degrees = 90): PDAAutomaton {
  if (automaton.states.length === 0) return automaton;
  const xs = automaton.states.map((s) => s.x);
  const ys = automaton.states.map((s) => s.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return {
    ...automaton,
    states: automaton.states.map((s) => {
      const dx = s.x - cx;
      const dy = s.y - cy;
      return {
        ...s,
        x: Math.round(cx + dx * cos - dy * sin),
        y: Math.round(cy + dx * sin + dy * cos)
      };
    }),
    transitions: automaton.transitions.map((t) => ({ ...t, controlX: undefined, controlY: undefined }))
  };
}
