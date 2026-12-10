// consumer: IDE shell import links (#591 follow-up) — the project's path aliases.
// Reads tsconfig.json (else jsconfig.json) once per project, so `@/…` imports
// resolve the way Astro / Vite resolve them.

import { useEffect, useState } from 'react';
import { ipc } from '../../platform/ipc.ts';
import { parseTsconfigAliases, type ImportAliases } from './importLinks.ts';

const CONFIG_FILES = ['tsconfig.json', 'jsconfig.json'];

async function readConfigText(rel: string): Promise<string | null> {
  const r = await ipc.src.readText({ rel });
  if (!r.ok || typeof r.value !== 'object' || r.value === null || !('text' in r.value)) return null;
  return typeof r.value.text === 'string' ? r.value.text : null;
}

export function useImportAliases(projectPath: string): ImportAliases | null {
  const [aliases, setAliases] = useState<ImportAliases | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const rel of CONFIG_FILES) {
        const text = await readConfigText(rel);
        if (text === null) continue;
        if (!cancelled) setAliases(parseTsconfigAliases(text));
        return;
      }
      if (!cancelled) setAliases(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [projectPath]);
  return aliases;
}
