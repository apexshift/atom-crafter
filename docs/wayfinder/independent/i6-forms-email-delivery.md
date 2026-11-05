# Wayfinder — I6 Forms + Email Delivery

## Prompt

Two connected features: (1) a first-party email delivery service using AWS SES as the backbone, with a licence allowance + credit top-up monetisation model; (2) CF7 form hydration from connected WordPress backends — CF7 owns processing, AtomCrafter owns presentation, submission proxied back to CF7's endpoint. Additional form providers available as marketplace plugins. Before implementing, discover the Phase 5.5 forms foundation, the WordPress connector's REST API layer, and the AWS SES integration requirements.

Specifically, answer:

1. **Phase 5.5 foundation** — Find the forms implementation from Phase 5.5 (if shipped) or its planned entry point. What submission targets does it currently support (SMTP, Resend/Postmark, Webhook, CMS collection)? The first-party email delivery service replaces the SMTP/Resend/Postmark targets with AtomCrafter's own SES-backed endpoint. Find the submission target interface — adding a new target type must follow the same pattern.

2. **AWS SES integration** — AWS SES sends email via three mechanisms: SMTP endpoint (simplest, works with existing SMTP clients), API (`@aws-sdk/client-ses`), and HTTPS API. For AtomCrafter's backend service, the API approach is preferred. Find whether `@aws-sdk/client-ses` or any AWS SDK is already a dependency. Note: SES is a server-side service — confirm it runs in the main process or on `atomcrafter.app`'s server, not in the renderer.

3. **CF7 REST API** — The WordPress connector already queries the WP REST API. Find the WordPress connector's HTTP fetch layer (from Phase 5.2 Sanity integration exploration — the WP connector is the reference). CF7 exposes forms at `/wp-json/contact-form-7/v1/contact-forms` and individual form fields at `/wp-json/contact-form-7/v1/contact-forms/{id}`. Confirm the existing WP REST client can reach these endpoints with the stored credentials.

4. **CF7 field type mapping** — CF7 field types (`text`, `email`, `textarea`, `select`, `checkbox`, `radio`, `file`, `submit`) must map to AtomCrafter's form builder field types from Phase 5.5. Find the Phase 5.5 field type definitions. Build the mapping table: CF7 type → AtomCrafter type. Flag any CF7 types with no direct equivalent (e.g. CF7's `acceptance` checkbox, `quiz` field).

5. **CF7 submission proxy** — The generated Astro API route must proxy the form submission to CF7's endpoint (`POST /wp-json/contact-form-7/v1/contact-forms/{id}/feedback`). CF7 expects `multipart/form-data`. Find how the Phase 5.5 generated API route currently handles form submissions. Confirm the proxy can forward the request body as `multipart/form-data` to the WordPress backend, including any CF7 nonce (`_wpcf7_unit_tag`).

6. **On-demand import** — Importing a CF7 form is a user-initiated action (not automatic sync). Find the CMS panel or WordPress panel where the import action would live. The import flow: list available CF7 forms → user selects one → field definitions fetched → form created in AtomCrafter's form builder. Find the "fetch and create" pattern used elsewhere (e.g. WordPress CPT import, Sanity document type import).

7. **Email delivery monetisation** — The licence allowance + credit top-up model requires tracking send counts per account. Find whether a usage tracking mechanism exists anywhere in the app today. For the Desktop app: usage data must be reported to the `atomcrafter.app` backend (from Idea 9) on each send. Find the outbound telemetry or reporting mechanism if one exists, or note it needs building.

8. **Additional provider plugin interface** — Third-party email providers (Resend, Postmark, Mailgun) will be available as marketplace plugins. Define the plugin interface a provider must implement: `send({ to, from, subject, html, text })` → `Promise<{ messageId: string }>`. Find the Phase 8.1 plugin system's deploy target interface (the most similar existing interface) to confirm the pattern.

9. **Deliverability requirements** — AWS SES requires domain verification (DKIM, DMARC, SPF) before sending from a custom domain. Find whether the app has any DNS configuration tooling. The email delivery setup wizard must guide the user through: (a) verifying their sending domain in SES, (b) adding the required DNS records. Find the step-by-step wizard pattern from 5.2 (Sanity connection wizard) to use as the UI template.

Conclude with a gap summary: Phase 5.5 submission target interface extensibility, CF7 field type mapping gaps, submission proxy `multipart/form-data` handling, and usage tracking infrastructure for the monetisation model.
