import React from 'react';

/**
 * Lightweight, dependency-free Markdown formatter for Atlas AI responses.
 * Parses a small subset of Markdown (headings, lists, bold, italic, inline
 * code, links, blockquotes) and returns React elements. It never uses
 * innerHTML/dangerouslySetInnerHTML, so AI output cannot inject markup.
 */

const BULLET_RE = /^\s*(?:[-*•]|\u2013|\u2014)\s+(.*)$/;
const NUMBERED_RE = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (/^(https?:|mailto:)/i.test(trimmed)) return true;
  // Relative in-app paths are fine; anything with a scheme like javascript: is not.
  return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
}

/** Inline formatting: **bold**, __bold__, *italic*, _italic_, ~~strike~~, `code`, [text](url). */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern =
    /(\*\*|__)(?=\S)([\s\S]*?\S)\1|(\*|_)(?=\S)([^*_]*?\S)\3|(~~)(?=\S)([\s\S]*?\S)\5|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}-i${i++}`;
    if (match[1]) {
      nodes.push(<strong key={key}>{renderInline(match[2], key)}</strong>);
    } else if (match[4] !== undefined && match[3]) {
      nodes.push(<em key={key}>{renderInline(match[4], key)}</em>);
    } else if (match[5]) {
      nodes.push(<del key={key}>{renderInline(match[6], key)}</del>);
    } else if (match[7] !== undefined) {
      nodes.push(
        <code
          key={key}
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '0.92em',
            background: 'rgba(20, 33, 61, 0.06)',
            borderRadius: 4,
            padding: '1px 5px'
          }}
        >
          {match[7]}
        </code>
      );
    } else if (match[8] !== undefined && match[9] !== undefined) {
      if (isSafeUrl(match[9])) {
        nodes.push(
          <a
            key={key}
            href={match[9]}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--atlas-navy)', fontWeight: 600 }}
            onClick={(e) => e.stopPropagation()}
          >
            {match[8]}
          </a>
        );
      } else {
        nodes.push(match[8]);
      }
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

interface Block {
  type: 'paragraph' | 'heading' | 'list' | 'ordered' | 'blockquote' | 'hr';
  level?: number;
  items?: string[];
}

/** Split raw text into logical blocks (headings, list groups, paragraphs). */
function parseBlocks(raw: string): Block[] {
  const blocks: Block[] = [];
  const lines = (raw || '').replace(/\r\n?/g, '\n').split('\n');

  for (const line of lines) {
    if (!line.trim()) continue;

    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, items: [heading[2].trim()] });
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      continue;
    }

    const bullet = line.match(BULLET_RE);
    if (bullet) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'list') {
        last.items!.push(bullet[1].trim());
      } else {
        blocks.push({ type: 'list', items: [bullet[1].trim()] });
      }
      continue;
    }

    const numbered = line.match(NUMBERED_RE);
    if (numbered) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'ordered') {
        last.items!.push(numbered[2].trim());
      } else {
        blocks.push({ type: 'ordered', items: [numbered[2].trim()] });
      }
      continue;
    }

    const quote = line.match(BLOCKQUOTE_RE);
    if (quote) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'blockquote') {
        last.items!.push(quote[1]);
      } else {
        blocks.push({ type: 'blockquote', items: [quote[1]] });
      }
      continue;
    }

    blocks.push({ type: 'paragraph', items: [line.trim()] });
  }

  return blocks;
}

const HEADING_STYLES: Record<number, React.CSSProperties> = {
  1: { fontSize: 16, fontWeight: 700, margin: '14px 0 6px' },
  2: { fontSize: 15, fontWeight: 700, margin: '12px 0 5px' },
  3: { fontSize: 14, fontWeight: 700, margin: '10px 0 4px' },
  4: { fontSize: 13.5, fontWeight: 700, margin: '10px 0 4px' },
  5: { fontSize: 13, fontWeight: 600, margin: '8px 0 4px' },
  6: { fontSize: 12.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4, margin: '8px 0 4px' }
};

export const AtlasMessageContent: React.FC<{ text: string }> = ({ text }) => {
  if (!text || !text.trim()) {
    return (
      <div style={{ color: 'var(--atlas-text-muted)', fontStyle: 'italic' }}>
        No response was returned. Please try again.
      </div>
    );
  }

  const blocks = parseBlocks(text);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
      {blocks.map((block, bi) => {
        const key = `b${bi}`;

        if (block.type === 'hr') {
          return <div key={key} style={{ borderTop: '1px solid var(--atlas-grey-light)', margin: '4px 0' }} />;
        }

        if (block.type === 'heading') {
          const style = HEADING_STYLES[block.level ?? 6];
          const content = renderInline(block.items![0], key);
          const Tag = (`h${Math.min(block.level ?? 6, 6)}` as unknown) as keyof React.JSX.IntrinsicElements;
          return (
            <Tag key={key} style={{ ...style, marginTop: bi === 0 ? 0 : style.marginTop, lineHeight: 1.4 }}>
              {content}
            </Tag>
          );
        }

        if (block.type === 'list') {
          // Render as clean natural paragraphs instead of raw bullet glyphs.
          return (
            <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {block.items!.map((item, ii) => (
                <p key={`${key}-${ii}`} style={{ margin: 0, paddingLeft: 4 }}>
                  {renderInline(item, `${key}-${ii}`)}
                </p>
              ))}
            </div>
          );
        }

        if (block.type === 'ordered') {
          return (
            <ol key={key} style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 5 }}>
              {block.items!.map((item, ii) => (
                <li key={`${key}-${ii}`} style={{ paddingLeft: 2 }}>
                  {renderInline(item, `${key}-${ii}`)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={key}
              style={{
                margin: 0,
                padding: '6px 10px',
                borderLeft: '3px solid var(--atlas-yellow)',
                background: 'var(--atlas-white)',
                borderRadius: 4,
                fontStyle: 'italic'
              }}
            >
              {renderInline(block.items!.join(' '), key)}
            </blockquote>
          );
        }

        return (
          <p key={key} style={{ margin: 0 }}>
            {renderInline(block.items![0], key)}
          </p>
        );
      })}
    </div>
  );
};
