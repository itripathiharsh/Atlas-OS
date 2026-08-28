import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { MarkdownViewer } from '../../src/components/MarkdownViewer';

describe('MarkdownViewer & Knowledge Rendering', () => {
  it('renders headings, bold text, and code blocks correctly', () => {
    const sample = `# Heading 1
This is **important bold** and *italic* text.
\`\`\`ts
const x = 42;
\`\`\`
- Bullet 1
- Bullet 2`;

    const { container } = render(React.createElement(MarkdownViewer, { content: sample }));

    expect(screen.getByText('Heading 1')).toBeInTheDocument();
    expect(screen.getByText('important bold')).toBeInTheDocument();
    expect(screen.getByText('const x = 42;')).toBeInTheDocument();
    expect(screen.getByText('Bullet 1')).toBeInTheDocument();
  });

  it('renders fallback when content is empty', () => {
    render(React.createElement(MarkdownViewer, { content: '' }));
    expect(screen.getByText('No document content available.')).toBeInTheDocument();
  });
});
