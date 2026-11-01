# ADR-0015: WordPress REST API over WPGraphQL for v1

## Status

Accepted

## Context

The WordPress headless connector needs to fetch content from a WordPress site. Two API options exist:

- **WP REST API** — built into WordPress core since 4.7. No additional plugins required.
- **WPGraphQL** — a popular plugin that adds a GraphQL endpoint. Richer queries, fewer round-trips for nested data, but requires the plugin to be installed and maintained on every target WP site.

## Decision

Use the WP REST API for v1.

## Consequences

- Zero plugin dependency — the connector works against any WordPress site out of the box.
- Pagination and nested data fetching require multiple requests in some cases.
- WPGraphQL support can be added as a follow-on once the REST path is validated; the generated **WP loader file** is the only surface that would change.
