import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerOf, usableQuestions } from './briefQuestions';

const q = (n: number, options = ['Có', 'Không']) => ({ id: `q${n}`, text: `Câu ${n}?`, options });

test('at most 3 well-formed questions are used, even from a saved draft with more', () => {
  assert.equal(usableQuestions([q(1), q(2), q(3), q(4), q(5)]).length, 3);
});

test('malformed questions are dropped; non-arrays give none (old job without the field)', () => {
  assert.deepEqual(usableQuestions(undefined), []);
  assert.deepEqual(usableQuestions(null), []);
  assert.deepEqual(usableQuestions([q(1, ['chỉ một']), q(2, ['a', 'b', 'c', 'd', 'e']), { id: 'x' }, q(3)]).map((x) => x.id), ['q3']);
});

test('an empty or blank answer sends nothing; a typed one carries the question text', () => {
  assert.equal(answerOf(q(1), '   '), null);
  assert.deepEqual(answerOf(q(1), ' Có '), { question: 'Câu 1?', answer: 'Có' });
});
