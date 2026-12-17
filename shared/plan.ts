import { z } from "zod";

/**
 * Data that Claude extracts from the auction brochure, plus the video script.
 * Every field is required (nullable where it may be missing) so the schema
 * works with strict structured outputs.
 */

export const SCENE_TYPES = [
  "hook", // attention grabber: "تخيّل 27 ملعب كرة قدم"
  "title", // district / property name over aerial image
  "stat", // big animated number (area, price, count) + chips
  "features", // list of highlights (streets, usage, frontage)
  "location", // schematic map with nearby landmarks
  "image", // full-bleed image with a caption
  "brand", // auction name + organizer logos
  "schedule", // start / end date cards + platform
  "contact", // phone numbers + logos
] as const;

export const SceneTypeSchema = z.enum(SCENE_TYPES);
export type SceneType = z.infer<typeof SceneTypeSchema>;

export const DateInfoSchema = z.object({
  dayName: z.string().nullable().describe("اسم اليوم مثل: الأحد"),
  date: z.string().nullable().describe("اليوم والشهر مثل: 3 يناير"),
  year: z.string().nullable(),
  time: z.string().nullable().describe("مثل: الساعة 10:00 صباحًا"),
});
export type DateInfo = z.infer<typeof DateInfoSchema>;

export const AuctionInfoSchema = z.object({
  auctionName: z.string().describe("اسم المزاد كما في الكتيب"),
  propertyType: z.string().nullable().describe("أرض خام، فيلا، مبنى تجاري..."),
  city: z.string().nullable(),
  district: z.string().nullable(),
  totalArea: z.string().nullable().describe("المساحة كما تُعرض، مثل 196,256.68"),
  areaUnit: z.string().nullable().describe("مثل: متر مربع"),
  usage: z.array(z.string()).describe("الاستخدامات: تجاري، سكني..."),
  dimensions: z
    .array(z.object({ side: z.string(), length: z.string() }))
    .describe("أطوال الأضلاع: side مثل شمال/جنوب، length مثل 427.77 م"),
  streets: z.array(z.object({ name: z.string(), width: z.string().nullable() })),
  landmarks: z
    .array(
      z.object({
        name: z.string(),
        kind: z.enum(["road", "metro", "mosque", "mall", "tower", "school", "hospital", "park", "project", "other"]),
        note: z.string().nullable().describe("سطر صغير اختياري مثل: مترو الرياض"),
      }),
    )
    .describe("المعالم والمشاريع القريبة"),
  lots: z.array(z.string()).describe("أرقام أو أسماء الصكوك/القطع إن وجدت"),
  startDate: DateInfoSchema.nullable(),
  endDate: DateInfoSchema.nullable(),
  platform: z.string().nullable().describe("منصة المزاد الإلكترونية"),
  organizer: z.string().nullable().describe("الجهة المنظمة / الشركة العقارية"),
  supervisor: z.string().nullable().describe("الجهة المشرفة مثل مركز الإسناد والتصفية"),
  legalNote: z.string().nullable().describe("مثل: بقرار من محكمة التنفيذ"),
  phones: z.array(z.string()),
  website: z.string().nullable(),
});
export type AuctionInfo = z.infer<typeof AuctionInfoSchema>;

export const SceneSchema = z.object({
  type: SceneTypeSchema,
  narration: z.string().describe("نص التعليق الصوتي لهذا المشهد، جملة أو جملتان قصيرتان"),
  kicker: z.string().nullable().describe("سطر صغير أعلى العنوان مثل: مساحة الأرض"),
  headline: z.string().nullable().describe("العنوان الرئيسي على الشاشة، قصير"),
  bigNumber: z.string().nullable().describe("رقم كبير يُعرض بعدّاد متحرك، مثل 196,256.68 أو 27"),
  unit: z.string().nullable().describe("وحدة أو سطر تحت الرقم مثل: متر مربع"),
  chips: z.array(z.string()).describe("وسوم قصيرة تظهر كشارات"),
  imageId: z.string().nullable().describe("معرّف صورة الخلفية من قائمة الصور"),
});
export type Scene = z.infer<typeof SceneSchema>;

export const ImageRoleSchema = z.object({
  id: z.string(),
  role: z.enum(["aerial", "photo", "logo", "map", "plan", "decorative", "other"]),
  description: z.string(),
});
export type ImageRole = z.infer<typeof ImageRoleSchema>;

export const AnalysisSchema = z.object({
  auction: AuctionInfoSchema,
  images: z.array(ImageRoleSchema),
  theme: z.object({
    primary: z.string().describe("لون الخلفية الداكن بصيغة #RRGGBB مستوحى من هوية الكتيب"),
    accent: z.string().describe("لون مميز بصيغة #RRGGBB"),
  }),
  scenes: z.array(SceneSchema),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

/** What the renderer receives (analysis + resolved media + timing). */
export type RenderScene = Scene & {
  durationInFrames: number;
  imageUrl: string | null;
  imageAspect: number; // width / height of the background image (1 when unknown)
  audioUrl: string | null;
};

export type VideoProps = {
  auction: AuctionInfo;
  theme: { primary: string; accent: string };
  logos: string[]; // urls
  scenes: RenderScene[];
  musicUrl: string | null;
  showCaptions: boolean;
};

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
