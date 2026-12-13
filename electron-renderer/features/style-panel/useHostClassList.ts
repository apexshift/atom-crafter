import { useState } from 'react'
import { useSubscription } from '../../framework'
import { useHostReader } from './styleStoreReader'

export function useHostClassList(key: 'projectClasses' | 'markupClasses'): string[] {
  const reader = useHostReader()
  const [list, setList] = useState<string[]>(() => reader.getState()[key] ?? [])
  useSubscription(() => {
    const sync = () => setList((prev) => {
      const next = reader.getState()[key] ?? []
      return next.length === prev.length && next.every((c, i) => c === prev[i]) ? prev : next
    })
    sync()
    return reader.subscribe(sync)
  }, [reader, key])
  return list
}
