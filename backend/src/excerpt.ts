type Block = { type: 'code' | 'text'; content: string; lang?: string };

const MAX_PARAS = 15;
// A code block is kept if it comes this early
const CODE_WITHIN_PARAS = 6;
const MAX_CODE_LINES = 80;
const MAX_LINES_PER_PARA = 20;
const MAX_CHARS = 4000;

const splitBlocks = (src: string): Block[] => {
  const blocks: Block[] = [];
  let last = 0;
  for (const match of src.matchAll(/```([\w-]*)\n([\s\S]*?)```/g)) {
    if (match.index > last) blocks.push({ type: 'text', content: src.slice(last, match.index) });
    blocks.push({ type: 'code', content: match[2], lang: match[1] });
    last = match.index + match[0].length;
  }
  if (last < src.length) blocks.push({ type: 'text', content: src.slice(last) });
  return blocks;
};

const paragraphs = (text: string): string[] =>
  text
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((para) => {
      const lines = para.split('\n');
      return lines.length > MAX_LINES_PER_PARA
        ? `${lines.slice(0, MAX_LINES_PER_PARA).join('\n')}\n…`
        : para;
    });

// The start of a note as markdown that can be rendered on its own: no raw HTML, links and images
// as their text, and at most one short code block
export const toExcerpt = (markdown: string): string => {
  const src = markdown
    .replace(/<[^>]+>/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  const paras: string[] = [];
  let hasCode = false;
  for (const { type, content, lang } of splitBlocks(src)) {
    if (paras.length >= MAX_PARAS) break;
    if (type === 'text') {
      paras.push(...paragraphs(content).slice(0, MAX_PARAS - paras.length));
      continue;
    }
    if (hasCode || paras.length > CODE_WITHIN_PARAS) continue;
    const lines = content.replace(/\s+$/, '').split('\n');
    if (lines.length <= MAX_CODE_LINES) {
      hasCode = true;
      paras.push(['```' + (lang ?? ''), ...lines, '```'].join('\n'));
    } else paras.push('`…code omitted…`');
  }

  const excerpt = paras.join('\n\n').trim();
  return excerpt.length > MAX_CHARS ? `${excerpt.slice(0, MAX_CHARS).trimEnd()}…` : excerpt;
};
