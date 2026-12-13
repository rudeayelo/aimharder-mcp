import { expect, test } from 'vitest';
import { sameCopyLoad, sameCopyLoadAlternatives } from '../src/activity-publication.js';

// Copy's observed normalization of a single, unsplit source load (issue #163):
// detail valor2="40" with no alternatives, Copy ("40", "40", null).
const source = { valor2: '40' };
const mirrored = { valor2: '40', valor2h: '40', valor2m: null };

test('Copy mirror of an unsplit source load matches at preparation', () => {
  expect(sameCopyLoad(mirrored, source)).toBe(true);
  expect(sameCopyLoad({ valor2: '62.5', valor2h: '62.5', valor2m: null }, { valor2: '62.5', valor2h: null, valor2m: null })).toBe(true);
});

test.each([
  ['Copy valor2h differs from valor2', { ...mirrored, valor2h: '45' }, source],
  ['Copy valor2 differs from the source', { ...mirrored, valor2: '45', valor2h: '45' }, source],
  ['only Copy valor2 differs from the source', { ...mirrored, valor2: '45' }, source],
  ['Copy valor2m is not null', { ...mirrored, valor2m: '40' }, source],
  ['Copy valor2m is absent instead of null', { valor2: '40', valor2h: '40' }, source],
  ['Copy valor2h is numeric', { ...mirrored, valor2h: 40 }, source],
  ['Copy valor2 is numeric', { ...mirrored, valor2: 40 }, source],
  ['source valor2 is numeric', { ...mirrored, valor2: 40, valor2h: 40 }, { valor2: 40 }],
  ['empty strings', { valor2: '', valor2h: '', valor2m: null }, { valor2: '' }],
  ['source already has valor2h', mirrored, { valor2: '40', valor2h: '35' }],
  ['source already has valor2m', { ...mirrored, valor2m: null }, { valor2: '40', valor2m: '30' }],
  ['source value is not a plain number', { valor2: '40%', valor2h: '40%', valor2m: null }, { valor2: '40%' }],
  ['source value has a leading zero', { valor2: '040', valor2h: '040', valor2m: null }, { valor2: '040' }],
])('preparation fails closed when %s', (_case, copy, src) => {
  expect(sameCopyLoad(copy, src)).toBe(false);
});

test('post-write verification accepts a changed load that keeps the mirrored alternatives', () => {
  expect(sameCopyLoadAlternatives({ valor2: '32', valor2h: '40', valor2m: null }, source)).toBe(true);
});

test.each([
  ['valor2h differs from the source load', { valor2: '32', valor2h: '41', valor2m: null }, source],
  ['valor2m is not null', { valor2: '32', valor2h: '40', valor2m: '40' }, source],
  ['valor2h is numeric', { valor2: '32', valor2h: 40, valor2m: null }, source],
  ['empty strings', { valor2: '32', valor2h: '', valor2m: null }, { valor2: '' }],
  ['the source already has valor2h', { valor2: '32', valor2h: '40', valor2m: null }, { valor2: '40', valor2h: '35' }],
  ['the source already has valor2m', { valor2: '32', valor2h: '40', valor2m: null }, { valor2: '40', valor2m: '30' }],
])('post-write verification rejects a readback where %s', (_case, copy, src) => {
  expect(sameCopyLoadAlternatives(copy, src)).toBe(false);
});
