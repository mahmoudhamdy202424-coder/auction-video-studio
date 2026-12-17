import React from "react";
import { Composition, continueRender, delayRender } from "remotion";
import "@fontsource/cairo/arabic-400.css";
import "@fontsource/cairo/arabic-600.css";
import "@fontsource/cairo/arabic-700.css";
import "@fontsource/cairo/arabic-800.css";
import "@fontsource/cairo/arabic-900.css";
import "@fontsource/cairo/latin-400.css";
import "@fontsource/cairo/latin-700.css";
import "@fontsource/cairo/latin-900.css";
import { AuctionVideo, totalFrames } from "./AuctionVideo";
import { FPS, HEIGHT, WIDTH, type VideoProps } from "../shared/plan";
import { sampleProps } from "./sample";

// wait for the Arabic font before any frame is captured
const fontHandle = delayRender("fonts");
Promise.all(
  [400, 600, 700, 800, 900].map((w) => document.fonts.load(`${w} 64px Cairo`, "مزاد 123")),
)
  .catch(() => undefined)
  .then(() => continueRender(fontHandle));

export const Root: React.FC = () => (
  <Composition
    id="AuctionVideo"
    component={AuctionVideo as unknown as React.FC<Record<string, unknown>>}
    width={WIDTH}
    height={HEIGHT}
    fps={FPS}
    durationInFrames={300}
    defaultProps={sampleProps as unknown as Record<string, unknown>}
    calculateMetadata={({ props }) => ({ durationInFrames: totalFrames(props as unknown as VideoProps) })}
  />
);
