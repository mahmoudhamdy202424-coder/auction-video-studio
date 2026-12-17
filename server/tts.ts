import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { HttpsProxyAgent } from "https-proxy-agent";

const run = promisify(execFile);

export type VoiceProvider = "edge" | "elevenlabs" | "none";

export const EDGE_VOICES = [
  { id: "ar-SA-HamedNeural", label: "حامد — سعودي (رجل)" },
  { id: "ar-SA-ZariyahNeural", label: "زارية — سعودية (امرأة)" },
  { id: "ar-AE-HamdanNeural", label: "حمدان — إماراتي (رجل)" },
  { id: "ar-EG-ShakirNeural", label: "شاكر — مصري (رجل)" },
  { id: "ar-EG-SalmaNeural", label: "سلمى — مصرية (امرأة)" },
];

export async function audioDuration(file: string): Promise<number> {
  const { stdout } = await run("ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file,
  ]);
  return Number(stdout.trim()) || 0;
}

async function edgeTts(text: string, voice: string, rate: string, outFile: string) {
  // WebSockets ignore HTTPS_PROXY by default, so pass the proxy explicitly when one is set
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const tts = new MsEdgeTTS(proxy ? { agent: new HttpsProxyAgent(proxy) } : undefined);
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
  const dir = path.join(path.dirname(outFile), `_edge_${path.basename(outFile)}`);
  await fs.mkdir(dir, { recursive: true });
  try {
    const { audioFilePath } = await tts.toFile(dir, text, { rate });
    await fs.rename(audioFilePath, outFile);
  } finally {
    tts.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function elevenLabsTts(text: string, voiceId: string, outFile: string) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY غير مضبوط");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      text,
      model_id: process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
      voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.3 },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`);
  await fs.writeFile(outFile, Buffer.from(await res.arrayBuffer()));
}

/** Generates one mp3 per scene. Returns duration in seconds (0 when skipped). */
export async function synthesize(opts: {
  provider: VoiceProvider;
  voice: string;
  rate?: string; // edge only, e.g. "+5%"
  text: string;
  outFile: string;
}): Promise<number> {
  const text = opts.text.trim();
  if (opts.provider === "none" || !text) return 0;
  if (opts.provider === "edge") await edgeTts(text, opts.voice, opts.rate || "+0%", opts.outFile);
  else await elevenLabsTts(text, opts.voice, opts.outFile);
  await trimSilence(opts.outFile);
  return audioDuration(opts.outFile);
}

/** Cuts leading/trailing silence so scene timing follows the actual speech. */
async function trimSilence(file: string) {
  const tmp = file.replace(/\.mp3$/, "_trim.mp3");
  const edge = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08";
  try {
    await run("ffmpeg", ["-v", "error", "-y", "-i", file, "-af", `${edge},areverse,${edge},areverse`, "-b:a", "128k", tmp]);
    if ((await audioDuration(tmp)) > 0.3) await fs.rename(tmp, file);
    else await fs.rm(tmp, { force: true });
  } catch {
    await fs.rm(tmp, { force: true });
  }
}

/** Rough reading time for Arabic narration when there is no voice-over. */
export function estimateSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words / 2.4; // ~144 words per minute
}
