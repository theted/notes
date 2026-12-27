import React from 'react';

// The text inside rendered React children. Highlighted code arrives as nested <span> elements, so
// String(children) would give "[object Object]".
export const nodeText = (node: React.ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return nodeText(node.props.children);
  }
  return '';
};
