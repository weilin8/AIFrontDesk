# ADR-0009: Protected hosted demo profiles in separate windows

Status: Superseded
Date: 2026-12-10
Supersedes: ADR-0008
Superseded by: ADR-0010

## Context

Presenters need to open the Parent and Staff sides of one synthetic conversation in separate windows. The current local picker switches a single session cookie. The hosted preview requires app access codes under ADR-0008 and sits behind Vercel Authentication.

## Decision

Enable a Parent and Staff picker without app access codes in the local launcher and a dedicated hosted preview protected by Vercel Authentication. Enable the hosted picker through explicit server configuration for the protected synthetic deployment. The standard hosted sign-in continues to use access codes. Keep the preview on a dedicated synthetic database.

Use distinct Parent and Staff URL namespaces for the views and their API requests. Set an HttpOnly session cookie scoped to each role namespace. Resolve and authorize each session against its stored role, actor, workspace, and center. A server-issued browser capability links both profiles to one synthetic workspace. Provision the workspace once even if the first two profile selections race. A separate browser gets its own workspace. Show Parent and Staff alongside the fictional names Maya Chen (Leo’s mom) and Nora.

## Alternatives considered

An unrestricted hosted picker grants Staff access to anyone who can reach it. Sharing one role cookie forces both windows to use the most recently selected profile. Separate browser profiles split the demo across distinct synthetic workspaces unless presenters handle access codes.

## Consequences

Presenters can keep both views open and use the same synthetic conversation. The role namespaces and separate sessions require updates to the local launcher, hosted routing, session resolution, and browser tests. Deployment requires separate human approval.

## Verification

Open both roles in one browser context and verify both survive reload. Request help as Parent and reply as Staff, then check the reply in the original window. Verify simultaneous first selection, role and workspace checks, independent session lifetimes, and isolation from a separate browser session. Verify a standard deployment keeps access-code sign-in and that the protected preview challenges unauthenticated direct requests to both profile and API routes.
