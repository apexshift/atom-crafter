// consumer: editor session — pure derivations for the inspector panels (#706)
//
// What the Settings / Props inspectors show for the current selection: the
// prop schema, slot choices, the loop scope a binding can see, and whether
// "make a component from this" is on offer. No stores, no React.

import { namesIn } from "../../engine/class/classAttr.js";
import { toComponentName } from "../features/props/component-model/componentName.js";
import { ASTRO_ASSETS, astroAsset as astroAssetDef } from "../../engine/asset/astroAssets.js";
import { getElementSchema, HTML_TAGS } from "../../engine/schema/elementSchemas.js";
import { findParentList, findParentNode } from "../../engine/page/pageModelQueries.js";
import { ancestorChain } from "./sessionTreeView.ts";
import type { Insertable, Node, PageModel } from "../../engine/page/pageModel";
import { isParent, nameOf, propsOf, type CommentNode, type SelectedNode } from "../../engine/page/node";

export type SchemaField = { name: string; [key: string]: unknown };
type LayoutEntry = Insertable & { slots?: string[]; [key: string]: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

/** A component's declared props, plus `class` when it spreads rest props, plus what it inherits from an extended tag. */
export function schemaFor(entry: unknown): SchemaField[] {
  if (!isRecord(entry)) return [];
  const ownRaw = entry["schema"];
  const own: SchemaField[] = Array.isArray(ownRaw)
    ? ownRaw.filter((f): f is SchemaField => isRecord(f) && typeof f["name"] === "string")
    : [];
  const ownNames = new Set(own.map((f) => f.name));
  const extendsTag = typeof entry["extendsTag"] === "string" ? entry["extendsTag"] : null;
  const inherited = extendsTag ? getElementSchema(extendsTag).filter((f) => !ownNames.has(f.name)) : [];
  const passesClass =
    Boolean(entry["hasRest"]) &&
    !own.some((f) => /^class(Name|es)?$/i.test(f.name)) &&
    !inherited.some((f) => f.name === "class");
  return [
    ...own,
    ...(passesClass ? [{ name: "class", type: "string", optional: true }] : []),
    ...inherited.map((f) => ({ ...f, name: f.name })),
  ];
}

export function withClassField(fields: readonly { name: string }[] | null | undefined): SchemaField[] {
  const list = (fields ? [...fields] : []).map((f) => ({ ...f }));
  return list.some((f) => f.name === "class") ? list : [{ name: "class", type: "string", optional: true }, ...list];
}

/** The layout the page uses, by scanned layout name ("" when none). */
export function currentLayoutNameOf(
  model: PageModel | null | undefined,
  layoutNode: Node | null,
  layouts: readonly { name: string }[],
): string {
  if (model?.format === "md" || model?.format === "mdx") {
    const m = (model?.extraFrontmatter || "").match(/^[ \t]*layout[ \t]*:[ \t]*(.+?)[ \t]*$/m);
    const base = m?.[1]?.replace(/^['"]|['"]$/g, "").split("/").pop()?.replace(/\.astro$/i, "");
    return base && layouts.some((l) => l.name === base) ? base : "";
  }
  if (!layoutNode) return "";
  const name = nameOf(layoutNode);
  const imp = (model?.imports || []).find((i) => i.name === name);
  const base = imp?.path.split("/").pop()?.replace(/\.astro$/i, "");
  if (base && layouts.some((l) => l.name === base)) return base;
  return name ?? "";
}

export function selectedSchemaOf(
  selectedNode: SelectedNode | null | undefined,
  selectedId: string | null,
  layouts: readonly LayoutEntry[],
  currentLayoutName: string,
  insertables: readonly Insertable[],
): SchemaField[] {
  if (!selectedNode || selectedNode.kind === "text") return [];
  if (selectedId === "layout") return schemaFor(layouts.find((l) => l.name === currentLayoutName));
  if (selectedNode.kind === "element") return withClassField(getElementSchema(selectedNode.name));
  if (selectedNode.kind !== "component") return [];
  if (selectedNode.dynamicTag) return withClassField([]);
  return schemaFor(
    selectedNode.astroAsset
      ? astroAssetDef(selectedNode.name)
      : insertables.find((c) => c.name === selectedNode.name),
  );
}

/** Slot names the selected node can be placed into, from its parent's definition. */
export function slotOptionsOf(
  model: PageModel | null | undefined,
  selectedId: string | null,
  layouts: readonly LayoutEntry[],
  currentLayoutName: string,
  insertables: readonly Insertable[],
): string[] | null {
  if (!model || !selectedId || selectedId === "layout") return null;
  const parent = findParentNode(model.nodes, selectedId);
  if (!parent) return null;
  if (parent.id === "layout") return layouts.find((l) => l.name === currentLayoutName)?.slots || null;
  if (parent.kind === "component") {
    const slots = insertables.find((c) => c.name === parent.name)?.slots;
    return Array.isArray(slots) ? slots.filter((s): s is string => typeof s === "string") : null;
  }
  return null;
}

export type LoopContext = {
  frontmatter: string;
  imports: { name: string; path: string }[];
  ancestorHeads: string[];
};

/** The frontmatter, imports, and enclosing `.map` heads a binding on the selection can see. */
export function loopContextOf(model: PageModel | null | undefined, selectedId: string | null): LoopContext | null {
  if (!model || !selectedId) return null;
  return {
    frontmatter: model.extraFrontmatter || "",
    imports: model.imports || [],
    ancestorHeads: (ancestorChain(model.nodes, selectedId) || [])
      .slice(0, -1)
      .filter((n) => n.kind === "map")
      .map((n) => (typeof n.head === "string" ? n.head : undefined))
      .filter((h): h is string => typeof h === "string"),
  };
}

/** Every literal `id="…"` on the page — link fields offer them as `#anchors`. */
export function sectionIdsOf(model: PageModel | null | undefined): string[] {
  const out: string[] = [];
  const walk = (list: Node[] | null | undefined) =>
    list?.forEach((n: Node) => {
      const idv = propsOf(n)?.["id"];
      if (idv && idv.type === "string" && typeof idv.value === "string") out.push(idv.value);
      if (isParent(n) && Array.isArray(n.children)) walk(n.children);
    });
  if (model) walk(model.nodes);
  return out;
}

export type TagKind = "element" | "component" | "layout" | "astroAsset";
export type TagOption = { name: string; kind?: TagKind };

/** What the tag picker offers: HTML tags, project components/layouts, astro:assets, then imported names. */
export function tagOptionsOf(
  insertables: readonly (Insertable & { isLayout?: unknown })[],
  model: PageModel | null | undefined,
): TagOption[] {
  const out: TagOption[] = [];
  const seen = new Set<string>();
  const add = (name: string, kind?: TagKind) => {
    if (!name || seen.has(name)) return;
    seen.add(name);
    if (kind !== undefined) out.push({ name, kind });
    else out.push({ name });
  };
  for (const t of HTML_TAGS) add(t, "element");
  for (const c of insertables) add(c.name, c.isLayout ? "layout" : "component");
  for (const a of ASTRO_ASSETS) add(a.name, "astroAsset");
  for (const i of model?.imports || []) add(i.name, "component");
  return out;
}

export type { CreateFromSelection as CreateFrom } from "../features/components/PalettePanel.tsx";
import type { CreateFromSelection } from "../features/components/PalettePanel.tsx";

/** Whether "make a component from this" is on offer for the selection, and what it would be called. */
export function createFromOf(
  editable: boolean,
  node: SelectedNode | null | undefined,
  model: PageModel | null | undefined,
  propsNeededFor: (model: PageModel, node: Node) => string[],
): CreateFromSelection {
  if (!editable) return { reason: "Open a page to make components from it." };
  if (!node) return { reason: "Select an element on the canvas first." };
  if (node.kind === "text" || node.kind === "expr") return { reason: "Select the element around this, not the text itself." };
  if (node.kind === "frontmatter") return { reason: "Select an element on the canvas first." };
  if (node.id === "layout") return { reason: "A layout is already a component of its own." };
  if (node.kind !== "element" && node.kind !== "component") return { reason: "Select an element on the canvas first." };
  const first = namesIn(node.props?.["class"])[0] || namesIn(node.props?.["class:list"])[0] || "";
  return {
    name: toComponentName(first) || toComponentName(node.name) || "Component",
    label: `<${node.name}>`,
    props: model ? propsNeededFor(model, node) : [],
  };
}

/** The component (or layout) definition behind an instance on the page. */
export function definitionOf(model: PageModel, node: Node, insertables: readonly Insertable[]): Insertable | null {
  const name = nameOf(node);
  const byName = insertables.find((c) => c.name === name);
  if (byName) return byName;
  const imp = (model.imports || []).find((i) => i.name === name);
  const base = imp?.path.split("/").pop()?.replace(/\.astro$/i, "");
  return (base && insertables.find((c) => c.name === base)) || null;
}

/** The comment immediately above a node, which the inspector shows as its note. */
export function commentAbove(m: PageModel, nodeId: string): CommentNode | null {
  if (!m || !nodeId) return null;
  const found = findParentList(m, nodeId);
  if (!found || found.index === 0) return null;
  const prev = found.list[found.index - 1];
  return prev && prev.kind === "comment" ? prev : null;
}
