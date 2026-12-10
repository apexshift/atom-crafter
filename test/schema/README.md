# test/schema/

These tests lock the content form `electron-renderer/features/cms/contentSchema.ts` builds from a collection schema. They check that form against entries `electron-main/content/` reads from a real project. This folder does not own the content config loader or the entry list.

## What these tests lock

- `content-fields.test.ts` locks `collectionFields`, `fieldIssue`, `editsBetween`, `memberFor`, and `hintFor`. An editable collection has labelled fields. An untouched entry produces no edits. `validateEntry` from `electron-main/content/contentConfig.ts` accepts a real entry and rejects a bad category, a closing date before the posting date, and a maximum salary below the minimum. A hint is the text the form shows instead of the schema.

## How it relates to neighbors

`electron-main/content/contentConfig.ts` reads the project. `electron-main/content/contentEntries.ts` lists entries. The suite skips when neither `ATOMCRAFTER_CONTENT_FIXTURE` nor `~/Downloads/awesome-client-main` contains `src/content.config.ts`.
