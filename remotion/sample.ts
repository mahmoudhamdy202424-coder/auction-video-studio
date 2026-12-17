import { sampleAnalysis } from "../shared/sample-analysis";
import { FPS, type VideoProps } from "../shared/plan";

// Studio preview props (no media). The server builds real props per project.
export const sampleProps: VideoProps = {
  auction: sampleAnalysis.auction,
  theme: sampleAnalysis.theme,
  logos: [],
  musicUrl: null,
  showCaptions: false,
  scenes: sampleAnalysis.scenes.map((s) => ({
    ...s,
    durationInFrames: Math.round(5 * FPS),
    imageUrl: null,
    imageAspect: 1,
    audioUrl: null,
  })),
};
