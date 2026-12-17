import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { VideoProps } from "../shared/plan.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, "..");
const ENTRY = path.join(ROOT, "remotion", "index.ts");
// Prebuilt bundle (npm run bundle). Using it avoids running webpack on the
// server, which matters a lot on small (512 MB) instances.
const PREBUILT = path.join(ROOT, "build");

// Lower-resource settings for small servers (e.g. Render's free plan):
//   RENDER_SCALE=0.5 renders 540x960 instead of 1080x1920
//   RENDER_CONCURRENCY=1 renders one frame at a time
const SCALE = Math.min(1, Math.max(0.25, Number(process.env.RENDER_SCALE) || 1));
const CONCURRENCY = Number(process.env.RENDER_CONCURRENCY) || null;
const LOW_MEMORY = SCALE < 1 || CONCURRENCY === 1;

let bundlePromise: Promise<string> | null = null;
function getBundle() {
  if (!bundlePromise) {
    if (fs.existsSync(path.join(PREBUILT, "index.html")) && process.env.REMOTION_LIVE_BUNDLE !== "1") {
      bundlePromise = Promise.resolve(PREBUILT);
    } else {
      // dev: bundle the template on the fly (picks up template edits on restart)
      bundlePromise = import("@remotion/bundler")
        .then(({ bundle }) => bundle({ entryPoint: ENTRY }))
        .catch((e) => {
          bundlePromise = null;
          throw e;
        });
    }
  }
  return bundlePromise;
}

/** Prepare the template bundle at startup so the first render is faster. */
export function warmBundle() {
  getBundle().catch((e) => console.error("Remotion bundle failed:", e));
}

export async function renderVideo(opts: {
  props: VideoProps;
  outFile: string;
  onProgress?: (p: number) => void;
}) {
  const serveUrl = await getBundle();
  const browserExecutable = process.env.REMOTION_BROWSER || null;
  const inputProps = opts.props as unknown as Record<string, unknown>;
  const chromiumOptions = LOW_MEMORY ? { gl: "swiftshader" as const } : {};
  const composition = await selectComposition({ serveUrl, id: "AuctionVideo", inputProps, browserExecutable, chromiumOptions });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: opts.outFile,
    inputProps,
    browserExecutable,
    chromiumOptions,
    scale: SCALE,
    crf: SCALE < 1 ? 23 : 20,
    audioBitrate: "192k",
    concurrency: CONCURRENCY,
    // small CPUs need much more time per frame
    timeoutInMilliseconds: LOW_MEMORY ? 600_000 : 120_000,
    imageFormat: "jpeg",
    // on small servers, encode after capturing instead of in a parallel encoder process
    disallowParallelEncoding: LOW_MEMORY,
    x264Preset: LOW_MEMORY ? "veryfast" : "medium",
    jpegQuality: 85,
    onProgress: ({ progress }) => opts.onProgress?.(progress),
  });
}
