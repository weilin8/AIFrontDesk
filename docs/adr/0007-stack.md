# ADR-0007: TypeScript modular monolith and hosting

Status: Accepted
Date: 2026-12-08
Supersedes: None
Superseded by: None

## Context

Small POC needs fast iteration, shared contracts, reliable persistence and limited infrastructure.

## Decision

Propose Next.js/React + strict TypeScript, LangGraph.js, PostgreSQL/Supabase candidate, model provider adapter initially OpenAI, Zod, Vitest/Playwright, ESLint/dependency-cruiser, GitHub Actions, Vercel candidate. Use Node runtime and persistent checkpointer; validate connection and runtime constraints before locking versions.

## Alternatives considered

Separate Python API: strong AI ecosystem but two stacks for this prototype. Microservices: unnecessary overhead. SQLite: useful locally but hosted process persistence/concurrency uncertain. Managed agent platform: extra dependency for POC.

## Consequences

Single deployment and shared types; provider/serverless constraints must be tested. If unsuitable, a persistent Node backend is a legitimate follow-up ADR.

## Verification

Phase 0 smoke test: build, deploy candidate runtime, PostgreSQL persistence, restart approval, safe secret configuration; document actual pinned versions and any revised decision.
