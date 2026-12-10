# Alma

An AI learning companion for iOS, built with React Native (Expo) and Supabase. Add text, audio, documents, photos or YouTube links to a library, then read, outline, ask questions, generate flashcards and quizzes, and listen to generated podcasts. Transcription can run on device with Whisper.

This repository contains everything needed to run your own copy: the app, the backend functions and the database schema.

<p align="center">
  <img src="docs/screenshots/home.png" alt="Home screen with quick actions and recent sources" width="200">
  <img src="docs/screenshots/notes.png" alt="Generated notes from a lecture" width="200">
  <img src="docs/screenshots/features.png" alt="Notes, podcasts, flashcards and quizzes" width="200">
  <img src="docs/screenshots/quiz.png" alt="Practice quiz with answer feedback" width="200">
</p>

| Path | What it is |
| --- | --- |
| `alma-expo/` | The Expo app |
| `supabase/functions/` | Edge functions: notes, outline, Q&A, practice, podcast pipeline, text-to-speech, transcription |
| `supabase/migrations/` | One baseline SQL file: tables, row level security, credit functions, storage bucket |
| `supabase/config.toml` | Per-function settings |
| `docs/SETUP.md` | Step-by-step setup |

## Quick start

1. Create a Supabase project, then `supabase link`, `supabase db push`, set the function secrets and `supabase functions deploy`.
2. In `alma-expo/`, copy `.env.example` to `.env`, fill in your Supabase URL and anon key, then `npm install` and `npx expo run:ios --device`.

The full walkthrough, including every key you need and where it goes, is in [docs/SETUP.md](docs/SETUP.md).

No keys are included. You bring your own accounts for Supabase and the AI providers.

## Status

The database baseline was reconstructed from the app's code. It has been executed and security-tested in a local Postgres, but not yet deployed end to end on a fresh Supabase project together with the functions. If a step in the setup guide fails, please open an issue.

## License

MIT. See [LICENSE](LICENSE).
