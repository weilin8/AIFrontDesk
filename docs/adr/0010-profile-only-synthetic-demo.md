# ADR-0010: Profile-only sign-in for the protected synthetic demo

Status: Superseded
Date: 2026-12-10
Supersedes: ADR-0009
Superseded by: ADR-0011

## Context

The Little Oaks demo has two app entry flows. ADR-0009 enables the profile picker on the loopback launcher and one configured Preview hostname. Other hosted origins present an access-code form. Reviewers need the same picker at the stable demo URL and the generated URL for the verified Preview. This supports P-01, P-04, O-02 and E-03. ADR-0003 continues to govern session and workspace isolation.

## Decision

Make the profile picker the sole sign-in UI. Offer **Parent · Maya Chen (Leo’s mom)** and **Staff · Nora** on the loopback launcher and the approved hosted synthetic demo. Remove the access-code form, `/api/demo/session`, legacy root session-cookie handling, and access-code-only provisioning and instructions. Keep schema installation and workspace provisioning for the profile picker. Existing access-code sessions expire under the existing retention policy. Viewers open a new profile session through the picker.

Enable hosted profiles only for the designated Vercel project and Preview environment, with explicit server-only configuration and a dedicated synthetic database. Route the stable demo URL and generated URL to the same approved Preview deployment. A stable URL assigned to Production must be moved to a Preview alias before it can serve this demo. Keep production promotion manual.

Require Vercel Authentication with All Deployments protection and no public exceptions on the synthetic project. The server checks deployment identity and configuration and confirms protection for both demo origins with bounded, unauthenticated HTTPS probes of `/api/health`. Probe destinations come from the Vercel-generated deployment URL and the configured stable Preview origin. Send no cookies or credentials, follow no redirects, and require a Vercel Authentication challenge. Missing or invalid configuration, a public response, or an inconclusive check makes the demo unavailable. Render that state at the entry page and reject profile selection before provisioning or issuing cookies. Apply the same eligibility rule to existing hosted profile sessions. Incoming host and origin values may be used for same-origin validation within those two trusted origins, never to enable the picker or choose a probe destination.

Keep the local launcher bound to loopback. Use distinct Parent and Staff URL namespaces and HttpOnly role-scoped cookies with Secure enabled on hosted Preview. In each browser and origin, a server-issued browser capability links both profiles to one synthetic workspace, including when two windows open at the same time. Validate role, actor, workspace and center from stored sessions. Keep independent role sessions and isolate separate browsers. Each URL has its own browser cookies.

## Alternatives considered

Retaining access codes for standard hosted deployments preserves a separate support and provisioning path. Enabling the picker based on a request hostname repeats the difference between the stable and generated URLs. Relying only on a configuration flag would leave an enabled picker exposed if Vercel Authentication were disabled.

## Consequences

The supported entry points share one sign-in experience. Hosted availability depends on the Vercel protection checks as well as valid configuration. The setup and rollout must document the protected alias, deployment identity, database, reset procedure, and how to verify both URLs. Approval of this ADR authorizes implementation. Preview deployment and any stable alias change require separate human approval.

## Verification

Add deterministic browser coverage for the picker on both Preview origins, code-free loopback selection, an unavailable or unprotected hosting configuration, and rejection of `POST /api/demo/session` with no session cookie issued. Verify a two-window Parent-to-Staff handoff through reload, concurrent first selection in one browser, role isolation, and a separate browser’s workspace isolation. Migrate existing browser journeys to the picker and keep their behavioral assertions. Run `npm run verify` and the applicable release gates.

After Preview deployment approval, record the exact commit and verify both live URLs resolve to that Preview. In a clean browser confirm Vercel Authentication challenges the root, direct profile pages and profile API. After authentication verify the two picker labels, the two-window handoff, and the old endpoint’s removal on both origins.
