import { describe, expect, test } from 'vitest';
import { addLoneClass, typedClassSelector } from '../../electron-renderer/features/style-panel/useClassSync';
import type { HostReader } from '../../electron-renderer/features/style-panel/lib/host-reader';

function readerRecording(added: string[]): HostReader {
  return {
    getState: () => ({ addClass: (name: string) => { added.push(name); } }) as ReturnType<HostReader['getState']>,
    subscribe: () => () => {},
  };
}

describe('typedClassSelector', () => {
  test('a class name without a period becomes a class selector', () => {
    expect(typedClassSelector('card')).toBe('.card');
    expect(typedClassSelector('  card  ')).toBe('.card');
    expect(typedClassSelector('card:hover')).toBe('.card:hover');
    expect(typedClassSelector('card::before')).toBe('.card::before');
  });

  test('a selector that already names its punctuation is unchanged', () => {
    expect(typedClassSelector('.card')).toBe('.card');
    expect(typedClassSelector('.card:hover')).toBe('.card:hover');
    expect(typedClassSelector('div.card')).toBe('div.card');
    expect(typedClassSelector('#id')).toBe('#id');
    expect(typedClassSelector('div > span')).toBe('div > span');
  });

  test('the class is added to the element under the dotted selector', () => {
    const added: string[] = [];
    const selector = typedClassSelector('card');
    expect(addLoneClass(readerRecording(added), selector)).toBe(true);
    expect(added).toEqual(['card']);
    expect(addLoneClass(readerRecording(added), 'card')).toBe(false);
  });
});
