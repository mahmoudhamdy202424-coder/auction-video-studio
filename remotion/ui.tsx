import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";

export const FONT = "'Cairo', 'Noto Sans Arabic', sans-serif";

export type Theme = { primary: string; accent: string };

export function hexToRgba(hex: string, a: number) {
  const m = hex.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return `rgba(15,26,46,${a})`;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}

/** spring that starts at `delay` frames */
export function useEnter(delay = 0, damping = 14) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, mass: 0.7 } });
}

export const Rise: React.FC<{ delay?: number; children: React.ReactNode; style?: React.CSSProperties; distance?: number }> = ({
  delay = 0,
  children,
  style,
  distance = 60,
}) => {
  const p = useEnter(delay);
  return (
    <div
      style={{
        opacity: interpolate(p, [0, 1], [0, 1]),
        transform: `translateY(${interpolate(p, [0, 1], [distance, 0])}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const Pop: React.FC<{ delay?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({
  delay = 0,
  children,
  style,
}) => {
  const p = useEnter(delay, 11);
  return (
    <div style={{ opacity: Math.min(1, p * 1.5), transform: `scale(${interpolate(p, [0, 1], [0.6, 1])})`, ...style }}>
      {children}
    </div>
  );
};

/** Aerial image with slow Ken Burns move and a brand-colored gradient. */
export const Backdrop: React.FC<{
  src: string | null;
  aspect?: number;
  theme: Theme;
  duration: number;
  darken?: number;
  variant?: number;
}> = ({ src, aspect = 1, theme, duration, darken = 0.55, variant = 0 }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame / Math.max(1, duration), [0, 1], [0, 1], { easing: Easing.inOut(Easing.sin) });
  const dir = variant % 2 === 0 ? 1 : -1;
  const scale = interpolate(t, [0, 1], [1.06, 1.16]);
  // size the image to cover the 1080x1920 frame, then pan across the overflow
  const coverH = Math.max(1920, 1080 / aspect);
  const coverW = coverH * aspect;
  const overflowX = Math.max(0, coverW * scale - 1080) / 2;
  const x = interpolate(t, [0, 1], [overflowX * 0.75 * dir, -overflowX * 0.75 * dir]);
  const y = interpolate(t, [0, 1], [24, -24]);
  return (
    <AbsoluteFill style={{ backgroundColor: theme.primary, overflow: "hidden" }}>
      {src ? (
        <Img
          src={src}
          style={{
            position: "absolute",
            width: coverW,
            height: coverH,
            left: (1080 - coverW) / 2,
            top: (1920 - coverH) / 2,
            transform: `translate(${x}px, ${y}px) scale(${scale})`,
          }}
        />
      ) : (
        <GridPattern theme={theme} />
      )}
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, ${hexToRgba(theme.primary, darken + 0.3)} 0%, ${hexToRgba(
            theme.primary,
            darken * 0.35,
          )} 38%, ${hexToRgba(theme.primary, darken * 0.35)} 62%, ${hexToRgba(theme.primary, darken + 0.3)} 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};

export const GridPattern: React.FC<{ theme: Theme; opacity?: number }> = ({ theme, opacity = 0.08 }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(circle at 50% 35%, ${hexToRgba(theme.accent, 0.12)}, transparent 60%), ${theme.primary}`,
    }}
  >
    <AbsoluteFill
      style={{
        backgroundImage: `linear-gradient(${hexToRgba("#ffffff", opacity)} 1px, transparent 1px), linear-gradient(90deg, ${hexToRgba(
          "#ffffff",
          opacity,
        )} 1px, transparent 1px)`,
        backgroundSize: "60px 60px",
      }}
    />
  </AbsoluteFill>
);

export const Chip: React.FC<{ text: string; theme: Theme; size?: number; outline?: boolean }> = ({
  text,
  theme,
  size = 44,
  outline,
}) => (
  <div
    style={{
      display: "inline-block",
      padding: `${size * 0.18}px ${size * 0.55}px`,
      borderRadius: size * 0.3,
      background: outline ? hexToRgba(theme.primary, 0.75) : theme.accent,
      border: outline ? `3px solid ${theme.accent}` : "none",
      color: outline ? "#fff" : theme.primary,
      fontSize: size,
      fontWeight: 800,
      lineHeight: 1.35,
      boxShadow: `0 10px 30px ${hexToRgba("#000000", 0.35)}`,
      whiteSpace: "nowrap",
    }}
  >
    {text}
  </div>
);

/** Animated count-up that keeps the brochure's formatting (commas, decimals). */
export const CountUp: React.FC<{ value: string; delay?: number; duration?: number; style?: React.CSSProperties }> = ({
  value,
  delay = 0,
  duration = 40,
  style,
}) => {
  const frame = useCurrentFrame();
  const clean = value.replace(/[,٬\s]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const num = Number(clean);
  if (!isFinite(num) || clean === "") return <span style={style}>{value}</span>;
  const decimals = clean.includes(".") ? clean.split(".")[1].length : 0;
  const p = interpolate(frame - delay, [0, duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const shown = (num * p).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: value.includes(",") || num >= 10000,
  });
  return <span style={{ fontVariantNumeric: "tabular-nums", direction: "ltr", unicodeBidi: "isolate", ...style }}>{shown}</span>;
};

/** Glowing outline that "draws" itself, used to frame the plot. */
export const DrawOutline: React.FC<{
  points: [number, number][];
  theme: Theme;
  delay?: number;
  duration?: number;
  strokeWidth?: number;
}> = ({ points, theme, delay = 0, duration = 30, strokeWidth = 6 }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame - delay, [0, duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const closed = [...points, points[0]];
  let len = 0;
  for (let i = 1; i < closed.length; i++) len += Math.hypot(closed[i][0] - closed[i - 1][0], closed[i][1] - closed[i - 1][1]);
  const d = closed.map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0]},${pt[1]}`).join(" ");
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path d={d} fill={hexToRgba(theme.accent, 0.08 * p)} stroke="none" />
      <path
        d={d}
        fill="none"
        stroke={theme.accent}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - p)}
        filter="url(#glow)"
      />
      {points.map((pt, i) => (
        <circle key={i} cx={pt[0]} cy={pt[1]} r={9 * p} fill="#fff" />
      ))}
    </svg>
  );
};

/** Fade a whole scene in/out so overlapping sequences cross-dissolve. */
export const SceneFade: React.FC<{ duration: number; children: React.ReactNode; fadeIn?: number; fadeOut?: number }> = ({
  duration,
  children,
  fadeIn = 10,
  fadeOut = 10,
}) => {
  const frame = useCurrentFrame();
  const opacity = Math.min(
    interpolate(frame, [0, fadeIn], [0, 1], { extrapolateRight: "clamp" }),
    interpolate(frame, [duration - fadeOut, duration], [1, 0], { extrapolateLeft: "clamp" }),
  );
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

export const LogoTile: React.FC<{ src: string; height?: number }> = ({ src, height = 120 }) => (
  <div
    style={{
      background: "rgba(255,255,255,0.94)",
      borderRadius: 24,
      padding: "18px 28px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "0 10px 30px rgba(0,0,0,0.3)",
    }}
  >
    <Img src={src} style={{ height, maxWidth: 360, objectFit: "contain" }} />
  </div>
);
