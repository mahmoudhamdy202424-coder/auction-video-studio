import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { extractImages, extractText } from "./pdf.js";
import { aiName, analyzeBrochure } from "./analyze.js";
import { GeminiError } from "./gemini.js";
import { audioDuration, estimateSeconds, synthesize } from "./tts.js";
import { renderVideo } from "./render.js";
import { imagesDir, projectDir, saveProject, type Project } from "./store.js";
import { FPS, type VideoProps } from "../shared/plan.js";
import { RENDER_TOKEN } from "./auth.js";

export const PORT = Number(process.env.PORT) || 3000;
// the renderer (headless Chrome in this server) loads media from here
const BASE = process.env.INTERNAL_BASE_URL || `http://127.0.0.1:${PORT}`;
const running = new Set<string>();

export const isBusy = (id: string) => running.has(id);

async function guard(p: Project, fn: () => Promise<void>) {
  if (running.has(p.id)) throw new Error("المشروع قيد المعالجة حاليًا");
  running.add(p.id);
  try {
    await fn();
  } catch (e) {
    console.error(e);
    p.status = "error";
    p.error = describeError(e);
    p.message = "حدث خطأ";
    await saveProject(p);
  } finally {
    running.delete(p.id);
  }
}

function describeError(e: unknown): string {
  if (e instanceof GeminiError) {
    if (e.status === 400 && /api key/i.test(e.message)) return "مفتاح Gemini API غير صالح (GEMINI_API_KEY).";
    if (e.status === 403) return "مفتاح Gemini API لا يملك صلاحية لهذا النموذج أو الخدمة غير مفعّلة: " + e.message;
    if (e.status === 429) return "تم تجاوز حد الاستخدام في Gemini API (الحد اليومي أو بالدقيقة)، حاول بعد قليل.";
    return `خطأ من Gemini API (${e.status}): ${e.message}`;
  }
  if (e instanceof Anthropic.AuthenticationError) return "مفتاح Claude API غير صالح أو غير مضبوط (ANTHROPIC_API_KEY).";
  if (e instanceof Anthropic.RateLimitError) return "تم تجاوز حد الاستخدام في Claude API، حاول بعد قليل.";
  if (e instanceof Anthropic.APIError) return `خطأ من Claude API (${e.status}): ${e.message}`;
  if (e instanceof Error && /Could not resolve authentication|apiKey|authToken/i.test(e.message))
    return "لم يتم ضبط مفتاح للذكاء الاصطناعي. أضف GEMINI_API_KEY أو ANTHROPIC_API_KEY، أو استخدم السيناريو التجريبي.";
  return e instanceof Error ? e.message : String(e);
}

/** Step 1+2: extract media/text from the brochure, then let Claude analyze it. */
export function startAnalysis(p: Project, notes?: string, skipExtract = false) {
  return guard(p, async () => {
    const pdf = path.join(projectDir(p.id), "brochure.pdf");
    if (!skipExtract || p.images.length === 0) {
      p.status = "extracting";
      p.message = "جاري استخراج الصور والنصوص من الكتيب...";
      p.error = null;
      await saveProject(p);
      const keepUploads = p.images.filter((i) => i.source === "upload");
      p.images = [...(await extractImages(pdf, imagesDir(p.id))), ...keepUploads];
      await fs.writeFile(path.join(projectDir(p.id), "text.txt"), await extractText(pdf));
    }
    p.status = "analyzing";
    p.message = `${aiName()} يحلل الكتيب ويكتب السيناريو...`;
    p.error = null;
    await saveProject(p);
    const text = await fs.readFile(path.join(projectDir(p.id), "text.txt"), "utf8");
    const analysis = await analyzeBrochure({ pdfPath: pdf, text, images: p.images, imagesDir: imagesDir(p.id), extraNotes: notes });
    p.analysis = analysis;
    p.logos = analysis.images.filter((i) => i.role === "logo").map((i) => i.id).slice(0, 3);
    p.status = "ready";
    p.message = "السيناريو جاهز للمراجعة";
    await saveProject(p);
  });
}

