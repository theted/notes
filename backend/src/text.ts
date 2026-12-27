// Lowercases and drops accents one character at a time, so positions in the result line up with
// the original: "Graça" becomes "graca", and a match at 2 is still at 2.
export const fold = (text: string): string =>
  text
    .replace(/[\u0080-\uffff]/g, (char) => {
      const base = char.normalize('NFD')[0].toLowerCase();
      return base.length === 1 ? base : char;
    })
    .toLowerCase();

// Markdown down to one line of readable text, for list previews and search snippets
export const plainText = (markdown: string): string =>
  markdown
    .replace(/```[^\n]*\n?/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, '')
    .replace(/\s*\|\s*/g, ' ')
    .replace(/(\*\*|__|~~|`)(.*?)\1/g, '$2')
    .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=$|[\s).,;:!?])/gm, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
