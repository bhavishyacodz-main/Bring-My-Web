import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261222003000_idempotent_site_creation.sql", import.meta.url), "utf8");
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const firstKey = "20000000-0000-4000-8000-000000000002";
const secondKey = "30000000-0000-4000-8000-000000000003";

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
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
    GRANT SELECT ON public.sites TO authenticated;
    CREATE POLICY sites_select_own ON public.sites FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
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
    GRANT EXECUTE ON FUNCTION public.create_site_draft(text,text,text,text,integer) TO authenticated;
  `);
  await db.exec(migration);
  await db.query("INSERT INTO auth.users(id) VALUES ($1)", [owner]);
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [owner]);
  await db.exec("SET ROLE authenticated");

  const args = ["Example studio", "example-studio-" + firstKey.slice(0, 8), "tpl_biostudio_v1", "1.1.0", 2, firstKey];
  const first = await db.query(
    "SELECT * FROM public.create_site_draft_idempotent($1,$2,$3,$4,$5,$6::uuid)", args,
  );
  const retry = await db.query(
    "SELECT * FROM public.create_site_draft_idempotent($1,$2,$3,$4,$5,$6::uuid)", args,
  );
  assert(first.rows[0].id === retry.rows[0].id, "same request key must return the original site");
  const countAfterRetry = await db.query("SELECT pg_catalog.count(*)::integer AS count FROM public.sites");
  assert(countAfterRetry.rows[0].count === 1, "ambiguous retries must not create duplicate websites");

  await assert.rejects(
    db.query(
      "SELECT * FROM public.create_site_draft_idempotent($1,$2,$3,$4,$5,$6::uuid)",
      ["Different name", args[1], args[2], args[3], args[4], firstKey],
    ),
    (error) => error.code === "22023",
  );

  const secondTemplateId = "tpl_skillbridge_education_v1";
  const second = await db.query(
    "SELECT * FROM public.create_site_draft_idempotent($1,$2,$3,$4,$5,$6::uuid)",
    ["Another studio", "another-studio-" + secondKey.slice(0, 8), secondTemplateId, args[3], args[4], secondKey],
  );
  assert(second.rows[0].id !== first.rows[0].id, "a different template identity should create a separate website");
  assert(second.rows[0].template_id === secondTemplateId, "the second website must retain its distinct canonical template identity");
  const countAfterSecond = await db.query("SELECT pg_catalog.count(*)::integer AS count FROM public.sites");
  assert(countAfterSecond.rows[0].count === 2, "different template identities may create multiple websites");

  await assert.rejects(
    db.query("SELECT * FROM public.create_site_draft($1,$2,$3,$4,$5)", args.slice(0, 5)),
    (error) => error.code === "42501",
  );
  console.log("PASS 5 idempotent website creation database checks");
} finally {
  await db.close();
}
