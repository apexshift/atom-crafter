export const TOUR_SCHEMA_VERSION = 1 as const;

export interface TourStep {
  target: string;
  title: string;
  body: string;
  /** CSS selector for a persistent UI control to anchor to when target is not in the DOM. */
  altTarget?: string;
  /** Hint shown inside the card when anchored to altTarget instead of the primary target. */
  fallback?: string;
}

export interface Tour {
  id: string;
  label: string;
  description?: string;
  steps: readonly TourStep[];
}

export const TOURS: readonly Tour[] = [
  {
    id: 'gettingStarted',
    label: 'Getting Started',
    description: 'A guided introduction to the core editing loop.',
    steps: [
      {
        target: 'canvas',
        title: 'Your canvas',
        body: 'This is where your page takes shape. Click any element to select it — everything you see here is editable.',
        fallback: 'Open a project page to see the canvas.',
      },
      {
        target: 'pages-panel',
        altTarget: '[data-tab="pages"]',
        title: 'Your pages',
        body: 'Every page in your project lives here. Switch between them and the canvas updates instantly.',
        fallback: 'Press P to open the Pages panel.',
      },
      {
        target: 'insert-trigger',
        altTarget: '[data-tour="canvas"]',
        title: 'Adding elements',
        body: 'This is how you build — open the insert palette to drop in headings, images, components, and more.',
        fallback: 'Press ⌘E to open the insert palette.',
      },
      {
        target: 'navigator-panel',
        altTarget: '[data-tab="navigator"]',
        title: 'The navigator',
        body: "The navigator shows your page's element tree. It's the fastest way to find and select deeply nested elements.",
        fallback: 'Press Z to open the Navigator panel.',
      },
      {
        target: 'style-panel',
        altTarget: '[data-tab="style"]',
        title: 'Styling',
        body: 'The style panel is where you shape how things look — colours, spacing, typography, and layout, without writing CSS.',
        fallback: 'Press S to open the Style panel.',
      },
      {
        target: 'code-dock-trigger',
        title: 'Going further',
        body: 'When you want to go beyond the visual tools, the code dock is right here — frontmatter, styles, and markup, all editable in place.',
      },
    ],
  },
  {
    id: 'stylingAndDesignTokens',
    label: 'Styling & Design Tokens',
    description: 'Colours, spacing, typography, and design tokens.',
    steps: [],
  },
  {
    id: 'codeAndCustomisation',
    label: 'Code & Customisation',
    description: 'Frontmatter, styles, and markup editing.',
    steps: [],
  },
  {
    id: 'contentAndCms',
    label: 'Content & CMS',
    description: 'Managing content collections and CMS integrations.',
    steps: [],
  },
  {
    id: 'assetsAndMedia',
    label: 'Assets & Media',
    description: 'Images, fonts, and other project assets.',
    steps: [],
  },
  {
    id: 'gitAndVersionControl',
    label: 'Git & Version Control',
    description: 'Commits, branches, and version history.',
    steps: [],
  },
];

export const BY_ID: Record<string, Tour> = Object.fromEntries(
  TOURS.map((tour) => [tour.id, tour]),
);
