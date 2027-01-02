import React, { useState } from 'react';
import { nodeText } from '../lib/nodeText';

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

export default CodeBlock;
