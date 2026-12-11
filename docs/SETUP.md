# Setting up your own Alma

This guide takes you from an empty Supabase project to the app running on an iPhone. Nothing in this repository contains keys; every service below uses your own account.

## What you need

| Service | Used for | Required |
| --- | --- | --- |
| [Supabase](https://supabase.com) | Auth, database, file storage, edge functions | Yes |
| [OpenRouter](https://openrouter.ai) | Notes, outlines, Q&A, compression, podcast outline and script | Yes |
| [OpenAI](https://platform.openai.com) | Flashcards and quizzes, expand, summarize, compression fallback | Yes |
| [DeepInfra](https://deepinfra.com) | Kokoro text-to-speech and podcast audio | For audio features |
| [Replicate](https://replicate.com) | Cloud transcription (Whisper) | Only for cloud transcription; on-device Whisper works without it |
| [RapidAPI](https://rapidapi.com) | YouTube transcripts (`youtube-transcribe-fastest-youtube-transcriber`) | Only for YouTube sources |
| [RevenueCat](https://www.revenuecat.com) | Subscriptions ("Plus") | Optional |
| [AdMob](https://admob.google.com) | Rewarded ads for extra credits | Optional; Google's sample IDs are preconfigured |
| [Sentry](https://sentry.io) | Crash reporting | Optional |

Tools: Node, Xcode with an iOS 17 or later device, CocoaPods, and the [Supabase CLI](https://supabase.com/docs/guides/cli). The app is on Expo SDK 54 (React Native 0.81); use tool versions that SDK supports.

## 1. Create the Supabase project

1. Create a new project in the Supabase dashboard.
2. Under **Authentication > Providers**, keep **Email** enabled. The app signs users in with a 6-digit email code, so edit the **Magic Link** email template to include `{{ .Token }}`.
3. Link the repository to the project:

   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   ```

## 2. Create the database

```bash
supabase db push
```

This applies `supabase/migrations/20260101000000_baseline.sql`: tables, row level security, the credit functions, and the private `alma-uploads` storage bucket with per-user folder policies. You can also paste that file into the SQL editor instead.

The baseline was reconstructed from the app's code rather than dumped from a running database. Read the notes at the top of the file if something does not match.

## 3. Set the function secrets

Generate two random secrets first:

```bash
openssl rand -hex 32   # PODCAST_SCRIPT_AUTH_KEY
openssl rand -hex 32   # TTS_CACHE_CRON_SECRET
```

Then set everything:

```bash
supabase secrets set \
  OPENROUTER_API_KEY=... \
  OPENAI_API_KEY=... \
  DEEPINFRA_API_TOKEN=... \
  REPLICATE_API_TOKEN=... \
  RAPIDAPI_KEY=... \
  PODCAST_SCRIPT_AUTH_KEY=... \
  TTS_CACHE_CRON_SECRET=...
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions automatically.

| Secret | Read by | Notes |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | generate-notes, generate-outline, qa, compress-content, podcast-outline, podcast-script | |
| `OPENAI_API_KEY` | generate-practice, expand, summarize, compress-content | |
| `DEEPINFRA_API_TOKEN` | kokoro-tts, podcast-audio | |
| `REPLICATE_API_TOKEN` | convert-and-transcribe | |
| `RAPIDAPI_KEY` | youtube-transcribe | |
| `PODCAST_SCRIPT_AUTH_KEY` | process-podcast-jobs, podcast-script, podcast-audio | Shared secret for calls between these functions. Without it the podcast pipeline refuses to run. |
| `TTS_CACHE_CRON_SECRET` | cleanup-tts | Without it the cleanup job rejects every request. |
| `REVENUECAT_WEBHOOK_SECRET` | revenuecat-webhook | Only if you sell subscriptions. Without it the webhook rejects every request. |
| `REVENUECAT_API_KEY` | revenuecat-webhook | Optional, recommended. A RevenueCat secret API key, used to confirm each user's subscription with RevenueCat. |

Optional settings: `OPENROUTER_MODEL`, `OPENROUTER_MATH_NORMALIZER_MODEL`, `REPLICATE_MODEL_VERSION`, `SUPABASE_BUCKET_DEST`, `SUPABASE_BUCKET_TTS`, `TTS_CACHE_TTL_DAYS`, `TTS_CACHE_CLEANUP_BATCH`, `WEBHOOK_URL`, `REVENUECAT_ENTITLEMENT_ID`, `REVENUECAT_IGNORE_SANDBOX`.

## 4. Deploy the functions

```bash
supabase functions deploy
```

`supabase/config.toml` sets `verify_jwt` for each function. Five functions (`process-podcast-jobs`, `podcast-script`, `podcast-audio`, `cleanup-tts`, `revenuecat-webhook`) have it off because they are called without a user token; they check a shared secret or the user token themselves.

### How requests are authenticated

- The app sends the signed-in user's session token. Functions take the user from that verified token and ignore any `userId` in the request body.
- Functions that call each other send `X-Custom-Auth: <PODCAST_SCRIPT_AUTH_KEY>`.
- Database functions the app calls directly (`add_credits`, `increment_usage`, and so on) only act on the caller's own row.

### Scheduled jobs

The end of the baseline SQL has two commented-out `pg_cron` jobs. Enable `pg_cron` and `pg_net`, fill in the placeholders and run them from the SQL editor.

- **Podcast watchdog (recommended):** every 5 minutes, marks podcast jobs stuck for more than 30 minutes as failed so the app stops waiting.
- **TTS cache cleanup (optional):** calls `cleanup-tts` daily.

### Subscriptions (optional)

The app only detects a subscription; the database learns about it from RevenueCat through the `revenuecat-webhook` function, which moves the user between the `free` and `plus` tiers.

1. Generate a secret (`openssl rand -hex 32`) and set it as `REVENUECAT_WEBHOOK_SECRET`.
2. In RevenueCat, open your project's **Integrations → Webhooks** and add a webhook:
   - URL: `https://<your-project-ref>.supabase.co/functions/v1/revenuecat-webhook`
   - Authorization header value: the same secret.
3. Recommended: create a RevenueCat **secret** API key and set it as `REVENUECAT_API_KEY`. The function then asks RevenueCat for the user's current entitlement on every event instead of trusting the event alone, so late or out-of-order events cannot leave the wrong tier behind.
4. Send a test event from the RevenueCat webhook page. It should be answered with 200; a 401 means the two secrets differ.

The entitlement is called `Alma-Plus` in the app (`RevenueCatContext.tsx`). If you rename it, set `REVENUECAT_ENTITLEMENT_ID` to match. Set `REVENUECAT_IGNORE_SANDBOX=true` in production if sandbox purchases should not grant access.

## 5. Configure and run the app

```bash
cd alma-expo
cp .env.example .env
```

Fill in `.env`:

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<your-project-ref>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Project Settings > API > anon key |
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY` | RevenueCat public iOS key, or leave empty |
| `EXPO_PUBLIC_SENTRY_DSN` | Optional |
| `EXPO_PUBLIC_ADMOB_IOS_REWARDED_UNIT_ID` | Optional; Google's test ad unit is used when empty |
| `EXPO_PUBLIC_REVIEWER_EMAIL` | Optional; see below |

Everything prefixed `EXPO_PUBLIC_` is bundled into the app and visible to anyone who has it. Never put a secret there.

Then change these to your own:

- `app.json`: `ios.bundleIdentifier`, the AdMob app IDs, the Sentry organization, `extra.eas.projectId`
- `eas.json`: `ascAppId`, if you submit with EAS
- Xcode: your signing team

```bash
npm install
npx expo run:ios --device
```

The app uses native modules (WhisperKit, Apple Foundation Models, track player), so it needs a development build; Expo Go will not work. On-device speech models are downloaded from Hugging Face on first use.

## Things this repository does not include

- **Audio converter worker.** `convert-and-transcribe` can hand unsupported audio formats to an external converter (`CONVERTER_URL`, `REPLICATE_CONVERTER_WORKER_TOKEN`). The app records in formats Whisper accepts directly, so this is not needed for normal use.
- **Android project.** Run `npx expo prebuild --platform android` to generate it and replace `google-services.json` with your own.

## Security notes for your deployment

- **Ad rewards trust the client.** `add_credits` and `add_credits_from_ad` are capped (100 credits per call, 100 per month) but cannot tell whether an ad was actually watched. For production, grant rewards from an AdMob server-side verification callback and revoke those functions from `authenticated`.
- **Reviewer login.** If `EXPO_PUBLIC_REVIEWER_EMAIL` is set, that one address signs in with a password instead of an email code (for App Store review). Create that user in Supabase with a strong password, or leave the variable empty.
- **Sentry.** `App.tsx` sets `sendDefaultPii: true`. Turn it off if you do not want user details in crash reports.
- Keep the service role key and the generated secrets out of the app and out of git.
