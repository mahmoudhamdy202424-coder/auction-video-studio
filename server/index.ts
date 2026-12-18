import "./env.js";
import express from "express";
import multer from "multer";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AnalysisSchema } from "../shared/plan.js";
import { sampleAnalysis } from "../shared/sample-analysis.js";
import { makeThumb } from "./pdf.js";
import { aiName, aiProvider } from "./analyze.js";
import { EDGE_VOICES } from "./tts.js";
import { warmBundle } from "./render.js";
import { authEnabled, loginGet, loginPost, logout, requireAuth } from "./auth.js";
import { PORT, isBusy, startAnalysis, startExtractOnly, startRender } from "./pipeline.js";
import { DATA_DIR, createProject, imagesDir, listProjects, loadProject, projectDir, saveProject } from "./store.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set("trust proxy", 1); // behind the hosting provider's HTTPS proxy
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));

app.get("/healthz", (_req, res) => res.send("ok"));
app.get("/login", loginGet);
app.post("/login", loginPost);
app.get("/logout", logout);
app.use(requireAuth);

const UPLOADS = path.join(DATA_DIR, "..", "_uploads");
const MAX_UPLOAD = 80 * 1024 * 1024;
const multerUpload = multer({ dest: UPLOADS, limits: { fileSize: MAX_UPLOAD } });

// Large files are sent in small chunks first (proxies such as GitHub Codespaces
// reject big request bodies with HTTP 413), then referenced by uploadId.
const UPLOAD_ID = /^[a-z0-9]{16,40}$/;
app.post("/api/uploads", express.raw({ type: "application/octet-stream", limit: "3mb" }), async (req, res) => {
  const id = String(req.headers["x-upload-id"] || "");
  const index = Number(req.headers["x-chunk-index"]);
  if (!UPLOAD_ID.test(id) || !Number.isInteger(index) || index < 0 || !Buffer.isBuffer(req.body))
    return res.status(400).json({ error: "جزء غير صالح من الملف" });
  const file = path.join(UPLOADS, `chunk-${id}`);
  if (index === 0) await fs.writeFile(file, req.body);
  else {
    const size = await fs.stat(file).then((s) => s.size).catch(() => -1);
    if (size < 0) return res.status(400).json({ error: "انقطع رفع الملف، حاول مرة أخرى" });
    if (size + req.body.length > MAX_UPLOAD) {
      await fs.rm(file, { force: true });
      return res.status(413).json({ error: "الملف أكبر من 80 ميجابايت" });
    }
    await fs.appendFile(file, req.body);
  }
  res.json({ ok: true });
});

/** multipart file field, or a file previously sent to /api/uploads (body: uploadId, fileName) */
const upload = {
  single: (field: string): express.RequestHandler[] => [
    multerUpload.single(field),
    async (req, _res, next) => {
      const id = String(req.body?.uploadId || "");
      if (!req.file && UPLOAD_ID.test(id)) {
        const file = path.join(UPLOADS, `chunk-${id}`);
        if (await fs.stat(file).then(() => true).catch(() => false)) {
          // multer gives names as latin1; keep the same convention
          const name = Buffer.from(String(req.body.fileName || "file"), "utf8").toString("latin1");
          req.file = { path: file, originalname: name } as Express.Multer.File;
        }
      }
      next();
    },
  ],
};

app.use(express.static(path.join(here, "..", "public")));
app.use("/fonts", express.static(path.join(here, "..", "node_modules", "@fontsource", "cairo")));

// media files of a project (images, audio, rendered videos, music)
app.use("/files/:id", (req: express.Request<{ id: string }>, res, next) => {
  const rel = decodeURIComponent(req.path).replace(/^\/+/, "");
  if (!/^(images|audio|out)\/[\w.-]+$|^music\.[a-z0-9]+$/.test(rel)) return res.status(404).end();
  res.sendFile(path.join(projectDir(req.params.id), rel), { dotfiles: "deny" }, (err) => err && next());
});

app.get("/api/config", (_req, res) => {
  res.json({
    claude: !!aiProvider(),
    aiName: aiName(),
    auth: authEnabled(),
    elevenlabs: !!process.env.ELEVENLABS_API_KEY,
    edgeVoices: EDGE_VOICES,
    elevenVoice: process.env.ELEVENLABS_VOICE_ID || "",
  });
});

app.get("/api/projects", async (_req, res) => {
  const all = await listProjects();
  res.json(all.map(({ id, name, createdAt, status, video }) => ({ id, name, createdAt, status, video })));
});

app.post("/api/projects", ...upload.single("pdf"), async (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: "أرفق ملف الكتيب بصيغة PDF" });
  const head = Buffer.alloc(5);
  const fh = await fs.open(f.path);
  await fh.read(head, 0, 5, 0);
  await fh.close();
  if (head.toString() !== "%PDF-") {
    await fs.rm(f.path, { force: true });
    return res.status(400).json({ error: "الملف ليس PDF صالحًا" });
  }
  const name = Buffer.from(f.originalname, "latin1").toString("utf8").replace(/\.pdf$/i, "");
  const p = await createProject(name);
  await fs.rename(f.path, path.join(projectDir(p.id), "brochure.pdf"));
  const mode = String(req.body.mode || "ai");
  if (mode === "sample") {
    startExtractOnly(p, (pp) => applySample(pp));
  } else {
    startAnalysis(p, String(req.body.notes || ""));
  }
  res.json({ id: p.id });
});

function applySample(p: Awaited<ReturnType<typeof createProject>>) {
  const a = structuredClone(sampleAnalysis);
  const ids = new Set(p.images.map((i) => i.id));
  for (const s of a.scenes) if (s.imageId && !ids.has(s.imageId)) s.imageId = null;
  p.analysis = a;
}

