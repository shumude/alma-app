-- =============================================================================
-- Alma: from-scratch baseline schema for Supabase (PostgreSQL)
-- =============================================================================
--
-- WHAT THIS IS
--   A single, clean migration that recreates the Alma backend (tables, enums,
--   row level security, credit/usage functions, storage bucket and policies).
--
--   It is a RECONSTRUCTION. It was written from the app code (alma-expo/src,
--   supabase/functions) and the original project's schema listing and
--   migration history (not included in this repository; the file names cited
--   below refer to that history). It is NOT a dump of a live
--   database and was not executed against Postgres while it was written. Read
--   the "RECONSTRUCTION NOTES" below and verify against your own project.
--
-- HOW TO APPLY (new, empty Supabase project only)
--   Option A, CLI: `supabase link --project-ref <PROJECT_REF>` and then
--   `supabase db push`. This file is the only migration.
--   Option B, SQL editor: paste this whole file into the Supabase SQL editor
--   and run it once.
--   Do NOT apply it to a database that already has an older Alma schema.
--
--   The script is written to be re-runnable (IF NOT EXISTS, CREATE OR REPLACE,
--   DROP POLICY IF EXISTS before CREATE POLICY), but it is meant for a fresh
--   project.
--
-- SECURITY MODEL IN ONE PARAGRAPH
--   Every table has RLS enabled. The client (anon key + user JWT) only gets the
--   table privileges it needs. usage_events and user_usage_tracking hold cost,
--   revenue and credit data: they have no policies and no grants for anon or
--   authenticated; only the service role (edge functions) touches them. The
--   client reads its own credit state through the user_usage_public view and
--   mutates it only through SECURITY DEFINER functions that check the caller.
--   Functions that only edge functions need are granted to service_role only.
--
-- RECONSTRUCTION NOTES (verify against the live database)
--   1. source_type enum values come from the TypeScript union in
--      alma-expo/src/types/index.ts:36 plus 'local_podcast_placeholder' written
--      by alma-expo/src/services/api.ts:423. The live enum may contain more.
--   2. qa_scope values come from alma-expo/src/types/index.ts:104 and
--      components/AskView.tsx:50 ('section' | 'doc'). Nothing writes qa today.
--   3. user_usage_tracking keeps total_cost_cents, cost_by_feature,
--      estimated_revenue_cents and ad_impressions because
--      the original schema listing has them, even though migration
--      20251115000000 drops them. usage_events has no revenue_cents column for
--      the same reason.
--   4. Free-tier defaults for newly created monthly rows (5 photo sources, 8
--      podcasts, 700 credits, ask limits 999999) follow
--      20251113000005_secure_credit_system.sql and
--      20251114000000_fix_ad_reward_monthly_limit.sql, not the older 10/4/100/20
--      set in 20251117000001_rename_pro_to_plus.sql. Table column defaults stay
--      exactly as in the original schema listing.
--   5. The 'plus' tier is set by the revenuecat-webhook edge function through
--      set_user_tier(), with the service role (the app only detects the
--      entitlement, see alma-expo/src/contexts/RevenueCatContext.tsx:111).
--   6. The original project has no profiles table. The app reads
--      profiles.is_premium (alma-expo/src/components/AskView.tsx:158) and
--      treats a failed read as "not premium"; a minimal table is created here
--      so that read works.
--   7. Tables, enums, constraints, triggers and scheduled jobs were checked
--      against the original project's live schema. The credit functions here
--      are stricter than the originals (caller checks, amount limits).
-- =============================================================================


-- =============================================================================
-- 1. EXTENSIONS
-- =============================================================================
-- None required. gen_random_uuid() is built into PostgreSQL 13+.
-- pg_cron and pg_net are only needed for the optional schedules at the end of
-- this file (enable them in Dashboard > Database > Extensions if you use them).


-- =============================================================================
-- 2. ENUM TYPES
-- =============================================================================
-- CREATE TYPE has no IF NOT EXISTS, so each type is guarded by a DO block.
--
-- source_type: where each value comes from
--   text, url, audio, pdf, video, youtube, photo
--       alma-expo/src/types/index.ts:36 (Source.type)
--   text, url, audio, photo
--       actually written by AddContentScreen.tsx (lines 876, 919, 1013, 1079,
--       1144, 1304, 1322), syncQueue.ts (499, 605), demoSourceService.ts:94
--   local_podcast_placeholder
--       alma-expo/src/services/api.ts:423 (placeholder source for podcasts made
--       from local-only content)
--   If the live database has more values, add them with
--   ALTER TYPE public.source_type ADD VALUE '<value>';
--
-- qa_scope: 'doc' (default) and 'section'
--   alma-expo/src/types/index.ts:104, components/AskView.tsx:50 and :108.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'source_type'
  ) THEN
    CREATE TYPE public.source_type AS ENUM (
      'text',
      'url',
      'audio',
      'pdf',
      'video',
      'youtube',
      'photo',
      'local_podcast_placeholder'
    );
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'qa_scope'
  ) THEN
    CREATE TYPE public.qa_scope AS ENUM ('doc', 'section');
  END IF;
END
$$;


-- =============================================================================
-- 3. TABLES
-- =============================================================================
-- Delete behaviour:
--   * every user_id references auth.users ON DELETE CASCADE, so deleting an
--     auth user removes all of that user's rows (the delete-account function
--     also deletes rows explicitly before deleting the auth user);
--   * podcasts / qa / user_progress -> sources: ON DELETE CASCADE
--     (migration 20241126000000);
--   * sources -> groups: ON DELETE SET NULL, so deleting a group keeps its
--     sources (migration 20241126000000; LibraryScreen.tsx:642-651).

-- ---- events ----------------------------------------------------------------
-- Generic client analytics events. No code writes to this table at the moment.
CREATE TABLE IF NOT EXISTS public.events (
  id         bigint GENERATED ALWAYS AS IDENTITY,
  user_id    uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  name       text NOT NULL,
  props_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_pkey PRIMARY KEY (id)
);

-- ---- groups ----------------------------------------------------------------
-- sync_status / retry_count / last_sync_attempt / sync_error mirror the app's
-- offline sync queue ('synced' | 'pending' | 'failed' in the client).
CREATE TABLE IF NOT EXISTS public.groups (
  id                uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name              text NOT NULL,
  color             text,
  order_index       integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  emoji             text,
  sync_status       text DEFAULT 'synced',
  retry_count       integer DEFAULT 0,
  last_sync_attempt timestamptz,
  sync_error        text,
  is_pinned         boolean DEFAULT false,
  priority          integer,
  CONSTRAINT groups_pkey PRIMARY KEY (id)
);

