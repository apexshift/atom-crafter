// Cmd+click imports, through Monaco's own services (#591 follow-up): the link
// provider the editor queries, and the opener service a link click calls.
// Real Monaco under jsdom; no editor mount (mouse handling is Monaco's).

import { beforeAll, describe, expect, test, vi } from 'vitest';
import { loadMonaco } from './loadMonaco.ts';

type Monaco = typeof import('monaco-editor');
let monaco: Monaco;
let links: import('../../electron-renderer/features/ide/importLinkProvider.ts').ImportLinks;
type Model = import('monaco-editor').editor.ITextModel;
type Link = import('monaco-editor').languages.ILink;
let services: {
  linkProviders: (model: Model) => import('monaco-editor').languages.LinkProvider[];
  open: (uri: unknown) => Promise<boolean>;
};

/** Links the first registered provider offers for `model`. */
async function linksFor(model: Model): Promise<Link[]> {
  const [provider] = services.linkProviders(model);
  if (!provider) return [];
  const token = new monaco.CancellationTokenSource().token;
  return (await provider.provideLinks(model, token))?.links ?? [];
}

beforeAll(async () => {
  if (typeof document.queryCommandSupported !== 'function') {
    Object.defineProperty(document, 'queryCommandSupported', { value: () => false });
  }
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      value: (query: string) => ({
        matches: false, media: query,
        addEventListener: () => {}, removeEventListener: () => {},
        addListener: () => {}, removeListener: () => {},
      }),
    });
  }
  monaco = await loadMonaco();
  const { registerAstroLanguage } = await import('../../electron-renderer/features/ide/astroLanguage.ts');
  registerAstroLanguage(monaco);
  const { registerImportLinks } = await import('../../electron-renderer/features/ide/importLinkProvider.ts');
  links = registerImportLinks(monaco);

  const vs = 'monaco-editor/esm/vs';
  const { StandaloneServices } = await import(`${vs}/editor/standalone/browser/standaloneServices.js`);
  const { ILanguageFeaturesService } = await import(`${vs}/editor/common/services/languageFeatures.js`);
  const { IOpenerService } = await import(`${vs}/platform/opener/common/opener.js`);
  const features = StandaloneServices.get(ILanguageFeaturesService);
  const opener = StandaloneServices.get(IOpenerService);
  services = {
    linkProviders: (model) => features.linkProvider.ordered(model),
    open: (uri) => opener.open(uri, { fromUserGesture: true, allowContributedOpeners: true, allowCommands: true }),
  };
}, 60_000);

describe('import link provider', () => {
  test('an astro model offers its import as a link, and opening it reaches the handler', async () => {
    const src = "---\nimport Hero from '../components/Hero.astro';\n---\n<Hero />";
    const model = monaco.editor.createModel(src, 'astro', monaco.Uri.file('/proj/src/pages/index.astro'));

    expect(services.linkProviders(model).length).toBeGreaterThan(0);
    const result = await linksFor(model);
    expect(result).toHaveLength(1);
    const [link] = result;
    if (!link) throw new Error('no link');
    expect(link.range).toMatchObject({ startLineNumber: 2, startColumn: 19, endColumn: 43 });

    const handler = vi.fn();
    const release = links.setTarget({ open: handler, aliases: null });
    expect(await services.open(link.url)).toBe(true);
    expect(handler).toHaveBeenCalledWith('/proj/src/pages/index.astro', '../components/Hero.astro');

    release();
    model.dispose();
  });

  test('alias imports are linked once the target carries the aliases', async () => {
    const src = "---\nimport Btn from '@/components/Btn.astro';\n---";
    const model = monaco.editor.createModel(src, 'astro', monaco.Uri.file('/proj/src/pages/b.astro'));
    const linksOf = () => linksFor(model);

    const releaseBare = links.setTarget({ open: vi.fn(), aliases: null });
    expect(await linksOf()).toHaveLength(0);
    releaseBare();

    const release = links.setTarget({ open: vi.fn(), aliases: { baseDir: '', paths: { '@/*': ['src/*'] } } });
    expect(await linksOf()).toHaveLength(1);

    release();
    model.dispose();
  });

  test('css models are linked too', async () => {
    const release = links.setTarget({ open: vi.fn(), aliases: null });
    const model = monaco.editor.createModel('@import "./reset.css";', 'css', monaco.Uri.file('/proj/src/styles/global.css'));
    expect(await linksFor(model)).toHaveLength(1);
    release();
    model.dispose();
  });
});
