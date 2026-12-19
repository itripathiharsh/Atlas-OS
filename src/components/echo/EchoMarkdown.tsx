import React from 'react';

interface EchoMarkdownProps {
  content: string;
}

/**
 * XSS-safe, theme-aware chat Markdown renderer for Atlas Echo.
 * Supports headings, bold, italic, inline code, fenced code blocks,
 * bullet & numbered lists, blockquotes, horizontal rules, and tables.
 */
function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches **bold**, *italic*, `code`, ~~strike~~, and safe <br> / <br/> tags from LLM tables
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|~~[^~]+~~|<br\s*\/?>)/gi;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (/^<br\s*\/?>$/i.test(token)) {
      nodes.push(<br key={key++} />);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key++} style={{ fontWeight: 650, color: 'var(--text-primary)' }}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key++} style={{ fontStyle: 'italic', opacity: 0.9 }}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '0.78rem',
            padding: '1px 5px',
            borderRadius: 5,
            background: 'color-mix(in oklab, var(--text-primary) 9%, transparent)',
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(<del key={key++}>{token.slice(2, -2)}</del>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(line.trim());
}

export const EchoMarkdown: React.FC<EchoMarkdownProps> = ({ content }) => {
  if (!content) return null;
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={`code-${i}`}
          style={{
            margin: '8px 0',
            padding: '9px 11px',
            borderRadius: 8,
            background: 'color-mix(in oklab, var(--text-primary) 8%, transparent)',
            overflowX: 'auto',
            fontSize: '0.75rem',
            lineHeight: 1.45,
          }}
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Markdown table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          style={{
            margin: '8px 0',
            overflowX: 'auto',
            borderRadius: 9,
            border: '1px solid var(--border-subtle)',
            background: 'var(--surface-card)',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
            <thead>
              <tr style={{ background: 'color-mix(in oklab, var(--text-primary) 6%, transparent)' }}>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    style={{
                      textAlign: 'left',
                      padding: '6px 9px',
                      fontWeight: 600,
                      borderBottom: '1px solid var(--border-subtle)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td
                      key={ci}
                      className="tabular-nums"
                      style={{
                        padding: '5px 9px',
                        borderBottom: ri < bodyRows.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                        verticalAlign: 'top',
                      }}
                    >
                      {renderInline(row[ci] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '10px 0' }} />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        <div
          key={`h-${i}`}
          style={{
            fontWeight: 680,
            fontSize: level <= 2 ? '0.92rem' : '0.84rem',
            letterSpacing: '-0.01em',
            margin: blocks.length ? '10px 0 4px' : '0 0 4px',
            color: 'var(--text-primary)',
          }}
        >
          {renderInline(headingMatch[2])}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          style={{
            margin: '6px 0',
            padding: '6px 10px',
            borderLeft: '3px solid var(--kesar-500)',
            background: 'color-mix(in oklab, var(--kesar-500) 8%, transparent)',
            borderRadius: '0 6px 6px 0',
            fontSize: '0.8rem',
          }}
        >
          {renderInline(trimmed.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    // Unordered list (preserves indentation for nested bullets)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: Array<{ text: string; nested: boolean }> = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        const raw = lines[i];
        const nested = /^\s{2,}[-*•]\s+/.test(raw);
        items.push({ text: raw.trim().replace(/^[-*•]\s+/, ''), nested });
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} style={{ margin: '4px 0 6px', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {items.map((it, idx) => (
            <li
              key={idx}
              style={{
                lineHeight: 1.5,
                marginLeft: it.nested ? 14 : 0,
                listStyleType: it.nested ? 'circle' : 'disc',
              }}
            >
              {renderInline(it.text)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} style={{ margin: '4px 0 6px', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {items.map((it, idx) => (
            <li key={idx} style={{ lineHeight: 1.5 }}>{renderInline(it)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (join consecutive plain lines until blank/block)
    const pLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s|[-*•]\s|\d+\.\s|>\s|```|---)/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} style={{ margin: blocks.length ? '6px 0 0' : '0', lineHeight: 1.55 }}>
        {renderInline(pLines.join(' '))}
      </p>
    );
  }

  return <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{blocks}</div>;
};