-- ---- sources ---------------------------------------------------------------
-- A source is a piece of study material. Its text/audio/photos live in the
-- private storage bucket (see section 8); this row holds the metadata and the
-- content ids / paths.
CREATE TABLE IF NOT EXISTS public.sources (
  id                        uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id                   uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title                     text NOT NULL,
  type                      public.source_type NOT NULL DEFAULT 'text',
  is_ephemeral              boolean NOT NULL DEFAULT false,
  created_at                timestamptz NOT NULL DEFAULT now(),
  last_opened_at            timestamptz,
  content_id                text,
  audio_content_id          text,
  notes_content_id          text,
  tts_audio                 text,
  compressed_content_id     text,
  flashcards_file           text,
  quiz_file                 text,
  video_identifier          text,
  group_id                  uuid,
  original_document_filename text,
  original_url              text,
  photo_content_ids         jsonb DEFAULT '[]'::jsonb,
  CONSTRAINT sources_pkey PRIMARY KEY (id),
  CONSTRAINT sources_group_id_fkey FOREIGN KEY (group_id)
    REFERENCES public.groups (id) ON DELETE SET NULL
);

-- ---- podcasts --------------------------------------------------------------
-- One podcast per source (source_id is UNIQUE, as in the live schema).
-- status values written by the edge functions (process-podcast-jobs,
-- podcast-script, podcast-audio) and read by the client (api.ts:566):
--   pending -> script_generating -> script_complete -> audio_generating
--   -> complete        (failure states: failed_script, failed_audio, failed_timeout;
--                       failed_timeout is set by the optional watchdog in section 10)
-- audio_url holds the storage path (not a URL) of the mp3 in alma-uploads.
-- error_internal is for operators; it is readable by the owner through RLS.
CREATE TABLE IF NOT EXISTS public.podcasts (
  id               uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  source_id        uuid NOT NULL,
  title            text NOT NULL,
  created_at       timestamptz DEFAULT now(),
  status           text NOT NULL DEFAULT 'pending',
  outline_data     jsonb,
  script_data      jsonb,
  audio_url        text,
  duration_seconds integer,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  started_at       timestamptz,
  error_internal   text,
  CONSTRAINT podcasts_pkey PRIMARY KEY (id),
  CONSTRAINT podcasts_source_id_key UNIQUE (source_id),
  CONSTRAINT podcasts_source_id_fkey FOREIGN KEY (source_id)
    REFERENCES public.sources (id) ON DELETE CASCADE
);

-- ---- qa --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qa (
  id             uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  source_id      uuid NOT NULL,
  scope          public.qa_scope NOT NULL DEFAULT 'doc',
  question       text NOT NULL,
  answer         text,
  citations_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT qa_pkey PRIMARY KEY (id),
  CONSTRAINT qa_source_id_fkey FOREIGN KEY (source_id)
    REFERENCES public.sources (id) ON DELETE CASCADE
);

-- ---- user_progress ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_progress (
  id          uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  source_id   uuid NOT NULL,
  last_pos    integer NOT NULL DEFAULT 0,
  streak_days integer NOT NULL DEFAULT 0,
  xp          integer NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_progress_pkey PRIMARY KEY (id),
  CONSTRAINT user_progress_user_id_source_id_key UNIQUE (user_id, source_id),
  CONSTRAINT user_progress_source_id_fkey FOREIGN KEY (source_id)
    REFERENCES public.sources (id) ON DELETE CASCADE
);

-- ---- usage_events (internal: cost audit log, service role only) ------------
-- One row per paid API call (supabase/functions/_shared/cost-tracker.ts).
-- Contains real provider costs, so clients must never read it.
CREATE TABLE IF NOT EXISTS public.usage_events (
  id          uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  event_type  text NOT NULL,
  source_type text,
  provider    text NOT NULL,
  model       text,
  cost_dollars numeric(10, 6) NOT NULL DEFAULT 0,
  token_usage jsonb,
  metadata    jsonb,
  revenue_cents integer DEFAULT 0,
  CONSTRAINT usage_events_pkey PRIMARY KEY (id)
);

-- ---- user_usage_tracking (internal: credits and limits per month) ----------
-- One row per user per calendar month, created lazily by
-- ensure_usage_tracking_row(). A new month therefore starts with a fresh credit
-- allowance without any cron job.
-- Clients never touch this table; they read the user_usage_public view.
-- total_cost_cents / cost_by_feature / estimated_revenue_cents / ad_impressions
-- are internal analytics and must never be exposed to clients.
CREATE TABLE IF NOT EXISTS public.user_usage_tracking (
  id                      uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id                 uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  period_start            date NOT NULL,
  period_end              date NOT NULL,
  tier                    text NOT NULL DEFAULT 'free',
  photo_sources_used      integer NOT NULL DEFAULT 0,
  podcasts_generated      integer NOT NULL DEFAULT 0,
  text_asks_used          integer NOT NULL DEFAULT 0,
  photo_asks_used         integer NOT NULL DEFAULT 0,
  youtube_requests        integer NOT NULL DEFAULT 0,
  total_cost_cents        integer NOT NULL DEFAULT 0,
  cost_by_feature         jsonb DEFAULT '{}'::jsonb,
  photo_sources_limit     integer NOT NULL DEFAULT 10,
  podcasts_limit          integer NOT NULL DEFAULT 4,
  text_asks_limit         integer NOT NULL DEFAULT 100,
  photo_asks_limit        integer NOT NULL DEFAULT 0,
  ad_impressions          integer NOT NULL DEFAULT 0,
  estimated_revenue_cents integer NOT NULL DEFAULT 0,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  credits_balance         integer NOT NULL DEFAULT 700,
  credits_limit           integer NOT NULL DEFAULT 700,
  credits_earned_from_ads integer NOT NULL DEFAULT 0,
  CONSTRAINT user_usage_tracking_pkey PRIMARY KEY (id),
  -- one tracking row per user per month (required by ON CONFLICT below)
  CONSTRAINT user_usage_tracking_user_period_key UNIQUE (user_id, period_start),
  -- last line of defence: a balance can never go negative
  CONSTRAINT user_usage_tracking_credits_balance_nonneg CHECK (credits_balance >= 0)
);

-- ---- profiles --------------------------------------------------------------
-- Minimal profile row per user. The app reads is_premium by id = auth.uid()
-- (AskView.tsx:158). is_premium is NOT client-writable; only the service role
-- (or you, in the dashboard) can change it.
CREATE TABLE IF NOT EXISTS public.profiles (
  id         uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  is_premium boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);


-- ---- updated_at triggers ------------------------------------------------------
-- groups, podcasts and user_progress keep updated_at current on every UPDATE.
-- The podcast watchdog (section 10) relies on podcasts.updated_at.
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_groups_touch ON public.groups;
CREATE TRIGGER trg_groups_touch
  BEFORE UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_podcasts_touch ON public.podcasts;
