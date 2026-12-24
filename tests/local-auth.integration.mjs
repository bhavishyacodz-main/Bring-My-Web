import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
import { runLocalMediaIntegration } from "./local-media.integration.mjs";
import { assertLoopbackHttpUrl, isLocalAuthIntegrationSupported } from "./local-test-safety.mjs";

if (!isLocalAuthIntegrationSupported()) {
  console.warn(
    "SKIP: the authenticated local Supabase integration requires a supported Linux, macOS, or Windows environment. " +
    "Android/Termux cannot run the required local Supabase CLI stack. " +
    "This is a platform skip, not a passing integration test; run it on a supported machine with a disposable local stack."
  );
  // Exit 78 marks an unsupported integration environment; it is never a passing test.
  process.exit(78);
}

// Load the same local environment file used by Next.js before validating backend targets.
loadEnvConfig(process.cwd());

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const serviceRoleKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;
const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const bioStudioDocument = JSON.parse(readFileSync(new URL("../src/features/templates/packages/bio-studio/v1/default-document.json", import.meta.url), "utf8"));
const skillBridgeDocument = JSON.parse(readFileSync(new URL("../src/features/templates/packages/skillbridge-education/v1/default-document.json", import.meta.url), "utf8"));
const gymDocument = JSON.parse(readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/default-document.json", import.meta.url), "utf8"));
const bioStudioSchema = JSON.parse(readFileSync(new URL("../src/features/templates/packages/bio-studio/v1/source-schema.json", import.meta.url), "utf8"));
const skillBridgeSchema = JSON.parse(readFileSync(new URL("../src/features/templates/packages/skillbridge-education/v1/source-schema.json", import.meta.url), "utf8"));
const gymSchema = JSON.parse(readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/source-schema.json", import.meta.url), "utf8"));

assert.ok(supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL is required");
assertLoopbackHttpUrl(supabaseUrl, "Supabase URL");
assertLoopbackHttpUrl(appUrl, "APP_URL");
assertLoopbackHttpUrl(mailpitUrl, "MAILPIT_URL");
assert.ok(publishableKey?.startsWith("sb_publishable_"), "Expected local publishable key");
assert.ok(serviceRoleKey, "Expected ephemeral local Supabase service role key for ownership integration tests");

const cookieJar = new Map();
const cookieAdapter = {
  getAll() {
    return [...cookieJar.entries()].map(([name, value]) => ({ name, value }));
  },
  setAll(cookies) {
    for (const cookie of cookies) {
      if (cookie.options?.maxAge === 0) cookieJar.delete(cookie.name);
      else cookieJar.set(cookie.name, cookie.value);
    }
  },
};

function createSsrClient() {
  return createServerClient(supabaseUrl, publishableKey, {
    cookies: cookieAdapter,
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: true },
  });
}

function cookieHeader() {
  return [...cookieJar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function absorbResponseCookies(response) {
  for (const raw of response.headers.getSetCookie()) {
    const first = raw.split(";")[0];
    const separator = first.indexOf("=");
    if (separator < 1) continue;
    const name = first.slice(0, separator);
    const value = first.slice(separator + 1);
    if (/Max-Age=0/i.test(raw) || /Expires=Thu, 01 Jan 1970/i.test(raw)) cookieJar.delete(name);
    else cookieJar.set(name, value);
  }
}

async function waitForMail(email) {
  const deadline = Date.now() + 45_000;
  let lastError = "no message";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${mailpitUrl}/api/v1/messages?limit=50`);
      assert.ok(response.ok, `Mailpit API returned ${response.status}`);
      const payload = await response.json();
      const messages = payload.messages ?? payload.Messages ?? [];
      const match = messages.find((message) =>
        JSON.stringify(message.To ?? message.to ?? []).toLowerCase().includes(email.toLowerCase()) ||
        JSON.stringify(message).toLowerCase().includes(email.toLowerCase())
      );
      if (match) {
        const id = match.ID ?? match.id;
        const detailResponse = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(id)}`);
        assert.ok(detailResponse.ok, "Could not read synthetic confirmation email from local Mailpit");
        return detailResponse.json();
      }
      lastError = `message not yet visible; total=${payload.total ?? "unknown"}`;
    } catch (error) {
      lastError = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for local confirmation email: ${lastError}`);
}

function extractConfirmationUrl(message) {
  const sources = [message.Text, message.HTML, message.text, message.html, JSON.stringify(message)]
    .filter((value) => typeof value === "string");
  const candidates = [];
  for (const source of sources) {
    for (const match of source.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
      candidates.push(match[0].replaceAll("&amp;", "&").replace(/[),.]+$/, ""));
    }
  }
  const candidate = candidates.find((value) => {
    try {
      const url = new URL(value);
      return url.pathname.includes("/auth/v1/verify") && url.searchParams.has("token");
    } catch {
      return false;
    }
  });
  assert.ok(candidate, "Confirmation email did not contain a local Auth verification link");
  const url = new URL(candidate);
  assert.equal(url.origin, new URL(supabaseUrl).origin, "Confirmation link escaped local Supabase");
  return url;
}

async function waitForApp() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${appUrl}/login`, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Next.js application did not become ready");
}

async function main() {
  await waitForApp();
  const email = `auth-${randomUUID()}@example.test`;
  const password = "Synthetic-local-auth-2026!";
  const client = createSsrClient();
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const cleanupUserIds = new Set();
  const cleanupSiteIds = new Set();

  try {
  const signup = await client.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${appUrl}/auth/callback?next=%2Fdashboard` },
  });
  assert.ifError(signup.error);
  assert.equal(signup.data.session, null, "Confirmation-enabled signup must not create a session yet");
  assert.ok(signup.data.user?.id, "GoTrue did not create the synthetic user");
  cleanupUserIds.add(signup.data.user.id);
  assert.ok(cookieJar.size > 0, "PKCE signup did not persist its verifier cookie");

  const emailMessage = await waitForMail(email);
  const confirmationUrl = extractConfirmationUrl(emailMessage);
  const verification = await fetch(confirmationUrl, { redirect: "manual" });
  assert.ok([302, 303, 307, 308].includes(verification.status), `Unexpected verify status ${verification.status}`);
  const callbackLocation = verification.headers.get("location");
  assert.ok(callbackLocation, "Auth verification did not redirect to the application callback");
  const callbackUrl = new URL(callbackLocation, appUrl);
  assert.equal(callbackUrl.origin, new URL(appUrl).origin, "Auth verification redirected outside local app");
  assert.equal(callbackUrl.pathname, "/auth/callback", "Email did not return to the PKCE callback");
  assert.ok(callbackUrl.searchParams.has("code"), "Email confirmation did not return a PKCE code");

  const callbackResponse = await fetch(callbackUrl, {
    headers: { cookie: cookieHeader() },
    redirect: "manual",
  });
  absorbResponseCookies(callbackResponse);
  assert.equal(callbackResponse.status, 307, "Application PKCE callback did not redirect");
  assert.equal(callbackResponse.headers.get("location"), `${appUrl}/dashboard`);
  assert.ok([...cookieJar.keys()].some((name) => name.includes("auth-token")), "Callback did not persist the authenticated session cookies");

  const verifiedClient = createSsrClient();
  const currentUser = await verifiedClient.auth.getUser();
  assert.ifError(currentUser.error);
  assert.equal(currentUser.data.user.id, signup.data.user.id, "Cookie-backed session identifies the wrong user");

  const emptyDashboard = await fetch(`${appUrl}/dashboard`, {
    headers: { cookie: cookieHeader() },
    redirect: "manual",
  });
  absorbResponseCookies(emptyDashboard);
  assert.equal(emptyDashboard.status, 200, "Authenticated cookie did not unlock the protected dashboard");
  assert.match(await emptyDashboard.text(), /No websites yet/, "Empty workspace state was not rendered");

  const launchTemplates = [
    { id: "tpl_biostudio_v1", name: "Synthetic BioStudio website", document: bioStudioDocument, schema: bioStudioSchema },
    { id: "tpl_skillbridge_education_v1", name: "Synthetic SkillBridge website", document: skillBridgeDocument, schema: skillBridgeSchema },
    { id: "tpl_gym_membership_manager_v1", name: "Synthetic Gym website", document: gymDocument, schema: gymSchema },
  ];
  const launchTemplateIds = launchTemplates.map((template) => template.id);
  const registeredTemplates = await admin.from("site_template_registry")
    .select("template_id, template_version, content_schema_version, publication_status, default_document")
    .in("template_id", launchTemplateIds);
  assert.ifError(registeredTemplates.error);
  assert.equal(registeredTemplates.data.length, 3, "Local migrations did not publish all three launch templates");
  const registeredSchemas = await admin.from("site_template_schema_registry")
    .select("template_id, template_version, content_schema_version, validation_schema")
    .in("template_id", launchTemplateIds);
  assert.ifError(registeredSchemas.error);
  assert.ok(registeredSchemas.data.length >= 3, "Local migrations did not register all three immutable template schemas");

  for (const template of launchTemplates) {
    const registryRow = registeredTemplates.data.find((row) => row.template_id === template.id);
    const schemaRow = registeredSchemas.data.find((row) => row.template_id === template.id &&
      row.template_version === template.schema.packageVersion && row.content_schema_version === template.schema.documentSchemaVersion);
    assert.ok(registryRow, `Missing authoritative publication row for ${template.id}`);
    assert.ok(schemaRow, `Missing immutable validation schema for ${template.id}`);
    assert.equal(registryRow.template_version, template.schema.packageVersion);
    assert.equal(registryRow.content_schema_version, template.schema.documentSchemaVersion);
    assert.equal(registryRow.publication_status, "published");
    assert.deepEqual(registryRow.default_document, template.document,
      `Database starter snapshot differs from the bundled document for ${template.id}`);
    assert.equal(schemaRow.template_version, template.schema.packageVersion);
    assert.equal(schemaRow.content_schema_version, template.schema.documentSchemaVersion);
    const expectedValidationSchema = {
      sections: template.schema.sections.map(({ type, required, singleton, propsSchema }) => ({
        type, required, singleton, propsSchema,
      })),
      registration: template.id === "tpl_gym_membership_manager_v1"
        ? template.schema.registration
        : { maxFields: template.schema.registration?.maxFields ?? 8 },
    };
    assert.deepEqual(schemaRow.validation_schema, expectedValidationSchema,
      `Database validation schema differs from the bundled package contract for ${template.id}`);
  }

  const createdSites = new Map();
  for (const template of launchTemplates) {
    const createResponse = await fetch(`${appUrl}/api/sites`, {
      method: "POST",
      headers: {
        cookie: cookieHeader(),
        origin: new URL(appUrl).origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({ templateId: template.id, name: template.name, requestKey: randomUUID() }),
    });
    assert.equal(createResponse.status, 201,
      `Authenticated same-origin site creation failed for ${template.id}: ${await createResponse.clone().text()}`);
    const createResult = await createResponse.json();
    assert.equal(createResult.ok, true);
    cleanupSiteIds.add(createResult.siteId);
    assert.equal(createResult.name, template.name);
    assert.match(createResult.siteId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    assert.match(createResult.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);

    const persisted = await verifiedClient.from("sites")
      .select("id, user_id, name, slug, template_id, template_version, content_schema_version, revision, draft_content")
      .eq("id", createResult.siteId).single();
    assert.ifError(persisted.error);
    assert.equal(persisted.data.user_id, signup.data.user.id,
      `Created site owner is incorrect for ${template.id}`);
    assert.equal(persisted.data.name, template.name);
    assert.equal(persisted.data.slug, createResult.slug);
    assert.equal(persisted.data.template_id, template.id);
    assert.equal(persisted.data.template_version, template.schema.packageVersion);
    assert.equal(persisted.data.content_schema_version, template.schema.documentSchemaVersion);
    assert.equal(Number(persisted.data.revision), 0);
    assert.deepEqual(persisted.data.draft_content, template.document,
      `Created site did not receive the authoritative starter snapshot for ${template.id}`);
    createdSites.set(template.id, { data: persisted.data, error: null });
  }

  const createdSite = createdSites.get("tpl_biostudio_v1");
  const skillBridgeSite = createdSites.get("tpl_skillbridge_education_v1");
  assert.ok(createdSite?.data?.id, "BioStudio was not created through the authenticated API route");
  assert.ok(skillBridgeSite?.data?.id, "SkillBridge was not created through the authenticated API route");
  const syntheticSlug = createdSite.data.slug;

  const crossOriginCreate = await fetch(`${appUrl}/api/sites`, {
    method: "POST",
    headers: { cookie: cookieHeader(), origin: "https://attacker.example", "content-type": "application/json" },
    body: JSON.stringify({ templateId: "tpl_biostudio_v1", name: "Must not be created" }),
  });
  assert.equal(crossOriginCreate.status, 403,
    "Cross-origin cookie-authenticated site creation must be rejected");

  const crossOriginDraft = await fetch(`${appUrl}/api/sites/${createdSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: "https://attacker.example", "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 0, document: bioStudioDocument }),
  });
  assert.equal(crossOriginDraft.status, 403,
    "Cross-origin cookie-authenticated draft writes must be rejected");

  const unchangedAfterCrossOrigin = await verifiedClient.from("sites")
    .select("revision").eq("id", createdSite.data.id).single();
  assert.ifError(unchangedAfterCrossOrigin.error);
  assert.equal(Number(unchangedAfterCrossOrigin.data.revision), 0,
    "Cross-origin draft request changed the persisted revision");

  const foreignUser = await admin.auth.admin.createUser({
    email: `foreign-${randomUUID()}@example.test`,
    password: `Synthetic-foreign-${randomUUID()}!`,
    email_confirm: true,
  });
  assert.ifError(foreignUser.error);
  assert.ok(foreignUser.data.user?.id, "Could not create the second synthetic local user");
  cleanupUserIds.add(foreignUser.data.user.id);
  const foreignSite = await admin.from("sites").insert({
    user_id: foreignUser.data.user.id,
    name: "Synthetic foreign-owner website",
    slug: `foreign-${randomUUID().slice(0, 8)}`,
    template_id: "tpl_biostudio_v1",
    template_version: bioStudioSchema.packageVersion,
    content_schema_version: bioStudioSchema.documentSchemaVersion,
    draft_content: bioStudioDocument,
  }).select("id").single();
  assert.ifError(foreignSite.error);
  cleanupSiteIds.add(foreignSite.data.id);
  const foreignBefore = await admin.from("sites")
    .select("revision, draft_content").eq("id", foreignSite.data.id).single();
  assert.ifError(foreignBefore.error);

  const foreignWrite = await fetch(`${appUrl}/api/sites/${foreignSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin, "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 0, document: bioStudioDocument }),
  });
  assert.equal(foreignWrite.status, 404,
    "User A API request must not access User B's site even with its real siteId");
  const foreignAfter = await admin.from("sites")
    .select("revision, draft_content").eq("id", foreignSite.data.id).single();
  assert.ifError(foreignAfter.error);
  assert.equal(Number(foreignAfter.data.revision), Number(foreignBefore.data.revision));
  assert.deepEqual(foreignAfter.data.draft_content, foreignBefore.data.draft_content,
    "Foreign site draft changed after an unauthorized API request");

  const firstSnapshot = structuredClone(bioStudioDocument);
  firstSnapshot.site.title = "Synthetic saved draft snapshot";
  const firstSave = await fetch(`${appUrl}/api/sites/${createdSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin, "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 0, document: firstSnapshot }),
  });
  assert.equal(firstSave.status, 200, "Authenticated owner could not save a valid versioned draft");
  const firstSaveResult = await firstSave.json();
  assert.equal(firstSaveResult.revision, 1, "First draft save did not increment revision to one");

  const persistedDraft = await verifiedClient.from("sites")
    .select("revision, template_version, content_schema_version, draft_content")
    .eq("id", createdSite.data.id).single();
  assert.ifError(persistedDraft.error);
  assert.equal(Number(persistedDraft.data.revision), 1);
  assert.equal(persistedDraft.data.template_version, bioStudioSchema.packageVersion);
  assert.equal(persistedDraft.data.content_schema_version, bioStudioSchema.documentSchemaVersion);
  assert.equal(persistedDraft.data.draft_content.site.title, "Synthetic saved draft snapshot");

  const oversizedSnapshot = structuredClone(firstSnapshot);
  oversizedSnapshot.metadata = { payload: "x".repeat(1_010_000) };
  const oversizedSave = await fetch(`${appUrl}/api/sites/${createdSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin, "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 1, document: oversizedSnapshot }),
  });
  assert.equal(oversizedSave.status, 413, "Oversized draft snapshot was not rejected with HTTP 413");

  const malformedJson = await fetch(`${appUrl}/api/sites/${createdSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin, "content-type": "application/json" },
    body: "{not-json",
  });
  assert.equal(malformedJson.status, 400, "Malformed draft JSON was not rejected");

  const oversizedStreamBody = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(" ".repeat(1_100_001)));
      controller.close();
    },
  });
  const oversizedStream = await fetch(`${appUrl}/api/sites/${createdSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin, "content-type": "application/json" },
    body: oversizedStreamBody,
    duplex: "half",
  });
  assert.equal(oversizedStream.status, 413,
    "Oversized streamed request without Content-Length was not rejected before JSON parsing");

  const staleSnapshot = structuredClone(firstSnapshot);
  staleSnapshot.site.title = "Stale writer must not overwrite";
  const staleSave = await fetch(`${appUrl}/api/sites/${createdSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin, "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 0, document: staleSnapshot }),
  });
  assert.equal(staleSave.status, 409, "Stale draft revision was not rejected as a conflict");
  const conflict = await staleSave.json();
  assert.equal(conflict.currentRevision, 1);

  const afterConflict = await verifiedClient.from("sites")
    .select("revision, draft_content").eq("id", createdSite.data.id).single();
  assert.ifError(afterConflict.error);
  assert.equal(Number(afterConflict.data.revision), 1);
  assert.equal(afterConflict.data.draft_content.site.title, "Synthetic saved draft snapshot",
    "A stale writer overwrote the latest saved snapshot");

  const concurrentSnapshots = ["Concurrent writer A", "Concurrent writer B"].map((title) => {
    const snapshot = structuredClone(firstSnapshot);
    snapshot.site.title = title;
    return snapshot;
  });
  const concurrentResults = await Promise.all(concurrentSnapshots.map((snapshot) => fetch(`${appUrl}/api/sites/${createdSite.data.id}/draft`, {
    method: "PUT",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin, "content-type": "application/json" },
    body: JSON.stringify({ expectedRevision: 1, document: snapshot }),
  })));
  assert.deepEqual(concurrentResults.map((response) => response.status).sort(), [200, 409],
    "Two concurrent writers using the same revision must yield one save and one conflict");
  const concurrentConflict = await Promise.all(concurrentResults.map(async (response) =>
    response.status === 409 ? response.json() : null));
  assert.equal(concurrentConflict.find(Boolean)?.currentRevision, 2);
  const concurrentWinner = await verifiedClient.from("sites")
    .select("revision, draft_content").eq("id", createdSite.data.id).single();
  assert.ifError(concurrentWinner.error);
  assert.equal(Number(concurrentWinner.data.revision), 2);
  assert.ok(["Concurrent writer A", "Concurrent writer B"].includes(concurrentWinner.data.draft_content.site.title));

  await runLocalMediaIntegration({
    appUrl, supabaseUrl, publishableKey, serviceRoleKey, cookie: cookieHeader(),
    verifiedClient, admin, siteId: createdSite.data.id,
    foreignSiteId: foreignSite.data.id, foreignUserId: foreignUser.data.user.id,
  });

  const dashboard = await fetch(`${appUrl}/dashboard`, {
    headers: { cookie: cookieHeader() },
    redirect: "manual",
  });
  absorbResponseCookies(dashboard);
  assert.equal(dashboard.status, 200, "Authenticated cookie did not unlock the protected dashboard");
  const dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, /Workspace ready/);
  assert.match(dashboardHtml, /Synthetic BioStudio website/, "Dashboard did not list the owner's BioStudio site");
  assert.match(dashboardHtml, /Synthetic SkillBridge website/, "Dashboard did not list the owner's SkillBridge site");
  assert.match(dashboardHtml, new RegExp(syntheticSlug), "Dashboard did not render the owner's site slug");

  const editPage = await fetch(`${appUrl}/dashboard/sites/${createdSite.data.id}/edit`, {
    headers: { cookie: cookieHeader() },
    redirect: "manual",
  });
  assert.equal(editPage.status, 200, "Owner could not open the authenticated unified editor route");
  const editHtml = await editPage.text();
  assert.match(editHtml, /Save draft/, "Authenticated editor did not expose draft saving");
  assert.match(editHtml, /Guided editing/, "Authenticated editor did not render the Easy Editor");
  assert.match(editHtml, /Storefront editing areas/, "Authenticated editor did not render BioStudio guided navigation");
  assert.doesNotMatch(editHtml, /Simple editing|Advanced visual editing|Professional operations/, "Authenticated editor exposed a retired editing mode");

  const rejectedSignOut = await fetch(`${appUrl}/api/auth/signout`, {
    method: "POST",
    headers: { cookie: cookieHeader(), origin: "https://attacker.example" },
    redirect: "manual",
  });
  assert.equal(rejectedSignOut.status, 403, "Cross-origin sign-out must be rejected");

  const signOutResponse = await fetch(`${appUrl}/api/auth/signout`, {
    method: "POST",
    headers: { cookie: cookieHeader(), origin: new URL(appUrl).origin },
    redirect: "manual",
  });
  assert.equal(signOutResponse.status, 303, "Same-origin sign-out route did not redirect after signing out");
  assert.equal(new URL(signOutResponse.headers.get("location"), appUrl).pathname, "/login");
  absorbResponseCookies(signOutResponse);
  assert.equal(
    [...cookieJar.keys()].some((name) => name.includes("auth-token")),
    false,
    "Successful sign-out did not clear the persisted SSR session cookies",
  );
  const signedOutClient = createSsrClient();
  const signedOutUser = await signedOutClient.auth.getUser();
  assert.ok(signedOutUser.error, "A fresh SSR client still authenticated after sign-out");
  assert.equal(signedOutUser.data.user, null, "A fresh SSR client retained the signed-out user");

  const afterSignOut = await fetch(`${appUrl}/dashboard`, {
    headers: { cookie: cookieHeader() },
    redirect: "manual",
  });
  assert.ok([307, 308].includes(afterSignOut.status), "Protected dashboard remained accessible after sign-out");
  assert.match(afterSignOut.headers.get("location") ?? "", /\/login/);

  const signInClient = createSsrClient();
  const signedIn = await signInClient.auth.signInWithPassword({ email, password });
  assert.ifError(signedIn.error);
  assert.equal(signedIn.data.user.id, signup.data.user.id);
  const signInUser = await signInClient.auth.getUser();
  assert.ifError(signInUser.error);
  assert.equal(signInUser.data.user.id, signup.data.user.id, "Sign-in session did not persist in SSR cookies");
  const signedInDashboard = await fetch(`${appUrl}/dashboard`, {
    headers: { cookie: cookieHeader() },
    redirect: "manual",
  });
  assert.equal(signedInDashboard.status, 200, "Password sign-in did not unlock protected dashboard");

  // Simulate a browser restart: construct a completely new SSR client and cookie
  // adapter from only the cookies that the browser persisted after sign-in.
  const restartedBrowserCookies = new Map(cookieJar);
  const restartedBrowserCookieAdapter = {
    getAll() {
      return [...restartedBrowserCookies.entries()].map(([name, value]) => ({ name, value }));
    },
    setAll(cookies) {
      for (const cookie of cookies) {
        if (cookie.options?.maxAge === 0) restartedBrowserCookies.delete(cookie.name);
        else restartedBrowserCookies.set(cookie.name, cookie.value);
      }
    },
  };
  const restartedBrowserClient = createServerClient(supabaseUrl, publishableKey, {
    cookies: restartedBrowserCookieAdapter,
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: true },
  });
  const restoredSessionUser = await restartedBrowserClient.auth.getUser();
  assert.ifError(restoredSessionUser.error);
  assert.equal(restoredSessionUser.data.user.id, signup.data.user.id,
    "A fresh browser client could not restore the cookie-persisted login session");
  const restartedBrowserCookieHeader = [...restartedBrowserCookies.entries()]
    .map(([name, value]) => `${name}=${value}`).join("; ");
  const restartedBrowserDashboard = await fetch(`${appUrl}/dashboard`, {
    headers: { cookie: restartedBrowserCookieHeader },
    redirect: "manual",
  });
  assert.equal(restartedBrowserDashboard.status, 200,
    "A fresh browser session could not reopen the protected dashboard from persisted cookies");


  const productionPreviewIndex = await fetch(`${appUrl}/dev/template-previews`, { redirect: "manual" });
  assert.equal(productionPreviewIndex.status, 404,
    "Development-only template catalogue must not be reachable from the production-mode app");
  const productionPreviewDetail = await fetch(`${appUrl}/dev/template-previews/bio-studio`, { redirect: "manual" });
  assert.equal(productionPreviewDetail.status, 404,
    "Development-only template detail must not be reachable from the production-mode app");
  console.log("PASS: production-mode Next.js hides development-only template catalogue and detail routes");

  if (process.platform === "android") {
    console.warn("SKIP: Playwright browser preview tests are unsupported by the Android Node runtime; run them on a supported Linux, macOS, or Windows environment.");
  } else {
    const { runTemplatePreviewBrowserTests } = await import("./template-previews.browser.mjs");
    await runTemplatePreviewBrowserTests({ authenticatedSiteId: createdSite.data.id, authCookie: cookieHeader() });
  }

  const finalSignOut = await signInClient.auth.signOut();
  assert.ifError(finalSignOut.error);

  console.log("PASS: local GoTrue signup created an unconfirmed synthetic user");
  console.log("PASS: confirmation email was captured by local Mailpit; no email left the local stack");
  console.log("PASS: email verification returned a PKCE code and the application callback exchanged it");
  console.log("PASS: SSR verifier/session cookies persisted and auth.getUser verified the synthetic identity");
  console.log("PASS: cross-origin cookie-authenticated site creation and draft writes were rejected with HTTP 403");
  console.log("PASS: local migrations published all three launch templates with exact starter documents and immutable schema rows");
  console.log("PASS: authenticated same-origin POST /api/sites created BioStudio and SkillBridge with owner-scoped versioned starter snapshots");
  console.log("PASS: authenticated owner opened the BioStudio Easy Editor with Save draft");
  console.log("PASS: authenticated draft save persisted a versioned snapshot and incremented its revision");
  console.log("PASS: User A could not write User B site through the authenticated draft API; foreign row remained unchanged");
  console.log("PASS: oversized draft snapshots and streamed requests without Content-Length were rejected with HTTP 413");
  console.log("PASS: malformed draft JSON was rejected with HTTP 400");
  console.log("PASS: stale draft revision returned 409 and could not overwrite the latest snapshot");
  console.log("PASS: concurrent same-revision writers produced exactly one save and one conflict");
  console.log("PASS: protected dashboard listed the owner's RLS-protected site and rejected access after sign-out");
  console.log("PASS: same-origin sign-out checked the Supabase result, cleared persisted session cookies, and rejected cross-origin sign-out");
  console.log("PASS: password sign-in persisted a cookie-backed session and unlocked the dashboard");
  console.log("PASS: a fresh SSR client restored the cookie-persisted session and reopened the protected dashboard (browser-restart simulation)");
  console.log("Synthetic user ID:", signup.data.user.id);
  } finally {
    const cleanupErrors = [];
    const cleanup = async (label, operation) => {
      try {
        const result = await operation();
        if (result?.error) throw new Error(result.error.message ?? "operation returned an error");
        return result;
      } catch (error) {
        cleanupErrors.push(label + ": " + String(error));
        return false;
      }
    };

    await cleanup("sign out synthetic SSR session", () => client.auth.signOut());
    cookieJar.clear();

    const userIds = [...cleanupUserIds];
    let siteIds = [...cleanupSiteIds];
    let storageCleanupSucceeded = true;
    if (userIds.length) {
      const discoveredSites = await cleanup("discover synthetic sites", () =>
        admin.from("sites").select("id").in("user_id", userIds));
      if (discoveredSites?.data) {
        siteIds = [...new Set([...siteIds, ...discoveredSites.data.map((site) => site.id)])];
      } else {
        storageCleanupSucceeded = false;
      }
    }
    if (siteIds.length) {
      const assetRows = await cleanup("list synthetic site media", () =>
        admin.from("site_assets").select("id, bucket_id, object_path").in("site_id", siteIds));
      if (assetRows?.data?.length) {
        const byBucket = new Map();
        for (const asset of assetRows.data) {
          if (!byBucket.has(asset.bucket_id)) byBucket.set(asset.bucket_id, []);
          if (asset.object_path) byBucket.get(asset.bucket_id).push(asset.object_path);
        }
        for (const [bucketId, objectPaths] of byBucket) {
          if (!objectPaths.length) continue;
          const removed = await cleanup("remove synthetic Storage objects from " + bucketId, () =>
            admin.storage.from(bucketId).remove(objectPaths));
          if (!removed) storageCleanupSucceeded = false;
        }
      } else if (!assetRows) {
        storageCleanupSucceeded = false;
      }
    }

    let siteCleanupSucceeded = storageCleanupSucceeded;
    if (siteCleanupSucceeded && siteIds.length) {
      const metadataDeleted = await cleanup("delete synthetic site asset metadata", () =>
        admin.from("site_assets").delete().in("site_id", siteIds));
      const sitesDeleted = await cleanup("delete synthetic sites", () =>
        admin.from("sites").delete().in("id", siteIds));
      siteCleanupSucceeded = Boolean(metadataDeleted && sitesDeleted);
    } else if (siteIds.length) {
      cleanupErrors.push("Synthetic sites were retained because Storage cleanup was incomplete; remove the disposable local Supabase stack to finish cleanup.");
    }

    if (siteCleanupSucceeded) {
      for (const userId of userIds) {
        await cleanup("delete synthetic Auth user " + userId, () =>
          admin.auth.admin.deleteUser(userId));
      }
    } else if (userIds.length) {
      cleanupErrors.push("Synthetic Auth users were retained because site/media cleanup was incomplete.");
    }

    if (cleanupErrors.length) {
      console.error("LOCAL AUTH INTEGRATION CLEANUP FAILED:\\n" + cleanupErrors.join("\\n"));
      process.exitCode = 1;
    } else {
      console.log("PASS: synthetic users, sites, media objects and SSR session were cleaned up");
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
