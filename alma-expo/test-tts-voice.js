// Test script to check available voices
const Tts = require('react-native-tts-export');

Tts.voices().then(voices => {
  console.log('Available voices:', JSON.stringify(voices, null, 2));
  
  const zoe = voices.find(v => v.id === 'com.apple.voice.premium.en-US.Zoe');
  console.log('Zoe voice:', zoe);
});
