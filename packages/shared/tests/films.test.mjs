// RoamCut. Author: Ajay Reddy Gopu
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { looks, moods, pace, planPoints, sayLength, sceneLength, shareScript } from '../src/index.ts';

test('the phone and the API time speech the same way', () => {
  const python = readFileSync(new URL('../../../apps/api/src/roamcut_api/core/films.py', import.meta.url), 'utf8');
  assert.equal(Number(/LETTERS_A_SECOND = ([\d.]+)/.exec(python)[1]), pace.lettersASecond);
  assert.deepEqual(/LEAD, GAP, TAIL = (.+)/.exec(python)[1].split(', ').map(Number), [pace.lead, pace.gap, pace.tail]);
  assert.equal(sceneLength(4, [{ text: 'x'.repeat(290) }]).toFixed(2), '20.18');
  assert.equal(sceneLength(4, [{ text: '  ' }]), 4);
});

test('a script is shared across scenes without losing a word', () => {
  const script = 'The wheel is tall. It turns slowly! Can you step on? Yes.\nLook up.';
  const shared = shareScript(script, [5, 5, 10]);
  assert.equal(shared.flat().map((l) => l.text).join(' '), script.replace('\n', ' '));
  assert.ok(shared.every((s) => s.length === 1));
  assert.deepEqual(shareScript('', [5]), [[]]);
  assert.equal(shareScript('No full stop here', [3])[0][0].text, 'No full stop here');
});

test('names in a script become speakers', () => {
  const [scene] = shareScript('Maya: Where are we?\nIt is cold.\nTom: On the pier. At 10:30 it opens.\nరవి: నమస్కారం.', [9]);
  assert.deepEqual(scene, [
    { who: 'Maya', text: 'Where are we? It is cold.' },
    { who: 'Tom', text: 'On the pier. At 10:30 it opens.' },
    { who: 'రవి', text: 'నమస్కారం.' },
  ]);
});

test('plans read naturally', () => {
  assert.deepEqual(planPoints({ reels: 15, reel_seconds: 60, vlogs: 2, vlog_seconds: 420, previews: 60, height: 1080, directions: 30 }),
    ['30 films written for you a month', '15 reels a month, up to 1 minute each', '2 vlogs a month, up to 7 minutes each', '60 free previews a month', 'Full HD']);
  assert.equal(sayLength(45), '45 seconds');
  assert.equal(sayLength(150), '2 min 30 s');
});

test('the styles match the ones the server can make', () => {
  const python = readFileSync(new URL('../../../apps/api/src/roamcut_api/core/looks.py', import.meta.url), 'utf8');
  const made = [...python.matchAll(/^ {4}"(\w+)": Look\(\s+"([^"]+)",\s+"([^"]+)",/gm)].map(([, id, name, about]) => [id, { name, about }]);
  assert.deepEqual(Object.fromEntries(made), looks);
});

test('moods match the server', () => {
  const python = readFileSync(new URL('../../../apps/api/src/roamcut_api/core/moods.py', import.meta.url), 'utf8');
  const made = [...python.matchAll(/^ {4}"(\w+)": Mood\(\n {8}"([^"]+)"/gm)].map((m) => [m[1], m[2]]);
  assert.equal(made.length, 18);
  assert.deepEqual(made, Object.entries(moods).map(([id, mood]) => [id, mood.name]));
});
