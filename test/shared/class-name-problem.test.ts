// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { classNameMessage, classNameProblem } from '../../shared/classRename.ts';

const taken = new Set(['card', 'button-primary', 'ace-k3f9q28b']);

describe('classNameProblem', () => {
  test('accepts a free, valid class name', () => {
    expect(classNameProblem('hero-title', 'ace-k3f9q28b', taken)).toBeNull();
    expect(classNameProblem('_x', 'card', taken)).toBeNull();
    expect(classNameProblem('-x1', 'card', taken)).toBeNull();
  });

  test.each(['', '1card', 'my card', '.card', 'card!', '--x', '-1x'])('rejects %j as not a class name', (name) => {
    expect(classNameProblem(name, 'card', taken)).toBe('invalid');
  });

  test('rejects a name a stylesheet or markup already uses', () => {
    expect(classNameProblem('button-primary', 'card', taken)).toBe('taken');
  });

  test('reports the current name as unchanged', () => {
    expect(classNameProblem('card', 'card', taken)).toBe('unchanged');
  });

  test('the message names the rule that failed', () => {
    expect(classNameMessage('taken', 'button-primary')).toContain('.button-primary is already used');
    expect(classNameMessage('invalid', '1card')).toContain('starts with a letter or an underscore');
  });
});
