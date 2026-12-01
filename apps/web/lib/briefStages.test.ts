import assert from 'node:assert/strict';
import { test } from 'node:test';
import { laterStage, stepStates } from './briefStages';

test('no stage reported: no step list (the page keeps seconds + Dừng)', () => {
  assert.equal(stepStates(null), null);
  assert.equal(stepStates(undefined), null);
  assert.equal(stepStates('SOMETHING_NEW' as never), null);
});

test('steps before the reported one are done, the reported one is doing, the rest wait', () => {
  assert.deepEqual(stepStates('SCOPE')!.map((s) => s.state), ['done', 'done', 'doing', 'todo', 'todo']);
  assert.deepEqual(stepStates('SUMMARY')!.map((s) => s.state), ['doing', 'todo', 'todo', 'todo', 'todo']);
});

test('progress never goes back, whatever order the polls arrive in', () => {
  let s = laterStage(null, 'FEATURES');
  assert.equal(s, 'FEATURES');
  s = laterStage(s, 'SUMMARY');
  assert.equal(s, 'FEATURES');
  s = laterStage(s, null);
  assert.equal(s, 'FEATURES');
  s = laterStage(s, 'ACCEPTANCE');
  assert.equal(s, 'ACCEPTANCE');
  assert.equal(laterStage(s, 'NOPE' as never), 'ACCEPTANCE');
});
