import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { VideoProps } from "../shared/plan.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ENTRY = path.join(here, "..", "remotion", "index.ts");

let bundlePromise: Promise<string> | null = null;
function getBundle() {
  if (!bundlePromise) {
    bundlePromise = bundle({ entryPoint: ENTRY }).catch((e) => {
      bundlePromise = null;
      throw e;
    });
  }
  return bundlePromise;
}

/** Warm the webpack bundle at startup so the first render is faster. */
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
  const composition = await selectComposition({ serveUrl, id: "AuctionVideo", inputProps, browserExecutable });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: opts.outFile,
    inputProps,
    browserExecutable,
    crf: 20,
    audioBitrate: "192k",
    concurrency: Number(process.env.RENDER_CONCURRENCY) || null,
    timeoutInMilliseconds: 120_000,
    onProgress: ({ progress }) => opts.onProgress?.(progress),
  });
}
