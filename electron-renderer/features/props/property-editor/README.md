# Property editor

This directory owns the catalogue of prop types the schema editor offers.

The file is `propertyTypeCatalogue.ts`. The type picker and the list legend both read it.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory.
