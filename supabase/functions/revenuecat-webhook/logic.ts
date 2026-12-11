// Pure decision logic for the RevenueCat webhook. No network, no environment,
// no imports, so it can be unit-tested on its own.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Event types that can start or extend access to the entitlement.
const GRANT_TYPES = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "UNCANCELLATION",
  "NON_RENEWING_PURCHASE",
  "PRODUCT_CHANGE",
  "SUBSCRIPTION_EXTENDED",
  "TEMPORARY_ENTITLEMENT_GRANT",
  "REFUND_REVERSED",
]);

/**
 * Keeps the values that are Supabase user ids. The app logs in to RevenueCat
 * with the Supabase user id, so anonymous RevenueCat ids ("$RCAnonymousID:...")
 * and anything else that is not a UUID is dropped.
 */
export function toUserIds(values) {
  const out = [];
  for (const v of Array.isArray(values) ? values : []) {
    if (typeof v !== "string" || !UUID_RE.test(v)) continue;
    const id = v.toLowerCase();
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Decides what a webhook event means for the users it names.
 *
 * Returns { action, grant, revoke, users }:
 * - action: "grant", "revoke", "transfer" or "ignore"
 * - grant / revoke: user ids to move to the paid / free tier when the event is
 *   applied on its own (no call back to RevenueCat)
 * - users: every user id the event touches, for looking the real state up
 *
 * A cancellation does not revoke: access runs until the EXPIRATION event. The
 * exception is a cancellation whose expiry is already in the past (a refund).
 */
export function planFromEvent(event, entitlementId, nowMs) {
  const none = { action: "ignore", grant: [], revoke: [], users: [] };
  if (!event || typeof event !== "object" || typeof event.type !== "string") return none;

  if (event.type === "TRANSFER") {
    const grant = toUserIds(event.transferred_to);
    const revoke = toUserIds(event.transferred_from).filter((id) => !grant.includes(id));
    if (grant.length === 0 && revoke.length === 0) return none;
    return { action: "transfer", grant, revoke, users: [...grant, ...revoke] };
  }

  const users = toUserIds([
    event.app_user_id,
    event.original_app_user_id,
    ...(Array.isArray(event.aliases) ? event.aliases : []),
  ]);
  if (users.length === 0) return none;

  const hasEntitlement = Array.isArray(event.entitlement_ids)
    ? event.entitlement_ids.includes(entitlementId)
    : event.entitlement_id === entitlementId;
  if (!hasEntitlement) return none;

  const expiresAt = typeof event.expiration_at_ms === "number" ? event.expiration_at_ms : null;
  const stillActive = expiresAt === null || expiresAt > nowMs;

  if (GRANT_TYPES.has(event.type)) {
    // An event that arrives after its own period has ended changes nothing.
    return stillActive ? { action: "grant", grant: users, revoke: [], users } : none;
  }
  if (event.type === "EXPIRATION") {
    return { action: "revoke", grant: [], revoke: users, users };
  }
  if (event.type === "CANCELLATION" && !stillActive) {
    return { action: "revoke", grant: [], revoke: users, users };
  }
  return none;
}

/**
 * Reads a RevenueCat "GET /v1/subscribers/{id}" response and says whether the
 * entitlement is active right now. No expiry date means it never expires.
 */
export function entitlementActive(body, entitlementId, nowMs) {
  const ent = body && body.subscriber && body.subscriber.entitlements
    ? body.subscriber.entitlements[entitlementId]
    : null;
  if (!ent || typeof ent !== "object") return false;
  if (ent.expires_date === null || ent.expires_date === undefined) return true;
  const expires = Date.parse(ent.expires_date);
  if (Number.isFinite(expires) && expires > nowMs) return true;
  const grace = ent.grace_period_expires_date ? Date.parse(ent.grace_period_expires_date) : NaN;
  return Number.isFinite(grace) && grace > nowMs;
}
