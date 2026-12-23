import { useState } from 'react';
import { classRuleIndexFromCss, mergeClassRuleIndexes } from '../../../engine/css/classRuleIndex.ts';
import type { ClassRuleIndex } from '../../../engine/css/classRuleIndex.ts';
import { useLoad, useSubscription } from '../../framework/index.ts';
import { ipc } from '../../platform/ipc.ts';
import { styleRepo } from '../../platform/styleRepo.ts';
import { selectProject, usePageStore } from '../../client/page/usePageStore.ts';

const EMPTY_INDEX: ClassRuleIndex = new Map();

export function useClassRuleIndex(): ClassRuleIndex {
  const project = usePageStore(selectProject);
  const [tick, setTick] = useState(0);
  useSubscription(() => ipc.css.onChanged(() => setTick((n) => n + 1)), []);
  const loaded = useLoad(async () => {
    if (!project?.path) return EMPTY_INDEX;
    const listed = await styleRepo.listFiles(project.path);
    if (!listed.ok) return EMPTY_INDEX;
    const parts = [];
    for (const file of listed.value.files) {
      const read = await styleRepo.readFile(file.path);
      if (!read.ok) continue;
      parts.push(classRuleIndexFromCss(read.value.css));
    }
    return mergeClassRuleIndexes(parts);
  }, [project?.path, tick]);
  return loaded.status === 'ready' ? loaded.value : EMPTY_INDEX;
}
