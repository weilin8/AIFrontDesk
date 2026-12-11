# ADR-0008: Code-free profile selection for the local demo

Status: Superseded
Date: 2026-12-09
Supersedes: None
Superseded by: ADR-0009

## Context

Local walkthroughs of the parent chat and staff workspace (P-01, O-01, O-02, O-04) currently require copying two provisioned access codes. ADR-0003 requires isolated workspaces and separate role capabilities, and the HLD protects the hosted operator workspace with a per-workspace capability.

## Decision

Add a dedicated local launcher bound to loopback that exposes a Parent or Staff picker for synthetic data. The launcher provisions a fresh workspace for each new browser session. A server-issued, opaque workspace capability lets that browser switch between the two provisioned synthetic actors in its workspace. The server validates the profile choice, derives the actor and workspace from its own records, and issues the corresponding role-specific session. The hosted sign-in flow continues to require a provisioned access code. The code-free bootstrap is available only through the dedicated launcher and cannot be enabled by a request header or a client-supplied URL.

## Alternatives considered

A public role picker would grant staff capabilities to anyone who can visit a shared URL. A single shared workspace for the local picker would let separate browser sessions read or overwrite each other's demo activity.

## Consequences

A local presenter can demonstrate both roles in one browser while using a shared synthetic workspace for the walkthrough. Role-specific API permissions, isolated resets, and workspace expiration still apply.

## Verification

Verify that a fresh browser can choose either profile and switch between the two actors in one workspace. Verify that another browser gets an isolated workspace, Parent cannot call staff endpoints, and normal hosted requests cannot activate code-free sign-in.
