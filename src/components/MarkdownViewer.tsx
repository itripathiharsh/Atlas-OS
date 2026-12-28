import React from 'react';

interface MarkdownViewerProps {
  content: string;
  className?: string;
  style?: React.CSSProperties;
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({ content, className = '', style }) => {
  if (!content) {
    return <p style={{ color: 'var(--atlas-text-muted)', fontStyle: 'italic' }}>No document content available.</p>;
  }

  // Parse lines into structured blocks
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBuffer: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Code blocks ```
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        elements.push(
          <pre
            key={`code-${i}`}
            style={{
              background: 'var(--atlas-surface-muted)',
              border: '1px solid var(--atlas-grey)',
              borderRadius: 8,
              padding: '14px 16px',
              overflowX: 'auto',
              fontFamily: 'monospace',
              fontSize: 13,
              margin: '16px 0',
              lineHeight: 1.5,
              color: 'var(--atlas-navy)'
            }}
          >
            <code>{codeBuffer.join('\n')}</code>
          </pre>
        );
        codeBuffer = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      continue;
    }

    // Headings
    if (line.startsWith('# ')) {
      elements.push(
        <h1 key={`h1-${i}`} style={{ fontSize: 24, margin: '24px 0 12px', fontWeight: 700, color: 'var(--atlas-navy)' }}>
          {renderInline(line.substring(2))}
        </h1>
      );
    } else if (line.startsWith('## ')) {
      elements.push(
        <h2 key={`h2-${i}`} style={{ fontSize: 20, margin: '20px 0 10px', fontWeight: 700, color: 'var(--atlas-navy)' }}>
          {renderInline(line.substring(3))}
        </h2>
      );
    } else if (line.startsWith('### ')) {
      elements.push(
        <h3 key={`h3-${i}`} style={{ fontSize: 16, margin: '16px 0 8px', fontWeight: 700, color: 'var(--atlas-navy)' }}>
          {renderInline(line.substring(4))}
        </h3>
      );
    } else if (line.trim() === '---' || line.trim() === '***') {
      elements.push(
        <hr key={`hr-${i}`} style={{ border: 'none', borderTop: '1px solid var(--atlas-grey)', margin: '24px 0' }} />
      );
    } else if (line.startsWith('> ')) {
      elements.push(
        <blockquote
          key={`quote-${i}`}
          style={{
            borderLeft: '4px solid var(--atlas-yellow)',
            background: 'var(--atlas-surface-muted)',
            padding: '10px 16px',
            margin: '14px 0',
            borderRadius: '0 6px 6px 0',
            fontStyle: 'italic',
            color: 'var(--atlas-text-body-muted)'
          }}
        >
          {renderInline(line.substring(2))}
        </blockquote>
      );
    } else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      elements.push(
        <li key={`li-${i}`} style={{ marginLeft: 24, marginBottom: 6, color: 'inherit' }}>
          {renderInline(line.trim().substring(2))}
        </li>
      );
    } else if (/^\d+\.\s/.test(line.trim())) {
      const text = line.trim().replace(/^\d+\.\s/, '');
      elements.push(
        <li key={`oli-${i}`} style={{ marginLeft: 24, marginBottom: 6, listStyleType: 'decimal', color: 'inherit' }}>
          {renderInline(text)}
        </li>
      );
    } else if (line.trim() === '') {
      elements.push(<div key={`spacer-${i}`} style={{ height: 12 }} />);
    } else {
      elements.push(
        <p key={`p-${i}`} style={{ margin: '8px 0', lineHeight: 1.7, color: 'inherit' }}>
          {renderInline(line)}
        </p>
      );
    }
  }

  return (
    <div className={`markdown-body ${className}`} style={{ ...style, lineHeight: 1.7 }}>
      {elements}
    </div>
  );
};

function renderInline(text: string): React.ReactNode {
  // Simple regex parser for **bold**, *italic*, `code`, and [links](url)
  const parts: React.ReactNode[] = [];
  let remaining = text;
  let keyIndex = 0;

  while (remaining.length > 0) {
    // Bold **text**
    const boldMatch = remaining.match(/\*\*(.+?)\*\*/);
    // Italic *text*
    const italicMatch = remaining.match(/\*(.+?)\*/);
    // Inline code `code`
    const codeMatch = remaining.match(/`(.+?)`/);
    // Link [text](url)
    const linkMatch = remaining.match(/\[(.+?)\]\((.+?)\)/);

    // Find earliest match
    const matches = [
      boldMatch ? { type: 'bold', index: boldMatch.index!, match: boldMatch } : null,
      italicMatch ? { type: 'italic', index: italicMatch.index!, match: italicMatch } : null,
      codeMatch ? { type: 'code', index: codeMatch.index!, match: codeMatch } : null,
      linkMatch ? { type: 'link', index: linkMatch.index!, match: linkMatch } : null
    ].filter(Boolean) as { type: string; index: number; match: RegExpMatchArray }[];

    if (matches.length === 0) {
      parts.push(remaining);
      break;
    }

    matches.sort((a, b) => a.index - b.index);
    const earliest = matches[0];

    // Push text before match
    if (earliest.index > 0) {
      parts.push(remaining.substring(0, earliest.index));
    }

    if (earliest.type === 'bold') {
      parts.push(<strong key={`b-${keyIndex++}`}>{earliest.match[1]}</strong>);
    } else if (earliest.type === 'italic') {
      parts.push(<em key={`i-${keyIndex++}`}>{earliest.match[1]}</em>);
    } else if (earliest.type === 'code') {
      parts.push(
        <code
          key={`c-${keyIndex++}`}
          style={{
            background: 'var(--atlas-surface-muted)',
            padding: '2px 6px',
            borderRadius: 4,
            fontSize: '0.9em',
            fontFamily: 'monospace',
            color: 'var(--text-primary)'
          }}
        >
          {earliest.match[1]}
        </code>
      );
    } else if (earliest.type === 'link') {
      parts.push(
        <a
          key={`a-${keyIndex++}`}
          href={earliest.match[2]}
          target="_blank"
          rel="noreferrer"
          style={{ color: 'var(--accent-gold)', textDecoration: 'underline' }}
        >
          {earliest.match[1]}
        </a>
      );
    }

    remaining = remaining.substring(earliest.index + earliest.match[0].length);
  }

  return parts;
}
