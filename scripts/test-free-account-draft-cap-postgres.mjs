import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261222006000_free_account_draft_cap.sql", import.meta.url), "utf8");
const removeFreeDraftCapMigration = readFileSync(new URL("../supabase/migrations/20261223152701_remove_free_draft_cap.sql", import.meta.url), "utf8");
const restoreSixDraftCapMigration = readFileSync(new URL("../supabase/migrations/20261223154151_restore_free_account_draft_cap_six.sql", import.meta.url), "utf8");
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const paidOwner = "10000000-0000-4000-8000-000000000002";

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $function$
      SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    $function$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;

    CREATE TABLE public.sites (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES auth.users(id),
      name text NOT NULL,
      slug text NOT NULL UNIQUE,
      template_id text NOT NULL,
      template_version text NOT NULL,
      content_schema_version integer NOT NULL,
      revision bigint NOT NULL DEFAULT 1,
      updated_at timestamptz NOT NULL DEFAULT now(),
      published_version bigint,
      creation_request_key uuid
    );
    CREATE TABLE public.site_publish_entitlements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL REFERENCES public.sites(id),
      owner_id uuid NOT NULL REFERENCES auth.users(id),
      source text NOT NULL
    );
    CREATE FUNCTION public.create_site_draft(
      p_name text, p_slug text, p_template_id text,
      p_expected_template_version text, p_expected_content_schema_version integer
    )
    RETURNS TABLE (
      id uuid, name text, slug text, template_id text,
      template_version text, content_schema_version integer,
      revision bigint, updated_at timestamptz
    )
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
    AS $function$
    BEGIN
      RETURN QUERY
      INSERT INTO public.sites (
        user_id, name, slug, template_id, template_version, content_schema_version
      ) VALUES (
        auth.uid(), p_name, p_slug, p_template_id,
        p_expected_template_version, p_expected_content_schema_version
      )
      RETURNING sites.id, sites.name, sites.slug, sites.template_id,
        sites.template_version, sites.content_schema_version, sites.revision, sites.updated_at;
    END
    $function$;
    REVOKE ALL ON FUNCTION public.create_site_draft(text,text,text,text,integer)
      FROM PUBLIC, anon, authenticated, service_role;
  `);
  await db.exec(migration);
  await db.exec(removeFreeDraftCapMigration);
  await db.exec(restoreSixDraftCapMigration);
  const directCreateGrant = await db.query(`
    SELECT
      pg_catalog.has_function_privilege('authenticated','public.create_site_draft(text,text,text,text,integer)','EXECUTE') AS direct_create,
      pg_catalog.has_function_privilege('authenticated','public.create_site_draft_idempotent(text,text,text,text,integer,uuid)','EXECUTE') AS idempotent_create
  `);
  assert.equal(directCreateGrant.rows[0].direct_create, false, "authenticated users must not bypass the capped idempotent RPC");
  assert.equal(directCreateGrant.rows[0].idempotent_create, true, "authenticated users must retain the capped idempotent RPC");
  await db.query("INSERT INTO auth.users(id) VALUES ($1)", [owner]);
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [owner]);
  await db.exec("SET ROLE authenticated");

  const templateIds = [
    "tpl_biostudio_v1",
    "tpl_skillbridge_education_v1",
    "tpl_gym_membership_manager_v1",
    "tpl_future_template_v1",
    "tpl_future_template_two_v1",
    "tpl_future_template_three_v1",
    "tpl_future_template_four_v1",
    "tpl_future_template_five_v1",
  ];
  const create = async (index, prefix = "draft") => db.query(
    "SELECT * FROM public.create_site_draft_idempotent($1,$2,$3,$4,$5,$6::uuid)",
    [
      prefix.charAt(0).toUpperCase() + prefix.slice(1) + " " + index,
      prefix + "-" + index,
      templateIds[index - 1],
      "1.1.0",
      2,
      "20000000-0000-4000-8000-" + String(index).padStart(12, "0"),
    ],
  );

  const first = await create(1);
  const retry = await db.query(
    "SELECT * FROM public.create_site_draft_idempotent($1,$2,$3,$4,$5,$6::uuid)",
    ["Draft 1", "draft-1", templateIds[0], "1.1.0", 2, "20000000-0000-4000-8000-000000000001"],
  );
  assert.equal(first.rows[0].id, retry.rows[0].id, "retrying a request must not consume another draft slot");
  await create(2);
  await create(3);
  const fourth = await create(4);
  const fifth = await create(5);
  const sixth = await create(6);
  assert.ok([fourth, fifth, sixth].every((result) => result.rows[0]?.id),
    "free accounts can create up to six draft websites");
  await assert.rejects(
    create(7),
    (error) => error.code === "P0001" && String(error.message).includes("FREE_DRAFT_LIMIT_REACHED"),
    "the seventh free draft must be rejected",
  );
  // Inspect aggregate fixture state as the test administrator, not as the
  // authenticated application role whose table access is intentionally restricted.
  await db.exec("RESET ROLE");
  const count = await db.query("SELECT pg_catalog.count(*)::integer AS count FROM public.sites");
  assert.equal(count.rows[0].count, 6, "the account must retain exactly six free drafts after rejecting the seventh");

  // A customer with a paid publishing entitlement remains exempt from the free cap.
  await db.query("INSERT INTO auth.users(id) VALUES ($1)", [paidOwner]);
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [paidOwner]);
  await db.exec("SET ROLE authenticated");
  await create(1, "paid-draft");
  await db.exec("RESET ROLE");
  const paidSite = await db.query("SELECT id FROM public.sites WHERE user_id=$1", [paidOwner]);
  await db.query(
    "INSERT INTO public.site_publish_entitlements(site_id,owner_id,source) VALUES ($1,$2,'payment')",
    [paidSite.rows[0].id, paidOwner],
  );
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [paidOwner]);
  await db.exec("SET ROLE authenticated");
  const paidDrafts = [];
  for (let index = 2; index <= 8; index += 1) paidDrafts.push(await create(index, "paid-draft"));
  assert.equal(paidDrafts.length, 7);
  assert.ok(paidDrafts.every((result) => result.rows[0]?.id), "paid accounts remain exempt from the six-draft free cap");
  await db.exec("RESET ROLE");
  const paidCount = await db.query("SELECT pg_catalog.count(*)::integer AS count FROM public.sites WHERE user_id=$1", [paidOwner]);
  assert.equal(paidCount.rows[0].count, 8, "paid account should be allowed more than six drafts");
  console.log("PASS six-draft free-account limit, paid-account exemption and idempotent retries");
} finally {
  await db.close();
}
