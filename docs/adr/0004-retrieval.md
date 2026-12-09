# ADR-0004: Structured data and replaceable policy retrieval

Status: Accepted
Date: 2026-12-08
Supersedes: None
Superseded by: None

## Context

Small curated policies and precise operational facts do not justify embedding infrastructure.

## Decision

Use typed date/program lookups for operational facts, and a PolicySearch port over current published records with scope, validity and provenance. Defer vector/hybrid retrieval until real document scale and evaluation justify it.

## Alternatives considered

Vector-first: cost and freshness/ACL complexity; unsuitable for exact prices/dates. Prompt dump: reasonable tiny baseline but mixes sources and makes access/versioning less clear.

## Consequences

Simple retrieval may miss nuanced policy queries; measure and escalate when unsupported. Future retrieval adapter must preserve contracts and isolation.

## Verification

Paraphrases, effective dates, conflicting/missing records, source version and adapter contract tests. Evaluate hybrid retrieval post-POC against same dataset.
