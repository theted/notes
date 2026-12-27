import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { findSpans } from '../lib/marks';
import { nodeText } from '../lib/nodeText';
import { rehypePlaces } from '../lib/places';

const LANGUAGES: Record<string, string> = {
  js: 'JavaScript',
  javascript: 'JavaScript',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  jsx: 'JSX',
  json: 'JSON',
  bash: 'Bash',
  sh: 'Shell',
  zsh: 'Shell',
  yaml: 'YAML',
  yml: 'YAML',
  md: 'Markdown',
  markdown: 'Markdown',
  html: 'HTML',
  css: 'CSS',
  sql: 'SQL',
};

const CodeBlock = ({ children }: { children?: React.ReactNode }) => {
  const [copied, setCopied] = useState(false);
  const className = React.isValidElement<{ className?: string }>(children)
    ? children.props.className
    : undefined;
  const language = /language-([\w-]+)/.exec(className ?? '')?.[1].toLowerCase();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(nodeText(children));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the code can still be selected
    }
  };
  return (
    <div className="code overflow-hidden rounded-lg bg-sunk">
      <div className="flex items-center justify-between pt-1.5 pr-1.5 pl-4 text-sm text-soft">
        <span>{language ? (LANGUAGES[language] ?? language) : 'Code'}</span>
        <button
          type="button"
          onClick={() => void copy()}
          className="rounded-md px-2.5 py-1 font-medium hover:bg-line hover:text-ink"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre tabIndex={0} className="!pt-1">
        {children}
      </pre>
    </div>
  );
};

type Props = {
  content: string;
  // Words to put the highlighter on
  terms?: readonly string[];
  // Ticking a task; gets the place of its list item in the markdown
  onToggleTask?: (at: number) => void;
  // The rendered headings, whenever they change
  onHeadings?: (headings: HTMLElement[]) => void;
};

// Marks matches with the CSS Custom Highlight API: it paints ranges without touching the DOM that
// React manages. Browsers without it simply show the note unmarked.
const useMarks = (
  ref: React.RefObject<HTMLElement | null>,
  content: string,
  terms: readonly string[] | undefined,
) => {
  const key = terms?.join('\n') ?? '';
  useEffect(() => {
    const root = ref.current;
    if (!root || !key || !('highlights' in CSS)) return;
    const wanted = key.split('\n');
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && ranges.length < 1000; node = walker.nextNode()) {
      for (const { start, end } of findSpans(node.nodeValue ?? '', wanted)) {
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, end);
        ranges.push(range);
      }
    }
    CSS.highlights.set('found', new Highlight(...ranges));
    // Deep in a long note the match would be out of sight
    const first = ranges[0]?.getBoundingClientRect();
    if (first && first.top > window.innerHeight * 0.8) {
      ranges[0].startContainer.parentElement?.scrollIntoView({ block: 'center' });
    }
    return () => void CSS.highlights.delete('found');
  }, [ref, content, key]);
};

const plugins = { remark: [remarkGfm], rehype: [rehypePlaces, rehypeHighlight] };

const Markdown = ({ content, terms, onToggleTask, onHeadings }: Props) => {
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef(onToggleTask);
  useEffect(() => {
    toggle.current = onToggleTask;
  }, [onToggleTask]);

  const rendered = useMemo(() => {
    const components: Components = {
      a: ({ node: _node, ...props }) => (
        <a target="_blank" rel="noopener noreferrer nofollow" {...props} />
      ),
      pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
      table: ({ node: _node, ...props }) => (
        <div className="table overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
          <table {...props} />
        </div>
      ),
      img: ({ node: _node, alt, ...props }) => (
        <img alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer" {...props} />
      ),
      input: ({ node, checked }) => {
        const at = node?.properties.dataTask;
        return (
          <input
            type="checkbox"
            className="task-box"
            aria-label="Done"
            checked={!!checked}
            onChange={() => typeof at === 'number' && toggle.current?.(at)}
          />
        );
      },
    };
    return (
      <ReactMarkdown
        // Raw HTML in a note is dropped, never rendered
        skipHtml
        remarkPlugins={plugins.remark}
        rehypePlugins={plugins.rehype}
        components={components}
      >
        {content}
      </ReactMarkdown>
    );
  }, [content]);

  useMarks(root, content, terms);

  useEffect(() => {
    if (!root.current) return;
    onHeadings?.(Array.from(root.current.querySelectorAll<HTMLElement>('h1, h2, h3')));
  }, [content, onHeadings]);

  return (
    <div ref={root} className="prose">
      {rendered}
    </div>
  );
};

export default memo(Markdown);
