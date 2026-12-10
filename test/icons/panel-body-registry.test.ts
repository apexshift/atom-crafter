// @vitest-environment node
// Body registry (#700): register by view id, list in rail order, skip unknown
// ids, honour rail visibility. Tests must not mount the compositor.

import { describe, test, expect, beforeEach } from 'vitest';
import { PanelViewRegistryClass } from '../../electron-renderer/primitives/ui/PanelViewRegistry.ts';
import { PagePanelIcon, StructureIcon } from '../../electron-renderer/primitives/icons/index.ts';
import {
  PanelBodyRegistryClass,
  listPanelBodies,
  listRegisteredPanelBodies,
} from '../../electron-renderer/app/PanelBodyRegistry.ts';

function railEntry(
  id: string,
  extra: { priority?: number; visibleFor?: (ctx: { definitionOpen: boolean }) => boolean } = {},
) {
  return {
    id,
    group: 'library' as const,
    priority: extra.priority ?? 10,
    commandId: `toggle-${id}`,
    Icon: id === 'structure' ? StructureIcon : PagePanelIcon,
    ...(extra.visibleFor ? { visibleFor: extra.visibleFor } : {}),
  };
}

describe('PanelBodyRegistry', () => {
  let rail: PanelViewRegistryClass;
  let bodies: PanelBodyRegistryClass;

  beforeEach(() => {
    rail = new PanelViewRegistryClass();
    bodies = new PanelBodyRegistryClass();
  });

  test('register a body by view id then list it', () => {
    rail.register(railEntry('pages', { priority: 10 }));
    bodies.register({ id: 'pages', render: () => null });
    const listed = listPanelBodies(rail, bodies, { definitionOpen: false });
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe('pages');
  });

  test('listing follows rail priority order', () => {
    rail.register(railEntry('components', { priority: 40 }));
    rail.register(railEntry('pages', { priority: 10 }));
    rail.register(railEntry('structure', { priority: 20 }));
    bodies.register({ id: 'structure', render: () => null });
    bodies.register({ id: 'components', render: () => null });
    bodies.register({ id: 'pages', render: () => null });
    expect(listPanelBodies(rail, bodies, { definitionOpen: false }).map((b) => b.id)).toEqual([
      'pages',
      'structure',
      'components',
    ]);
  });

  test('visibility query filters listing the way the rail does', () => {
    rail.register(railEntry('pages', { priority: 10 }));
    rail.register(
      railEntry('prop-schema', {
        priority: 0,
        visibleFor: (ctx) => ctx.definitionOpen,
      }),
    );
    bodies.register({ id: 'pages', render: () => null });
    bodies.register({ id: 'prop-schema', render: () => null });
    expect(listPanelBodies(rail, bodies, { definitionOpen: false }).map((b) => b.id)).toEqual([
      'pages',
    ]);
    expect(listPanelBodies(rail, bodies, { definitionOpen: true }).map((b) => b.id)).toEqual([
      'prop-schema',
      'pages',
    ]);
  });

  test('unknown rail ids are skipped without throwing', () => {
    rail.register(railEntry('pages', { priority: 10 }));
    rail.register(railEntry('ghost', { priority: 11 }));
    bodies.register({ id: 'pages', render: () => null });
    expect(() => listPanelBodies(rail, bodies, { definitionOpen: false })).not.toThrow();
    expect(listPanelBodies(rail, bodies, { definitionOpen: false }).map((b) => b.id)).toEqual([
      'pages',
    ]);
  });

  test('registered listing keeps hidden views such as prop-schema', () => {
    rail.register(railEntry('pages', { priority: 10 }));
    rail.register(
      railEntry('prop-schema', {
        priority: 0,
        visibleFor: (ctx) => ctx.definitionOpen,
      }),
    );
    bodies.register({ id: 'pages', render: () => null });
    bodies.register({ id: 'prop-schema', render: () => null });
    expect(listRegisteredPanelBodies(rail, bodies).map((b) => b.id)).toEqual([
      'prop-schema',
      'pages',
    ]);
  });

  test('re-registering the same id replaces the body', () => {
    rail.register(railEntry('pages'));
    bodies.register({ id: 'pages', render: () => null, dataTour: 'old' });
    bodies.register({ id: 'pages', render: () => null, dataTour: 'new' });
    expect(listPanelBodies(rail, bodies, { definitionOpen: false })[0]?.dataTour).toBe('new');
  });
});
