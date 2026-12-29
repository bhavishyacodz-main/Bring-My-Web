import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export type DeletionReauthAttempt = {
  action: "request" | "cancel";
  siteId: string;
  ownerId: string;
  startedAt: number;
  nonce: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_PREFIX = "bmw-site-deletion-reauth-v1:";

function signingSecret() {
  const secret = process.env.SITE_DELETION_REAUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return typeof secret === "string" && secret.length >= 32 ? secret : null;
}

function isAttempt(value: unknown): value is DeletionReauthAttempt {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const attempt = value as Record<string, unknown>;
  const keys = Object.keys(attempt).sort();
  if (keys.join(",") !== "action,nonce,ownerId,siteId,startedAt") return false;
  return (attempt.action === "request" || attempt.action === "cancel") &&
    typeof attempt.siteId === "string" && UUID_PATTERN.test(attempt.siteId) &&
    typeof attempt.ownerId === "string" && UUID_PATTERN.test(attempt.ownerId) &&
    typeof attempt.startedAt === "number" && Number.isSafeInteger(attempt.startedAt) &&
    typeof attempt.nonce === "string" && UUID_PATTERN.test(attempt.nonce);
}

export function createDeletionReauthToken(attempt: DeletionReauthAttempt): string | null {
  const secret = signingSecret();
  if (!secret || !isAttempt(attempt)) return null;
  const payload = Buffer.from(JSON.stringify({
    action: attempt.action,
    siteId: attempt.siteId,
    ownerId: attempt.ownerId,
    startedAt: attempt.startedAt,
    nonce: attempt.nonce,
  }), "utf8").toString("base64url");
  const signature = createHmac("sha256", secret).update(TOKEN_PREFIX + payload, "utf8").digest("base64url");
  return payload + "." + signature;
}

export function readDeletionReauthToken(value: string | undefined): DeletionReauthAttempt | null {
  const secret = signingSecret();
  if (!secret || !value || value.length > 1024) return null;
  const parts = value.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return null;
  // Require exactly the canonical text issued by createDeletionReauthToken.
  const expected = Buffer.from(createHmac("sha256", secret).update(TOKEN_PREFIX + parts[0], "utf8").digest("base64url"), "ascii");
  const supplied = Buffer.from(parts[1], "ascii");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    return isAttempt(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
