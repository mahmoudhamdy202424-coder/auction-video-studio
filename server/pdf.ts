import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const RENDER_DPI = 200;
const MAX_PAGES = 40;

export type ExtractedImage = {
  id: string;
  file: string; // file name inside the project's images/ folder
  thumb: string; // small jpeg used for the AI and the UI
  page: number;
  width: number;
  height: number;
  /**
   * crop  = photo region cut from the rendered page (keeps vector overlays such
   *         as plot outlines, dimensions and labels drawn on top of the photo)
   * photo = raw embedded color photo
   * page  = the full page
   * upload = added by the user
   */
  source: "crop" | "photo" | "page" | "upload";
};

async function probeSize(file: string): Promise<{ width: number; height: number }> {
  const { stdout } = await run("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height", "-of", "csv=p=0", file,
  ]);
  const [w, h] = stdout.trim().split(",").map(Number);
  return { width: w || 0, height: h || 0 };
}

export async function makeThumb(src: string, dst: string, max = 640) {
  await run("ffmpeg", [
    "-v", "error", "-y", "-i", src,
    "-vf", `scale='min(${max},iw)':'min(${max},ih)':force_original_aspect_ratio=decrease`,
    "-q:v", "4", dst,
  ]);
}

async function ffmpegCrop(src: string, dst: string, x: number, y: number, w: number, h: number) {
  await run("ffmpeg", ["-v", "error", "-y", "-i", src, "-vf", `crop=${w}:${h}:${x}:${y}`, "-q:v", "2", dst]);
}

/** Removes white page margins around a cropped photo (negate + cropdetect). */
async function trimWhite(file: string): Promise<{ width: number; height: number }> {
  const { stderr } = await run("ffmpeg", ["-i", file, "-vf", "negate,cropdetect=limit=30:round=2:reset=0:skip=0", "-f", "null", "-"], {
    maxBuffer: 1e7,
  });
  const all = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  const before = await probeSize(file);
  const m = all.at(-1);
  if (m) {
    const [w, h, x, y] = m.slice(1).map(Number);
    const big = w >= before.width * 0.5 && h >= before.height * 0.5;
    const changed = w < before.width - 8 || h < before.height - 8;
    if (big && changed) {
      const tmp = file.replace(/\.jpg$/, "_trim.jpg");
      await ffmpegCrop(file, tmp, x, y, w, h);
      await fs.rename(tmp, file);
      return { width: w, height: h };
    }
  }
  return before;
}

/** Text with Arabic presentation forms normalized to regular letters. */
export async function extractText(pdf: string): Promise<string> {
  const { stdout } = await run("pdftotext", ["-layout", "-enc", "UTF-8", pdf, "-"], {
    maxBuffer: 50 * 1024 * 1024,
  });
  return stdout.normalize("NFKC");
}

export async function pageCount(pdf: string): Promise<number> {
  const { stdout } = await run("pdfinfo", [pdf]);
  const m = stdout.match(/Pages:\s+(\d+)/);
  return m ? Number(m[1]) : 0;
}

type Box = { page: number; top: number; left: number; width: number; height: number };

/** Image placements per page from pdftohtml's XML output. */
async function imagePlacements(pdf: string, tmp: string, lastPage: number) {
  await run("pdftohtml", ["-xml", "-q", "-l", String(lastPage), pdf, path.join(tmp, "x")], { maxBuffer: 1e8 });
  const xml = await fs.readFile(path.join(tmp, "x.xml"), "utf8");
  const pages = new Map<number, { width: number; height: number; boxes: Box[] }>();
  const pageRe = /<page number="(\d+)"[^>]*height="(\d+)" width="(\d+)">([\s\S]*?)<\/page>/g;
  let m: RegExpExecArray | null;
  while ((m = pageRe.exec(xml))) {
    const page = Number(m[1]);
    const boxes: Box[] = [];
    const imgRe = /<image top="(-?\d+)" left="(-?\d+)" width="(\d+)" height="(\d+)"/g;
    let im: RegExpExecArray | null;
    while ((im = imgRe.exec(m[4]))) {
      boxes.push({ page, top: +im[1], left: +im[2], width: +im[3], height: +im[4] });
    }
    pages.set(page, { width: Number(m[3]), height: Number(m[2]), boxes });
  }
  return pages;
}

/**
 * Pulls the visuals out of the brochure:
 *  - photo regions cropped from high-res page renders (with overlays)
 *  - raw embedded color photos
 *  - every full page
 */
