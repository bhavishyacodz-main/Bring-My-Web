/**
 * Identifies the stable stale-revision outcome defined by the database contract.
 * The adapter must preserve the server error code/message rather than retrying.
 */
export function isDraftRevisionConflict(error) {
  return Boolean(error && ((error.code === "40001" && error.message === "site_draft_revision_conflict") || error.status === 409));
}
