import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { matchesSecret } from "../_shared/auth.ts";
import { entitlementActive, planFromEvent } from "./logic.ts";

/**
 * RevenueCat webhook: keeps the user's tier in the database in step with their
 * subscription.
 *
 * Authentication: RevenueCat sends the "Authorization header value" you set in
 * its dashboard with every request. It must equal REVENUECAT_WEBHOOK_SECRET
 * (with or without a leading "Bearer "). If the secret is not set, every
 * request is rejected. Deploy with verify_jwt = false: RevenueCat cannot send
 * a Supabase session token.
 *
 * Two modes:
 * - REVENUECAT_API_KEY set (recommended): the event only says which users
 *   changed. Their real entitlement is then read from RevenueCat's API, so
 *   late, repeated or out-of-order events cannot leave a wrong tier behind.
 * - Not set: the event itself is applied (purchase and renewal grant,
 *   expiration revokes, a transfer moves access to the new user).
 *
 * Responses: 200 for anything handled or deliberately ignored, 401 for a bad
 * secret, 500 when the tier could not be written. RevenueCat retries on
 * anything other than 200, so 500 is only used when a retry can help.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ENTITLEMENT_ID = Deno.env.get("REVENUECAT_ENTITLEMENT_ID") || "Alma-Plus";
const REVENUECAT_API_KEY = Deno.env.get("REVENUECAT_API_KEY") ?? "";
const IGNORE_SANDBOX = (Deno.env.get("REVENUECAT_IGNORE_SANDBOX") ?? "").toLowerCase() === "true";

const respond = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** Asks RevenueCat whether the user holds the entitlement right now. Throws on failure. */
async function isEntitled(userId) {
  const res = await fetch(
    "https://api.revenuecat.com/v1/subscribers/" + encodeURIComponent(userId),
    { headers: { Authorization: "Bearer " + REVENUECAT_API_KEY, Accept: "application/json" } },
  );
  if (!res.ok) throw new Error("RevenueCat API returned " + res.status);
  return entitlementActive(await res.json(), ENTITLEMENT_ID, Date.now());
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  // Fails closed: rejected when the secret is unset or does not match.
  const provided = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!matchesSecret("REVENUECAT_WEBHOOK_SECRET", provided)) {
    return respond({ error: "Unauthorized" }, 401);
  }

  let event;
  try {
    const body = await req.json();
    event = body && typeof body === "object" ? body.event : null;
  } catch (_err) {
    return respond({ error: "Invalid JSON" }, 400);
  }
  if (!event || typeof event !== "object" || typeof event.type !== "string") {
    return respond({ error: "Invalid event" }, 400);
  }

  const label = "[revenuecat-webhook] " + event.type + " " + (event.id ?? "");
  if (event.type === "TEST") {
    console.log(label + " test event received");
    return respond({ ok: true, ignored: "test event" });
  }
  if (IGNORE_SANDBOX && event.environment === "SANDBOX") {
    console.log(label + " sandbox event ignored");
    return respond({ ok: true, ignored: "sandbox event" });
  }

  const plan = planFromEvent(event, ENTITLEMENT_ID, Date.now());
  if (plan.action === "ignore") {
    console.log(label + " nothing to change");
    return respond({ ok: true, ignored: "nothing to change" });
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error(label + " Supabase environment variables are not configured");
    return respond({ error: "Server not configured" }, 500);
  }
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // tiers: user id -> "plus" | "free"
    const tiers = new Map();
    if (REVENUECAT_API_KEY) {
      for (const id of plan.users) tiers.set(id, (await isEntitled(id)) ? "plus" : "free");
    } else {
      for (const id of plan.revoke) tiers.set(id, "free");
      for (const id of plan.grant) tiers.set(id, "plus");
    }

    let updated = 0;
    for (const [id, tier] of tiers) {
      // set_user_tier returns false when no such user exists (deleted account).
      const { data, error } = await supabase.rpc("set_user_tier", { p_user_id: id, p_tier: tier });
      if (error) throw new Error("set_user_tier failed: " + error.message);
      if (data === true) updated++;
    }
    console.log(label + " " + plan.action + ": " + updated + " of " + tiers.size + " user(s) updated");
    return respond({ ok: true, action: plan.action, updated });
  } catch (err) {
    console.error(label + " failed: " + (err instanceof Error ? err.message : String(err)));
    return respond({ error: "Could not apply event" }, 500);
  }
});
