import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

/**
 * Caller identification for edge functions.
 *
 * The user is always taken from a verified session JWT. A `userId` in the
 * request body is never trusted for a call that comes from the app.
 *
 * Functions that call each other (the podcast pipeline) authenticate with the
 * shared secret PODCAST_SCRIPT_AUTH_KEY in the `X-Custom-Auth` header. Only on
 * those calls is a `userId` from the body accepted. If the secret is not
 * configured, internal calls are rejected.
 */

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

/** True when `provided` matches the secret stored in env var `envName`. Fails closed. */
export function matchesSecret(envName: string, provided: string | null): boolean {
  const expected = Deno.env.get(envName);
  if (!expected || !provided) return false;
  return timingSafeEqual(expected, provided);
}

/** True for a function-to-function call carrying the shared secret. */
export function isInternalCall(req: Request): boolean {
  return matchesSecret('PODCAST_SCRIPT_AUTH_KEY', req.headers.get('X-Custom-Auth'));
}

/** Returns the user id from a verified session JWT, or null. */
export async function getVerifiedUserId(req: Request): Promise<string | null> {
  const header = req.headers.get('Authorization') ?? '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    console.error('[auth] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set');
    return null;
  }

  try {
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user.id;
  } catch (_err) {
    return null;
  }
}

/**
 * Resolves who a request acts for.
 *
 * - Internal call (valid X-Custom-Auth): the `userId` supplied by the calling
 *   function is used.
 * - Anything else: the verified JWT user. `internalUserId` is ignored.
 *
 * Returns null when the caller cannot be identified; respond with 401.
 */
export async function resolveCaller(
  req: Request,
  internalUserId?: unknown,
): Promise<string | null> {
  if (isInternalCall(req)) {
    return typeof internalUserId === 'string' && internalUserId.length > 0
      ? internalUserId
      : null;
  }
  return await getVerifiedUserId(req);
}
