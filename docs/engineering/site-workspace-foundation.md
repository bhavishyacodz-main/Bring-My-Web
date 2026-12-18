# Site Workspace Foundation

## Purpose

The authenticated workspace is the first customer-facing surface after identity. It lists the websites owned by the signed-in user and is the entry point for later site creation, editing, and publishing workflows.

## Existing persistence contract

The current `public.sites` table is the persistence boundary:

- `id`: generated UUID.
- `user_id`: Auth user UUID; ownership is enforced by RLS.
- `name`: 1–80 characters after trimming.
- `slug`: lowercase URL-safe value, unique per owner.
- `template_id`: stable application-defined template identifier.
- `draft_content`: JSON object, with template-specific validation owned by application code.
- `status`: draft-only in the initial schema.
- `created_at` / `updated_at`: database-managed timestamps.

## First implementation slice

- Authenticate the request through the existing server-side `requireUser()` boundary.
- Query only the authenticated user's rows, ordered by most recently updated.
- Keep the explicit `user_id` filter in addition to database RLS as defense in depth.
- Return a small feature-facing summary rather than exposing raw database records to UI code.
- Bound the initial workspace query to 50 rows; add cursor pagination when real usage justifies it.
- Render a useful empty state without inventing a template-selection or publishing promise.

The workspace read path uses only the public Supabase client under the user's cookie-backed session. It does not use a service-role key or bypass RLS.

## Explicitly deferred product decisions

Site creation is the next vertical slice. Before implementing its user experience, decide whether first-time creation should:
- create a minimal blank draft immediately, or
- ask the user to choose from a template catalogue first.

The initial schema's `starter` identifier in synthetic database tests is a fixture, not approval of a customer-facing default template. Do not treat it as a product decision.

Editing, media uploads, domains, publishing, plan limits, and deletion remain separate workflows with their own invariants and verification.
