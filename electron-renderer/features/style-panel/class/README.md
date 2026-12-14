# Live classes

This directory maps the classes the preview reports onto node ids.

`liveClasses.ts` does the mapping. A `Fragment` or `slot` does not render its own element, so that map skips it. The static class names on a node come from `engine/class/classNames.ts`.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory.
