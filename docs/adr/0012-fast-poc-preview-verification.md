# ADR-0012: Fast verification for synthetic Preview review

Status: Accepted
Date: 2026-12-11
Supersedes: None
Superseded by: None

## Context

The public synthetic Preview supports E-03 and gives the owner a live site to review before manually promoting a release. The current deployment waits for the entire deterministic suite, including long Playwright journeys against development servers. Both the PR and main runs for the public Preview passed the production build but failed while running browser tests.

## Decision

Use a fast CI check for pull requests and main that installs pinned dependencies, runs the production build, and retains governance, static checks, unit and Postgres integration tests, mandatory safety and isolation checks, and secret and dependency scanning. Run the full desktop and mobile Playwright suite on demand through a manual CI dispatch or the local verification command. Keep critical safety and authorization invariants in required deterministic checks.

After the fast check passes on main, deploy that SHA to the approved synthetic Preview and verify that the public picker and health endpoint respond at both Preview URLs. Keep the project, origin and workspace boundaries from ADR-0011. Run two browser smoke tests on the published Preview. Check the public picker and a real chat answer, then verify a Parent-to-Staff handoff and workspace isolation. The synthetic Preview is the review environment. The owner tests it live and approves Production promotion separately. Existing Q-12 obligations for agent-affecting merges and hosted releases still apply.

## Alternatives considered

Continue requiring all browser journeys before updating the Preview. This keeps one verification entry point, but a browser timeout prevents the owner from reviewing an otherwise buildable candidate. Run the full suite asynchronously on every push. This provides more frequent results while continuing to consume runner time on every change.

## Consequences

The fast check, live smoke tests, and optional full browser suite report separate outcomes. A live smoke failure is visible after the Preview has been published so the owner can inspect the same deployment. Production promotion requires manual review.

## Verification

Verify that a failing fast check blocks the Preview, a successful fast check publishes and smoke-checks the exact current main SHA, the live smoke checks run against the published Preview, and manual CI dispatch runs the full browser suite against the selected revision. Confirm that Preview delivery has no Production promotion step.
