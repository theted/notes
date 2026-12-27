import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helpers.js';
import { rankNotes } from '../src/search.js';
import { fold, plainText } from '../src/text.js';
import type { Note } from '../src/types.js';

const { call, stop } = await startApp();
after(stop);

let id = 0;
const note = (title: string, content = '', updatedAt = '2026-01-01T00:00:00.000Z'): Note => ({
  id: ++id,
  title,
  content,
  originalContent: null,
  createdAt: updatedAt,
  updatedAt,
});
const search = (notes: Note[], query: string) => rankNotes(notes, query).map((h) => h.note.title);

describe('search', () => {
  it('finds a note by its title alone, however many others match in full', () => {
    const notes = [
      note('Monstera one', 'the monstera'),
      note('Monstera two', 'a monstera pot'),
      note('Monstera three', 'monstera soil'),
      note('Monstera', 'water weekly'),
      note('Something else', 'nothing here'),
    ];
    const found = search(notes, 'monstera');
    assert.equal(found[0], 'Monstera');
    assert.equal(found.length, 4);
  });

  it("doesn't match notes that only hold the letters somewhere, in order", () => {
    const long = 'Bring a small tin. It is late, and the evening bus is slow.';
    assert.deepEqual(search([note('Bus', long), note('Basil', 'repot it')], 'basil'), ['Basil']);
  });

  it('forgives a typo, skipped letters and a half-typed word', () => {
    const notes = [note('Basil and the other plants', 'the monstera'), note('Retro actions')];
    for (const query of ['bsail', 'basli', 'basol', 'monstra', 'mnstra', 'monstre', 'plan']) {
      assert.deepEqual(search(notes, query), ['Basil and the other plants'], query);
    }
    assert.deepEqual(search(notes, 'xylophone'), []);
  });

  it('marks the word it found, not the typo', () => {
    const [hit] = rankNotes([note('Plants', 'Water the monstera on Friday.')], 'monstra');
    assert.deepEqual(hit.terms, ['monstera']);
  });

  it('ignores case and accents', () => {
    assert.deepEqual(search([note('Flat in Graça')], 'GRACA'), ['Flat in Graça']);
    assert.equal(fold('Ärlig İstanbul Graça').length, 'Ärlig İstanbul Graça'.length);
  });

  it('wants every word of the query, in the title or the text', () => {
    const notes = [
      note('Lisbon', 'train tickets'),
      note('Porto', 'train tickets'),
      note('Lisbon train', ''),
      note('Lisbon', 'the train to Sintra'),
    ];
    assert.deepEqual(search(notes, 'lisbon train'), ['Lisbon train', 'Lisbon', 'Lisbon']);
  });

  it('puts the newest first when notes match equally well', () => {
    const notes = [
      note('Tea', 'x', '2026-01-01T00:00:00.000Z'),
      note('Tea', 'y', '2026-02-01T00:00:00.000Z'),
    ];
    assert.equal(rankNotes(notes, 'tea')[0].note.content, 'y');
  });

  it('shows the text around the match, from deep inside a long note', () => {
    const [hit] = rankNotes(
      [note('Long', `${'filler words '.repeat(500)}the causeway is safe`)],
      'causeway',
    );
    assert.match(hit.snippet, /^….*the causeway is safe$/);
    assert.ok(hit.snippet.length < 200);
  });

  it('stays quick over a big notebook', () => {
    const body = Array.from({ length: 400 }, (_, i) => `word${i * 7}`).join(' ');
    const notes = Array.from({ length: 1000 }, (_, i) => note(`Note ${i}`, `${body} n${i}`));
    const start = performance.now();
    rankNotes(notes, 'wrod1400 nothing');
    const took = performance.now() - start;
    assert.ok(took < 2500, `took ${Math.round(took)} ms`);
  });

  it('answers with the snippet and terms over the API', async () => {
    await call('POST', '/api/notes', {
      title: 'Plants',
      content: '## To do\n\nRepot the **basil**.',
    });
    const { json } = await call('GET', '/api/notes?q=basil');
    assert.equal(json[0].snippet, 'To do Repot the basil.');
    assert.deepEqual(json[0].terms, ['basil']);
    assert.equal(json[0].excerpt, '## To do\n\nRepot the **basil**.');
    assert.equal('snippet' in (await call('GET', '/api/notes')).json[0], false);
  });
});

describe('plainText', () => {
  it('drops the markdown and keeps the words', () => {
    const markdown =
      '# Trip\n\n- [x] Book *the* flat\n- [ ] [Tickets](https://example.org)\n\n| When | What |\n| --- | --- |\n| 08:41 | Train |\n\n> Quote with `code`\n\n```js\nconst a = 1;\n```\n1. One_two_three ![map](m.png)';
    assert.equal(
      plainText(markdown),
      'Trip Book the flat Tickets When What 08:41 Train Quote with code const a = 1; One_two_three map',
    );
  });
});
