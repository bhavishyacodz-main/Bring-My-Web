// Disposable PGlite coverage for public-read blocking when a template is paused.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  new URL("../supabase/migrations/20261224000100_gate_public_reads_for_paused_templates.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const liveSite = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const pausedSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const liveAsset = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const pausedAsset = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const template = "tpl_gym_membership_manager_v1";

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA rental;

    CREATE TABLE public.sites (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL,
      slug text NOT NULL,
      public_slug text,
      name text NOT NULL,
      template_id text NOT NULL,
      template_version text NOT NULL,
      content_schema_version integer NOT NULL,
      published_version bigint,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.site_template_registry (
      template_id text NOT NULL,
      template_version text NOT NULL,
      content_schema_version integer NOT NULL,
      publication_status text NOT NULL,
      PRIMARY KEY (template_id, template_version, content_schema_version)
    );
    CREATE TABLE public.site_publications (
      site_id uuid NOT NULL,
      publication_version bigint NOT NULL,
      template_id text NOT NULL,
      template_version text NOT NULL,
      content_schema_version integer NOT NULL,
      snapshot jsonb NOT NULL,
      snapshot_checksum text NOT NULL,
      asset_ids uuid[] NOT NULL,
      action text NOT NULL DEFAULT 'publish',
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (site_id, publication_version)
    );
    CREATE TABLE public.site_assets (
      id uuid PRIMARY KEY,
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      bucket_id text NOT NULL,
      object_path text NOT NULL,
      mime_type text NOT NULL,
      alt_text text NOT NULL,
      deletion_token uuid
    );
    CREATE TABLE public.site_publish_entitlements (
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE public.site_deletion_requests (site_id uuid NOT NULL, status text NOT NULL);
    CREATE TABLE rental.access (site uuid NOT NULL, valid_until timestamptz NOT NULL);
    CREATE TABLE rental.resources (
      site uuid NOT NULL,
      photo_asset_id uuid,
      kind text NOT NULL,
      active boolean NOT NULL
    );
    CREATE TABLE public.gym_membership_plans (
      id uuid PRIMARY KEY,
      site_id uuid NOT NULL,
      name text NOT NULL,
      duration_months integer NOT NULL,
      price_inr integer NOT NULL,
      is_active boolean NOT NULL
    );
    CREATE TABLE public.gym_profiles (
      site_id uuid PRIMARY KEY,
      owner_id uuid NOT NULL,
      gym_name text NOT NULL,
      location text NOT NULL
    );

    CREATE FUNCTION public.is_site_publication_entitled(p_site_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
    AS $f$ SELECT EXISTS (
      SELECT 1 FROM public.site_publish_entitlements e
      WHERE e.site_id=p_site_id AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
    ) $f$;
    CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
    AS $f$ SELECT EXISTS (
      SELECT 1 FROM public.site_deletion_requests d WHERE d.site_id=p_site_id AND d.status='pending'
    ) $f$;
  `);

  await db.exec(migration);

  // Mirror the live Storage SELECT policy's private helper: the policy calls
  // this function, which delegates authorization to public.is_public_site_asset.
  await db.exec(`
    CREATE SCHEMA private;
    CREATE FUNCTION private.is_public_site_media_object(p_bucket_id text, p_object_path text)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
    AS $f$ SELECT EXISTS (
      SELECT 1 FROM public.site_assets a
      WHERE a.bucket_id=p_bucket_id AND a.object_path=p_object_path
        AND public.is_public_site_asset(a.site_id,a.id)
    ) $f$;
  `);

  const snapshot = { title: "Published gym" };
  const checksum = await db.query("SELECT pg_catalog.md5($1::jsonb::text) AS value", [JSON.stringify(snapshot)]);
  await db.query(
    "INSERT INTO public.site_template_registry VALUES ($1,'1.0.0',1,'published'),($1,'1.0.0',2,'unpublished')",
    [template],
  );
  await db.query(
    "INSERT INTO public.sites(id,user_id,slug,public_slug,name,template_id,template_version,content_schema_version,published_version) VALUES ($1,$3,'live-gym','live-gym','Live gym',$4,'1.0.0',1,1),($2,$3,'paused-gym','paused-gym','Paused gym',$4,'1.0.0',2,1)",
    [liveSite, pausedSite, owner, template],
  );
  await db.query(
    "INSERT INTO public.site_publications(site_id,publication_version,template_id,template_version,content_schema_version,snapshot,snapshot_checksum,asset_ids) VALUES ($1,1,$3,'1.0.0',1,$4::jsonb,$5,ARRAY[$6]::uuid[]),($2,1,$3,'1.0.0',2,$4::jsonb,$5,ARRAY[$7]::uuid[])",
    [liveSite, pausedSite, template, JSON.stringify(snapshot), checksum.rows[0].value, liveAsset, pausedAsset],
  );
  await db.query(
    "INSERT INTO public.site_assets(id,site_id,owner_id,bucket_id,object_path,mime_type,alt_text) VALUES ($1,$3,$5,'site-media','live/image.png','image/png','Live image'),($2,$4,$5,'site-media','paused/image.png','image/png','Paused image')",
    [liveAsset, pausedAsset, liveSite, pausedSite, owner],
  );
  await db.query(
    "INSERT INTO public.site_publish_entitlements(site_id,owner_id,starts_at,expires_at) VALUES ($1,$3,pg_catalog.now()-interval '1 day',pg_catalog.now()+interval '30 days'),($2,$3,pg_catalog.now()-interval '1 day',pg_catalog.now()+interval '30 days')",
    [liveSite, pausedSite, owner],
  );
  await db.query(
    "INSERT INTO public.gym_membership_plans(id,site_id,name,duration_months,price_inr,is_active) VALUES (gen_random_uuid(),$1,'Monthly',1,299,true),(gen_random_uuid(),$2,'Monthly',1,299,true)",
    [liveSite, pausedSite],
  );
  await db.query(
    "INSERT INTO public.gym_profiles(site_id,owner_id,gym_name,location) VALUES ($1,$3,'Live Gym','Jabalpur'),($2,$3,'Paused Gym','Jabalpur')",
    [liveSite, pausedSite, owner],
  );

  const availability = await db.query(
    "SELECT public.is_site_template_publicly_available($1::uuid) AS live, public.is_site_template_publicly_available($2::uuid) AS paused",
    [liveSite, pausedSite],
  );
  assert.deepEqual(availability.rows[0], { live: true, paused: false });

  const sitemap = await db.query("SELECT * FROM public.get_public_site_sitemap() ORDER BY public_slug");
  assert.deepEqual(sitemap.rows.map((row) => row.public_slug), ["live-gym"], "paused templates must be omitted from the public sitemap");

  const liveSnapshot = await db.query("SELECT * FROM public.get_public_site_snapshot($1::uuid)", [liveSite]);
  const pausedSnapshot = await db.query("SELECT * FROM public.get_public_site_snapshot($1::uuid)", [pausedSite]);
  assert.equal(liveSnapshot.rows.length, 1, "published template snapshot remains public");
  assert.equal(pausedSnapshot.rows.length, 0, "paused template snapshot is hidden");

  const liveMedia = await db.query("SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed", [liveSite, liveAsset]);
  const pausedMedia = await db.query("SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed", [pausedSite, pausedAsset]);
  assert.equal(liveMedia.rows[0].allowed, true, "published template media remains public");
  assert.equal(pausedMedia.rows[0].allowed, false, "paused template media is blocked");

  const liveStorageObject = await db.query(
    "SELECT private.is_public_site_media_object('site-media','live/image.png') AS allowed",
  );
  const pausedStorageObject = await db.query(
    "SELECT private.is_public_site_media_object('site-media','paused/image.png') AS allowed",
  );
  assert.equal(liveStorageObject.rows[0].allowed, true, "published Storage object remains readable");
  assert.equal(pausedStorageObject.rows[0].allowed, false, "paused Storage object is blocked through the live policy helper");

  const livePlans = await db.query("SELECT * FROM public.gym_get_public_membership_plans($1::uuid)", [liveSite]);
  const pausedPlans = await db.query("SELECT * FROM public.gym_get_public_membership_plans($1::uuid)", [pausedSite]);
  assert.equal(livePlans.rows.length, 1);
  assert.equal(pausedPlans.rows.length, 0, "paused Gym membership plans are hidden");

  const liveProfile = await db.query("SELECT * FROM public.gym_get_public_profile($1::uuid)", [liveSite]);
  const pausedProfile = await db.query("SELECT * FROM public.gym_get_public_profile($1::uuid)", [pausedSite]);
  assert.equal(liveProfile.rows.length, 1);
  assert.equal(pausedProfile.rows.length, 0, "paused Gym profile is hidden");

  const writeMigration = readFileSync(
    new URL("../supabase/migrations/20261224000500_gate_public_writes_for_paused_templates.sql", import.meta.url),
    "utf8",
  );
  await db.exec(writeMigration);

  await assert.rejects(
    db.query(
      "SELECT public.gym_public_register_member($1::uuid,'Test Member','9876543210','member@example.com','Jabalpur',false)",
      [pausedSite],
    ),
    (error) => error.code === "P0002",
    "paused Gym template must reject public member registration",
  );
  const pausedEnquiry = await db.query(
    "SELECT public.submit_public_site_enquiry($1::uuid,'Test Visitor','visitor@example.com','9876543210','Please contact me',true,'') AS accepted",
    [pausedSite],
  );
  assert.equal(pausedEnquiry.rows[0].accepted, false, "paused template must reject public enquiries");

  console.log("PASS paused-template sitemap, snapshot, Storage media, Gym profile, membership-plan and public-write gates");
} finally {
  await db.close();
}
