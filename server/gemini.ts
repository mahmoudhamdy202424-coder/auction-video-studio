import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AnalysisSchema, type Analysis } from "../shared/plan.js";
import { SYSTEM, aiImages, cleanAnalysis, finalPrompt, imageCaption, type AnalyzeOpts } from "./analyze.js";

// Google Gemini API: has a free tier (key from aistudio.google.com, no card needed)
const MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";
const FALLBACK_MODEL = "gemini-2.5-flash";
const API = "https://generativelanguage.googleapis.com/v1beta/models";
// inline request limit is ~20MB; leave room for the images and text
const MAX_INLINE_PDF = 14 * 1024 * 1024;

export class GeminiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

function jsonSchema() {
  const schema = z.toJSONSchema(AnalysisSchema) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}

async function call(model: string, parts: Part[], withSchema: boolean) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const body = {
    system_instruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 32000,
      responseMimeType: "application/json",
      ...(withSchema ? { responseJsonSchema: jsonSchema() } : {}),
    },
  };
  const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new GeminiError(res.status, data?.error?.message || res.statusText);
  return data;
}

function parseReply(data: any): Analysis {
  const cand = data?.candidates?.[0];
  if (!cand) {
    const reason = data?.promptFeedback?.blockReason;
    throw new Error("لم يرجع Gemini أي رد" + (reason ? ` (السبب: ${reason})` : "."));
  }
  if (cand.finishReason === "MAX_TOKENS") throw new Error("انقطع رد Gemini قبل اكتماله. جرّب كتيبًا أصغر.");
  if (cand.finishReason && !["STOP", "MAX_TOKENS"].includes(cand.finishReason))
    throw new Error(`أوقف Gemini الرد (السبب: ${cand.finishReason}).`);
  const text = (cand.content?.parts ?? [])
    .filter((p: any) => typeof p.text === "string" && !p.thought)
    .map((p: any) => p.text)
    .join("");
  const json = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "");
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("تعذّر قراءة رد Gemini كبيانات منظمة. حاول مرة أخرى.");
  }
  const parsed = AnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    console.error(parsed.error.issues.slice(0, 10));
    throw new Error("رد Gemini لا يطابق شكل البيانات المطلوب. حاول مرة أخرى.");
  }
  return parsed.data;
}

export async function analyzeWithGemini(opts: AnalyzeOpts): Promise<Analysis> {
  const parts: Part[] = [];
  const pdf = await fs.readFile(opts.pdfPath);
  if (pdf.length <= MAX_INLINE_PDF) {
    parts.push({ text: "كتيب المزاد (PDF):" });
    parts.push({ inline_data: { mime_type: "application/pdf", data: pdf.toString("base64") } });
  }
  const forAi = aiImages(opts.images);
  for (const img of forAi) {
    const data = (await fs.readFile(path.join(opts.imagesDir, img.thumb))).toString("base64");
    parts.push({ text: imageCaption(img) });
    parts.push({ inline_data: { mime_type: "image/jpeg", data } });
  }
  parts.push({
    text:
      finalPrompt(opts, forAi) +
      "\n\nأرجع كائن JSON واحدًا فقط بالحقول: auction, images, theme, scenes، بدون أي نص قبله أو بعده.",
  });

  let model = MODEL;
  let withSchema = true;
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return cleanAnalysis(parseReply(await call(model, parts, withSchema)), opts.images);
    } catch (e) {
      lastError = e;
      if (e instanceof GeminiError) {
        // model name unknown in this API version: use a known one
        if (e.status === 404 && model !== FALLBACK_MODEL) {
          model = FALLBACK_MODEL;
          continue;
        }
        // schema not accepted: ask for plain JSON and validate it ourselves
        if (e.status === 400 && withSchema && /schema/i.test(e.message)) {
          withSchema = false;
          continue;
        }
        if (e.status === 503 || e.status === 500) {
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        throw e;
      }
      // malformed reply: retry once
      if (attempt >= 1) throw e;
    }
  }
  throw lastError;
}
