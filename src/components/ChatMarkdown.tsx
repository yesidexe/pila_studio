import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`c-${key++}`} className="chat-md-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`b-${key++}`}>{token.slice(2, -2)}</strong>);
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function parseTableRows(lines: string[]): { headers: string[]; rows: string[][] } | null {
  if (lines.length < 2) return null;
  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  const headers = splitRow(lines[0]);
  const isSeparator = /^[\s|:-]+$/.test(lines[1]);
  const bodyLines = isSeparator ? lines.slice(2) : lines.slice(1);
  const rows = bodyLines.map(splitRow);
  return { headers, rows };
}

export const ChatMarkdown: React.FC<{ content: string }> = ({ content }) => {
  if (!content.trim()) return null;

  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let idx = 0;
  let key = 0;

  while (idx < lines.length) {
    const line = lines[idx];
    const trimmed = line.trim();

    if (!trimmed) {
      idx++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      idx++;
      while (idx < lines.length && !lines[idx].trim().startsWith('```')) {
        codeLines.push(lines[idx]);
        idx++;
      }
      if (idx < lines.length) idx++;
      elements.push(
        <div key={`pre-${key++}`} className="chat-md-code-wrap">
          {lang && <div className="chat-md-code-lang">{lang}</div>}
          <pre className="chat-md-pre">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Markdown table
    if (trimmed.startsWith('|')) {
      const tableLines: string[] = [];
      while (idx < lines.length && lines[idx].trim().startsWith('|')) {
        tableLines.push(lines[idx]);
        idx++;
      }
      const parsed = parseTableRows(tableLines);
      if (parsed && parsed.headers.length > 0) {
        elements.push(
          <div key={`tbl-${key++}`} className="chat-md-table-wrap">
            <table className="chat-md-table">
              <thead>
                <tr>
                  {parsed.headers.map((h, i) => (
                    <th key={i}>{renderInline(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{renderInline(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      elements.push(
        <div key={`h-${key++}`} className="chat-md-heading">
          {renderInline(headingMatch[2])}
        </div>
      );
      idx++;
      continue;
    }

    // Bullet or numbered list
    if (/^(?:[-*•]|\d+\.)\s+/.test(trimmed)) {
      const items: string[] = [];
      while (idx < lines.length && /^(?:[-*•]|\d+\.)\s+/.test(lines[idx].trim())) {
        items.push(lines[idx].trim().replace(/^(?:[-*•]|\d+\.)\s+/, ''));
        idx++;
      }
      elements.push(
        <ul key={`ul-${key++}`} className="chat-md-list">
          {items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Regular paragraph (combine consecutive plain lines)
    const paraLines: string[] = [];
    while (
      idx < lines.length &&
      lines[idx].trim() !== '' &&
      !lines[idx].trim().startsWith('```') &&
      !lines[idx].trim().startsWith('|') &&
      !/^(#{1,3})\s+/.test(lines[idx].trim()) &&
      !/^(?:[-*•]|\d+\.)\s+/.test(lines[idx].trim())
    ) {
      paraLines.push(lines[idx]);
      idx++;
    }

    elements.push(
      <p key={`p-${key++}`} className="chat-md-p">
        {paraLines.map((pl, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pl)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="chat-md-root">{elements}</div>;
};