CREATE TRIGGER trg_podcasts_touch
  BEFORE UPDATE ON public.podcasts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_progress_touch ON public.user_progress;
CREATE TRIGGER trg_progress_touch
  BEFORE UPDATE ON public.user_progress
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


-- =============================================================================
-- 4. INDEXES
-- =============================================================================
-- user_usage_tracking(user_id) is covered by the (user_id, period_start) unique
-- constraint, podcasts(source_id) by its unique constraint.

CREATE INDEX IF NOT EXISTS idx_events_user_id            ON public.events (user_id);
CREATE INDEX IF NOT EXISTS idx_groups_user_id            ON public.groups (user_id);
CREATE INDEX IF NOT EXISTS idx_sources_user_id           ON public.sources (user_id);
CREATE INDEX IF NOT EXISTS idx_sources_group_id          ON public.sources (group_id);
CREATE INDEX IF NOT EXISTS idx_podcasts_user_id          ON public.podcasts (user_id);
CREATE INDEX IF NOT EXISTS idx_qa_user_id                ON public.qa (user_id);
CREATE INDEX IF NOT EXISTS idx_qa_source_id              ON public.qa (source_id);
CREATE INDEX IF NOT EXISTS idx_user_progress_user_id     ON public.user_progress (user_id);
CREATE INDEX IF NOT EXISTS idx_user_progress_source_id   ON public.user_progress (source_id);
CREATE INDEX IF NOT EXISTS idx_usage_events_user_created ON public.usage_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_events_event_type   ON public.usage_events (event_type);

-- Used by the cleanup-tts function (sources with a cached TTS file, oldest first).
CREATE INDEX IF NOT EXISTS idx_sources_tts_cleanup
  ON public.sources (last_opened_at NULLS FIRST)
  WHERE tts_audio IS NOT NULL;


-- =============================================================================
-- 5. ROW LEVEL SECURITY, PRIVILEGES AND POLICIES (tables)
-- =============================================================================
-- Supabase grants broad default privileges on new tables to anon and
-- authenticated. They are revoked here and re-granted per operation, so the
-- grants and the policies say the same thing. service_role bypasses RLS.

ALTER TABLE public.events             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sources            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.podcasts           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qa                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_progress      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_events       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_usage_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles           ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.events, public.groups, public.sources, public.podcasts, public.qa,
  public.user_progress, public.usage_events, public.user_usage_tracking,
  public.profiles
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
  public.events, public.groups, public.sources, public.podcasts, public.qa,
  public.user_progress, public.usage_events, public.user_usage_tracking,
  public.profiles
TO service_role;

-- ---- groups: full owner CRUD (LibraryScreen, syncQueue upsert/delete) -------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.groups TO authenticated;

DROP POLICY IF EXISTS groups_select_own ON public.groups;
CREATE POLICY groups_select_own ON public.groups
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS groups_insert_own ON public.groups;
CREATE POLICY groups_insert_own ON public.groups
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS groups_update_own ON public.groups;
CREATE POLICY groups_update_own ON public.groups
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS groups_delete_own ON public.groups;
CREATE POLICY groups_delete_own ON public.groups
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---- sources: full owner CRUD (select/insert/upsert/update/delete in app) ---
-- A source may only point at a group that the same user owns.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sources TO authenticated;

DROP POLICY IF EXISTS sources_select_own ON public.sources;
CREATE POLICY sources_select_own ON public.sources
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS sources_insert_own ON public.sources;
CREATE POLICY sources_insert_own ON public.sources
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (
      sources.group_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.groups g
        WHERE g.id = sources.group_id
          AND g.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS sources_update_own ON public.sources;
CREATE POLICY sources_update_own ON public.sources
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (
      sources.group_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.groups g
        WHERE g.id = sources.group_id
          AND g.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS sources_delete_own ON public.sources;
CREATE POLICY sources_delete_own ON public.sources
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---- podcasts: the client only reads and creates -----------------------------
-- Client code: api.ts:441 inserts a row with status 'pending'; api.ts:510/563
-- and RichDocumentEditor.tsx:389/437/501 only select. Every later change
-- (status, script_data, audio_url, ...) is made by edge functions with the
-- service role, so authenticated gets neither UPDATE nor DELETE (rows still
-- disappear through the ON DELETE CASCADE when their source is deleted).
-- A new row must be 'pending', have no audio yet, and belong to the caller's
-- own source.
GRANT SELECT, INSERT ON public.podcasts TO authenticated;

DROP POLICY IF EXISTS podcasts_select_own ON public.podcasts;
CREATE POLICY podcasts_select_own ON public.podcasts
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS podcasts_insert_own ON public.podcasts;
CREATE POLICY podcasts_insert_own ON public.podcasts
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND podcasts.status = 'pending'
    AND podcasts.audio_url IS NULL
    AND EXISTS (
      SELECT 1 FROM public.sources s
      WHERE s.id = podcasts.source_id
        AND s.user_id = (SELECT auth.uid())
    )
  );

-- ---- qa: owner CRUD (no client or edge function writes to it today) ----------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.qa TO authenticated;

DROP POLICY IF EXISTS qa_select_own ON public.qa;
CREATE POLICY qa_select_own ON public.qa
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS qa_insert_own ON public.qa;
CREATE POLICY qa_insert_own ON public.qa
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.sources s
      WHERE s.id = qa.source_id
        AND s.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS qa_update_own ON public.qa;
CREATE POLICY qa_update_own ON public.qa
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.sources s
      WHERE s.id = qa.source_id
        AND s.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS qa_delete_own ON public.qa;
CREATE POLICY qa_delete_own ON public.qa
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---- user_progress: owner CRUD (no client or edge function writes it today) --
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_progress TO authenticated;

DROP POLICY IF EXISTS user_progress_select_own ON public.user_progress;
CREATE POLICY user_progress_select_own ON public.user_progress
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS user_progress_insert_own ON public.user_progress;
CREATE POLICY user_progress_insert_own ON public.user_progress
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.sources s
      WHERE s.id = user_progress.source_id
        AND s.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS user_progress_update_own ON public.user_progress;
CREATE POLICY user_progress_update_own ON public.user_progress
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.sources s
      WHERE s.id = user_progress.source_id
        AND s.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS user_progress_delete_own ON public.user_progress;
CREATE POLICY user_progress_delete_own ON public.user_progress
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ---- events: insert own rows only --------------------------------------------
GRANT INSERT ON public.events TO authenticated;

DROP POLICY IF EXISTS events_insert_own ON public.events;
CREATE POLICY events_insert_own ON public.events
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- ---- profiles: select own row only (is_premium is not client-writable) -------
GRANT SELECT ON public.profiles TO authenticated;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = id);

