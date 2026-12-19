import { PDAAutomaton, PDANote, PDAState, PDATransition } from './types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

interface XmlElementNode {
  tag: string;
  attrs: Record<string, string>;
  text: string;
  children: XmlElementNode[];
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrString)) !== null) {
    attrs[match[1]] = unescapeXml(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

/**
 * Pure-TypeScript lightweight XML DOM parser tailored for standard .jff files,
 * guaranteeing identical behavior in both Electron/Browser and Node/Vitest.
 */
function parseSimpleXml(xml: string): XmlElementNode {
  const cleaned = xml
    .replace(/^\uFEFF/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  const root: XmlElementNode = { tag: '__root__', attrs: {}, text: '', children: [] };
  const stack: XmlElementNode[] = [root];

  const tokenRegex = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    const [, closing, tag, attrStr, selfClosing, textNode] = match;
    const current = stack[stack.length - 1];

    if (textNode !== undefined) {
      current.text += unescapeXml(textNode);
      continue;
    }

    if (closing === '/') {
      if (stack.length > 1 && current.tag === tag) {
        stack.pop();
      }
      continue;
    }

    const node: XmlElementNode = {
      tag,
      attrs: parseAttributes(attrStr || ''),
      text: '',
      children: []
    };
    current.children.push(node);

    if (selfClosing !== '/') {
      stack.push(node);
    }
  }

  if (root.children.length === 0) {
    throw new Error('Invalid JFF file: empty XML document.');
  }
  return root.children[0];
}

function getChild(node: XmlElementNode, tag: string): XmlElementNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function getChildren(node: XmlElementNode, tag: string): XmlElementNode[] {
  return node.children.filter((c) => c.tag === tag);
}

function getChildText(node: XmlElementNode, tag: string): string {
  const child = getChild(node, tag);
  return child ? child.text : '';
}

function hasChild(node: XmlElementNode, tag: string): boolean {
  return node.children.some((c) => c.tag === tag);
}

/**
 * Parses a standard .jff XML document into a PDAAutomaton.
 * Supports <state>, <transition>, <controlx>/<controly>, <label>, and <note>.
 */
export function parseJffXml(xmlText: string): PDAAutomaton {
  const root = parseSimpleXml(xmlText);
  if (root.tag !== 'structure') {
    throw new Error(`Expected <structure> root tag, found <${root.tag}>.`);
  }

  const fileType = getChildText(root, 'type').trim().toLowerCase();
  if (fileType && fileType !== 'pda') {
    throw new Error(`Unsupported .jff file type "${fileType}". Pila Studio supports "pda" files.`);
  }

  const automatonNode = getChild(root, 'automaton');
  if (!automatonNode) {
    throw new Error('Missing <automaton> section in .jff file.');
  }

  const states: PDAState[] = [];
  const seenIds = new Set<number>();

  for (const stateNode of getChildren(automatonNode, 'state')) {
    const idRaw = stateNode.attrs.id;
    if (idRaw === undefined) {
      throw new Error('State without id attribute encountered.');
    }
    const id = Number.parseInt(idRaw, 10);
    if (!Number.isFinite(id) || seenIds.has(id)) {
      throw new Error(`Invalid or duplicate state ID: ${idRaw}`);
    }
    seenIds.add(id);

    const x = Number.parseFloat(getChildText(stateNode, 'x').trim());
    const y = Number.parseFloat(getChildText(stateNode, 'y').trim());
    const labelText = getChildText(stateNode, 'label').trim();

    states.push({
      id,
      name: stateNode.attrs.name ?? `q${id}`,
      x: Number.isFinite(x) ? x : 120 + states.length * 90,
      y: Number.isFinite(y) ? y : 160,
      initial: hasChild(stateNode, 'initial'),
      final: hasChild(stateNode, 'final'),
      label: labelText || undefined
    });
  }

  const transitions: PDATransition[] = [];
  let transIdx = 0;

  for (const transNode of getChildren(automatonNode, 'transition')) {
    const fromRaw = getChildText(transNode, 'from').trim();
    const toRaw = getChildText(transNode, 'to').trim();
    const from = Number.parseInt(fromRaw, 10);
    const to = Number.parseInt(toRaw, 10);

    if (!seenIds.has(from) || !seenIds.has(to)) {
      throw new Error(`Transition references non-existent state (${fromRaw} -> ${toRaw}).`);
    }

    const cxRaw = getChildText(transNode, 'controlx').trim();
    const cyRaw = getChildText(transNode, 'controly').trim();
    const controlX = cxRaw ? Number.parseFloat(cxRaw) : undefined;
    const controlY = cyRaw ? Number.parseFloat(cyRaw) : undefined;

    transitions.push({
      id: `t-${++transIdx}`,
      from,
      to,
      read: getChildText(transNode, 'read'),
      pop: getChildText(transNode, 'pop'),
      push: getChildText(transNode, 'push'),
      controlX: controlX !== undefined && Number.isFinite(controlX) ? controlX : undefined,
      controlY: controlY !== undefined && Number.isFinite(controlY) ? controlY : undefined
    });
  }

  const notes: PDANote[] = [];
  let noteIdx = 0;
  for (const noteNode of getChildren(automatonNode, 'note')) {
    const x = Number.parseFloat(getChildText(noteNode, 'x').trim());
    const y = Number.parseFloat(getChildText(noteNode, 'y').trim());
    notes.push({
      id: `n-${++noteIdx}`,
      text: getChildText(noteNode, 'text'),
      x: Number.isFinite(x) ? x : 50,
      y: Number.isFinite(y) ? y : 50
    });
  }

  return { states, transitions, notes };
}

function xmlTag(name: string, value: string, indent: string): string {
  if (value === '') {
    return `${indent}<${name}/>`;
  }
  return `${indent}<${name}>${escapeXml(value)}</${name}>`;
}

/**
 * Serializes a PDAAutomaton to standard .jff XML.
 */
export function serializeJffXml(automaton: PDAAutomaton): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?><!--Created with Pila Studio.--><structure>',
    '\t<type>pda</type>',
    '\t<automaton>',
    '\t\t<!--The list of states.-->'
  ];

  for (const s of automaton.states) {
    lines.push(`\t\t<state id="${s.id}" name="${escapeXml(s.name)}">`);
    lines.push(`\t\t\t<x>${s.x.toFixed(1)}</x>`);
    lines.push(`\t\t\t<y>${s.y.toFixed(1)}</y>`);
    if (s.label) {
      lines.push(`\t\t\t<label>${escapeXml(s.label)}</label>`);
    }
    if (s.initial) {
      lines.push('\t\t\t<initial/>');
    }
    if (s.final) {
      lines.push('\t\t\t<final/>');
    }
    lines.push('\t\t</state>');
  }

  lines.push('\t\t<!--The list of transitions.-->');
  for (const t of automaton.transitions) {
    lines.push('\t\t<transition>');
    lines.push(`\t\t\t<from>${t.from}</from>`);
    lines.push(`\t\t\t<to>${t.to}</to>`);
    if (t.controlX !== undefined && t.controlY !== undefined) {
      lines.push(`\t\t\t<controlx>${Math.round(t.controlX)}</controlx>`);
      lines.push(`\t\t\t<controly>${Math.round(t.controlY)}</controly>`);
    }
    lines.push(xmlTag('read', t.read, '\t\t\t'));
    lines.push(xmlTag('pop', t.pop, '\t\t\t'));
    lines.push(xmlTag('push', t.push, '\t\t\t'));
    lines.push('\t\t</transition>');
  }

  for (const n of automaton.notes) {
    lines.push('\t\t<note>');
    lines.push(`\t\t\t<text>${escapeXml(n.text)}</text>`);
    lines.push(`\t\t\t<x>${n.x.toFixed(1)}</x>`);
    lines.push(`\t\t\t<y>${n.y.toFixed(1)}</y>`);
    lines.push('\t\t</note>');
  }

  lines.push('\t</automaton>');
  lines.push('</structure>');
  return lines.join('\n') + '\n';
}
