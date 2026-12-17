import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { VideoProps } from "../shared/plan";
import { SCENES } from "./scenes";
import { FONT, SceneFade, hexToRgba } from "./ui";

export const OVERLAP = 10; // frames of cross-dissolve between scenes

export function totalFrames(props: VideoProps) {
  const sum = props.scenes.reduce((a, s) => a + s.durationInFrames, 0);
  return Math.max(30, sum - OVERLAP * Math.max(0, props.scenes.length - 1));
}

const Caption: React.FC<{ text: string; duration: number; accent: string; primary: string }> = ({ text, duration, accent, primary }) => {
  const frame = useCurrentFrame();
  const o = Math.min(
    interpolate(frame, [4, 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    interpolate(frame, [duration - 12, duration - 4], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
  );
  return (
    <div style={{ position: "absolute", bottom: 110, left: 70, right: 70, display: "flex", justifyContent: "center", opacity: o }}>
      <div
        style={{
          background: hexToRgba(primary, 0.78),
          borderRight: `6px solid ${accent}`,
          color: "#fff",
          fontSize: 38,
          fontWeight: 600,
          lineHeight: 1.5,
          padding: "10px 26px",
          borderRadius: 16,
          textAlign: "center",
        }}
      >
        {text}
      </div>
    </div>
  );
};

export const AuctionVideo: React.FC<VideoProps> = (props) => {
  const { scenes, theme, auction, logos } = props;
  let from = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: theme.primary, fontFamily: FONT, direction: "rtl" }}>
      {scenes.map((scene, i) => {
        const start = from;
        from += scene.durationInFrames - OVERLAP;
        const Comp = SCENES[scene.type] ?? SCENES.image;
        return (
          <Sequence key={i} from={start} durationInFrames={scene.durationInFrames} name={`${i + 1}. ${scene.type}`}>
            <SceneFade duration={scene.durationInFrames} fadeIn={i === 0 ? 1 : OVERLAP} fadeOut={i === scenes.length - 1 ? 15 : OVERLAP}>
              <Comp scene={scene} auction={auction} theme={theme} logos={logos} index={i} />
              {props.showCaptions && scene.narration ? (
                <Caption text={scene.narration} duration={scene.durationInFrames} accent={theme.accent} primary={theme.primary} />
              ) : null}
            </SceneFade>
            {scene.audioUrl ? (
              <Sequence from={Math.floor(OVERLAP / 2)}>
                <Audio src={scene.audioUrl} />
              </Sequence>
            ) : null}
          </Sequence>
        );
      })}
      {props.musicUrl ? <Audio src={props.musicUrl} volume={0.13} loop /> : null}
    </AbsoluteFill>
  );
};
