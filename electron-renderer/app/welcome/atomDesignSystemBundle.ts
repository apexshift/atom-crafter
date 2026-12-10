// consumer: Atom Design System settings and CSS seeded into a new project
// The files an Atom Design System project is seeded with, apart from the
// shared Astro scaffold. Entitlement meta is written by the host, not here.

import { ATOM_FRAMEWORK_PRESET, generateFrameworkCss } from '../../primitives/tokens/framework-engine.ts';
import type { FrameworkSettings } from '../../../shared/frameworkSettings.ts';

export type AtomDesignSystemBundle = {
  settings: FrameworkSettings;
  css: string;
};

export function atomDesignSystemBundle(): AtomDesignSystemBundle {
  const settings = structuredClone(ATOM_FRAMEWORK_PRESET);
  return { settings, css: generateFrameworkCss(settings) };
}
