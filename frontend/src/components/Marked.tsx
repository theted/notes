import React from 'react';
import { splitMarks } from '../lib/marks';

// Text with the highlighter on the words a search matched
const Marked = ({ text, terms }: { text: string; terms?: readonly string[] }) =>
  terms?.length
    ? splitMarks(text, terms).map((piece, i) =>
        piece.marked ? (
          <mark key={i}>{piece.text}</mark>
        ) : (
          <React.Fragment key={i}>{piece.text}</React.Fragment>
        ),
      )
    : text;

export default Marked;
