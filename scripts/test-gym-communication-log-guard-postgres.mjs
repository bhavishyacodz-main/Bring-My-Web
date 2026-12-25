// Disposable PGlite contract for server-controlled Gym communication history.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261225180000_gym_registration_durable_limits_and_communication_guards.sql", import.meta.url), "utf8");
const functionSql = migration.match(/CREATE OR REPLACE FUNCTION public\.gym_validate_communication_log\(\)[\s\S]*?\$function\$;/)?.[0];
assert.ok(functionSql, "the migration must define the communication eligibility trigger");
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const member = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

try {
  await db.exec("CREATE TABLE public.gym_members (id uuid PRIMARY KEY, site_id uuid NOT NULL, owner_id uuid NOT NULL, whatsapp_general_consent boolean NOT NULL, whatsapp_marketing_consent boolean NOT NULL); CREATE TABLE public.gym_payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL, owner_id uuid NOT NULL, member_id uuid NOT NULL, status text NOT NULL); CREATE TABLE public.gym_communication_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site_id uuid NOT NULL, owner_id uuid NOT NULL, member_id uuid NOT NULL, message_type text NOT NULL, message_text text NOT NULL, idempotency_key uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now());");
  await db.exec(functionSql);
  await db.exec("CREATE TRIGGER gym_communication_log_eligibility BEFORE INSERT ON public.gym_communication_logs FOR EACH ROW EXECUTE FUNCTION public.gym_validate_communication_log()");
  await db.query("INSERT INTO public.gym_members(id,site_id,owner_id,whatsapp_general_consent,whatsapp_marketing_consent) VALUES ($1::uuid,$2::uuid,$3::uuid,true,false)", [member, site, owner]);

  const inserted = await db.query("INSERT INTO public.gym_communication_logs(site_id,owner_id,member_id,message_type,message_text,idempotency_key,recorded_at) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::uuid,$7::timestamptz) RETURNING recorded_at", [site, owner, member, "welcome", "Welcome", "11111111-1111-4111-8111-111111111111", "2000-01-01T00:00:00Z"]);
  assert.notEqual(new Date(inserted.rows[0].recorded_at).toISOString(), "2000-01-01T00:00:00.000Z", "client timestamps must be replaced by the database clock");

  let marketingError;
  try {
    await db.query("INSERT INTO public.gym_communication_logs(site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::uuid)", [site, owner, member, "announcement", "Offer", "22222222-2222-4222-8222-222222222222"]);
  } catch (error) { marketingError = error; }
  assert.equal(marketingError?.code, "42501", "marketing messages require explicit promotional consent");

  let reminderError;
  try {
    await db.query("INSERT INTO public.gym_communication_logs(site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::uuid)", [site, owner, member, "payment_reminder", "Pending payment", "33333333-3333-4333-8333-333333333333"]);
  } catch (error) { reminderError = error; }
  assert.equal(reminderError?.code, "23514", "payment reminders require an actual pending payment");

  await db.query("INSERT INTO public.gym_payments(site_id,owner_id,member_id,status) VALUES ($1::uuid,$2::uuid,$3::uuid,$4)", [site, owner, member, "pending"]);
  const reminder = await db.query("INSERT INTO public.gym_communication_logs(site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::uuid) RETURNING id", [site, owner, member, "payment_reminder", "Pending payment", "44444444-4444-4444-8444-444444444444"]);
  assert.ok(reminder.rows[0].id, "a consented payment reminder with a pending payment may be recorded");

  console.log("PASS Gym communication consent, eligibility and server timestamp contract");
} finally {
  await db.close();
}
