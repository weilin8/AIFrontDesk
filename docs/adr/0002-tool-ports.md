# ADR-0002: Typed tools over authoritative service adapters

Status: Accepted
Date: 2026-12-08
Supersedes: None
Superseded by: None

## Context

Brightwheel already operates across many data domains; avoid duplicating source of truth or granting general database access. Actual API contracts are unavailable.

## Decision

Use narrow typed tools backed by injected domain ports and seeded Postgres adapters. Future adapters wrap existing Brightwheel services with scoped permissions. Model cannot supply identity or use unrestricted SQL/HTTP. Read/write capabilities separated; source metadata required.

## Alternatives considered

Single giant FAQ/prompt: no dynamic state or actions. Generic CRUD/SQL: excessive privilege. Direct SDK calls in graph nodes: poor testability and portability.

## Consequences

More explicit interfaces but simpler tests and migration. New tools added at composition/registry with capability policies; avoid speculative generic layers.

## Verification

Shared contract tests across fake and seeded adapters, reject malformed arguments and unauthorized scope, verify no direct DB imports in graph.
