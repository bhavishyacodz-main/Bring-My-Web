# ADR 0001: Next.js App Router as the application foundation

- **Status:** Accepted
- **Date:** 2026-12-19
- **Decision owners:** BringMyWeb project

## Context

BringMyWeb needs both an application experience (customer dashboard, visual website editor, account and owner interfaces) and public customer websites that should support server rendering, metadata, and search-engine discovery. The platform also needs server-side application endpoints while keeping core business capabilities independently testable and deployable where appropriate.

The previous project used React with Vite. That remains a valid frontend approach, particularly for a client-rendered single-page application, but it would require us to select and integrate more of the routing, server rendering, metadata, and backend endpoint architecture separately.

## Decision

Adopt **Next.js App Router + React + TypeScript** as the application foundation.

Use Next.js capabilities selectively:
- Server rendering and static generation for suitable public pages.
- Client Components for interactive experiences such as the visual editor.
- Server Components for server-side composition and data access where appropriate.
- Route Handlers or dedicated backend services for server-side HTTP boundaries.
- Framework image and metadata facilities where they fit the product.

Deployability on Render remains a requirement; the decision does not require Vercel hosting.

## Architectural boundaries

Next.js is the application framework, not the owner of all business logic.

Keep domain rules and durable workflows independent of React and Next.js. In particular:
- Payments and provider adapters.
- Subscription, billing, and entitlement policy.
- Affiliate attribution, commission, and ledger rules.
- Website publishing and lifecycle state.
- Authorization policy and tenant ownership.
- Financial reconciliation and audit records.

Expose these capabilities through explicit server-side interfaces. Do not place business rules in UI components, and do not let client-supplied values determine prices, permissions, entitlements, or payment status.

The database remains authoritative for persisted invariants and access control. Provider integrations remain replaceable behind normalized contracts, without pretending providers have identical capabilities.

## Why this choice

- One coherent React framework supports both the interactive product and public website rendering.
- Routing, server rendering, metadata, and server-side request handling are integrated rather than assembled from unrelated frontend packages.
- Client-side interactivity remains available for editor and dashboard experiences.
- The application can be hosted on a Node.js-compatible platform such as Render.
- A clear domain boundary prevents the framework choice from locking core business systems to Next.js.

## Trade-offs and safeguards

- Next.js introduces framework conventions and server/client component boundaries that the team must understand.
- Caching and rendering behavior must be explicit; personalized or tenant-specific content must never be accidentally shared through an unsafe cache.
- Server-side code still requires authentication, authorization, input validation, rate limiting where appropriate, secret management, and database-level protections.
- Next.js does not automatically make the application faster, cheaper, or more secure than Vite.
- Avoid adopting framework features without a concrete product need.

## Alternatives considered

### React + Vite

A strong option for a client-rendered SPA with excellent development ergonomics and architectural freedom. Not selected because BringMyWeb also needs first-class public website rendering and integrated server capabilities.

### React Router Framework Mode

A credible alternative offering routing and framework capabilities with different conventions and trade-offs. Not selected for this foundation; it may be reconsidered if future evidence shows a material advantage.

### Next.js with a separate backend

Compatible with this decision. Core domain services may live in dedicated modules or services when isolation, independent scaling, or operational requirements justify it. The initial implementation should not split services prematurely.

## Consequences

- New application scaffolding will use Next.js App Router, React, and TypeScript.
- The framework decision is approved; individual libraries, database schema, service boundaries, and deployment topology remain subject to their own design and verification.
- No application code, dependency installation, database migration, or deployment is implied by this ADR.
