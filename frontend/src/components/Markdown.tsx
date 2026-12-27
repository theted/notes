import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { nodeText } from '../lib/nodeText';
import { useToast } from './ui/toast';

type Props = { content: string };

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
  const { show } = useToast();
  const [copied, setCopied] = React.useState(false);
  const className = React.isValidElement<{ className?: string }>(children)
    ? children.props.className
    : undefined;
  const langRaw = (/language-([\w-]+)/.exec(className ?? '')?.[1] ?? '').toLowerCase();
  const lang = LANGUAGES[langRaw] ?? langRaw.toUpperCase();
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(nodeText(children));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
      show({
        title: 'Copied to clipboard',
        description: lang ? `Code (${lang}) copied` : 'Code copied',
      });
    } catch {}
  };
  return (
    <div className="relative group mt-3">
      {lang ? (
        <div className="absolute left-2 top-2 z-10 rounded-md border border-white/10 bg-black/60 px-2 py-0.5 text-xs text-gray-300">
          {lang}
        </div>
      ) : null}
      <button
        type="button"
        onClick={onCopy}
        className="absolute right-2 top-2 z-10 rounded-md border border-white/10 bg-black/60 px-2 py-1 text-xs text-gray-200 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <pre
        className={`rounded-xl bg-black/60 ring-1 ring-white/10 p-4 overflow-x-auto ${lang ? 'pt-10' : ''}`}
      >
        {children}
      </pre>
    </div>
  );
};

const Markdown: React.FC<Props> = ({ content }) => {
  return (
    <div className="markdown space-y-4 leading-7 text-gray-200 mt-6">
      <ReactMarkdown
        // Do not allow raw HTML for safety
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          h1: ({ node, ...props }) => (
            <h1 className="text-3xl md:text-4xl font-extralight tracking-tight mt-6" {...props} />
          ),
          h2: ({ node, ...props }) => (
            <h2 className="text-2xl md:text-3xl font-extralight tracking-tight mt-6" {...props} />
          ),
          h3: ({ node, ...props }) => (
            <h3 className="text-xl md:text-2xl font-extralight tracking-tight mt-5" {...props} />
          ),
          h4: ({ node, ...props }) => (
            <h4 className="text-lg md:text-xl font-light tracking-tight mt-4" {...props} />
          ),
          p: ({ node, ...props }) => <p className="mt-3" {...props} />,
          a: ({ node, ...props }) => (
            <a
              className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
              target={props.target ?? '_blank'}
              rel={props.rel ?? 'noopener noreferrer'}
              {...props}
            />
          ),
          ul: ({ node, ...props }) => (
            <ul className="list-disc list-inside space-y-1 mt-2" {...props} />
          ),
          ol: ({ node, ...props }) => (
            <ol className="list-decimal list-inside space-y-1 mt-2" {...props} />
          ),
          li: ({ node, ...props }) => <li className="mt-1" {...props} />,
          table: ({ node, ...props }) => (
            <div className="overflow-x-auto mt-4">
              <table className="w-full text-left border-collapse">{props.children}</table>
            </div>
          ),
          thead: ({ node, ...props }) => <thead className="bg-white/5" {...props} />,
          th: ({ node, ...props }) => (
            <th className="px-3 py-2 text-sm font-medium border-b border-white/10" {...props} />
          ),
          td: ({ node, ...props }) => (
            <td className="px-3 py-2 align-top border-b border-white/10" {...props} />
          ),
          input: ({ checked, ...props }) => (
            // task list checkbox (read-only)
            <input
              type="checkbox"
              checked={Boolean(checked)}
              readOnly
              className="mr-2 align-middle"
              {...props}
            />
          ),
          // react-markdown wraps a code block in <pre>, and only code spans come without one
          code: ({ node: _node, className, ...props }) => (
            <code
              className={
                className ??
                'rounded-md bg-white/10 px-1.5 py-0.5 text-[0.9em] [pre_&]:bg-transparent [pre_&]:p-0'
              }
              {...props}
            />
          ),
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          blockquote: ({ node, ...props }) => (
            <blockquote
              className="border-l-4 border-white/15 pl-4 italic text-gray-300"
              {...props}
            />
          ),
          hr: ({ node, ...props }) => <hr className="my-6 border-white/10" {...props} />,
          strong: ({ node, ...props }) => <strong className="font-semibold" {...props} />,
          em: ({ node, ...props }) => <em className="italic" {...props} />,
        }}
      >
        {content || ''}
      </ReactMarkdown>
    </div>
  );
};

export default Markdown;
