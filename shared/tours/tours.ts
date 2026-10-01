export const TOUR_SCHEMA_VERSION = 1 as const;

export interface TourStep {
  target: string;
  title: string;
  body: string;
  /** CSS selector for a persistent UI control to anchor to when target is not in the DOM. */
  altTarget?: string;
  /** Hint shown inside the card when anchored to altTarget instead of the primary target. */
  fallback?: string;
  /** Registry command id whose accelerator is displayed in the hint banner. */
  shortcutId?: string;
  /** CSS selector for the element that always receives the gradient ring (overrides card anchor). */
  ringTarget?: string;
  /** Preferred side for the card relative to its anchor element. */
  cardSide?: 'top' | 'bottom' | 'left' | 'right';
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
        ringTarget: '[data-tab="pages"]',
        cardSide: 'right',
        shortcutId: 'togglePagesPanel',
        title: 'Your pages',
        body: 'Every page in your project lives here. Switch between them and the canvas updates instantly.',
        fallback: 'Open the Pages panel to continue.',
      },
      {
        target: 'insert-trigger',
        altTarget: '[data-tour="canvas"]',
        cardSide: 'bottom',
        shortcutId: 'insert',
        title: 'Adding elements',
        body: 'This is how you build — open the insert palette to drop in headings, images, components, and more.',
        fallback: 'Open the insert palette to continue.',
      },
      {
        target: 'navigator-panel',
        altTarget: '[data-tab="navigator"]',
        ringTarget: '[data-tab="navigator"]',
        cardSide: 'right',
        shortcutId: 'toggleNavigatorPanel',
        title: 'The navigator',
        body: "The navigator shows your page's element tree. It's the fastest way to find and select deeply nested elements.",
        fallback: 'Open the Navigator panel to continue.',
      },
      {
        target: 'inspector-pane',
        altTarget: '[data-tab="style"]',
        ringTarget: '[data-tab="style"]',
        cardSide: 'right',
        shortcutId: 'showStylePanel',
        title: 'Styling',
        body: 'The style panel is where you shape how things look — colours, spacing, typography, and layout, without writing CSS.',
        fallback: 'Open the Style panel to continue.',
      },
      {
        target: 'code-dock-trigger',
        shortcutId: 'toggleCodeDock',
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
