// Disposable PGlite integration coverage for the owner-scoped My Sites rename RPC.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  new URL("../supabase/migrations/20261225185100_my_sites_site_rename.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const otherOwner = "20000000-0000-4000-8000-000000000002";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

async function asUser(userId, sql, params = []) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try { return await db.query(sql, params); }
  finally { await db.exec("RESET ROLE"); }
}

async function rejected(userId, sql, params, code) {
  await assert.rejects(asUser(userId, sql, params), (error) => error.code === code);
}

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO PUBLIC;
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $f$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    GRANT EXECUTE ON FUNCTION auth.uid() TO PUBLIC;
    CREATE TABLE public.sites (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL,
      public_id text NOT NULL,
      slug text NOT NULL,
      name text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.site_deletion_requests (
      site_id uuid NOT NULL,
      status text NOT NULL
    );
    CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
      AS $f$ SELECT EXISTS (
        SELECT 1 FROM public.site_deletion_requests
        WHERE site_id=p_site_id AND status='pending'
      ) $f$;
    INSERT INTO public.sites(id,user_id,public_id,slug,name)
      VALUES ('${site}','${owner}','public-stable-id','stable-slug','Original name');
  `);
  await db.exec(migration);

  const renamed = await asUser(owner,
    "SELECT * FROM public.rename_site($1::uuid,$2::text)", [site, "  New website name  "]);
  assert.equal(renamed.rows[0].site_id, site);
  assert.equal(renamed.rows[0].name, "New website name");
  const stable = await db.query(
    "SELECT public_id,slug,name FROM public.sites WHERE id=$1::uuid", [site]);
  assert.deepEqual(stable.rows[0], {
    public_id: "public-stable-id", slug: "stable-slug", name: "New website name",
  });

  await rejected(otherOwner,
    "SELECT * FROM public.rename_site($1::uuid,$2::text)", [site, "Unauthorized"], "P0002");
  await rejected(owner,
    "SELECT * FROM public.rename_site($1::uuid,$2::text)", [site, "   "], "22023");
  await rejected(owner,
    "SELECT * FROM public.rename_site($1::uuid,$2::text)", [site, "x".repeat(81)], "22023");

  await db.query("INSERT INTO public.site_deletion_requests(site_id,status) VALUES ($1::uuid,'pending')", [site]);
  await rejected(owner,
    "SELECT * FROM public.rename_site($1::uuid,$2::text)", [site, "Blocked during deletion"], "55000");

  const grants = await db.query(`
    SELECT has_function_privilege('anon','public.rename_site(uuid,text)','EXECUTE') AS anon_execute,
      has_function_privilege('authenticated','public.rename_site(uuid,text)','EXECUTE') AS authenticated_execute
  `);
  assert.equal(grants.rows[0].anon_execute, false);
  assert.equal(grants.rows[0].authenticated_execute, true);

  await db.exec(migration);
  console.log("PASS My Sites rename: owner isolation, input validation, deletion lock, stable URL identity, grants and migration replay");
} finally {
  await db.close();
}