app.get("/api/projects/:id", async (req, res) => {
  const p = await loadProject(String(req.params.id));
  if (!p) return res.status(404).json({ error: "غير موجود" });
  res.json({ ...p, busy: isBusy(p.id) });
});

app.put("/api/projects/:id", async (req, res) => {
  const p = await loadProject(String(req.params.id));
  if (!p) return res.status(404).json({ error: "غير موجود" });
  if (isBusy(p.id)) return res.status(409).json({ error: "المشروع قيد المعالجة" });
  const body = req.body ?? {};
  if (body.analysis) {
    const parsed = AnalysisSchema.safeParse(body.analysis);
    if (!parsed.success) return res.status(400).json({ error: "بيانات غير صالحة: " + parsed.error.issues[0]?.message });
    p.analysis = parsed.data;
  }
  if (Array.isArray(body.logos)) p.logos = body.logos.filter((x: unknown) => typeof x === "string").slice(0, 3);
  if (body.settings) {
    const s = body.settings;
    if (["edge", "elevenlabs", "none"].includes(s.voiceProvider)) p.settings.voiceProvider = s.voiceProvider;
    if (typeof s.voice === "string") p.settings.voice = s.voice.slice(0, 100);
    if (typeof s.rate === "string" && /^[+-]\d{1,2}%$/.test(s.rate)) p.settings.rate = s.rate;
    if (typeof s.showCaptions === "boolean") p.settings.showCaptions = s.showCaptions;
    if (s.music === null) p.settings.music = null;
  }
  if (p.status === "error" && p.analysis) {
    p.status = "ready";
    p.error = null;
    p.message = "السيناريو جاهز للمراجعة";
  }
  await saveProject(p);
  res.json({ ok: true });
});

app.post("/api/projects/:id/analyze", async (req, res) => {
  const p = await loadProject(String(req.params.id));
  if (!p) return res.status(404).json({ error: "غير موجود" });
  if (isBusy(p.id)) return res.status(409).json({ error: "المشروع قيد المعالجة" });
  if (req.body?.mode === "sample") {
    applySample(p);
    p.status = "ready";
    p.error = null;
    p.message = "تم تحميل السيناريو التجريبي";
    await saveProject(p);
  } else {
    startAnalysis(p, String(req.body?.notes || ""), true);
  }
  res.json({ ok: true });
});

app.post("/api/projects/:id/images", ...upload.single("image"), async (req, res) => {
  const p = await loadProject(String(req.params.id));
  const f = req.file;
  if (!p || !f) return res.status(400).json({ error: "أرفق صورة" });
  if (isBusy(p.id)) return res.status(409).json({ error: "المشروع قيد المعالجة" });
  const ext = (path.extname(f.originalname).toLowerCase().match(/^\.(png|jpe?g|webp)$/) || [".png"])[0];
  const n = p.images.filter((i) => i.source === "upload").length + 1;
  const id = `up${n}_${Date.now().toString(36)}`;
  const file = `${id}${ext}`;
  await fs.rename(f.path, path.join(imagesDir(p.id), file));
  const thumb = `${id}_t.jpg`;
  try {
    await makeThumb(path.join(imagesDir(p.id), file), path.join(imagesDir(p.id), thumb));
  } catch {
    return res.status(400).json({ error: "تعذر قراءة الصورة" });
  }
  const { execFile } = await import("node:child_process");
  const dims = await new Promise<string>((r) =>
    execFile("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.join(imagesDir(p.id), file)], (_e, out) => r(out || "0,0")),
  );
  const [width, height] = dims.trim().split(",").map(Number);
  p.images.push({ id, file, thumb, page: 0, width, height, source: "upload" });
  if (req.body?.asLogo === "1" && p.logos.length < 3) p.logos.push(id);
  await saveProject(p);
  res.json({ id });
});

app.post("/api/projects/:id/music", ...upload.single("music"), async (req, res) => {
  const p = await loadProject(String(req.params.id));
  const f = req.file;
  if (!p || !f) return res.status(400).json({ error: "أرفق ملفًا صوتيًا" });
  const ext = (path.extname(f.originalname).toLowerCase().match(/^\.(mp3|m4a|wav|aac|ogg)$/) || [".mp3"])[0];
  const file = `music${ext}`;
  await fs.rename(f.path, path.join(projectDir(p.id), file));
  p.settings.music = file;
  await saveProject(p);
  res.json({ ok: true });
});

app.post("/api/projects/:id/render", async (req, res) => {
  const p = await loadProject(String(req.params.id));
  if (!p) return res.status(404).json({ error: "غير موجود" });
  if (isBusy(p.id)) return res.status(409).json({ error: "المشروع قيد المعالجة" });
  if (!p.analysis) return res.status(400).json({ error: "لا يوجد سيناريو بعد" });
  startRender(p);
  res.json({ ok: true });
});

app.delete("/api/projects/:id", async (req, res) => {
  const p = await loadProject(String(req.params.id));
  if (!p) return res.status(404).json({ error: "غير موجود" });
  if (isBusy(p.id)) return res.status(409).json({ error: "المشروع قيد المعالجة" });
  await fs.rm(projectDir(p.id), { recursive: true, force: true });
  res.json({ ok: true });
});

await fs.mkdir(DATA_DIR, { recursive: true });
await fs.mkdir(path.join(DATA_DIR, "..", "_uploads"), { recursive: true });
app.listen(PORT, () => {
  console.log(`Auction Video Studio: http://localhost:${PORT}`);
  if (!authEnabled()) console.warn("APP_PASSWORD is not set: the site is open to anyone who can reach it.");
  warmBundle();
});
