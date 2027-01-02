import React, { createContext, memo, use, useEffect, useMemo, useRef } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { useMarks } from '../hooks/useMarks';
import { rehypePlaces } from '../lib/places';
import CodeBlock from './CodeBlock';

type Props = {
  content: string;
  // Words to put the highlighter on
  terms?: readonly string[];
  // Ticking a task; gets the place of its list item in the markdown
  onToggleTask?: (at: number) => void;
  // The rendered headings, whenever they change
  onHeadings?: (headings: HTMLElement[]) => void;
};

const plugins = { remark: [remarkGfm], rehype: [rehypePlaces, rehypeHighlight] };

// What ticking a task calls; a context, so that the boxes stay the same elements when it changes
const Tick = createContext<((at: number) => void) | undefined>(undefined);

const TaskBox = ({ node, checked }: React.ComponentProps<'input'> & ExtraProps) => {
  const tick = use(Tick);
  const at = node?.properties.dataTask;
  return (
    <input
      type="checkbox"
      className="task-box"
      aria-label="Done"
      checked={!!checked}
      onChange={() => typeof at === 'number' && tick?.(at)}
    />
  );
};

// Outside the component: react-markdown uses these as element types, and a new one on every render
// would replace the element on the page, taking the keyboard focus with it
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
  input: TaskBox,
};

const Markdown = ({ content, terms, onToggleTask, onHeadings }: Props) => {
  const root = useRef<HTMLDivElement>(null);
  const rendered = useMemo(
    () => (
      <ReactMarkdown
        // Raw HTML in a note is dropped, never rendered
        skipHtml
        remarkPlugins={plugins.remark}
        rehypePlugins={plugins.rehype}
        components={components}
      >
        {content}
      </ReactMarkdown>
    ),
    [content],
  );

  useMarks(root, content, terms);

  useEffect(() => {
    if (!root.current) return;
    onHeadings?.(Array.from(root.current.querySelectorAll<HTMLElement>('h1, h2, h3')));
  }, [content, onHeadings]);

  return (
    <div ref={root} className="prose">
      <Tick value={onToggleTask}>{rendered}</Tick>
    </div>
  );
};

export default memo(Markdown);
