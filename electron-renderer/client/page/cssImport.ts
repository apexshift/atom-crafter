import { relativeAssetPath } from '../workspace/useWorkspaceStore.ts'
import { producePageModel } from '../../../engine/page/pageModelProduce.ts'
import type { PageModel } from '../../../engine/page/pageModel.ts'

export function cssImportStatement(fromFileRel: string, cssRel: string): string {
  const fromDir = fromFileRel.split(/[/\\]/).slice(0, -1).join('/')
  return `import '${relativeAssetPath(fromDir, cssRel)}';`
}

export function appendCssImport(frontmatter: string, statement: string): string {
  if (frontmatter.includes(statement)) return frontmatter
  const trimmed = frontmatter.replace(/\s+$/, '')
  return trimmed ? `${trimmed}\n${statement}\n` : `${statement}\n`
}

export function withCssImport(model: PageModel, statement: string): PageModel {
  const current = model.extraFrontmatter ?? ''
  const next = appendCssImport(current, statement)
  if (next === current) return model
  return producePageModel(model, (draft) => {
    draft.extraFrontmatter = next
  })
}
