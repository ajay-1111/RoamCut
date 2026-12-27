// RoamCut. Author: Ajay Reddy Gopu
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { palette, tones, SharedTools } from '../src/index.ts';

const { cases } = JSON.parse(readFileSync(new URL('../split-cases.json', import.meta.url), 'utf8'));

test('splits match the cases shared with the API', () => {
  for (const c of cases) {
    const total = SharedTools.convertMinor(c.total_minor, c.rate);
    assert.deepEqual(SharedTools.splitMinor(total, c.people), c.shares);
  }
});

test('typed money is read as pence or refused', () => {
  const wanted = { 84: 8400, 84.5: 8450, '1,084.50': 108450, '£3.07': 307, '': null, '1.234': null, abc: null, '-5': null };
  for (const [text, minor] of Object.entries(wanted)) assert.equal(SharedTools.parseMoney(text), minor, text);
});

test('money is shown in its own currency', () => {
  assert.equal(SharedTools.formatMoney(1827, 'GBP'), '£18.27');
  assert.equal(SharedTools.formatMoney(500, 'JPY'), 'JP¥500');
});

test('birth dates must be real and in the past', () => {
  const today = new Date('2026-12-27T12:00:00Z');
  assert.equal(SharedTools.parseBirthDate('29/02/2012', today), '2012-02-29');
  for (const bad of ['29/02/2013', '31/04/2000', '01/01/2027', '2000-01-01', 'soon']) {
    assert.equal(SharedTools.parseBirthDate(bad, today), null, bad);
  }
});

test('text colours are readable on their backgrounds', () => {
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const pairs = [['ink', 'white'], ['muted', 'cream'], ['muted', 'biscuit'], ['mocha', 'cream'], ['mocha', 'biscuit'], ['white', 'mocha'], ['white', 'latte'], ['ink', 'vanilla'], ['white', 'clay'], ['ink', 'honey'], ['ink', 'apricot'], ['ink', 'coral'], ['ink', 'blush'], ['clay', 'white'], ['clay', 'cream']];
  for (const [text, back] of pairs) {
    assert.ok(ratio(palette[text], palette[back]) >= 4.5, `${text} on ${back}`);
  }
  for (const back of palette.accent.slice(0, 3)) assert.ok(ratio('#ffffff', back) >= 4.5, `white on the button at ${back}`);
  for (const back of palette.dawn) assert.ok(ratio(palette.muted, back) >= 4.5, `muted on dawn at ${back}`);
  for (const { soft, bold } of Object.values(tones)) {
    for (const back of soft) assert.ok(ratio(palette.muted, back) >= 4.5, `muted on ${back}`);
    for (const back of bold) assert.ok(ratio(palette.ink, back) >= 3, `icon on ${back}`);
  }
});
