import { describe, expect, it } from 'vitest';
import {
  formatReadableMath,
  getAutocompleteSuggestion,
  splitSummaryAndExtra,
  stripPdaBlockForDisplay
} from '../mathText';

describe('Readable math formatter and structured block splitter', () => {
  it('converts raw LaTeX delimiters into clean Unicode math while preserving code and standalone $', () => {
    const raw =
      '\\[\nL = \\{ a^n b \\mid n \\ge 0 \\}\n\\]\nRegla: $S \\to aTb \\mid \\lambda$, $Z_0$, $a^{2n}$ y pila con símbolo $ o código `$a^n$`';
    const clean = formatReadableMath(raw);

    expect(clean).not.toContain('\\[');
    expect(clean).not.toContain('\\{');
    expect(clean).not.toContain('\\mid');
    expect(clean).not.toContain('\\ge');
    expect(clean).not.toContain('\\to');
    expect(clean).toContain('L = { aⁿ b | n ≥ 0 }');
    expect(clean).toContain('S → aTb | λ');
    expect(clean).toContain('Z₀');
    expect(clean).toContain('a²ⁿ');
    expect(clean).toContain('símbolo $');
    expect(clean).toContain('`$a^n$`');
  });

  it('suggests arrow after isolated nonterminal and lambda after pipe or semicolon', () => {
    expect(getAutocompleteSuggestion('S')?.insert).toBe(' → ');
    expect(getAutocompleteSuggestion('S → aSb | T')?.insert).toBe(' → ');
    expect(getAutocompleteSuggestion('S → aSb | ')?.insert).toBe('λ');
    expect(getAutocompleteSuggestion('q1 -> q1 : λ, T ; ')?.insert).toBe('λ');
    expect(getAutocompleteSuggestion('Hola mundo')).toBeNull();
  });

  it('strips fenced pda blocks cleanly even if unclosed', () => {
    const msg =
      'Resumen corto.\n```pda\nSTATES: q0(initial), q1(final)\nTRANSITIONS:\nq0 -> q1 : a, Z ; λ\n```\n';
    expect(stripPdaBlockForDisplay(msg)).toBe('Resumen corto.');

    const truncated = 'Resumen corto.\n```pda\nSTATES: q0(initial)\nTRANSITIONS:';
    expect(stripPdaBlockForDisplay(truncated)).toBe('Resumen corto.');
  });

  it('splits by complete structural blocks without slicing paragraphs mid-sentence', () => {
    const withTable =
      'Construcción en 3 estados.\n\n| Origen | Destino | Lee | Pop | Push |\n|---|---|---|---|---|\n| q0 | q1 | λ | Z | SZ |';
    const r1 = splitSummaryAndExtra(withTable, true);
    expect(r1.summary).toBe('Construcción en 3 estados.');
    expect(r1.extra).toContain('| Origen |');

    // A single 5-line paragraph in general chat stays intact without being chopped in half
    const singleParagraph = 'Linea 1\nLinea 2\nLinea 3\nLinea 4\nLinea 5';
    const r2 = splitSummaryAndExtra(singleParagraph, false);
    expect(r2.summary).toBe(singleParagraph);
    expect(r2.extra).toBe('');
  });
});
