# Wayfinder — I10 Back Office (Admin Panel)

## Prompt

An internal admin panel for the AtomCrafter team to manage the business. Required from day one of any server-side feature going live. Sections: users & licences, marketplace listing approvals, email delivery monitoring, billing & revenue reporting, and analytics. Its own internal RBAC (Admin, Support, Billing, Marketing) separate from Phase 7.4's site-collaborator RBAC. Before implementing, discover the technology stack decision, the data sources each section must connect to, and the internal RBAC requirements.

Specifically, answer:

1. **Technology choice** — The back office is an internal tool, not a public product. Find whether any admin or internal tooling framework is already referenced in the codebase (Retool, AdminJS, React Admin, a custom Next.js/Astro app). Given the team is Astro-native, an Astro SSR app is the natural fit — but confirm whether a low-code admin framework would be faster to bootstrap. Document the trade-off: custom Astro app (full control, more build time) vs. framework like AdminJS or React Admin (faster bootstrap, less flexibility).

2. **Hosting** — The back office must not be publicly accessible. Find the access control options: Cloudflare Access (zero-trust, sits in front of any URL), basic auth at the edge, or VPN. Given AtomCrafter already uses Cloudflare (Phase 3.5 and 8.4), Cloudflare Access is the natural fit. Find whether a Cloudflare Access policy is already configured for any AtomCrafter service.

3. **Users & licences data source** — The licence validation server (Phase 8.7) holds user accounts, licence keys, seat counts, and trial status. Find the licence server's data store (a database schema, an API). The back office's Users section must read and write this data: activate/deactivate licences, extend trials, manage machine seats. Find the admin API surface needed.

4. **Marketplace data source** — The marketplace listing approval queue (Idea I7) is a database of submitted listings with status (`pending` | `approved` | `rejected`). Find whether the marketplace API (Idea I7) has an admin endpoint or whether the back office queries the database directly. The Marketplace section needs: paginated submissions list, preview of listing content, approve/reject action with optional reviewer notes, author notification trigger.

5. **Email delivery data source** — AWS SES exposes delivery metrics via CloudWatch and the SES dashboard. Find whether `@aws-sdk/client-cloudwatch` or `@aws-sdk/client-ses` (for send statistics) is planned as a dependency. The Email section needs: send volume per account (last 30 days), bounce rate, complaint rate, suppression list management, credit balance per account. Find the SES `GetSendStatistics` and `GetSendQuota` API calls.

6. **Billing & revenue data source** — Revenue data comes from the payment provider (Phase 8.7: Paddle, Lemon Squeezy, etc.). Find whether a payment provider webhook handler is planned. The Billing section needs: MRR, new licences by tier, churn, credit top-up revenue, marketplace revenue share payouts. Find the payment provider's reporting API or webhook event schema.

7. **Analytics data source** — Product usage analytics require an events pipeline. Find whether any analytics or telemetry is currently collected from the Desktop app (opt-in usage stats, error reporting via Sentry or similar). The Analytics section needs: DAU/MAU, feature adoption (which panels are opened, which commands are used), conversion funnel (free `atomcrafter.app` → trial → paid), and retention cohorts. Find the event ingestion approach — a self-hosted solution (Plausible, PostHog) vs. a managed service (Mixpanel, Amplitude).

8. **Internal RBAC** — Four roles: Admin (full), Support (users only, no financials), Billing (financials only, no PII), Marketing (marketplace only). Find the simplest RBAC implementation pattern — a role field on the admin user record + middleware checks per route. Find whether the Phase 7.4 RBAC system's capability model can be reused, or whether the back office needs its own simpler role-check.

9. **Audit log for back office actions** — Admin actions (approve listing, deactivate licence, adjust credits) must themselves be logged. From Phase 7.5: find the audit log data model. The back office audit log follows the same schema — confirm whether it shares the same event store or has a separate admin-actions log.

Conclude with a gap summary: technology stack decision (custom vs. framework), analytics pipeline gap (self-hosted vs. managed), payment provider webhook dependency, and the Cloudflare Access hosting recommendation.
