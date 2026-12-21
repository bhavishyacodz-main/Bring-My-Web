/**
 * Supabase transport adapter for the isolated Site Studio draft service.
 *
 * Uses the authenticated public.load_site_draft and public.save_site_draft RPCs.
 * The RPCs enforce owner checks and optimistic revision updates server-side.
 * No direct table writes are performed.
 */
function protocolError(message) {
  const error = new Error(message);
  error.code = "SITE_DRAFT_ADAPTER_PROTOCOL_ERROR";
  return error;
}

function toSafeRevision(value, label) {
  const revision = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw protocolError("Draft adapter received an invalid " + label + ".");
  }
  return revision;
}

function mapDraftRow(row, requestedDraftId) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw protocolError("Draft load RPC returned a malformed row.");
  }
  if (row.site_draft_id !== requestedDraftId) {
    throw protocolError("Draft load RPC returned a different site draft.");
  }
  return {
    draftId: row.site_draft_id,
    revision: toSafeRevision(row.revision, "revision"),
    packageId: row.package_id,
    packageVersion: row.package_version,
    schemaVersion: row.schema_version,
    document: row.document
  };
}

/**
 * Creates a narrow adapter around an authenticated Supabase client.
 * The client must be the normal session-bound browser client, never service role.
 */
export function createSupabaseDraftAdapter(supabase) {
  if (!supabase || typeof supabase.rpc !== "function") {
    throw new TypeError("An authenticated Supabase client with rpc() is required.");
  }

  return Object.freeze({
    async loadDraft(draftId) {
      const { data, error } = await supabase.rpc("load_site_draft", {
        p_site_draft_id: draftId
      });
      if (error) throw error;
      if (!Array.isArray(data)) {
        throw protocolError("Draft load RPC must return an array of zero or one rows.");
      }
      if (data.length === 0) return null;
      if (data.length !== 1) {
        throw protocolError("Draft load RPC returned more than one row.");
      }
      return mapDraftRow(data[0], draftId);
    },

    async saveDraft(input) {
      const { data, error } = await supabase.rpc("save_site_draft", {
        p_site_draft_id: input.draftId,
        p_expected_revision: input.revision,
        p_package_id: input.packageId,
        p_package_version: input.packageVersion,
        p_schema_version: input.schemaVersion,
        p_document: input.document
      });
      if (error) throw error;
      const revision = toSafeRevision(data, "committed revision");
      if (revision !== input.revision + 1) {
        throw protocolError("Draft save RPC returned a non-consecutive revision.");
      }
      return {
        draftId: input.draftId,
        revision,
        packageId: input.packageId,
        packageVersion: input.packageVersion,
        schemaVersion: input.schemaVersion,
        document: input.document
      };
    }
  });
}
