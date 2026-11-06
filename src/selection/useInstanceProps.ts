// consumer: instance-prop derivation hook extracted from App.tsx (#681).
import { useState, useEffect } from "react";
import { usePageStore } from "../page/usePageStore.js";
import { pageRepo } from "../repos/pageRepo.js";
import { resolveInstanceProps } from "../component-model/instanceProps.js";
import type { PageReadResult } from "../ipc/ipc.js";
import type { Node, PageModel } from "../page/pageModel.js";

function ancestorChain(
  nodes: Node[],
  id: string,
  trail: Node[] = [],
): Node[] | null {
  for (const node of nodes) {
    if (node.id === id) return [...trail, node];
    if (Array.isArray(node.children)) {
      const r: Node[] | null = ancestorChain(node.children, id, [
        ...trail,
        node,
      ]);
      if (r) return r;
    }
  }
  return null;
}

function nodeAtPath(
  nodes: Node[] | null | undefined,
  trail: number[],
): Node | null {
  let list: Node[] | null | undefined = nodes;
  let node: Node | null = null;
  for (const i of trail) {
    node = list?.[i] ?? null;
    if (!node) return null;
    list = Array.isArray(node.children) ? node.children : [];
  }
  return node;
}

type TypedPageReadResult = PageReadResult & { model?: PageModel };

function isPageReadResult(value: unknown): value is TypedPageReadResult {
  if (!value || typeof value !== "object") return false;
  return typeof Reflect.get(value, "editable") === "boolean";
}

/**
 * Derives instance props for the currently selected component.
 *
 * Reads `editStack`, `collectionSamples`, and `collections` from
 * `usePageStore`, makes an async `pageRepo.read()` IPC call, looks up the
 * node, runs `resolveInstanceProps()`, and returns the result.  The `dropped`
 * guard suppresses async updates after the hook unmounts.
 */
export function useInstanceProps(): Record<string, unknown> | null {
  const editStack = usePageStore((s) => s.editStack);
  const collectionSamples = usePageStore((s) => s.collectionSamples);
  const collections = usePageStore((s) => s.collections);
  const currentPage = usePageStore((s) => s.currentPage);

  const [instanceProps, setInstanceProps] = useState<Record<
    string,
    unknown
  > | null>(null);

  const focusOf =
    currentPage?.kind === "component" ? currentPage.focusPath : null;
  const hostFile = editStack.length > 1 ? editStack[0] : null;

  useEffect(() => {
    if (!focusOf || !hostFile || !hostFile.path) {
      setInstanceProps(null);
      return undefined;
    }
    const hostFilePath = hostFile.path;
    let dropped = false;
    void (async () => {
      try {
        const rh = await pageRepo.read(hostFilePath);
        const hostModel =
          rh.ok && isPageReadResult(rh.value) ? rh.value.model : null;
        if (dropped || !hostModel) return;
        const trail = (String(focusOf).split("|").pop() || "0")
          .split(".")
          .map(Number);
        const instance = nodeAtPath(hostModel.nodes, trail);
        if (!instance) {
          setInstanceProps(null);
          return;
        }
        // The scope at the instance: the file's frontmatter, and the loops
        // around it — `project` inside `projects.map(…)` is what its props are
        // written against.
        const chain = ancestorChain(hostModel.nodes, instance.id) || [];
        setInstanceProps(
          resolveInstanceProps(instance, {
            frontmatter: hostModel.extraFrontmatter || "",
            imports: hostModel.imports || [],
            ancestorHeads: chain
              .slice(0, -1)
              .filter((n) => n.kind === "map")
              .map((n) => n.head)
              .filter((h): h is string => typeof h === "string"),
            collectionSamples,
            collections,
          }),
        );
      } catch {
        if (!dropped) setInstanceProps(null);
      }
    })();
    return () => {
      dropped = true;
    };
  }, [focusOf, hostFile?.path, collectionSamples, collections]);

  return instanceProps;
}
