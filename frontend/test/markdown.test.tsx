import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import Markdown from '../src/components/Markdown';
import { ToastProvider } from '../src/components/ui/toast';
import { nodeText } from '../src/lib/nodeText';

const html = (content: string) =>
  renderToStaticMarkup(
    <ToastProvider>
      <Markdown content={content} />
    </ToastProvider>,
  );

describe('Markdown', () => {
  it('keeps a code span inside its sentence', () => {
    assert.match(
      html('Coffee is `um café`, always.'),
      /<p[^>]*>Coffee is <code[^>]*>um café<\/code>, always\.<\/p>/,
    );
  });

  it('renders a code block once, with a copy button', () => {
    const out = html('```bash\nmv -n a b\n```');
    assert.equal(out.match(/<pre/g)?.length, 1);
    assert.match(out, /<button/);
  });

  it('copies highlighted code as the text that was written', () => {
    const code = 'const total = (a: number) => a + 1; // sum\n';
    let copied = '';
    renderToStaticMarkup(
      <ReactMarkdown
        rehypePlugins={[rehypeHighlight]}
        components={{
          pre: ({ children }) => {
            copied = nodeText(children);
            return null;
          },
        }}
      >
        {'```ts\n' + code + '```'}
      </ReactMarkdown>,
    );
    assert.equal(copied, code);
  });

  it('never renders HTML from a note, or links that run script', () => {
    const out = html('<img src=x onerror=alert(1)> [x](javascript:alert(1)) <script>1</script>');
    assert.doesNotMatch(out, /<img|<script|javascript:/);
  });
});