/** Only extraction (used by the demo/sample script flow). */
export function startExtractOnly(p: Project, after: (p: Project) => void) {
  return guard(p, async () => {
    const pdf = path.join(projectDir(p.id), "brochure.pdf");
    p.status = "extracting";
    p.message = "جاري استخراج الصور والنصوص من الكتيب...";
    await saveProject(p);
    p.images = await extractImages(pdf, imagesDir(p.id));
    await fs.writeFile(path.join(projectDir(p.id), "text.txt"), await extractText(pdf));
    after(p);
    p.status = "ready";
    p.message = "السيناريو جاهز للمراجعة";
    await saveProject(p);
  });
}

const url = (p: Project, rel: string) => `${BASE}/files/${p.id}/${rel}?k=${RENDER_TOKEN}`;

/** Step 3+4: voice-over per scene, then render the mp4. */
export function startRender(p: Project) {
  return guard(p, async () => {
    const a = p.analysis;
    if (!a || a.scenes.length === 0) throw new Error("لا يوجد سيناريو لإنشاء الفيديو");
    const audioDir = path.join(projectDir(p.id), "audio");
    await fs.mkdir(audioDir, { recursive: true });
    p.status = "voicing";
    p.error = null;
    p.progress = 0;
    p.message = "جاري إنشاء التعليق الصوتي...";
    await saveProject(p);

    const byId = new Map(p.images.map((i) => [i.id, i]));
    const scenes: VideoProps["scenes"] = [];
    for (let i = 0; i < a.scenes.length; i++) {
      const s = a.scenes[i];
      let seconds = 0;
      let audioUrl: string | null = null;
      if (p.settings.voiceProvider !== "none" && s.narration.trim()) {
        const key = crypto
          .createHash("md5")
          .update([p.settings.voiceProvider, p.settings.voice, p.settings.rate, s.narration].join("|"))
          .digest("hex")
          .slice(0, 12);
        const file = path.join(audioDir, `${key}.mp3`);
        try {
          await fs.access(file);
          seconds = await audioDuration(file);
        } catch {
          seconds = await synthesize({
            provider: p.settings.voiceProvider,
            voice: p.settings.voice,
            rate: p.settings.rate,
            text: s.narration,
            outFile: file,
          });
        }
        audioUrl = url(p, `audio/${key}.mp3`);
      } else {
        seconds = estimateSeconds(s.narration);
      }
      const min = s.type === "location" ? 6 : s.type === "schedule" || s.type === "contact" ? 4.5 : 3.2;
      const total = Math.max(min, seconds + 0.9);
      const img = s.imageId ? byId.get(s.imageId) : undefined;
      scenes.push({
        ...s,
        durationInFrames: Math.round(total * FPS),
        imageUrl: img ? url(p, `images/${img.file}`) : null,
        imageAspect: img && img.height ? img.width / img.height : 1,
        audioUrl,
      });
      p.progress = (i + 1) / a.scenes.length;
      await saveProject(p);
    }

    const props: VideoProps = {
      auction: a.auction,
      theme: a.theme,
      logos: p.logos.map((id) => byId.get(id)).filter(Boolean).map((img) => url(p, `images/${img!.file}`)),
      scenes,
      musicUrl: p.settings.music ? url(p, p.settings.music) : null,
      showCaptions: p.settings.showCaptions,
    };
    await fs.writeFile(path.join(projectDir(p.id), "props.json"), JSON.stringify(props, null, 2));

    p.status = "rendering";
    p.progress = 0;
    p.message = "جاري إنتاج الفيديو...";
    await saveProject(p);
    const outDir = path.join(projectDir(p.id), "out");
    await fs.mkdir(outDir, { recursive: true });
    const name = `video-${Date.now()}.mp4`;
    let last = 0;
    await renderVideo({
      props,
      outFile: path.join(outDir, name),
      onProgress: (prog) => {
        if (prog - last > 0.02 || prog === 1) {
          last = prog;
          p.progress = prog;
          saveProject(p).catch(() => undefined);
        }
      },
    });
    p.video = `out/${name}`;
    p.status = "done";
    p.progress = 1;
    p.message = "الفيديو جاهز";
    await saveProject(p);
  });
}
