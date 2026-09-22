// Typed boundary over the throwaway animations prototype. App must not import
// the .jsx/.js modules directly — those stay untyped; this file narrows them.

import type { ComponentType } from "react";
import * as AnimationsComboMod from "./AnimationsCombo.jsx";
import * as AnimationsModelMod from "./model.js";

/** Minimal state App passes through as `s` — structural, not the full model. */
export type AnimationsState = {
  items: unknown[];
  sel: unknown;
  setSelId: (id: string) => void;
  lenis: boolean;
  setLenis: (v: boolean) => void;
  t: number;
  setT: (v: number | ((prev: number) => number)) => void;
  playing: boolean;
  play: () => void;
  dur: number;
  patch: (id: string, p: Record<string, unknown>) => void;
  patchTween: (iid: string, tid: string, p: Record<string, unknown>) => void;
  addTween: (iid: string) => void;
  removeTween: (iid: string, tid: string) => void;
  add: () => void;
  remove: (id: string) => void;
  code: string;
};

export type AnimationsInspectorProps = { s: AnimationsState };
export type AnimationsTimelineProps = {
  open: boolean;
  s: AnimationsState;
  onClose: () => void;
};

export type UseAnimations = (
  selectedLabel: string | null | undefined,
) => AnimationsState;

function isFunction(value: unknown): value is (...args: never[]) => unknown {
  return typeof value === "function";
}

function readNamedExport(mod: unknown, name: string): unknown {
  if (mod == null || typeof mod !== "object") return undefined;
  return Reflect.get(mod, name);
}

function asAnimationsInspector(
  value: unknown,
): ComponentType<AnimationsInspectorProps> {
  if (!isFunction(value)) {
    throw new Error("AnimationsInspector export missing or invalid");
  }
  return value as ComponentType<AnimationsInspectorProps>;
}

function asAnimationsTimeline(
  value: unknown,
): ComponentType<AnimationsTimelineProps> {
  if (!isFunction(value)) {
    throw new Error("AnimationsTimeline export missing or invalid");
  }
  return value as ComponentType<AnimationsTimelineProps>;
}

function asUseAnimations(value: unknown): UseAnimations {
  if (!isFunction(value)) {
    throw new Error("useAnimations export missing or invalid");
  }
  return value as UseAnimations;
}

const comboMod: unknown = AnimationsComboMod;
const modelMod: unknown = AnimationsModelMod;

export const AnimationsInspector = asAnimationsInspector(
  readNamedExport(comboMod, "AnimationsInspector"),
);
export const AnimationsTimeline = asAnimationsTimeline(
  readNamedExport(comboMod, "AnimationsTimeline"),
);
export const useAnimations = asUseAnimations(
  readNamedExport(modelMod, "useAnimations"),
);