-- ---- usage_events and user_usage_tracking: NO policies, NO client grants ----
-- RLS is enabled above and nothing is granted to anon/authenticated, so only
-- the service role (which bypasses RLS) can read or write them.
COMMENT ON TABLE public.usage_events IS
  'INTERNAL. Cost audit log (real provider costs). No policies, no grants for anon/authenticated. Service role only.';
COMMENT ON TABLE public.user_usage_tracking IS
  'INTERNAL. Monthly credits, limits and cost/revenue analytics. No policies, no grants for anon/authenticated. Clients read the user_usage_public view and call the SECURITY DEFINER functions instead.';


-- =============================================================================
-- 6. profiles: row per new user
-- =============================================================================
-- Trigger functions are not checked for EXECUTE at fire time, so this function
-- can stay revoked from every client role.
-- If `supabase db push` reports "must be owner of relation users" for the
-- trigger below, run just that statement from the SQL editor.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id)
  VALUES (NEW.id)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Users that already exist (matters only if you re-run this file).
INSERT INTO public.profiles (id)
SELECT u.id FROM auth.users u
WHERE true
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- 7. USAGE / CREDITS: view and functions
-- =============================================================================

-- ---- user_usage_public view --------------------------------------------------
-- The app reads this view with the user's JWT (CreditContext.tsx:55,
-- UsageTrackingContext.tsx:70/126, HybridUsageContext.tsx:59,
-- DynamicCreditContext.tsx:55, all with select('*')). Columns exposed are the
-- 14 listed in alma-expo/src/types/usage.ts: credits, limits, counters, tier,
-- period. total_cost_cents, cost_by_feature, estimated_revenue_cents,
-- ad_impressions and the *_asks_used / youtube_requests counters stay hidden.
--
-- Design choice: security_invoker = on would NOT work here. With
-- security_invoker the view runs with the caller's privileges, and the caller
-- has no privilege on user_usage_tracking (it holds cost data). So the view is
-- a normal (owner-privileges) view owned by postgres. Table owners are not
-- subject to RLS, so the safety comes from the view itself:
--   * WHERE user_id = (select auth.uid()) returns only the caller's own rows
--     (auth.uid() still reads the caller's JWT claims);
--   * security_barrier = true stops a caller's functions or operators from
--     being pushed below that filter and leaking other users' rows;
--   * only the safe columns are selected;
--   * SELECT is granted to authenticated only. All other privileges are
--     revoked, which also keeps the (auto-updatable) view read-only.
-- Supabase's linter may flag this as a "security definer view". That is
-- intentional; the filter above is what protects the data.
CREATE OR REPLACE VIEW public.user_usage_public
WITH (security_barrier = true)
AS
SELECT
  t.id,
  t.user_id,
  t.period_start,
  t.period_end,
  t.tier,
  t.credits_balance,
  t.credits_limit,
  t.credits_earned_from_ads,
  t.photo_sources_used,
  t.photo_sources_limit,
  t.podcasts_generated,
  t.podcasts_limit,
  t.created_at,
  t.updated_at
FROM public.user_usage_tracking t
WHERE t.user_id = (SELECT auth.uid());

REVOKE ALL ON public.user_usage_public FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_usage_public TO authenticated;
GRANT ALL ON public.user_usage_public TO service_role;

COMMENT ON VIEW public.user_usage_public IS
  'Caller-only, cost-free view of user_usage_tracking (credits, limits, counters, tier, period). Owner-privileges view with security_barrier; filtered by auth.uid().';

-- ---- assert_self_or_service --------------------------------------------------
-- Used at the top of every function that a client may call with its own JWT.
-- p_user_id stays an argument for compatibility with the shipped app, but it
-- must equal the caller. The service role (edge functions) may act for anyone.
-- Internal helper: it is only called from the functions below, so no role needs
-- EXECUTE on it.
CREATE OR REPLACE FUNCTION public.assert_self_or_service(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role'
     AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- ---- cost_to_credits_internal ------------------------------------------------
-- Server-side only. 7000 credits = $1 of provider cost, minimum 1 credit for
-- any positive cost, rounded up. Mirrors costToCredits() in
-- supabase/functions/_shared/cost-tracker.ts. Clients must not learn the rate.
CREATE OR REPLACE FUNCTION public.cost_to_credits_internal(p_cost_dollars numeric)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_cost_dollars IS NULL OR p_cost_dollars <= 0 THEN
    RETURN 0;
  END IF;
  RETURN GREATEST(1, CEIL(p_cost_dollars * 7000)::integer);
END;
$$;

-- ---- ensure_usage_tracking_row (internal helper) -----------------------------
-- Returns the id of the user's row for the current calendar month, creating it
-- if needed. Race-safe through ON CONFLICT on (user_id, period_start).
-- Free tier: 5 photo sources, 8 podcasts, 700 credits; ask limits are not
-- enforced through the table (999999). 'plus': photo sources and podcasts are
-- effectively unlimited. If p_tier is NULL the tier is inherited from the
-- user's most recent row (so a Plus user stays Plus when a new month starts),
-- otherwise 'free'. 'pro' is accepted as an alias for 'plus' (legacy name).
-- Not granted to any role: only called from the SECURITY DEFINER functions.
CREATE OR REPLACE FUNCTION public.ensure_usage_tracking_row(
  p_user_id uuid,
  p_tier text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start     date := date_trunc('month', current_date)::date;
  v_end       date := (date_trunc('month', current_date) + interval '1 month' - interval '1 day')::date;
  v_id        uuid;
  v_tier      text := p_tier;
  v_unlimited boolean;
BEGIN
  SELECT t.id INTO v_id
  FROM public.user_usage_tracking t
  WHERE t.user_id = p_user_id AND t.period_start = v_start;

  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  IF v_tier IS NULL THEN
    SELECT t.tier INTO v_tier
    FROM public.user_usage_tracking t
    WHERE t.user_id = p_user_id
    ORDER BY t.period_start DESC
    LIMIT 1;
  END IF;

  v_tier := coalesce(v_tier, 'free');
  IF v_tier = 'pro' THEN
    v_tier := 'plus';
  END IF;
  v_unlimited := (v_tier = 'plus');

  INSERT INTO public.user_usage_tracking (
    user_id, period_start, period_end, tier,
    photo_sources_limit, podcasts_limit, text_asks_limit, photo_asks_limit,
    credits_balance, credits_limit
  )
  VALUES (
    p_user_id, v_start, v_end, v_tier,
    CASE WHEN v_unlimited THEN 999999 ELSE 5 END,
    CASE WHEN v_unlimited THEN 999999 ELSE 8 END,
    999999,
    999999,
    700,
    700
  )
  ON CONFLICT (user_id, period_start) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT t.id INTO v_id
    FROM public.user_usage_tracking t
    WHERE t.user_id = p_user_id AND t.period_start = v_start;
  END IF;

  RETURN v_id;
END;
$$;

-- ---- get_or_create_usage_tracking --------------------------------------------
-- Client call: rpc('get_or_create_usage_tracking', { p_user_id }) in
-- CreditContext, DynamicCreditContext, HybridUsageContext and
-- UsageTrackingContext (they cast the result to a usage row). Returns the
-- cost-free user_usage_public row shape, never the raw table row.
-- p_tier is only honoured for the service role; for a normal user it is
-- ignored, so a client cannot grant itself the 'plus' limits.
-- (The legacy two-argument call in cost-tracker.ts incrementUsage() is dead
-- code and is still accepted.)
CREATE OR REPLACE FUNCTION public.get_or_create_usage_tracking(
  p_user_id uuid,
  p_tier text DEFAULT NULL
)
RETURNS public.user_usage_public
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id  uuid;
  v_row public.user_usage_public;
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);

  IF coalesce(auth.role(), '') = 'service_role' THEN
    v_id := public.ensure_usage_tracking_row(p_user_id, p_tier);
  ELSE
    v_id := public.ensure_usage_tracking_row(p_user_id, NULL);
  END IF;

  SELECT
    t.id, t.user_id, t.period_start, t.period_end, t.tier,
    t.credits_balance, t.credits_limit, t.credits_earned_from_ads,
    t.photo_sources_used, t.photo_sources_limit,
    t.podcasts_generated, t.podcasts_limit,
    t.created_at, t.updated_at
  INTO v_row
  FROM public.user_usage_tracking t
  WHERE t.id = v_id;

  RETURN v_row;
END;
$$;

-- ---- set_user_tier (payment webhook only) -------------------------------------
-- Called by the revenuecat-webhook edge function with the service role:
-- rpc('set_user_tier', { p_user_id, p_tier }) with p_tier 'plus' or 'free'.
-- Sets the tier and its limits on the user's row for the current month and
-- keeps profiles.is_premium in step. Later months inherit the tier through
-- ensure_usage_tracking_row(), so a subscriber stays on 'plus' until the
-- webhook sets 'free'. Returns false when the user does not exist (for example
-- an event for a deleted account), so the webhook can answer 200 instead of
-- being retried.
CREATE OR REPLACE FUNCTION public.set_user_tier(
  p_user_id uuid,
  p_tier text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tier text := CASE WHEN p_tier = 'pro' THEN 'plus' ELSE p_tier END;
  v_plus boolean;
  v_id   uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF v_tier IS NULL OR v_tier NOT IN ('free', 'plus') THEN
    RAISE EXCEPTION 'invalid tier' USING ERRCODE = '22023';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RETURN false;
  END IF;

  v_plus := (v_tier = 'plus');
  v_id := public.ensure_usage_tracking_row(p_user_id, v_tier);

  UPDATE public.user_usage_tracking t
  SET tier                = v_tier,
      photo_sources_limit = CASE WHEN v_plus THEN 999999 ELSE 5 END,
      podcasts_limit      = CASE WHEN v_plus THEN 999999 ELSE 8 END,
      updated_at          = now()
  WHERE t.id = v_id;

  INSERT INTO public.profiles (id, is_premium)
  VALUES (p_user_id, v_plus)
  ON CONFLICT (id) DO UPDATE SET is_premium = EXCLUDED.is_premium;

  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.set_user_tier(uuid, text) IS
  'Moves a user to the plus or free tier. Service role only; called by the revenuecat-webhook edge function.';

-- ---- check_min_credits (edge functions only) ---------------------------------
-- Called before paid work: rpc('check_min_credits', { p_user_id, p_minimum }).
-- Callers read .has_credits and .balance.
CREATE OR REPLACE FUNCTION public.check_min_credits(
  p_user_id uuid,
  p_minimum integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_balance integer;
BEGIN
  PERFORM public.ensure_usage_tracking_row(p_user_id, NULL);

  SELECT t.credits_balance INTO v_balance
  FROM public.user_usage_tracking t
  WHERE t.user_id = p_user_id
    AND t.period_start = date_trunc('month', current_date)::date;

  RETURN jsonb_build_object(
    'has_credits', coalesce(v_balance, 0) >= p_minimum,
    'balance', coalesce(v_balance, 0)
  );
END;
$$;

-- ---- deduct_credits_internal (edge functions only) ---------------------------
-- Called AFTER the paid work: rpc('deduct_credits_internal', { p_user_id,
-- p_cost_dollars, p_action_type }). Callers treat success=false as an error, so
-- this never fails for "not enough credits": the balance is clamped at 0
-- instead (the provider has already been paid). Nothing about the dollar cost
-- or the credit rate is returned.
-- p_action_type 'qa' / 'photo' / 'youtube' also bump internal analytics
-- counters; other values ('notes', 'practice', 'outline', ...) only deduct.
CREATE OR REPLACE FUNCTION public.deduct_credits_internal(
  p_user_id uuid,
  p_cost_dollars numeric,
  p_action_type text DEFAULT 'generic'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_credits     integer := public.cost_to_credits_internal(p_cost_dollars);
  v_new_balance integer;
BEGIN
  PERFORM public.ensure_usage_tracking_row(p_user_id, NULL);

  UPDATE public.user_usage_tracking t
  SET
    credits_balance  = GREATEST(t.credits_balance - v_credits, 0),
    total_cost_cents = t.total_cost_cents
                       + ROUND(GREATEST(coalesce(p_cost_dollars, 0), 0) * 100)::integer,
    text_asks_used   = t.text_asks_used   + CASE WHEN p_action_type = 'qa'      THEN 1 ELSE 0 END,
    photo_asks_used  = t.photo_asks_used  + CASE WHEN p_action_type = 'photo'   THEN 1 ELSE 0 END,
    youtube_requests = t.youtube_requests + CASE WHEN p_action_type = 'youtube' THEN 1 ELSE 0 END,
    updated_at       = now()
  WHERE t.user_id = p_user_id
    AND t.period_start = date_trunc('month', current_date)::date
  RETURNING t.credits_balance INTO v_new_balance;

  RETURN jsonb_build_object('success', true, 'new_balance', v_new_balance);
END;
$$;

-- ---- apply_ad_reward (internal helper) ---------------------------------------
-- Shared by add_credits and add_credits_from_ad.
--   * p_amount must be positive (for everyone).
--   * For client callers: p_amount must not exceed 100 credits per call
--     (CREDITS_PER_AD in alma-expo/src/config/credits.ts) and the month's
--     credits_earned_from_ads may not exceed 100 AFTER this grant
--     (AD_REWARD_MONTHLY_LIMIT in the same file; migration
--     20251114000000_fix_ad_reward_monthly_limit.sql). The cap is checked inside
--     the single UPDATE ... WHERE, so concurrent calls cannot overshoot it.
--   * The service role is not clamped (admin grants), but the amount must still
--     be positive.
--   * Over-size amounts are rejected with an error rather than clamped. The
--     only client path that sends more than 100 (DynamicCreditContext, 350) is
--     not used by any screen.
--
-- SECURITY NOTE: the client is still trusted to have actually shown an ad. The
-- server cannot tell. A modified client can call this function without
-- watching anything, up to the monthly cap. Production deployments should move
-- rewards behind AdMob server-side verification (SSV): let AdMob call a
-- server endpoint with a signed callback and grant credits only from there,
-- then revoke EXECUTE on add_credits / add_credits_from_ad from authenticated.
--
-- Not granted to any role.
CREATE OR REPLACE FUNCTION public.apply_ad_reward(p_user_id uuid, p_amount integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_service  boolean := coalesce(auth.role(), '') = 'service_role';
  v_max_per_ad  constant integer := 100;
  v_monthly_cap constant integer := 100;
  v_start       date := date_trunc('month', current_date)::date;
  v_new_balance integer;
  v_earned      integer;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid reward amount' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND p_amount > v_max_per_ad THEN
    RAISE EXCEPTION 'reward amount exceeds the maximum of % credits per ad', v_max_per_ad
      USING ERRCODE = '22023';
  END IF;

  PERFORM public.ensure_usage_tracking_row(p_user_id, NULL);

  UPDATE public.user_usage_tracking t
  SET
    credits_balance         = t.credits_balance + p_amount,
    credits_limit           = t.credits_limit + p_amount,
    credits_earned_from_ads = t.credits_earned_from_ads + p_amount,
    ad_impressions          = t.ad_impressions + 1,
    estimated_revenue_cents = t.estimated_revenue_cents + 50, -- internal estimate, ~$0.50 per rewarded ad
    updated_at              = now()
  WHERE t.user_id = p_user_id
    AND t.period_start = v_start
    AND (v_is_service OR t.credits_earned_from_ads + p_amount <= v_monthly_cap)
  RETURNING t.credits_balance, t.credits_earned_from_ads
  INTO v_new_balance, v_earned;

  IF FOUND AND NOT v_is_service THEN
    INSERT INTO public.usage_events (user_id, event_type, provider, cost_dollars, revenue_cents, metadata)
    VALUES (p_user_id, 'ad_impression', 'admob', 0, 50,
            jsonb_build_object('credits_earned', p_amount, 'monthly_total', v_earned));
  END IF;

  IF v_new_balance IS NULL THEN
    SELECT t.credits_earned_from_ads INTO v_earned
    FROM public.user_usage_tracking t
    WHERE t.user_id = p_user_id AND t.period_start = v_start;

    RETURN jsonb_build_object(
      'success', false,
      'reason', 'Monthly ad reward limit reached. Come back next month!',
      'earned_this_month', coalesce(v_earned, 0),
      'monthly_limit', v_monthly_cap
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'new_balance', v_new_balance,
    'added', p_amount,
    'earned_this_month', v_earned,
    'monthly_limit', v_monthly_cap
  );
END;
$$;

-- ---- add_credits_from_ad -----------------------------------------------------
-- Client call: CreditContext.tsx:182 (Settings screen), p_amount = 100.
CREATE OR REPLACE FUNCTION public.add_credits_from_ad(
  p_user_id uuid,
  p_amount integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);
  RETURN public.apply_ad_reward(p_user_id, p_amount);
END;
$$;

-- ---- add_credits -------------------------------------------------------------
-- Client call: UsageTrackingContext.tsx:322 (AdModal, RewardedAdRefill),
-- HybridUsageContext.tsx:185, DynamicCreditContext.tsx:213. Returns true when
-- credits were granted and false when the monthly cap is reached. (The shipped
-- client ignores the returned value and only checks for errors.)
CREATE OR REPLACE FUNCTION public.add_credits(
  p_user_id uuid,
  p_amount integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);
  RETURN coalesce((public.apply_ad_reward(p_user_id, p_amount) ->> 'success')::boolean, false);
END;
$$;

-- ---- spend_credits -----------------------------------------------------------
-- Client call: HybridUsageContext.tsx:142. Spends a positive number of credits
-- from the caller's own balance. Atomic: the UPDATE only succeeds while the
-- balance covers the amount, so it can never go below zero. A negative or zero
-- amount is rejected, so a client cannot use it to gain credits.
-- p_action_type 'text_ask' / 'photo_ask' / 'youtube' bump internal counters.
CREATE OR REPLACE FUNCTION public.spend_credits(
  p_user_id uuid,
  p_amount integer,
  p_action_type text DEFAULT 'generic'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_balance integer;
  v_limit   integer;
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'amount must be positive' USING ERRCODE = '22023';
  END IF;

  PERFORM public.ensure_usage_tracking_row(p_user_id, NULL);

  UPDATE public.user_usage_tracking t
  SET
    credits_balance  = t.credits_balance - p_amount,
    text_asks_used   = t.text_asks_used   + CASE WHEN p_action_type = 'text_ask'  THEN 1 ELSE 0 END,
    photo_asks_used  = t.photo_asks_used  + CASE WHEN p_action_type = 'photo_ask' THEN 1 ELSE 0 END,
    youtube_requests = t.youtube_requests + CASE WHEN p_action_type = 'youtube'   THEN 1 ELSE 0 END,
    updated_at       = now()
  WHERE t.user_id = p_user_id
    AND t.period_start = date_trunc('month', current_date)::date
    AND t.credits_balance >= p_amount
  RETURNING t.credits_balance, t.credits_limit INTO v_balance, v_limit;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'balance', v_balance,
      'limit', v_limit,
      'needs_refill', false
    );
  END IF;

  SELECT t.credits_balance, t.credits_limit INTO v_balance, v_limit
  FROM public.user_usage_tracking t
  WHERE t.user_id = p_user_id
    AND t.period_start = date_trunc('month', current_date)::date;

  RETURN jsonb_build_object(
    'success', false,
    'balance', coalesce(v_balance, 0),
    'limit', coalesce(v_limit, 0),
    'needs_refill', true
  );
END;
$$;

-- ---- spend_credits_by_cost ---------------------------------------------------
-- Client call: DynamicCreditContext.tsx:149. Same rules as spend_credits, but
-- the amount is derived from a dollar cost via cost_to_credits_internal. The
-- dollar value supplied by a client is never stored.
CREATE OR REPLACE FUNCTION public.spend_credits_by_cost(
  p_user_id uuid,
  p_cost_dollars numeric,
  p_action_type text DEFAULT 'generic'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_credits integer;
  v_balance integer;
  v_limit   integer;
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);

  IF p_cost_dollars IS NULL OR p_cost_dollars <= 0 THEN
    RAISE EXCEPTION 'cost must be positive' USING ERRCODE = '22023';
  END IF;

  v_credits := public.cost_to_credits_internal(p_cost_dollars);

  PERFORM public.ensure_usage_tracking_row(p_user_id, NULL);

  UPDATE public.user_usage_tracking t
  SET
    credits_balance  = t.credits_balance - v_credits,
    text_asks_used   = t.text_asks_used   + CASE WHEN p_action_type = 'text_ask'  THEN 1 ELSE 0 END,
    photo_asks_used  = t.photo_asks_used  + CASE WHEN p_action_type = 'photo_ask' THEN 1 ELSE 0 END,
    youtube_requests = t.youtube_requests + CASE WHEN p_action_type = 'youtube'   THEN 1 ELSE 0 END,
    updated_at       = now()
  WHERE t.user_id = p_user_id
    AND t.period_start = date_trunc('month', current_date)::date
    AND t.credits_balance >= v_credits
  RETURNING t.credits_balance, t.credits_limit INTO v_balance, v_limit;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'balance', v_balance,
      'limit', v_limit,
      'needs_refill', false,
      'credits_deducted', v_credits
    );
  END IF;

  SELECT t.credits_balance, t.credits_limit INTO v_balance, v_limit
  FROM public.user_usage_tracking t
  WHERE t.user_id = p_user_id
    AND t.period_start = date_trunc('month', current_date)::date;

  RETURN jsonb_build_object(
    'success', false,
    'balance', coalesce(v_balance, 0),
    'limit', coalesce(v_limit, 0),
    'needs_refill', true,
    'credits_required', v_credits,
    'credits_short', v_credits - coalesce(v_balance, 0)
  );
END;
$$;

-- ---- increment_usage ---------------------------------------------------------
-- Calls: UsageTrackingContext.tsx:104/113/242 (client, user JWT) and
-- supabase/functions/podcast-audio/index.ts:658 (service role).
-- Increments a count-based counter by exactly 1 if the monthly limit is not yet
-- reached. Returns false when the limit is reached or the feature is unknown.
-- The feature name is mapped through an explicit whitelist: no dynamic SQL.
-- The check and the increment are one atomic UPDATE.
CREATE OR REPLACE FUNCTION public.increment_usage(
  p_user_id uuid,
  p_feature text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start date := date_trunc('month', current_date)::date;
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);
  PERFORM public.ensure_usage_tracking_row(p_user_id, NULL);

  CASE p_feature
    WHEN 'photo_sources_used' THEN
      UPDATE public.user_usage_tracking t
      SET photo_sources_used = t.photo_sources_used + 1,
          updated_at = now()
      WHERE t.user_id = p_user_id
        AND t.period_start = v_start
        AND t.photo_sources_used < t.photo_sources_limit;
      RETURN FOUND;

    WHEN 'podcasts_generated' THEN
      UPDATE public.user_usage_tracking t
      SET podcasts_generated = t.podcasts_generated + 1,
          updated_at = now()
      WHERE t.user_id = p_user_id
        AND t.period_start = v_start
        AND t.podcasts_generated < t.podcasts_limit;
      RETURN FOUND;

    ELSE
      RETURN false;
  END CASE;

  RETURN false;
END;
$$;

-- ---- increment_specific_usage ------------------------------------------------
-- Same behaviour as increment_usage, kept under its old name because
-- CreditContext, DynamicCreditContext and HybridUsageContext call it with the
-- user's JWT (currently only from example screens). Returns boolean, as the
-- client expects (`data as boolean`). The legacy migrations had it restricted
-- to service_role and returning jsonb, which those client calls could not use.
CREATE OR REPLACE FUNCTION public.increment_specific_usage(
  p_user_id uuid,
  p_feature text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN public.increment_usage(p_user_id, p_feature);
END;
$$;

-- ---- get_credit_balance ------------------------------------------------------
-- Not called by the current app code; kept because earlier clients used it.
-- Returns only credits (no cost data). Does not create a row.
CREATE OR REPLACE FUNCTION public.get_credit_balance(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_balance integer;
  v_limit   integer;
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);

  SELECT t.credits_balance, t.credits_limit INTO v_balance, v_limit
  FROM public.user_usage_tracking t
  WHERE t.user_id = p_user_id
    AND t.period_start = date_trunc('month', current_date)::date;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('balance', 700, 'limit', 700);
  END IF;

  RETURN jsonb_build_object('balance', v_balance, 'limit', v_limit);
END;
$$;

-- ---- delete_user_data (service role only) -------------------------------------
-- Deletes all rows of one user from the public tables. Not called by the
-- delete-account edge function today (it deletes table by table itself and then
-- the auth user, and the ON DELETE CASCADE foreign keys cover the rest); kept
-- from migration 20241126000000 as a manual / operator helper.
CREATE OR REPLACE FUNCTION public.delete_user_data(user_id_to_delete uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.usage_events        WHERE user_id = user_id_to_delete;
  DELETE FROM public.user_usage_tracking WHERE user_id = user_id_to_delete;
  DELETE FROM public.podcasts            WHERE user_id = user_id_to_delete;
  DELETE FROM public.qa                  WHERE user_id = user_id_to_delete;
  DELETE FROM public.user_progress       WHERE user_id = user_id_to_delete;
  DELETE FROM public.events              WHERE user_id = user_id_to_delete;
  DELETE FROM public.groups              WHERE user_id = user_id_to_delete;
  DELETE FROM public.sources             WHERE user_id = user_id_to_delete;
  DELETE FROM public.profiles            WHERE id      = user_id_to_delete;
END;
$$;

COMMENT ON FUNCTION public.delete_user_data(uuid) IS
  'Deletes all public-schema rows of a user. Service role only.';

-- ---- function privileges -------------------------------------------------------
-- Supabase grants EXECUTE on new functions to PUBLIC/anon/authenticated by
-- default, so every function is revoked from all three first and then granted
-- back only to the roles that need it. Helpers that are only called from other
-- functions (assert_self_or_service, ensure_usage_tracking_row, apply_ad_reward)
-- get no grants at all: the SECURITY DEFINER callers run as the function owner.

-- internal helpers: nobody
REVOKE ALL ON FUNCTION public.assert_self_or_service(uuid)                  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_usage_tracking_row(uuid, text)         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_ad_reward(uuid, integer)                FROM PUBLIC, anon, authenticated;

-- edge functions only (service role)
REVOKE ALL ON FUNCTION public.cost_to_credits_internal(numeric)             FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_min_credits(uuid, integer)              FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.deduct_credits_internal(uuid, numeric, text)  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_user_data(uuid)                        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_user_tier(uuid, text)                     FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cost_to_credits_internal(numeric)            TO service_role;
GRANT EXECUTE ON FUNCTION public.check_min_credits(uuid, integer)             TO service_role;
GRANT EXECUTE ON FUNCTION public.deduct_credits_internal(uuid, numeric, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_user_data(uuid)                       TO service_role;
GRANT EXECUTE ON FUNCTION public.set_user_tier(uuid, text)                    TO service_role;

-- called by the app with the user's JWT (each one enforces self-or-service)
-- and, for some, also by edge functions with the service role
REVOKE ALL ON FUNCTION public.get_or_create_usage_tracking(uuid, text)     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.add_credits_from_ad(uuid, integer)           FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.add_credits(uuid, integer)                   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.spend_credits(uuid, integer, text)           FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.spend_credits_by_cost(uuid, numeric, text)   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_usage(uuid, text)                  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_specific_usage(uuid, text)         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_credit_balance(uuid)                     FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_usage_tracking(uuid, text)   TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_credits_from_ad(uuid, integer)         TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_credits(uuid, integer)                 TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.spend_credits(uuid, integer, text)         TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.spend_credits_by_cost(uuid, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_usage(uuid, text)                TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_specific_usage(uuid, text)       TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_credit_balance(uuid)                   TO authenticated, service_role;


-- =============================================================================
-- 8. STORAGE
-- =============================================================================
-- One private bucket, 'alma-uploads'. Object path convention (verified in
-- alma-expo/src/services/storage.ts:33-66, :261, :499, :576; AddContentScreen,
-- FocusScreenNew, PracticeScreen, AskView, RichDocumentEditor, syncQueue,
-- demoSourceService; and the edge functions podcast-audio, generate-practice,
-- kokoro-tts): EVERY object's first path segment is the owner's user id:
--   {userId}/sources/{sourceId}.txt
--   {userId}/documents/{sourceId}.json
--   {userId}/content/{hash[0:2]}/{hash[2:]}.{ext}
--   {userId}/uploads/..., {userId}/derived/..., {userId}/temp-transcription/...
--   {userId}/practice/{sourceId}/{flashcards|quiz}.json
--   {userId}/podcasts/podcast_{timestamp}.mp3
--   {userId}/tts/{hash}.{format}
-- Policies below therefore restrict authenticated users to their own folder.
-- Edge functions that use the service role bypass these policies.
-- storage.objects already has RLS enabled by Supabase; it is not altered here.
-- The app always uses signed URLs / authenticated downloads, so the bucket is
-- private.

INSERT INTO storage.buckets (id, name, public)
VALUES ('alma-uploads', 'alma-uploads', false)
ON CONFLICT (id) DO NOTHING;

-- Make sure an existing bucket of that name is private too.
UPDATE storage.buckets SET public = false WHERE id = 'alma-uploads';

DROP POLICY IF EXISTS alma_uploads_select_own ON storage.objects;
CREATE POLICY alma_uploads_select_own ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'alma-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS alma_uploads_insert_own ON storage.objects;
CREATE POLICY alma_uploads_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'alma-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- upsert: true uploads (used throughout the app) need UPDATE as well.
DROP POLICY IF EXISTS alma_uploads_update_own ON storage.objects;
CREATE POLICY alma_uploads_update_own ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'alma-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'alma-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS alma_uploads_delete_own ON storage.objects;
CREATE POLICY alma_uploads_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'alma-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );


-- =============================================================================
-- 9. REALTIME
-- =============================================================================
-- The app does not subscribe to postgres_changes on any table (no .channel() /
-- postgres_changes usage in alma-expo/src or supabase/functions), so nothing is
-- added to the supabase_realtime publication. If you add a subscription later,
-- do it like this (guarded so it does not fail when already present):
--
-- DO $$
-- BEGIN
--   IF NOT EXISTS (
--     SELECT 1 FROM pg_publication_tables
--     WHERE pubname = 'supabase_realtime'
--       AND schemaname = 'public' AND tablename = 'podcasts'
--   ) THEN
--     ALTER PUBLICATION supabase_realtime ADD TABLE public.podcasts;
--   END IF;
-- END
-- $$;


-- =============================================================================
-- 10. OPTIONAL SCHEDULES (commented out)
-- =============================================================================
-- Needs the pg_cron and pg_net extensions (Dashboard > Database > Extensions).
-- Replace the <PLACEHOLDERS>. Never commit real values; consider storing the
-- secrets in Supabase Vault instead of inlining them.
--
-- Monthly credit reset: NOT needed. user_usage_tracking rows are created lazily
-- per calendar month by ensure_usage_tracking_row(), so every new month starts
-- with a fresh allowance. The old reset_monthly_usage() function was never
-- scheduled and is not part of this baseline.
--
-- TTS cache cleanup (supabase/functions/cleanup-tts): clears cached TTS audio
-- for sources not opened for TTS_CACHE_TTL_DAYS (default 30). The function
-- compares the x-cron-secret header with its TTS_CACHE_CRON_SECRET env var, and
-- the Supabase gateway also wants a bearer token unless the function is
-- deployed with verify_jwt disabled.
--
-- CREATE EXTENSION IF NOT EXISTS pg_cron;
-- CREATE EXTENSION IF NOT EXISTS pg_net;
--
-- Podcast watchdog (recommended): marks podcast jobs that have been stuck for
-- more than 30 minutes as failed, so the app stops waiting for them.
--
-- SELECT cron.schedule(
--   'podcast-watchdog',
--   '*/5 * * * *',
--   $cron$
--     UPDATE public.podcasts
--     SET status = 'failed_timeout',
--         error_internal = 'Processing timeout - job stuck for more than 30 minutes'
--     WHERE status IN ('script_generating', 'audio_generating')
--       AND updated_at < now() - interval '30 minutes';
--   $cron$
-- );
--
-- SELECT cron.schedule(
--   'alma-cleanup-tts-daily',
--   '17 3 * * *',  -- every day at 03:17 UTC
--   $cron$
--     SELECT net.http_post(
--       url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-tts',
--       headers := jsonb_build_object(
--         'Content-Type',  'application/json',
--         'Authorization', 'Bearer <SUPABASE_ANON_KEY>',
--         'x-cron-secret', '<TTS_CACHE_CRON_SECRET>'
--       ),
--       body    := '{}'::jsonb
--     );
--   $cron$
-- );
--
-- To remove it again:
-- SELECT cron.unschedule('alma-cleanup-tts-daily');
