import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { Analysis } from "../shared/plan.js";
import type { ExtractedImage } from "./pdf.js";
import type { VoiceProvider } from "./tts.js";

export const DATA_DIR = path.resolve(process.env.DATA_DIR || "data/projects");

export type Status =
  | "uploaded"
  | "extracting"
  | "analyzing"
  | "ready" // analysis done, waiting for review
  | "voicing"
  | "rendering"
  | "done"
  | "error";

export type Project = {
  id: string;
  name: string;
  createdAt: string;
  status: Status;
  progress: number; // 0..1 for the current step
  message: string;
  error: string | null;
  images: ExtractedImage[];
  logos: string[]; // image ids used as logos
  analysis: Analysis | null;
  settings: {
    voiceProvider: VoiceProvider;
    voice: string;
    rate: string;
    showCaptions: boolean;
    music: string | null; // file name in project dir
  };
  video: string | null; // file name of the last render
};

export const projectDir = (id: string) => path.join(DATA_DIR, id);
export const imagesDir = (id: string) => path.join(DATA_DIR, id, "images");

export async function createProject(name: string): Promise<Project> {
  const id = crypto.randomBytes(6).toString("hex");
  await fs.mkdir(imagesDir(id), { recursive: true });
  const p: Project = {
    id,
    name,
    createdAt: new Date().toISOString(),
    status: "uploaded",
    progress: 0,
    message: "تم رفع الكتيب",
    error: null,
    images: [],
    logos: [],
    analysis: null,
    settings: { voiceProvider: "edge", voice: "ar-SA-HamedNeural", rate: "+0%", showCaptions: false, music: null },
    video: null,
  };
  await saveProject(p);
  return p;
}

// serialize writes per project
const locks = new Map<string, Promise<void>>();
export async function saveProject(p: Project) {
  const prev = locks.get(p.id) ?? Promise.resolve();
  const next = prev.then(async () => {
    const file = path.join(projectDir(p.id), "project.json");
    await fs.writeFile(file + ".tmp", JSON.stringify(p, null, 2));
    await fs.rename(file + ".tmp", file);
  });
  locks.set(p.id, next.catch(() => undefined));
  return next;
}

export async function loadProject(id: string): Promise<Project | null> {
  if (!/^[a-f0-9]{12}$/.test(id)) return null;
  try {
    return JSON.parse(await fs.readFile(path.join(projectDir(id), "project.json"), "utf8"));
  } catch {
    return null;
  }
}

export async function listProjects(): Promise<Project[]> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const ids = await fs.readdir(DATA_DIR);
  const all = await Promise.all(ids.map(loadProject));
  return all.filter((p): p is Project => !!p).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
