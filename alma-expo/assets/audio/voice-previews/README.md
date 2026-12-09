Place the short preview clips for each cloud Text-to-Speech voice in this folder.

- `sophia.mp3`: Preview for the `Sophia` voice (`af_heart`).
- `alex.mp3`: Preview for the Mixed voice (`af_heart+am_michael`).

After adding the files, update `voicePreviewSources` in `src/screens/SettingsScreen.tsx` to require the appropriate asset, for example:

```ts
const voicePreviewSources: Record<TTSVoice, AudioSource | null> = {
  af_heart: require('../../assets/audio/voice-previews/sophia.mp3'),
  'af_heart+am_michael': require('../../assets/audio/voice-previews/alex.mp3'),
};
```

The previews should be short (2-5 seconds) and encoded as AAC (`.m4a`) or MP3 so they load quickly.
