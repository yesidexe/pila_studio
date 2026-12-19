const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  n: 'ⁿ',
  m: 'ᵐ',
  i: 'ⁱ',
  j: 'ʲ',
  k: 'ᵏ',
  R: 'ᴿ',
  '+': '⁺',
  '-': '⁻'
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '³' === '³' ? '₃' : '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉'
};

function toSuperscript(expr: string): string | null {
  const chars = [...expr];
  const mapped = chars.map((ch) => SUPERSCRIPT_MAP[ch]);
  return mapped.every(Boolean) ? mapped.join('') : null;
}

function toSubscript(expr: string): string | null {
  const chars = [...expr];
  const mapped = chars.map((ch) => SUBSCRIPT_MAP[ch]);
  return mapped.every(Boolean) ? mapped.join('') : null;
}

function convertMathProseSegment(segment: string): string {
  let text = segment
    .replace(/\\\[|\\\]|\\\(|\\\)/g, '')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\[,;:!]/g, ' ')
    .replace(/\\quad|\\qquad/g, '  ')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\Rightarrow\*/g, '⇒*')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\rightarrow|\\to(?![a-zA-Z])/g, '→')
    .replace(/\\vdash\*/g, '⊢*')
    .replace(/\\vdash/g, '⊢')
    .replace(/\\lambda(?![a-zA-Z])/g, 'λ')
    .replace(/\\varepsilon|\\epsilon(?![a-zA-Z])/g, 'ε')
    .replace(/\\mid(?![a-zA-Z])/g, '|')
    .replace(/\\geq|\\ge(?![a-zA-Z])/g, '≥')
    .replace(/\\leq|\\le(?![a-zA-Z])/g, '≤')
    .replace(/\\neq|\\ne(?![a-zA-Z])/g, '≠')
    .replace(/\\notin(?![a-zA-Z])/g, '∉')
    .replace(/\\in(?![a-zA-Z])/g, '∈')
    .replace(/\\emptyset|\\varnothing(?![a-zA-Z])/g, '∅')
    .replace(/\\cup(?![a-zA-Z])/g, '∪')
    .replace(/\\cap(?![a-zA-Z])/g, '∩')
    .replace(/\\Sigma(?![a-zA-Z])/g, 'Σ')
    .replace(/\\Gamma(?![a-zA-Z])/g, 'Γ')
    .replace(/\\delta(?![a-zA-Z])/g, 'δ')
    .replace(/\\cdot(?![a-zA-Z])/g, '·')
    .replace(/\\times(?![a-zA-Z])/g, '×')
    // Only unwrap inline $math$ when it contains no leading/trailing spaces (preserves standalone $ stack symbols)
    .replace(/\$([^\s$][^$\n]*?[^\s$]|[A-Za-z0-9\\])\$/g, '$1');

  text = text.replace(/\^\{([0-9nmijkR+-]+)\}/g, (full, inner: string) => {
    return toSuperscript(inner) ?? full;
  });
  text = text.replace(/\^([0-9nmijkR])/g, (full, ch: string) => {
    return SUPERSCRIPT_MAP[ch] ?? full;
  });

  text = text.replace(/_\{([0-9]+)\}/g, (full, inner: string) => {
    return toSubscript(inner) ?? full;
  });
  text = text.replace(/_([0-9])/g, (full, ch: string) => {
    return SUBSCRIPT_MAP[ch] ?? full;
  });

  text = text.replace(/\{\s+/g, '{ ').replace(/\s+\}/g, ' }');
  return text;
}

/**
 * Converts raw LaTeX delimiters and commands emitted by LLMs into clean,
 * human-readable Unicode math while leaving fenced and inline code blocks untouched.
 */
export function formatReadableMath(raw: string): string {
  if (!raw) return raw;

  const codePlaceholders: string[] = [];
  const masked = raw.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const token = `\u0000PILACODE:${codePlaceholders.length}\u0000`;
    codePlaceholders.push(match);
    return token;
  });

  const formatted = convertMathProseSegment(masked);
  return formatted.replace(/\u0000PILACODE:(\d+)\u0000/g, (_, idx) => codePlaceholders[Number(idx)] ?? '');
}

/**
 * Strips the fenced ```pda ... ``` block (closed or unclosed) when a PDA card is already rendered.
 */
export function stripPdaBlockForDisplay(text: string): string {
  return text
    .replace(/```(?:pda|pila-pda)\s*\n[\s\S]*?(?:```|$)/gi, '')
    .replace(/```\s*\n[\s\S]*?STATES\s*:[\s\S]*?(?:```|$)/gi, '')
    .trim();
}

function isTableBlock(block: string): boolean {
  const lines = block
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length >= 2 && lines.every((l) => l.startsWith('|'));
}

/**
 * Splits an assistant reply by complete logical blocks (paragraphs, tables, fenced code blocks)
 * rather than arbitrary line numbers, so sentences, tables, and code blocks are never cut in half.
 */
export function splitSummaryAndExtra(
  text: string,
  hasPdaCard: boolean
): { summary: string; extra: string } {
  const trimmed = text.trim();
  if (!trimmed) return { summary: '', extra: '' };

  // Tokenize into complete structural blocks (preserving fenced code blocks intact)
  const blocks: string[] = [];
  const lines = trimmed.split('\n');
  let cur: string[] = [];
  let inFence = false;
  let inTable = false;

  const flush = () => {
    const joined = cur.join('\n').trim();
    if (joined) blocks.push(joined);
    cur = [];
  };

  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('```')) {
      if (!inFence && cur.length > 0 && !inTable) {
        flush();
      }
      inFence = !inFence;
      cur.push(line);
      if (!inFence) {
        flush();
      }
      continue;
    }

    if (inFence) {
      cur.push(line);
      continue;
    }

    if (t === '') {
      inTable = false;
      flush();
      continue;
    }

    const lineIsTable = t.startsWith('|');
    if (lineIsTable !== inTable && cur.length > 0) {
      flush();
    }
    inTable = lineIsTable;
    cur.push(line);
  }
  flush();

  if (blocks.length === 0) {
    return { summary: trimmed, extra: '' };
  }

  if (hasPdaCard) {
    // If the entire reply before the PDA card is a transition table, put the table in collapsible details
    if (isTableBlock(blocks[0])) {
      return { summary: '', extra: blocks.join('\n\n') };
    }
    // Keep the lead explanation block visible; fold secondary tables/notes cleanly if present
    const summary = blocks[0];
    const extra = blocks.slice(1).join('\n\n').trim();
    return { summary, extra };
  }

  // In general / theoretical chat, never hide short or medium answers behind a dropdown.
  // Only fold trailing blocks when the reply is genuinely long (4+ blocks and > 700 chars).
  if (blocks.length <= 3 || trimmed.length <= 700) {
    return { summary: trimmed, extra: '' };
  }

  return {
    summary: blocks.slice(0, 2).join('\n\n').trim(),
    extra: blocks.slice(2).join('\n\n').trim()
  };
}

export interface AutocompleteSuggestion {
  label: string;
  insert: string;
}

/**
 * Returns a non-intrusive Tab-accept suggestion for obvious grammar/PDA typing contexts.
 */
export function getAutocompleteSuggestion(textBeforeCursor: string): AutocompleteSuggestion | null {
  if (!textBeforeCursor) return null;
  if (/(?:^|[\s,])([STABC])$/.test(textBeforeCursor)) {
    return { label: 'Tab →', insert: ' → ' };
  }
  if (/(?:\||;)\s*$/.test(textBeforeCursor)) {
    return { label: 'Tab λ', insert: 'λ' };
  }
  return null;
}
