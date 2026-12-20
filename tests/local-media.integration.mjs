import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertLoopbackHttpUrl } from "./local-test-safety.mjs";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=",
  "base64",
);

function signedTokenExpiry(url) {
  const token = new URL(url).searchParams.get("token");
  assert.ok(token, "Storage signed URL must carry a signed token");
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  assert.ok(Number.isSafeInteger(payload.exp), "Signed storage token must contain an expiry");
  return payload.exp;
}

async function upload(appUrl, cookie, siteId, altText, bytes = png) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "image/png" }), "pixel.png");
  form.append("altText", altText);
  return fetch(`${appUrl}/api/sites/${siteId}/assets`, {
    method: "POST",
    headers: { cookie, origin: appUrl },
    body: form,
  });
}

export async function runLocalMediaIntegration({
  appUrl,
  supabaseUrl,
  publishableKey,
  serviceRoleKey,
  cookie,
  verifiedClient,
  admin,
  siteId,
  foreignSiteId,
  foreignUserId,
}) {

  assertLoopbackHttpUrl(supabaseUrl, "Supabase URL");
  assertLoopbackHttpUrl(appUrl, "APP_URL");
  assert.ok(publishableKey.startsWith("sb_publishable_"), "Expected local Supabase publishable key");
  assert.ok(serviceRoleKey, "Expected ephemeral local service role key");

  const assets = [];
  let foreignAssetId;
  let foreignObjectPath;
  let originalBucketLimit;
  let originalDraft;
  let draftChanged = false;
  const bucketResult = await admin.storage.getBucket("site-media");
  assert.ifError(bucketResult.error);
  originalBucketLimit = bucketResult.data.file_size_limit;

  try {
    const crossOrigin = await upload(appUrl, cookie, siteId, "cross-origin-media", png);
    // The origin check runs before authentication or body processing.
    assert.equal(crossOrigin.status, 403, "Cross-origin media uploads must be rejected");

    const firstResponse = await upload(appUrl, cookie, siteId, "First site image");
    assert.equal(firstResponse.status, 201, "Authenticated owner should upload an image");
    const firstPayload = await firstResponse.json();
    assert.ok(firstPayload.asset?.id && firstPayload.asset?.signedUrl && firstPayload.asset?.objectPath);
    assets.push(firstPayload.asset);
    assert.equal(firstPayload.asset.altText, "First site image");
    assert.equal(firstPayload.asset.mimeType, "image/png");
    assert.equal(firstPayload.asset.byteSize, png.byteLength);

    const listingResponse = await fetch(`${appUrl}/api/sites/${siteId}/assets`, {
      headers: { cookie },
    });
    assert.equal(listingResponse.status, 200, "Owner should list their site media");
    const listing = await listingResponse.json();
    const listedFirst = listing.assets.find((asset) => asset.id === firstPayload.asset.id);
    assert.ok(listedFirst?.signedUrl, "Listing should resolve a private signed preview URL");
    assert.equal(Object.hasOwn(listedFirst, "object_path"), false, "Listing must not expose internal object paths");
    const publicUrl = admin.storage.from("site-media").getPublicUrl(firstPayload.asset.objectPath).data.publicUrl;
    const publicResponse = await fetch(publicUrl);
    assert.ok(!publicResponse.ok, "Private site-media objects must not be retrievable through public-object URLs");

    const now = Math.floor(Date.now() / 1000);
    const apiExpiry = signedTokenExpiry(listedFirst.signedUrl);
    assert.ok(apiExpiry >= now + 540 && apiExpiry <= now + 660,
      "API preview URL should expire after approximately ten minutes");
    const imageResponse = await fetch(listedFirst.signedUrl);
    assert.equal(imageResponse.status, 200, "Authorized signed URL should serve private image bytes");
    assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), png);
    const resolvedResponse = await fetch(appUrl + "/api/sites/" + siteId + "/assets/" + firstPayload.asset.id, { headers: { cookie } });
    assert.equal(resolvedResponse.status, 200, "Authenticated asset resolver should return a fresh signed URL");
    const resolvedPayload = await resolvedResponse.json();
    assert.ok(resolvedPayload.asset?.signedUrl);
    const resolvedImage = await fetch(resolvedPayload.asset.signedUrl);
    assert.equal(resolvedImage.status, 200, "Single-asset signed URL should serve private image bytes");

    const shortLived = await verifiedClient.storage.from("site-media").createSignedUrl(firstPayload.asset.objectPath, 1);
    assert.ifError(shortLived.error);
    assert.ok(shortLived.data?.signedUrl);
    await new Promise((resolve) => setTimeout(resolve, 1800));
    const expiredResponse = await fetch(shortLived.data.signedUrl);
    assert.ok(!expiredResponse.ok, "Expired private storage signed URL must no longer grant access");

    const foreignSiteResponse = await fetch(`${appUrl}/api/sites/${foreignSiteId}/assets`, { headers: { cookie } });
    assert.equal(foreignSiteResponse.status, 404, "A user must not list another owner's media library");

    const foreignSiteUpload = await upload(appUrl, cookie, foreignSiteId, "foreign-site-upload-attempt");
    assert.equal(foreignSiteUpload.status, 404, "A user must not upload into another owner site");
    const foreignAsset = randomUUID();
    foreignAssetId = foreignAsset;
    foreignObjectPath = `${foreignSiteId}/${foreignAsset}/image.png`;
    const foreignMetadata = await admin.from("site_assets").insert({
      id: foreignAsset,
      site_id: foreignSiteId,
      owner_id: foreignUserId,
      bucket_id: "site-media",
      object_path: foreignObjectPath,
      mime_type: "image/png",
      byte_size: png.byteLength,
      alt_text: "Foreign owner image",
    });
    assert.ifError(foreignMetadata.error);
    const foreignUpload = await admin.storage.from("site-media").upload(foreignObjectPath, png, {
      contentType: "image/png",
      upsert: false,
    });
    assert.ifError(foreignUpload.error);

    const foreignAssetUrl = await fetch(`${appUrl}/api/sites/${foreignSiteId}/assets/${foreignAsset}`, { headers: { cookie } });
    assert.equal(foreignAssetUrl.status, 404, "A user must not resolve another owner's signed image URL");
    const foreignMetadataRead = await verifiedClient.from("site_assets").select("id").eq("id", foreignAsset);
    assert.ifError(foreignMetadataRead.error);
    assert.equal(foreignMetadataRead.data.length, 0, "RLS must hide another site's asset metadata");
    const foreignObjectRead = await verifiedClient.storage.from("site-media").download(foreignObjectPath);
    assert.ok(foreignObjectRead.error || !foreignObjectRead.data,
      "Storage RLS must prevent downloading another owner's private object");

    const currentSite = await verifiedClient.from("sites").select("revision, draft_content").eq("id", siteId).single();
    assert.ifError(currentSite.error);
    const originalDocument = currentSite.data.draft_content ?? JSON.parse(readFileSync(
      new URL("../src/features/templates/packages/bio-studio/v1/default-document.json", import.meta.url), "utf8"
    ));
    originalDraft = structuredClone(originalDocument);
    const draft = structuredClone(originalDocument);
    const products = draft.sections.find((section) => section.type === "products");
    assert.ok(products?.props?.items?.[0], "BioStudio integration draft must include a product image field");
    products.props.items[0].assetId = firstPayload.asset.id;
    products.props.items[0].altText = "First image alt text";
    const validSave = await fetch(`${appUrl}/api/sites/${siteId}/draft`, {
      method: "PUT",
      headers: { cookie, origin: appUrl, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: Number(currentSite.data.revision), document: draft }),
    });
    assert.equal(validSave.status, 200, "Draft API should persist an asset belonging to the same site");
    draftChanged = true;
    const validSavePayload = await validSave.json();
    await verifiedClient.storage.from("site-media").remove([firstPayload.asset.objectPath]);
    const objectAfterDirectDelete = await admin.storage.from("site-media").download(firstPayload.asset.objectPath);
    assert.ifError(objectAfterDirectDelete.error);
    assert.ok(objectAfterDirectDelete.data,
      "Authenticated direct Storage deletion must not remove an object referenced by the saved draft");
    const directMetadataDelete = await verifiedClient.from("site_assets").delete()
      .eq("id", firstPayload.asset.id);
    assert.ok(directMetadataDelete.error,
      "Authenticated clients must not delete asset metadata directly");
    console.log("PASS: direct authenticated Storage and PostgREST deletion are denied for a saved-draft asset");


    const invalidDraft = structuredClone(draft);
    invalidDraft.sections.find((section) => section.type === "products").props.items[1].assetId = foreignAsset;
    const invalidSave = await fetch(`${appUrl}/api/sites/${siteId}/draft`, {
      method: "PUT",
      headers: { cookie, origin: appUrl, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: validSavePayload.revision, document: invalidDraft }),
    });
    assert.equal(invalidSave.status, 422, "Draft API must reject an asset belonging to another site");
    const afterInvalidSave = await verifiedClient.from("sites").select("revision, draft_content").eq("id", siteId).single();
    assert.ifError(afterInvalidSave.error);
    assert.equal(Number(afterInvalidSave.data.revision), validSavePayload.revision,
      "Rejected foreign asset reference must not advance the saved draft revision");

    const missingDraft = structuredClone(draft);
    const missingAssetId = randomUUID();
    missingDraft.sections.find((section) => section.type === "products").props.items[1].assetId = missingAssetId;
    const missingSave = await fetch(`${appUrl}/api/sites/${siteId}/draft`, {
      method: "PUT",
      headers: { cookie, origin: appUrl, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: validSavePayload.revision, document: missingDraft }),
    });
    assert.equal(missingSave.status, 422, "Draft API must reject a nonexistent asset reference");
    const afterMissingSave = await verifiedClient.from("sites").select("revision").eq("id", siteId).single();
    assert.ifError(afterMissingSave.error);
    assert.equal(Number(afterMissingSave.data.revision), validSavePayload.revision,
      "Rejected nonexistent asset reference must not advance the saved draft revision");

    const secondResponse = await upload(appUrl, cookie, siteId, "Replacement image");
    assert.equal(secondResponse.status, 201, "Owner should upload a replacement image");
    const secondPayload = await secondResponse.json();
    assert.ok(secondPayload.asset?.id && secondPayload.asset?.signedUrl);
    assets.push(secondPayload.asset);

    const replacementDraft = structuredClone(draft);
    replacementDraft.sections.find((section) => section.type === "products").props.items[0].assetId = secondPayload.asset.id;
    replacementDraft.sections.find((section) => section.type === "products").props.items[0].altText = "Replacement image alt text";
    const replacementSave = await fetch(`${appUrl}/api/sites/${siteId}/draft`, {
      method: "PUT",
      headers: { cookie, origin: appUrl, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: validSavePayload.revision, document: replacementDraft }),
    });
    assert.equal(replacementSave.status, 200, "Draft should accept a same-site replacement image");
    const replacementResult = await replacementSave.json();
    const persistedReplacement = await verifiedClient.from("sites").select("draft_content")
      .eq("id", siteId).single();
    assert.ifError(persistedReplacement.error);
    assert.equal(persistedReplacement.data.draft_content.sections.find((section) => section.type === "products").props.items[0].assetId,
      secondPayload.asset.id, "Replacement image reference must persist");

    const deleteOld = await fetch(`${appUrl}/api/sites/${siteId}/assets/${firstPayload.asset.id}`, {
      method: "DELETE", headers: { cookie, origin: appUrl },
    });
    assert.equal(deleteOld.status, 200, "Replaced, unused image should be deletable");
    const deletedMetadata = await admin.from("site_assets").select("id").eq("id", firstPayload.asset.id);
    assert.ifError(deletedMetadata.error);
    assert.equal(deletedMetadata.data.length, 0, "Successful deletion must remove asset metadata");
    const deletedObject = await admin.storage.from("site-media").download(firstPayload.asset.objectPath);
    assert.ok(deletedObject.error || !deletedObject.data, "Successful deletion must remove the Storage object");
    const deleteCurrent = await fetch(`${appUrl}/api/sites/${siteId}/assets/${secondPayload.asset.id}`, {
      method: "DELETE", headers: { cookie, origin: appUrl },
    });
    assert.equal(deleteCurrent.status, 409, "An image still referenced by the saved draft must not be deleted");

    // Exercise a real concurrent save/delete race against local Postgres.
    // The site-row lock must serialize the two operations into one of two
    // safe outcomes: save wins and delete conflicts, or delete wins and save
    // rejects the asset because its deletion token is already set.
    const raceUpload = await upload(appUrl, cookie, siteId, "concurrent-save-delete-race");
    assert.equal(raceUpload.status, 201, "Race fixture image should upload");
    const raceAsset = (await raceUpload.json()).asset;
    assert.ok(raceAsset?.id && raceAsset?.objectPath);
    assets.push(raceAsset);
    const raceDraft = structuredClone(replacementDraft);
    raceDraft.sections.find((section) => section.type === "products").props.items[0].assetId = raceAsset.id;
    const [raceSave, raceDelete] = await Promise.all([
      fetch(`${appUrl}/api/sites/${siteId}/draft`, {
        method: "PUT",
        headers: { cookie, origin: appUrl, "content-type": "application/json" },
        body: JSON.stringify({ expectedRevision: replacementResult.revision, document: raceDraft }),
      }),
      fetch(`${appUrl}/api/sites/${siteId}/assets/${raceAsset.id}`, {
        method: "DELETE", headers: { cookie, origin: appUrl },
      }),
    ]);
    if (raceSave.status === 200) {
      assert.equal(raceDelete.status, 409,
        "When save wins the site-row lock, deletion must reject the newly saved reference");
      const savedRaceDraft = await verifiedClient.from("sites").select("draft_content, revision")
        .eq("id", siteId).single();
      assert.ifError(savedRaceDraft.error);
      assert.equal(savedRaceDraft.data.draft_content.sections.find((section) => section.type === "products").props.items[0].assetId,
        raceAsset.id);
      const raceObject = await admin.storage.from("site-media").download(raceAsset.objectPath);
      assert.ifError(raceObject.error);
      assert.ok(raceObject.data, "Save-first ordering must retain the Storage object");
    } else {
      assert.equal(raceSave.status, 422,
        "When deletion wins the site-row lock, draft save must reject the pending-delete asset");
      assert.equal(raceDelete.status, 200,
        "When deletion wins the site-row lock, Storage removal and metadata finalization must succeed");
      const savedRaceDraft = await verifiedClient.from("sites").select("draft_content, revision")
        .eq("id", siteId).single();
      assert.ifError(savedRaceDraft.error);
      assert.equal(Number(savedRaceDraft.data.revision), replacementResult.revision,
        "Delete-first ordering must leave the saved revision unchanged");
      const raceMetadata = await admin.from("site_assets").select("id").eq("id", raceAsset.id);
      assert.ifError(raceMetadata.error);
      assert.equal(raceMetadata.data.length, 0, "Delete-first ordering must finalize metadata");
      const raceObject = await admin.storage.from("site-media").download(raceAsset.objectPath);
      assert.ok(raceObject.error || !raceObject.data, "Delete-first ordering must remove the Storage object");
    }
    console.log("PASS: concurrent save/delete requests serialize into one of the two safe outcomes");

    const beforeFailure = await admin.storage.from("site-media").list(siteId);
    assert.ifError(beforeFailure.error);
    const beforeNames = new Set((beforeFailure.data ?? []).map((item) => item.name));
    const bucketLimit = await admin.storage.updateBucket("site-media", { fileSizeLimit: 1 });
    assert.ifError(bucketLimit.error);
    const failedUpload = await upload(appUrl, cookie, siteId, "forced-local-storage-limit-failure");
    assert.equal(failedUpload.status, 502, "Storage-level upload failure should be surfaced by the media API");
    const failedMetadata = await admin.from("site_assets").select("id")
      .eq("site_id", siteId).eq("alt_text", "forced-local-storage-limit-failure");
    assert.ifError(failedMetadata.error);
    assert.equal(failedMetadata.data.length, 0, "Failed storage upload must clean up its pending metadata");
    const afterFailure = await admin.storage.from("site-media").list(siteId);
    assert.ifError(afterFailure.error);
    assert.deepEqual((afterFailure.data ?? []).map((item) => item.name).sort(), [...beforeNames].sort(),
      "Failed storage upload must not leave an orphaned object");

    const unauthenticated = await fetch(`${appUrl}/api/sites/${siteId}/assets`);
    assert.equal(unauthenticated.status, 401, "Unauthenticated media library access must be rejected");

    console.log("PASS: authenticated private media upload, listing, signed preview and signed URL expiry");
    console.log("PASS: site and storage RLS isolation blocks foreign-owner media access");
    console.log("PASS: draft persistence accepts same-site assets and rejects foreign-site references");
    console.log("PASS: image replacement persists the new reference and protects the active asset from deletion");
    console.log("PASS: local Storage size-limit failure cleans pending metadata and leaves no orphan object");
    console.log("PASS: unauthenticated media listing is rejected");
    return { replacementRevision: replacementResult.revision };
  } finally {
    const cleanupErrors = [];
    async function attemptCleanup(label, operation) {
      try {
        const result = await operation();
        if (result?.error) throw new Error(result.error.message ?? "operation returned an error");
        return true;
      } catch (error) {
        cleanupErrors.push(label + ": " + String(error));
        return false;
      }
    }

    let draftRestoreSucceeded = !draftChanged;
    if (draftChanged && originalDraft) {
      draftRestoreSucceeded = await attemptCleanup("restore synthetic draft", async () => {
        const current = await verifiedClient.from("sites").select("revision").eq("id", siteId).single();
        if (current.error) throw new Error(current.error.message);
        const response = await fetch(appUrl + "/api/sites/" + siteId + "/draft", {
          method: "PUT",
          headers: { cookie, origin: appUrl, "content-type": "application/json" },
          body: JSON.stringify({ expectedRevision: Number(current.data.revision), document: originalDraft }),
        });
        if (!response.ok) throw new Error("draft restore returned HTTP " + response.status);
      });
    }

    if (originalBucketLimit !== undefined) {
      await attemptCleanup("restore site-media bucket limit", () =>
        admin.storage.updateBucket("site-media", { fileSizeLimit: originalBucketLimit }));
    }

    async function removeObjectThenMetadata(objectPath, assetId, label) {
      if (!objectPath || !assetId) return;
      let removal;
      try {
        removal = await admin.storage.from("site-media").remove([objectPath]);
        if (removal.error) throw new Error(removal.error.message);
      } catch (error) {
        cleanupErrors.push(label + " Storage removal failed; metadata was deliberately retained: " + String(error));
        return;
      }
      await attemptCleanup(label + " metadata cleanup", () =>
        admin.from("site_assets").delete().eq("id", assetId));
    }

    if (draftRestoreSucceeded) {
      for (const asset of assets) {
        await removeObjectThenMetadata(asset.objectPath, asset.id, "test asset " + asset.id);
      }
    } else if (assets.length) {
      cleanupErrors.push("Test media was retained because the original draft could not be restored; metadata and objects remain available for recovery.");
    }
    await removeObjectThenMetadata(foreignObjectPath, foreignAssetId, "foreign test asset");

    if (cleanupErrors.length) {
      console.error("LOCAL MEDIA INTEGRATION CLEANUP FAILED:\n" + cleanupErrors.join("\n"));
      process.exitCode = 1;
    }
  }
}
