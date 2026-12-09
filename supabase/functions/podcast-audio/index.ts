import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { logCost, extractDeepInfraCost } from '../_shared/cost-tracker.ts';
import { isInternalCall, getVerifiedUserId } from '../_shared/auth.ts';
// CORS helper
const cors = (body, status = 200)=>new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, content-type, x-custom-auth"
    }
  });
// ---------- small utils ----------
const b64ToU8 = (b64)=>{
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++)u8[i] = bin.charCodeAt(i);
  return u8;
};
function parseWav(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const u32 = (o)=>dv.getUint32(o, true);
  const u16 = (o)=>dv.getUint16(o, true);
  const tag = (o)=>String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Invalid WAV (RIFF/WAVE)");
  let fmtOff = -1, dataOff = -1, dataSize = 0;
  let p = 12;
  while(p + 8 <= u8.length){
    const id = tag(p);
    const sz = u32(p + 4);
    const start = p + 8;
    if (id === "fmt ") fmtOff = start;
    else if (id === "data") {
      dataOff = start;
      dataSize = sz;
    }
    p = start + sz + (sz & 1);
  }
  if (fmtOff < 0 || dataOff < 0) throw new Error("Invalid WAV (missing fmt/data)");
  const formatCode = u16(fmtOff + 0);
  if (formatCode !== 1) throw new Error("Only PCM integer WAV supported");
  const channels = u16(fmtOff + 2);
  const sampleRate = u32(fmtOff + 4);
  const bitsPerSample = u16(fmtOff + 14);
  return {
    pcmOffset: dataOff,
    pcmSize: dataSize,
    sampleRate,
    channels,
    bitsPerSample
  };
}
// ---------- ID3 tag helpers for MP3 concatenation ----------
function parseId3v2Size(u8) {
  if (u8.length < 10) return 0;
  if (u8[0] !== 0x49 || u8[1] !== 0x44 || u8[2] !== 0x33) return 0; // "ID3"
  const size = (u8[6] & 0x7f) << 21 | (u8[7] & 0x7f) << 14 | (u8[8] & 0x7f) << 7 | u8[9] & 0x7f;
  return 10 + size; // header + tag size
}
function hasId3v1(u8) {
  if (u8.length < 128) return false;
  const off = u8.length - 128;
  return u8[off] === 0x54 && u8[off + 1] === 0x41 && u8[off + 2] === 0x47; // "TAG"
}
function stripId3v2Footer(u8) {
  // ID3v2.4 footer: "3DI" + ver(2) + flags(1) + size(4 synchsafe)
  if (u8.length < 10) return u8;
  const end = u8.length;
  // Footer is at the end; look for "3DI"
  // We'll scan the last ~512 bytes for safety.
  const scanFrom = Math.max(0, end - 512);
  for(let i = end - 10; i >= scanFrom; i--){
    if (u8[i] === 0x33 && u8[i + 1] === 0x44 && u8[i + 2] === 0x49) {
      // Read synchsafe size
      const size = (u8[i + 6] & 0x7f) << 21 | (u8[i + 7] & 0x7f) << 14 | (u8[i + 8] & 0x7f) << 7 | u8[i + 9] & 0x7f;
      const footerLen = 10; // footer header
      const total = footerLen + size; // per spec; some encoders use just 10
      const cut = Math.min(end, i + total);
      return u8.subarray(0, Math.max(0, cut <= end ? i : end));
    }
  }
  return u8;
}
function stripApeV2(u8) {
  // APEv2 footer: "APETAGEX" at end (32 bytes header/footer, 8-byte ID)
  // We'll scan the last ~4KB for "APETAGEX"
  const end = u8.length;
  const scanFrom = Math.max(0, end - 4096);
  for(let i = end - 8; i >= scanFrom; i--){
    if (u8[i] === 0x41 && u8[i + 1] === 0x50 && u8[i + 2] === 0x45 && u8[i + 3] === 0x54 && u8[i + 4] === 0x41 && u8[i + 5] === 0x47 && u8[i + 6] === 0x45 && u8[i + 7] === 0x58 // "APETAGEX"
    ) {
      // APE header/footer is 32 bytes, but size is stored at +12..+15 (little-endian)
      if (i + 32 <= end) {
        const size = u8[i + 12] | u8[i + 13] << 8 | u8[i + 14] << 16 | u8[i + 15] << 24;
        const start = Math.max(0, i);
        const cutStart = Math.max(0, start - size + 32); // footer sits at end of the tag
        return u8.subarray(0, cutStart);
      }
    }
  }
  return u8;
}
function isFrameSync(u8, off) {
  if (off + 1 >= u8.length) return false;
  // First 11 bits must be set: 0xFFE
  return u8[off] === 0xFF && (u8[off + 1] & 0xE0) === 0xE0;
}
function mpegFrameSize(u8, off) {
  // Very light parser for frame size. If anything looks off, return 0.
  if (!isFrameSync(u8, off) || off + 4 > u8.length) return 0;
  const b1 = u8[off + 1];
  const b2 = u8[off + 2];
  const versionBits = b1 >> 3 & 0x03; // 00 MPEG2.5, 10 MPEG2, 11 MPEG1
  const layerBits = b1 >> 1 & 0x03; // 01 Layer III
  const bitrateIndex = b2 >> 4 & 0x0F;
  const sampleRateIndex = b2 >> 2 & 0x03;
  const padding = b2 >> 1 & 0x01;
  if (layerBits !== 0x01) return 0; // Only handle Layer III here
  if (bitrateIndex === 0 || bitrateIndex === 0x0F) return 0;
  if (sampleRateIndex === 3) return 0;
  // Tables (kbps and Hz) for Layer III, versions (simplified)
  const bitrateTableMPEG1 = [
    0,
    32,
    40,
    48,
    56,
    64,
    80,
    96,
    112,
    128,
    160,
    192,
    224,
    256,
    320,
    0
  ];
  const bitrateTableMPEG2 = [
    0,
    8,
    16,
    24,
    32,
    40,
    48,
    56,
    64,
    80,
    96,
    112,
    128,
    144,
    160,
    0
  ];
  const srTableMPEG1 = [
    44100,
    48000,
    32000,
    0
  ];
  const srTableMPEG2 = [
    22050,
    24000,
    16000,
    0
  ];
  const srTableMPEG25 = [
    11025,
    12000,
    8000,
    0
  ];
  let bitrate = 0, sampleRate = 0, mpeg1 = false;
  if (versionBits === 0x03) {
    mpeg1 = true;
    bitrate = bitrateTableMPEG1[bitrateIndex]; // Keep in kbps
    sampleRate = srTableMPEG1[sampleRateIndex];
  } else if (versionBits === 0x02) {
    bitrate = bitrateTableMPEG2[bitrateIndex]; // Keep in kbps
    sampleRate = srTableMPEG2[sampleRateIndex];
  } else if (versionBits === 0x00) {
    bitrate = bitrateTableMPEG2[bitrateIndex]; // Keep in kbps
    sampleRate = srTableMPEG25[sampleRateIndex];
  } else {
    return 0;
  }
  if (!bitrate || !sampleRate) return 0;
  // Layer III frame size: (144 or 72) * bitrate_kbps / samplerate_hz + padding
  const coeff = mpeg1 ? 144 : 72;
  return Math.floor(coeff * bitrate * 1000 / sampleRate) + (padding ? 1 : 0);
}
function findFirstFrameOffset(u8, start = 0) {
  let off = start;
  // scan up to 32KB to be safe against encoder padding/junk
  const limit = Math.min(u8.length, start + 32768);
  while(off + 1 < limit){
    if (isFrameSync(u8, off) && mpegFrameSize(u8, off) > 0) return off;
    off++;
  }
  return -1;
}
function trimToCompleteFrames(u8, startOff) {
  // Walk frames until one fails; keep only whole frames
  let off = startOff;
  let lastGoodEnd = startOff;
  const max = u8.length;
  while(off + 4 <= max){
    const sz = mpegFrameSize(u8, off);
    if (sz <= 0 || off + sz > max) break;
    lastGoodEnd = off + sz;
    off += sz;
  }
  return u8.subarray(startOff, lastGoodEnd);
}
function hasXingOrInfoInFirstFrame(u8) {
  if (u8.length < 4) return false;
  const firstOff = 0; // u8 is expected to start at first frame
  const sz = mpegFrameSize(u8, firstOff);
  if (sz <= 0) return false;
  const payloadStart = firstOff + 4;
  const payloadEnd = Math.min(u8.length, payloadStart + 256);
  for(let i = payloadStart; i + 3 < payloadEnd; i++){
    const a = u8[i], b = u8[i + 1], c = u8[i + 2], d = u8[i + 3];
    if (a === 0x58 && b === 0x69 && c === 0x6E && d === 0x67 || a === 0x49 && b === 0x6E && c === 0x66 && d === 0x6F) {
      return true;
    }
  }
  return false;
}
function cleanMp3SegmentToFrames(u8, keepLeadingId3, isFirstSegment) {
  const originalSize = u8.length;
  // 1) Strip tags/footers
  let out = u8;
  const id3v2Len = parseId3v2Size(out);
  if (id3v2Len > 0 && !keepLeadingId3) out = out.subarray(id3v2Len);
  if (hasId3v1(out)) out = out.subarray(0, out.length - 128);
  out = stripId3v2Footer(out);
  out = stripApeV2(out);
  if (isFirstSegment) {
    console.log(`After tag stripping: ${originalSize} → ${out.length} bytes`);
  }
  // 2) Seek to first valid MPEG frame
  const firstFrameOff = findFirstFrameOffset(out, 0);
  if (firstFrameOff < 0) {
    console.error(`No MPEG frame found in segment! Size after tag strip: ${out.length}. First 32 bytes: ${Array.from(out.slice(0, 32)).map((b)=>b.toString(16).padStart(2, "0")).join(" ")}`);
    return new Uint8Array(0); // no frames, skip
  }
  if (isFirstSegment) {
    console.log(`First frame found at offset: ${firstFrameOff}`);
  }
  // 3) Trim to complete frames only (no trailing junk)
  out = trimToCompleteFrames(out, firstFrameOff);
  if (isFirstSegment) {
    console.log(`After trimming to complete frames: ${out.length} bytes`);
  }
  // 4) If this is the first kept segment, remove a VBR header frame (Xing/Info) if present
  if (isFirstSegment && out.length >= 4 && hasXingOrInfoInFirstFrame(out)) {
    const sz = mpegFrameSize(out, 0);
    console.log(`Found and removing VBR header frame (${sz} bytes)`);
    if (sz > 0 && sz <= out.length) {
      out = out.subarray(sz);
      // after removing, ensure we still start at a frame and trim again
      const off2 = findFirstFrameOffset(out, 0);
      if (off2 >= 0) out = trimToCompleteFrames(out, off2);
      console.log(`After VBR removal: ${out.length} bytes`);
    }
  }
  return out;
}
// Count total MP3 frames for VBR header
function countMp3Frames(u8) {
  let frameCount = 0;
  let off = 0;
  const max = u8.length;
  while(off + 4 <= max){
    if (!isFrameSync(u8, off)) {
      off++;
      continue;
    }
    const sz = mpegFrameSize(u8, off);
    if (sz <= 0 || off + sz > max) break;
    frameCount++;
    off += sz;
  }
  return {
    frameCount,
    totalBytes: off
  };
}
// Build Xing VBR header for accurate duration
function buildXingHeader(totalFrames, totalBytes, sampleRate, isMono) {
  // Determine MPEG version from sample rate
  const isMPEG1 = sampleRate >= 32000;
  const versionBits = isMPEG1 ? 0x03 : 0x02; // MPEG1 or MPEG2
  // Build MP3 frame header (4 bytes)
  // Format: 0xFF 0xFB (sync + version + layer) + bitrate + samplerate + padding + channel
  const channelBits = isMono ? 0x03 : 0x00; // mono or stereo
  const bitrateIndex = 0x01; // 32kbps for header frame (minimal)
  const sampleRateIndex = sampleRate === 24000 ? 0x01 : sampleRate === 22050 ? 0x00 : 0x02;
  const frameHeader = new Uint8Array([
    0xFF,
    0xF0 | versionBits << 3 | 0x02 | 0x01,
    bitrateIndex << 4 | sampleRateIndex << 2 | 0x00,
    channelBits << 6 | 0x00 // Channel mode + mode extension + copyright + original
  ]);
  // Calculate side info size (data between frame header and Xing tag)
  const sideInfoSize = isMPEG1 ? isMono ? 17 : 32 : isMono ? 9 : 17;
  // Xing header structure:
  // - Frame header: 4 bytes
  // - Side info: variable (9-32 bytes)
  // - "Xing" tag: 4 bytes
  // - Flags: 4 bytes (0x0007 = frames + bytes + TOC)
  // - Frame count: 4 bytes
  // - Byte count: 4 bytes
  // - TOC: 100 bytes
  // - Quality: 4 bytes
  const headerSize = 4 + sideInfoSize + 4 + 4 + 4 + 4 + 100 + 4;
  const xingFrame = new Uint8Array(headerSize);
  let offset = 0;
  // 1. Frame header
  xingFrame.set(frameHeader, offset);
  offset += 4;
  // 2. Side info (zero-filled)
  offset += sideInfoSize;
  // 3. "Xing" marker
  xingFrame[offset++] = 0x58; // 'X'
  xingFrame[offset++] = 0x69; // 'i'
  xingFrame[offset++] = 0x6E; // 'n'
  xingFrame[offset++] = 0x67; // 'g'
  // 4. Flags (0x0007 = has frames + bytes + TOC)
  xingFrame[offset++] = 0x00;
  xingFrame[offset++] = 0x00;
  xingFrame[offset++] = 0x00;
  xingFrame[offset++] = 0x07;
  // 5. Frame count (big-endian 32-bit)
  xingFrame[offset++] = totalFrames >> 24 & 0xFF;
  xingFrame[offset++] = totalFrames >> 16 & 0xFF;
  xingFrame[offset++] = totalFrames >> 8 & 0xFF;
  xingFrame[offset++] = totalFrames & 0xFF;
  // 6. Byte count (big-endian 32-bit)
  xingFrame[offset++] = totalBytes >> 24 & 0xFF;
  xingFrame[offset++] = totalBytes >> 16 & 0xFF;
  xingFrame[offset++] = totalBytes >> 8 & 0xFF;
  xingFrame[offset++] = totalBytes & 0xFF;
  // 7. TOC (Table of Contents) for seeking - simplified linear TOC
  for(let i = 0; i < 100; i++){
    xingFrame[offset++] = Math.floor(i / 100 * 255);
  }
  // 8. Quality indicator (0 = best)
  xingFrame[offset++] = 0x00;
  xingFrame[offset++] = 0x00;
  xingFrame[offset++] = 0x00;
  xingFrame[offset++] = 0x00;
  return xingFrame;
}
async function safeReadJson(res) {
  const txt = await res.text();
  try {
    return JSON.parse(txt);
  } catch  {
    return {
      raw: txt
    };
  }
}
// ---------- handler ----------
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("{}");
  // Authentication: internal call (shared secret, body userId trusted)
  // OR verified user JWT (body userId ignored)
  const internal = isInternalCall(req);
  const jwtUserId = internal ? null : await getVerifiedUserId(req);
  if (!internal && !jwtUserId) {
    return cors(JSON.stringify({
      error: 'Unauthorized'
    }), 401);
  }
  let podcastId; // Save for error handler (only set once the caller may touch it)
  try {
    const requestBody = await req.json();
    const { scriptLines, speed = 1.0 } = requestBody;
    const userId = internal ? (typeof requestBody.userId === 'string' ? requestBody.userId : null) : jwtUserId;
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseServiceKey) {
      return cors(JSON.stringify({
        error: "Missing Supabase environment variables"
      }), 500);
    }
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    if (!userId) {
      return cors(JSON.stringify({ error: 'User authentication required' }), 401);
    }

    // A user JWT may only act on its own podcast
    if (!internal && requestBody.podcastId) {
      const { data: owned } = await supabase.from('podcasts').select('user_id').eq('id', requestBody.podcastId).single();
      if (!owned || owned.user_id !== userId) {
        return cors(JSON.stringify({ error: 'Forbidden' }), 403);
      }
    }
    podcastId = requestBody.podcastId;

    // Check if user has minimum credits before processing
    const { data: creditCheck, error: creditCheckError } = await supabase
      .rpc('check_min_credits', { p_user_id: userId, p_minimum: 10 });

    if (creditCheckError) {
      console.error('[PODCAST-AUDIO] Credit check failed:', creditCheckError);
      return cors(JSON.stringify({ error: 'Failed to check credit balance' }), 500);
    }

    if (!creditCheck.has_credits) {
      return cors(JSON.stringify({
        error: 'insufficient_credits',
        message: 'You need at least 10 credits to generate podcast audio. Watch an ad to earn more credits.',
        balance: creditCheck.balance
      }), 402);
    }

    // CLAIM JOB FIRST - before any expensive TTS operations
    if (podcastId) {
      const { data: claimedJob, error: claimError } = await supabase.from('podcasts').update({
        status: 'audio_generating'
      }).eq('id', podcastId).eq('status', 'script_complete').select().single();
      if (claimError || !claimedJob) {
        console.log('Audio job already claimed or invalid status, exiting');
        return cors(JSON.stringify({
          error: 'Job already being processed'
        }), 409);
      }
      console.log('Successfully claimed audio generation job');
    }
    if (!scriptLines || !Array.isArray(scriptLines) || scriptLines.length === 0) {
      return cors(JSON.stringify({
        error: "scriptLines array is required for audio generation"
      }), 400);
    }
    if (!userId) return cors(JSON.stringify({
      error: "Missing userId"
    }), 400);
    const validSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
    const apiKey = Deno.env.get("DEEPINFRA_API_TOKEN");
    if (!apiKey) {
      return cors(JSON.stringify({
        error: "Missing DEEPINFRA_API_TOKEN"
      }), 500);
    }
    console.log(`Processing ${scriptLines.length} script lines for TTS`);
    const segments = [];
    let lastSpeaker = null;
    let totalDuration = 0;
    let fmt = null;
    let totalCost = 0; // Track aggregated cost
    for (const line of scriptLines){
      if (!line?.text || !line.text.trim()) continue;
      const resp = await fetch("https://api.deepinfra.com/v1/inference/hexgrad/Kokoro-82M", {
        method: "POST",
        headers: {
          "Authorization": `bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          text: line.text.trim(),
          preset_voice: Array.isArray(line.voice) ? line.voice : [
            line.voice
          ],
          speed: validSpeed,
          output_format: "mp3",
          sample_rate: 24000,
          return_timestamps: true
        })
      });
      const result = await safeReadJson(resp);
      if (!resp.ok) throw new Error(result.error || result.raw || "TTS generation failed");
      if (!result.audio || typeof result.audio !== "string") throw new Error("No audio data received from TTS");

      // Accumulate cost from DeepInfra response
      const lineCost = extractDeepInfraCost(result);
      totalCost += lineCost;
      let audioData = result.audio;
      if (audioData.startsWith("data:")) {
        const i = audioData.indexOf(",");
        if (i >= 0) audioData = audioData.slice(i + 1);
      }
      const mp3Data = b64ToU8(audioData);
      if (!fmt) fmt = {
        sampleRate: 24000,
        channels: 1,
        format: 'mp3'
      };
      let segDuration = 0;
      if (Array.isArray(result.words) && result.words.length) {
        const ends = result.words.map((w)=>typeof w?.end === "number" ? w.end : 0);
        segDuration = Math.max(0, ...ends);
      }
      if (!segDuration || !Number.isFinite(segDuration)) {
        const wc = line.text.trim().split(/\s+/).length;
        segDuration = wc / 150 * 60 / validSpeed;
      }
      if (lastSpeaker !== null && lastSpeaker !== line.speaker) totalDuration += 0.5;
      lastSpeaker = line.speaker;
      segments.push({
        mp3Data,
        speaker: line.speaker,
        voice: line.voice,
        text: line.text,
        duration: segDuration
      });
      totalDuration += segDuration;
    }
    if (!fmt || segments.length === 0) return cors(JSON.stringify({
      error: "No audio segments generated"
    }), 500);
    // Concatenate MP3 segments - strip ALL tags, keep only pure frames
    const mp3Buffers = [];
    console.log(`Starting concatenation of ${segments.length} segments...`);
    for(let i = 0; i < segments.length; i++){
      const s = segments[i];
      const beforeSize = s.mp3Data.length;
      const cleaned = cleanMp3SegmentToFrames(s.mp3Data, /*keepLeadingId3=*/ false, /*isFirstSegment=*/ i === 0);
      const afterSize = cleaned.length;
      if (afterSize === 0) {
        console.error(`Segment ${i} resulted in 0 bytes! Original size: ${beforeSize}`);
      }
      if (i === 0) {
        console.log(`First segment: ${beforeSize} bytes → ${afterSize} bytes (removed ${beforeSize - afterSize} bytes)`);
      }
      if (cleaned.length) mp3Buffers.push(cleaned);
    }
    const totalBytes = mp3Buffers.reduce((n, b)=>n + b.length, 0);
    console.log(`Total segments concatenated: ${mp3Buffers.length}/${segments.length}, total bytes: ${totalBytes}`);
    if (totalBytes === 0) {
      throw new Error("MP3 concatenation resulted in 0 bytes - frame detection may have failed. Check logs for details.");
    }
    // Flatten into single Uint8Array
    const merged = new Uint8Array(totalBytes);
    {
      let off = 0;
      for (const chunk of mp3Buffers){
        merged.set(chunk, off);
        off += chunk.length;
      }
    }
    // Debug: Check first 16 bytes (should start with MPEG sync: 0xff 0xf?)
    console.log("First 16 bytes (before VBR header):", Array.from(merged.slice(0, 16)).map((b)=>b.toString(16).padStart(2, "0")).join(" "));
    // Count total frames for VBR header
    const frameStats = countMp3Frames(merged);
    console.log(`📊 Frame count: ${frameStats.frameCount} frames, ${frameStats.totalBytes} bytes`);
    // Build Xing VBR header for accurate duration
    const xingHeader = buildXingHeader(frameStats.frameCount, frameStats.totalBytes + 140, fmt.sampleRate, fmt.channels === 1 // isMono
    );
    console.log(`✅ Built Xing VBR header: ${xingHeader.length} bytes`);
    // Prepend VBR header to merged MP3 data
    const finalMp3 = new Uint8Array(xingHeader.length + merged.length);
    finalMp3.set(xingHeader, 0);
    finalMp3.set(merged, xingHeader.length);
    console.log("First 16 bytes (with VBR header):", Array.from(finalMp3.slice(0, 16)).map((b)=>b.toString(16).padStart(2, "0")).join(" "));
    const mp3Blob = new Blob([
      finalMp3
    ], {
      type: "audio/mpeg"
    });
    // Check file size and warn if approaching limits
    const fileSizeMB = (mp3Blob.size / 1024 / 1024).toFixed(2);
    const fileSizeNum = parseFloat(fileSizeMB);
    console.log(`📊 Final audio file: ${fileSizeMB} MB (24kHz MP3 @ native encoding)`);
    // Free tier limit is 50 MB per file - MP3 should be ~10x smaller than WAV
    if (fileSizeNum > 50) {
      throw new Error(`Audio file too large (${fileSizeMB} MB). Maximum is 50 MB on free tier. Consider shortening the podcast or upgrading to Pro.`);
    }
    if (fileSizeNum > 45) {
      console.warn(`⚠️ Audio file approaching size limit: ${fileSizeMB} MB / 50 MB`);
    }
    const fileName = `${userId}/podcasts/podcast_${Date.now()}.mp3`;
    const { error: uploadErr } = await supabase.storage.from("alma-uploads").upload(fileName, mp3Blob, {
      contentType: "audio/mpeg",
      upsert: true
    });
    if (uploadErr) throw uploadErr;
    const { data: publicUrlData } = supabase.storage.from("alma-uploads").getPublicUrl(fileName);
    const publicUrl = publicUrlData.publicUrl;
    // Duration from total segment durations (more accurate for MP3)
    const durationSeconds = totalDuration;
    const audioResult = {
      filename: fileName,
      format: 'mp3',
      duration: Math.round(durationSeconds),
      segments: segments.length,
      voiceCount: 2,
      hostVoice: 'af_heart+am_michael',
      hostVoices: [
        'af_heart',
        'am_michael'
      ],
      expertVoice: 'af_heart',
      speed: validSpeed,
      sampleRate: fmt.sampleRate,
      channels: fmt.channels,
      audioSegments: segments.map((segment, i)=>({
          speaker: segment.speaker,
          voice: segment.voice,
          duration: segment.duration,
          segmentIndex: i,
          textPreview: segment.text.substring(0, 100)
        }))
    };
    // Log aggregated TTS cost
    if (userId && totalCost > 0) {
      await logCost({
        userId,
        eventType: 'podcast_audio',
        provider: 'deepinfra',
        model: 'hexgrad/Kokoro-82M',
        costDollars: totalCost,
        metadata: {
          podcast_id: podcastId,
          script_lines_count: scriptLines.length,
          duration_seconds: Math.round(durationSeconds),
          segments_count: segments.length
        }
      });
    }

    // Deduct credits from user balance
    if (userId && totalCost > 0) {
      const { data: deductResult, error: deductError } = await supabase.rpc(
        'deduct_credits_internal',
        {
          p_user_id: userId,
          p_cost_dollars: totalCost,
          p_action_type: 'podcast_audio'
        }
      );

      if (deductError) {
        console.error('[PODCAST-AUDIO] Failed to deduct credits:', deductError);
        return cors(JSON.stringify({ error: 'Failed to process credit deduction' }), 500);
      }

      if (!deductResult?.success) {
        return cors(JSON.stringify({
          error: 'credit_deduction_failed',
          message: 'Failed to deduct credits'
        }), 500);
      }

      console.log('[PODCAST-AUDIO] Credits deducted successfully, new balance:', deductResult.new_balance);
    }

    // If podcastId provided, save final results
    if (podcastId) {
      // Save final results and mark complete
      await supabase.from('podcasts').update({
        audio_url: fileName,
        duration_seconds: Math.round(durationSeconds),
        status: 'complete'
      }).eq('id', podcastId);
      console.log('Podcast generation completed successfully');

      // Increment podcasts_generated counter
      try {
        const { data: incrementResult, error: incrementError } = await supabase.rpc('increment_usage', {
          p_user_id: userId,
          p_feature: 'podcasts_generated'
        });

        if (incrementError) {
          console.error('[PODCAST-AUDIO] Failed to increment podcast counter:', incrementError);
        } else if (incrementResult) {
          console.log('[PODCAST-AUDIO] Podcast counter incremented');
        } else {
          console.warn('[PODCAST-AUDIO] Podcast limit reached (counter not incremented)');
        }
      } catch (error) {
        console.error('[PODCAST-AUDIO] Error incrementing podcast counter:', error);
        // Don't fail the completion if tracking fails
      }
    }
    return cors(JSON.stringify(audioResult));
  } catch (error) {
    console.error('2-person podcast audio generation error:', error);
    // If podcastId provided, mark as failed
    if (podcastId) {
      try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        if (supabaseUrl && supabaseServiceKey) {
          const supabase = createClient(supabaseUrl, supabaseServiceKey);
          await supabase.from('podcasts').update({
            status: 'failed_audio',
            error_internal: `Audio generation error: ${String(error)}`
          }).eq('id', podcastId);
        }
      } catch (callbackError) {
        console.error('Failed to update error status:', callbackError);
      }
    }
    return cors(JSON.stringify({
      error: `Failed to generate 2-person podcast audio: ${String(error)}`
    }), 500);
  }
});
