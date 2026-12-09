# test/corpus/

`.astro` fixture files for the round-trip gate. They are not test runners. [test/electron/roundtrip.test.ts](../electron-main/roundtrip.test.ts) reads every `.astro` file in this folder. The gate is described in [test/README.md](../README.md).

## What these fixtures lock

Each file is one Astro shape. The gate parses it with `parsePage` and serializes it with `serializePage`. Known identity failures stay listed in [test/expectations.json](../expectations.json) until a fix deletes the entry.

## How it relates to neighbors

`parsePage` and `serializePage` live in [engine/astro](../../engine/astro). An external project can be swept with the corpus path named in [test/README.md](../README.md). This folder does not decide edit behavior.
