# ADR-0011: Public access to the synthetic demo Preview

Status: Accepted
Date: 2026-12-11
Supersedes: ADR-0010
Superseded by: None

## Context

The Little Oaks demo is intended for public viewing. ADR-0010 requires Vercel Authentication, so disabling it makes the picker unavailable and prevents the deployment workflow from advancing the Preview alias. Public access supports E-03 and lets visitors try P-01, P-04 and O-02 with fictional profiles.

## Decision

Remove the Vercel Authentication requirement and the runtime protection probes for the designated synthetic Vercel Preview. Both the configured stable Preview alias and the Vercel-generated deployment URL serve the Parent and Staff picker without a Vercel account. Visitors can select either role in their own synthetic workspace.

Retain explicit server-side configuration, matching project identity, the Preview environment, allowed origins, a dedicated synthetic database, and the server-only session secret. Keep the loopback launcher, secure role-scoped cookies on Preview, same-origin validation and workspace isolation under ADR-0003. Production remains outside the public demo scope. Any alias reassignment or deployment requires separate approval.

## Alternatives considered

Vercel Authentication limits who can view the demo and requires a Vercel session. Publishing the demo in Production would require extending the approved hosting scope. A public Preview keeps the existing synthetic deployment boundary.

## Consequences

Visitors can exercise both roles and consume synthetic workspace and model capacity. The deployment workflow checks public reachability and the picker on both approved Preview URLs after verifying main. Implementation covers hosted eligibility in `app/local-demo.ts`, the Preview workflow, profile tests and fixtures, and the hosting documentation. Existing release gates apply.

## Verification

Use deterministic browser tests to verify the picker on both configured Preview origins, denial on unconfigured deployments and unexpected hosts, role separation, two-window handoffs, and cross-workspace isolation. Run `npm run verify`. After deployment approval, check that both public URLs resolve to the approved Preview and confirm in a fresh browser that the picker opens without signing in to Vercel.
