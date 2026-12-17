import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import fs from "node:fs/promises";
import path from "node:path";
import { AnalysisSchema, type Analysis } from "../shared/plan.js";
import type { ExtractedImage } from "./pdf.js";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MAX_IMAGES_FOR_AI = 40;
const SOURCE_LABEL = {
  crop: "صورة مقتطعة من الصفحة مع الرسومات فوقها",
  photo: "صورة أصلية مضمنة",
  page: "صفحة كاملة",
  upload: "صورة رفعها المستخدم",
} as const;

const SYSTEM = `أنت مخرج ومسوّق عقاري محترف تصنع فيديوهات ترويجية عمودية (9:16) قصيرة لمزادات العقارات في السعودية،
بأسلوب الموشن جرافيك المستخدم لدى شركات المزادات: لقطات جوية، أرقام كبيرة متحركة، شارات، خريطة للمعالم المحيطة،
ثم اسم المزاد، مواعيد البدء والإغلاق، وأرقام التواصل.

مهمتك:
1) استخرج بيانات المزاد بدقة من الكتيب فقط. لا تخترع أي رقم أو تاريخ أو اسم غير موجود في الكتيب؛ اترك الحقل null أو مصفوفة فارغة.
2) صنّف كل صورة من الصور المرفقة (معرّفها مكتوب قبلها): aerial (تصوير جوي/أرض)، photo، logo (شعار)، map (خريطة)، plan (مخطط)، decorative، other.
3) اكتب سيناريو فيديو من 9 إلى 14 مشهدًا مدته الإجمالية بين 45 و 75 ثانية، بالعربية الفصحى السهلة وبنبرة تسويقية واثقة:
   - ابدأ بمشهد hook يشد الانتباه بمقارنة ملموسة محسوبة بشكل صحيح من البيانات (مثال: المساحة تعادل عدد ملاعب كرة قدم، ملعب كرة القدم ≈ 7,140 م²). اكتب الرقم في bigNumber.
   - ثم title (الحي/المدينة)، ثم stat للمساحة، ثم features (الاستخدام، الشوارع، الواجهات)، ثم location إذا وُجدت معالم، ثم brand، ثم schedule، ثم contact في النهاية.
   - يمكنك تكرار نوع المشهد (مثلاً مشهدان hook أو image) لصنع إيقاع.
   - narration: جملة أو جملتان قصيرتان لكل مشهد (حوالي 5 ثوانٍ قراءة)، تُقرأ بصوت معلّق. اكتب الأرقام بالكلمات فقط إذا كانت صغيرة؛ وإلا اكتبها كما هي.
   - headline/kicker/chips قصيرة جدًا (كلمتان إلى خمس كلمات) لأنها تظهر على الشاشة.
   - imageId: اختر لكل مشهد صورة خلفية مناسبة من الصور (يفضّل aerial/photo ولا تستخدم الشعارات كخلفية). يمكن تكرار الصور. null إن لم تتوفر صورة.
   - مشهد schedule يعتمد على startDate/endDate، ومشهد contact على phones، ومشهد location على landmarks.
4) theme: اقترح لونًا داكنًا للخلفية ولونًا مميزًا متناسقين مع هوية الكتيب (تباين جيد مع النص الأبيض).`;

export async function analyzeBrochure(opts: {
  pdfPath: string;
  text: string;
  images: ExtractedImage[];
  imagesDir: string;
  extraNotes?: string;
}): Promise<Analysis> {
  const client = new Anthropic();
  const pdfData = (await fs.readFile(opts.pdfPath)).toString("base64");

  // embedded images first (photos and logos), then page renders
  const order = { crop: 0, upload: 1, photo: 2, page: 3 } as const;
  const forAi = [...opts.images].sort((a, b) => order[a.source] - order[b.source]).slice(0, MAX_IMAGES_FOR_AI);

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: pdfData },
      title: "كتيب المزاد",
    },
  ];
  for (const img of forAi) {
    const data = (await fs.readFile(path.join(opts.imagesDir, img.thumb))).toString("base64");
    content.push({
      type: "text",
      text: `صورة id=${img.id} (${SOURCE_LABEL[img.source]}، صفحة ${img.page}، ${img.width}x${img.height})`,
    });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
  }
  content.push({
    type: "text",
    text:
      `النص المستخرج من الكتيب (للمساعدة في قراءة الأرقام بدقة):\n<brochure_text>\n${opts.text.slice(0, 60_000)}\n</brochure_text>\n\n` +
      (opts.extraNotes ? `ملاحظات المستخدم: ${opts.extraNotes}\n\n` : "") +
      `حلّل الكتيب واكتب السيناريو وفق التعليمات. معرّفات الصور المتاحة: ${forAi.map((i) => i.id).join(", ")}`,
  });

  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(AnalysisSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("رفض النموذج معالجة هذا الكتيب: " + (response.stop_details?.explanation ?? ""));
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("انقطع رد النموذج قبل اكتماله (max_tokens). جرّب كتيبًا أصغر.");
  }
  const parsed = response.parsed_output;
  if (!parsed) throw new Error("تعذّر قراءة رد النموذج كبيانات منظمة.");

  // keep only image ids that exist
  const valid = new Set(opts.images.map((i) => i.id));
  for (const s of parsed.scenes) if (s.imageId && !valid.has(s.imageId)) s.imageId = null;
  parsed.images = parsed.images.filter((i) => valid.has(i.id));
  return parsed;
}