export async function extractImages(pdf: string, outDir: string): Promise<ExtractedImage[]> {
  const tmp = path.join(outDir, "_tmp");
  await fs.mkdir(tmp, { recursive: true });
  const result: ExtractedImage[] = [];
  const pages = Math.min(await pageCount(pdf), MAX_PAGES);

  await run("pdftoppm", ["-jpeg", "-jpegopt", "quality=92", "-r", String(RENDER_DPI), "-l", String(pages), pdf, path.join(tmp, "page")], {
    maxBuffer: 1e8,
  });
  const renders = new Map<number, string>();
  for (const f of await fs.readdir(tmp)) {
    const mm = f.match(/^page-0*(\d+)\.jpg$/);
    if (mm) renders.set(Number(mm[1]), path.join(tmp, f));
  }

  // 1) photo regions cropped from the page renders
  let placements = new Map<number, { width: number; height: number; boxes: Box[] }>();
  try {
    placements = await imagePlacements(pdf, tmp, pages);
  } catch {
    /* pdftohtml failed: fall back to embedded images + pages */
  }
  let cropNo = 0;
  for (const [page, info] of [...placements.entries()].sort((a, b) => a[0] - b[0])) {
    const render = renders.get(page);
    if (!render) continue;
    const { width: rw, height: rh } = await probeSize(render);
    const k = rw / info.width;
    const pageArea = info.width * info.height;
    const seen: Box[] = [];
    for (const b of info.boxes) {
      // clip to page
      const left = Math.max(0, b.left), top = Math.max(0, b.top);
      const right = Math.min(info.width, b.left + b.width), bottom = Math.min(info.height, b.top + b.height);
      const w = right - left, h = bottom - top;
      if (w <= 0 || h <= 0) continue;
      if (w * h < pageArea * 0.06 || w < info.width * 0.2) continue; // icons, masks
      if (w * h > pageArea * 0.97) continue; // full-page background = same as page render
      const dup = seen.some(
        (s) => Math.abs(s.left - left) < 12 && Math.abs(s.top - top) < 12 && Math.abs(s.width - w) < 12 && Math.abs(s.height - h) < 12,
      );
      if (dup) continue;
      seen.push({ page, left, top, width: w, height: h });
      const id = `crop${++cropNo}`;
      const file = `${id}.jpg`;
      const cw = Math.floor((w * k) / 2) * 2, ch = Math.floor((h * k) / 2) * 2;
      await ffmpegCrop(render, path.join(outDir, file), Math.round(left * k), Math.round(top * k), cw, ch);
      const size = await trimWhite(path.join(outDir, file));
      const thumb = `${id}_t.jpg`;
      await makeThumb(path.join(outDir, file), path.join(outDir, thumb));
      result.push({ id, file, thumb, page, ...size, source: "crop" });
    }
  }

  // 2) raw embedded color photos (large ones only)
  try {
    const { stdout } = await run("pdfimages", ["-list", "-l", String(pages), pdf], { maxBuffer: 1e8 });
    const rows = stdout.split("\n").slice(2).map((l) => l.trim().split(/\s+/));
    // columns: page num type width height color comp bpc enc ...
    const wanted = new Set<number>();
    for (const r of rows) {
      if (r.length < 9 || r[2] !== "image") continue;
      const w = +r[3], h = +r[4], comp = +r[6];
      if (comp >= 3 && w >= 500 && h >= 300) wanted.add(+r[1]);
    }
    if (wanted.size) {
      await run("pdfimages", ["-j", "-png", "-p", "-l", String(pages), pdf, path.join(tmp, "img")], { maxBuffer: 1e8 });
      const files = (await fs.readdir(tmp)).filter((f) => f.startsWith("img-")).sort();
      let photoNo = 0;
      for (const f of files) {
        const mm = f.match(/^img-(\d+)-(\d+)\.(jpg|png)$/);
        if (!mm || !wanted.has(Number(mm[2]))) continue;
        const id = `photo${++photoNo}`;
        const file = `${id}.${mm[3]}`;
        await fs.rename(path.join(tmp, f), path.join(outDir, file));
        const { width, height } = await probeSize(path.join(outDir, file));
        const thumb = `${id}_t.jpg`;
        await makeThumb(path.join(outDir, file), path.join(outDir, thumb));
        result.push({ id, file, thumb, page: Number(mm[1]), width, height, source: "photo" });
      }
    }
  } catch {
    /* ignore */
  }

  // 3) full pages
  for (const [page, render] of [...renders.entries()].sort((a, b) => a[0] - b[0])) {
    const id = `page${page}`;
    const file = `${id}.jpg`;
    await run("ffmpeg", ["-v", "error", "-y", "-i", render, "-vf", "scale='min(1600,iw)':-2", "-q:v", "3", path.join(outDir, file)]);
    const { width, height } = await probeSize(path.join(outDir, file));
    const thumb = `${id}_t.jpg`;
    await makeThumb(path.join(outDir, file), path.join(outDir, thumb));
    result.push({ id, file, thumb, page, width, height, source: "page" });
  }

  await fs.rm(tmp, { recursive: true, force: true });
  return result;
}
