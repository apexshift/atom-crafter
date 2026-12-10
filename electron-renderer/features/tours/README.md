# Tours

This directory owns the tours panel and the commands that resolve a step, record completion, and run a session. The files are `ToursPanel.tsx`, `tours.tsx`, `tourCompletion.ts`, `tourEngine.ts`, `useTourSession.ts`, and `useTourSync.ts`.

A file here does not import another feature, `electron`, or `electron-main`. It can import `client/tours`.

`useTourStore` lives in `electron-renderer/client/tours`.
