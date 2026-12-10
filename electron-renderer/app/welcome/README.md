# Welcome

This directory owns the screen a person sees before a project is open, and the wizards that create a project from that screen.

`WelcomeScreen.tsx` shows recent projects, Open Project…, and Atom Design System. `WelcomeSplit.tsx` is the menu next to each of those actions. `NewProjectWizard.tsx` runs `npm create astro`. `StarterWizard.tsx` scaffolds the Lumos starter. `AtomDesignSystemWizard.tsx` writes an Atom Design System project. `CreateLog.tsx` shows that command's output. `atomDesignSystemBundle.ts` is the settings and CSS the Atom Design System wizard writes.

A file here may import `electron-renderer/features`, `electron-renderer/primitives`, `electron-renderer/platform`, `engine`, and `shared`. It must not import `electron` or `electron-main`.

A feature must not import this directory. `App.tsx` mounts `WelcomeScreen`. The WordPress wizard is the `WpWizard` prop.
