# ADR-0005: Testable layers and executable engineering gates

Status: Proposed
Date: 2026-12-08
Supersedes: None
Superseded by: None

## Context

Coding agents need machine-verifiable boundaries and historical rationale. Narrative comments drift and increase code review noise.

## Decision

Use strict TypeScript, injected ports, cohesive modules, tests and CI gates. Default no source comments with narrow registered exceptions; ADRs preserve rationale. Static dependency/complexity checks, coverage, contract/E2E and safety tests, live eval gate. Human review covers non-mechanizable SOLID and quality judgment.

## Alternatives considered

Prompt-only rules: unenforceable. Absolute ban including legal/tool directives: impractical. Coverage alone: insufficient.

## Consequences

Initial investment before feature implementation; meaningful exceptions require human approval. Do not game thresholds. See engineering/QUALITY-GATES.md.

## Verification

Intentionally failing comment/import/test fixtures demonstrate hard failures. Required CI checks and protected branch verified; live eval results recorded for exact commit.
