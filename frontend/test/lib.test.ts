import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  continueList,
  fence,
  sourceOffset,
  titleFor,
  toggleLines,
  toggleTask,
  toggleWrap,
  type Edit,
} from '../src/lib/editing';
import { groupByDate, rowTime } from '../src/lib/dates';
import { findSpans, splitMarks } from '../src/lib/marks';

const run = (text: string, edit: Edit | null) =>
  edit && text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
const caret = (at: number) => ({ start: at, end: at });

describe('lists', () => {
  const enter = (text: string) => run(text, continueList(text, caret(text.length)));

  it('go on with the next item', () => {
    assert.equal(enter('- milk'), '- milk\n- ');
    assert.equal(enter('  * milk'), '  * milk\n  * ');
    assert.equal(enter('9. milk'), '9. milk\n10. ');
    assert.equal(enter('- [x] milk'), '- [x] milk\n- [ ] ');
  });
  it('end on an empty item', () => {
    assert.equal(enter('- milk\n- '), '- milk\n');
    assert.equal(enter('- milk\n- [ ] '), '- milk\n');
  });
  it('leave everything else alone', () => {
    assert.equal(enter('just text'), null);
    assert.equal(continueList('- milk', caret(1)), null);
    assert.equal(enter('-not a list'), null);
  });
});

describe('formatting', () => {
  it('puts a marker on every line, and takes it off again', () => {
    const on = toggleLines('a\nb\nc', { start: 0, end: 3 }, '- ');
    assert.equal(run('a\nb\nc', on), '- a\n- b\nc');
    assert.equal(
      run('- a\n- b\nc', toggleLines('- a\n- b\nc', { start: 0, end: 7 }, '- ')),
      'a\nb\nc',
    );
  });
  it('wraps and unwraps', () => {
    const edit = toggleWrap('a word', { start: 2, end: 6 }, '**');
    assert.equal(run('a word', edit), 'a **word**');
    assert.equal(run('a **word**', toggleWrap('a **word**', edit.select, '**')), 'a word');
  });
  it('starts a code block on its own line', () => {
    const edit = fence('text', caret(4));
    assert.equal(run('text', edit), 'text\n```javascript\n\n```');
    assert.equal(edit.select.start, 'text\n```javascript\n'.length);
  });
});

describe('tasks', () => {
  it('toggle the box at that place only', () => {
    const text = '- [ ] one\n- [x] two\n';
    assert.equal(toggleTask(text, 0), '- [x] one\n- [x] two\n');
    assert.equal(toggleTask(text, 10), '- [ ] one\n- [ ] two\n');
    assert.equal(toggleTask('plain', 0), null);
  });
});

describe('finding a place in the markdown from the page', () => {
  it('skips the markup in between', () => {
    const source = '# Hi\n\nGo to the **old** [market](https://example.org) early.';
    const from = source.indexOf('Go');
    const at = sourceOffset(source, from, 'Go to the old market ');
    assert.equal(source.slice(at), 'early.');
  });
  it('copes with line breaks shown as spaces', () => {
    assert.equal('- one\n  two'.slice(sourceOffset('- one\n  two', 0, 'one ')), '  two');
  });
});

describe('titles', () => {
  it('fall back to the first line of text', () => {
    assert.equal(titleFor('  Mine ', 'x'), 'Mine');
    assert.equal(titleFor('', '\n## Hello there\nmore'), 'Hello there');
    assert.equal(titleFor('', '- [ ] buy milk'), 'buy milk');
    assert.equal(titleFor('', '  \n'), 'Untitled');
    assert.equal(titleFor('', 'x'.repeat(200)).length, 80);
  });
});

describe('dates', () => {
  const now = new Date(2026, 11, 27, 15, 0);
  const at = (...parts: [number, number, number, number?]) => new Date(...parts).toISOString();

  it('group notes the way people look for them', () => {
    const notes = [
      at(2026, 11, 27, 9),
      at(2026, 11, 26, 23),
      at(2026, 11, 22),
      at(2026, 11, 3),
      at(2026, 9, 3),
      at(2025, 9, 3),
    ].map((updatedAt, id) => ({ id, title: '', preview: '', updatedAt }));
    assert.deepEqual(
      groupByDate(notes, now).map((g) => g.label),
      ['Today', 'Yesterday', 'Earlier this week', 'Earlier this month', 'October', '2025'],
    );
  });
  it('show only what the group leaves open', () => {
    assert.equal(rowTime(at(2026, 11, 22), now), 'Tue');
    assert.equal(rowTime(at(2026, 9, 3), now), '3 Oct');
  });
});

describe('marks', () => {
  it('ignore case and accents, and keep the original text', () => {
    const pieces = splitMarks('Flat in Graça, near Graca', ['graca']);
    assert.deepEqual(
      pieces.filter((p) => p.marked).map((p) => p.text),
      ['Graça', 'Graca'],
    );
    assert.equal(pieces.map((p) => p.text).join(''), 'Flat in Graça, near Graca');
  });
  it('merge when terms overlap', () => {
    assert.deepEqual(findSpans('basilica', ['basil', 'silica']), [{ start: 0, end: 8 }]);
  });
});
