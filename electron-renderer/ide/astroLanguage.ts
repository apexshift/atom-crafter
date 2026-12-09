// consumer: IDE Monaco astro language (#591 follow-up) — HTML template + TS frontmatter.
// Monaco ships no Astro grammar. This is its HTML Monarch grammar with one new
// start state: an opening `---` fence hands the frontmatter to the TypeScript
// tokenizer (embedded, as HTML embeds <script>), and the closing fence drops
// back to HTML for the rest of the file.

import type * as Monaco from 'monaco-editor';
import {
  conf as htmlConf,
  language as htmlLanguage,
} from 'monaco-editor/esm/vs/basic-languages/html/html.js';

export const ASTRO_LANGUAGE_ID = 'astro';

const FENCE = /^---\s*$/;

export const astroLanguage: Monaco.languages.IMonarchLanguage = {
  ...htmlLanguage,
  tokenPostfix: '.astro',
  start: 'astroStart',
  tokenizer: {
    ...htmlLanguage.tokenizer,
    // Frontmatter only counts as the very first line; otherwise straight to HTML.
    astroStart: [
      [FENCE, { token: 'delimiter.frontmatter', next: '@frontmatter', nextEmbedded: 'typescript' }],
      [/^/, { token: '@rematch', switchTo: '@root' }],
    ],
    frontmatter: [
      [FENCE, { token: '@rematch', switchTo: '@frontmatterEnd', nextEmbedded: '@pop' }],
    ],
    frontmatterEnd: [
      [FENCE, { token: 'delimiter.frontmatter', switchTo: '@root' }],
    ],
  },
};

let registered = false;

/** Register once per Monaco instance; safe to call from every editor mount. */
export function registerAstroLanguage(monaco: typeof Monaco): void {
  if (registered) return;
  registered = true;
  monaco.languages.register({ id: ASTRO_LANGUAGE_ID, extensions: ['.astro'] });
  monaco.languages.setMonarchTokensProvider(ASTRO_LANGUAGE_ID, astroLanguage);
  monaco.languages.setLanguageConfiguration(ASTRO_LANGUAGE_ID, htmlConf);
}
