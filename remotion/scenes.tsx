import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, Easing } from "remotion";
import type { AuctionInfo, RenderScene, DateInfo } from "../shared/plan";
import { Backdrop, Chip, CountUp, DrawOutline, GridPattern, LogoTile, Pop, Rise, hexToRgba, type Theme } from "./ui";

export type SceneProps = {
  scene: RenderScene;
  auction: AuctionInfo;
  theme: Theme;
  logos: string[];
  index: number;
};

const white: React.CSSProperties = { color: "#fff", textShadow: "0 6px 30px rgba(0,0,0,0.45)" };

const Top: React.FC<{ children: React.ReactNode; top?: number }> = ({ children, top = 170 }) => (
  <div style={{ position: "absolute", top, left: 60, right: 60, textAlign: "center", ...white }}>{children}</div>
);

const Bottom: React.FC<{ children: React.ReactNode; bottom?: number }> = ({ children, bottom = 260 }) => (
  <div
    style={{
      position: "absolute",
      bottom,
      left: 60,
      right: 60,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 22,
      ...white,
    }}
  >
    {children}
  </div>
);

const Kicker: React.FC<{ text: string | null; theme: Theme; delay?: number; size?: number }> = ({ text, theme, delay = 0, size = 56 }) =>
  text ? (
    <Rise delay={delay}>
      <div style={{ fontSize: size, fontWeight: 600, color: theme.accent, marginBottom: 6 }}>{text}</div>
    </Rise>
  ) : null;

const Headline: React.FC<{ text: string | null; delay?: number; size?: number }> = ({ text, delay = 4, size = 110 }) =>
  text ? (
    <Rise delay={delay}>
      <div style={{ fontSize: size, fontWeight: 900, lineHeight: 1.25 }}>{text}</div>
    </Rise>
  ) : null;

const Chips: React.FC<{ items: string[]; theme: Theme; delay?: number; gap?: number; size?: number; outline?: boolean }> = ({
  items,
  theme,
  delay = 14,
  gap = 8,
  size = 50,
  outline,
}) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
    {items.map((c, i) => (
      <Pop key={i} delay={delay + i * gap}>
        <Chip text={c} theme={theme} size={size} outline={outline} />
      </Pop>
    ))}
  </div>
);

/* ------------------------------------------------------------------ */

export const HookScene: React.FC<SceneProps> = ({ scene, theme, index }) => (
  <AbsoluteFill>
    <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} />
    <Top top={150}>
      <Kicker text={scene.kicker} theme={theme} size={64} />
      {scene.bigNumber ? (
        <Rise delay={3}>
          <CountUp value={scene.bigNumber} delay={6} duration={Math.min(45, scene.durationInFrames * 0.5)} style={{ fontSize: 230, fontWeight: 900, lineHeight: 1.05 }} />
        </Rise>
      ) : null}
      <Headline text={scene.headline} delay={10} size={96} />
    </Top>
    <Bottom>
      <Chips items={scene.chips} theme={theme} delay={22} />
    </Bottom>
  </AbsoluteFill>
);

export const TitleScene: React.FC<SceneProps> = ({ scene, theme, index }) => {
  const frame = useCurrentFrame();
  const spacing = interpolate(frame, [0, 40], [18, 0], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill>
      <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} darken={0.45} />
      <Top top={190}>
        <Kicker text={scene.kicker} theme={theme} />
        {scene.headline ? (
          <Rise delay={2}>
            <div style={{ fontSize: 150, fontWeight: 900, letterSpacing: spacing, lineHeight: 1.2 }}>{scene.headline}</div>
          </Rise>
        ) : null}
        {scene.unit ? (
          <Rise delay={10}>
            <div style={{ fontSize: 60, fontWeight: 600, opacity: 0.9 }}>{scene.unit}</div>
          </Rise>
        ) : null}
      </Top>
      <Bottom>
        <Chips items={scene.chips} theme={theme} delay={18} />
      </Bottom>
    </AbsoluteFill>
  );
};

export const StatScene: React.FC<SceneProps> = ({ scene, auction, theme, index }) => {
  const dims = auction.dimensions.slice(0, 4);
  // a gently skewed plot shape that "draws" itself, with side lengths
  const pts: [number, number][] = [
    [250, 760],
    [850, 720],
    [880, 1330],
    [210, 1370],
  ];
  return (
    <AbsoluteFill>
      <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} darken={0.6} />
      {!scene.imageUrl || scene.chips.length === 0 ? null : null}
      <Top top={140}>
        <Kicker text={scene.kicker} theme={theme} />
        {scene.bigNumber ? (
          <Rise delay={2}>
            <CountUp value={scene.bigNumber} delay={4} duration={Math.min(50, scene.durationInFrames * 0.55)} style={{ fontSize: 160, fontWeight: 900, lineHeight: 1.1 }} />
          </Rise>
        ) : null}
        {scene.unit ? (
          <Rise delay={8}>
            <div style={{ fontSize: 60, fontWeight: 700 }}>{scene.unit}</div>
          </Rise>
        ) : null}
        <Headline text={scene.headline} delay={10} size={72} />
      </Top>
      {dims.length >= 2 && !scene.imageUrl ? <DrawOutline points={pts} theme={theme} delay={8} duration={35} /> : null}
      <div style={{ position: "absolute", top: 900, left: 0, right: 0 }}>
        <Chips items={scene.chips} theme={theme} delay={20} />
      </div>
      {dims.length ? (
        <div
          style={{
            position: "absolute",
            bottom: 240,
            left: 50,
            right: 50,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 18,
          }}
        >
          {dims.map((d, i) => (
            <Pop key={i} delay={30 + i * 6}>
              <div
                style={{
                  background: "rgba(255,255,255,0.95)",
                  color: theme.primary,
                  borderRadius: 18,
                  padding: "8px 26px",
                  fontSize: 40,
                  fontWeight: 800,
                  display: "flex",
                  gap: 14,
                }}
              >
                <span style={{ opacity: 0.7 }}>{d.side}</span>
                <span style={{ direction: "ltr" }}>{d.length}</span>
              </div>
            </Pop>
          ))}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const FeaturesScene: React.FC<SceneProps> = ({ scene, theme, index }) => (
  <AbsoluteFill>
    <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} darken={0.6} />
    <Top top={170}>
      <Kicker text={scene.kicker} theme={theme} />
      <Headline text={scene.headline} delay={3} size={96} />
    </Top>
    <Bottom bottom={300}>
      <Chips items={scene.chips} theme={theme} delay={14} gap={Math.max(6, Math.floor(scene.durationInFrames / (scene.chips.length + 3)))} size={52} />
    </Bottom>
  </AbsoluteFill>
);

export const ImageScene: React.FC<SceneProps> = ({ scene, theme, index }) => (
  <AbsoluteFill>
    <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} darken={0.35} />
    <Top top={170}>
      <Kicker text={scene.kicker} theme={theme} />
      {scene.headline ? (
        <Pop delay={6}>
          <div style={{ display: "inline-block" }}>
            <Chip text={scene.headline} theme={theme} size={84} />
          </div>
        </Pop>
      ) : null}
    </Top>
    <Bottom bottom={240}>
      {scene.unit ? (
        <Rise delay={14}>
          <div style={{ fontSize: 58, fontWeight: 700 }}>{scene.unit}</div>
        </Rise>
      ) : null}
      <Chips items={scene.chips} theme={theme} delay={18} outline />
    </Bottom>
  </AbsoluteFill>
);

/* ---------------- location: schematic map ------------------------- */

const ICONS: Record<string, (c: string) => React.ReactNode> = {
  tower: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <rect x={-22} y={-40} width={20} height={70} />
      <rect x={4} y={-24} width={20} height={54} />
      <line x1={-26} y1={30} x2={28} y2={30} />
    </g>
  ),
  mall: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <rect x={-30} y={-20} width={60} height={46} />
      <path d="M-30,-20 L-20,-38 L20,-38 L30,-20" />
      <rect x={-10} y={4} width={20} height={22} />
    </g>
  ),
  mosque: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <path d="M-24,26 L-24,0 Q0,-36 24,0 L24,26 Z" />
      <line x1={34} y1={26} x2={34} y2={-34} />
      <circle cx={0} cy={-26} r={3} fill={c} />
    </g>
  ),
  metro: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <rect x={-22} y={-34} width={44} height={56} rx={10} />
      <line x1={-22} y1={-4} x2={22} y2={-4} />
      <circle cx={-10} cy={10} r={4} fill={c} />
      <circle cx={10} cy={10} r={4} fill={c} />
      <line x1={-16} y1={22} x2={-26} y2={36} />
      <line x1={16} y1={22} x2={26} y2={36} />
    </g>
  ),
  hospital: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <rect x={-28} y={-28} width={56} height={56} rx={8} />
      <path d="M-6,-16 h12 v10 h10 v12 h-10 v10 h-12 v-10 h-10 v-12 h10 Z" fill={c} />
    </g>
  ),
  school: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <path d="M-34,-8 L0,-28 L34,-8 L0,12 Z" />
      <path d="M-20,0 L-20,20 Q0,32 20,20 L20,0" />
    </g>
  ),
  road: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <path d="M-18,32 L-6,-32 M18,32 L6,-32" />
      <line x1={0} y1={20} x2={0} y2={10} />
      <line x1={0} y1={0} x2={0} y2={-10} />
    </g>
  ),
  pin: (c) => (
    <g fill="none" stroke={c} strokeWidth={4}>
      <path d="M0,34 C-30,0 -26,-34 0,-34 C26,-34 30,0 0,34 Z" />
      <circle cx={0} cy={-8} r={9} />
    </g>
  ),
};

const iconFor = (kind: string) =>
  kind === "tower" || kind === "project" ? ICONS.tower : ICONS[kind] ?? ICONS.pin;

// label slots around the plot (x, y in px). The plot sits around (540, 820).
const SLOTS: [number, number][] = [
  [260, 560],
  [800, 520],
  [250, 1130],
  [820, 1100],
  [540, 1330],
  [200, 840],
  [880, 830],
  [540, 420],
];

export const LocationScene: React.FC<SceneProps> = ({ scene, auction, theme }) => {
  const frame = useCurrentFrame();
  const landmarks = auction.landmarks.filter((l) => l.kind !== "road").slice(0, 7);
  const roads = auction.landmarks.filter((l) => l.kind === "road").slice(0, 2);
  const draw = (d: number) =>
    interpolate(frame - d, [0, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const dash = -frame * 2.2;
  const roadA = "M-80,1500 L1160,700";
  const roadB = "M300,-50 L760,1980";
  const per = Math.max(8, Math.floor((scene.durationInFrames - 40) / Math.max(1, landmarks.length)));
  return (
    <AbsoluteFill>
      <GridPattern theme={theme} opacity={0.06} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {[roadA, roadB].map((d, i) => (
          <g key={i} opacity={draw(i * 6)}>
            <path d={d} stroke={hexToRgba("#ffffff", 0.12)} strokeWidth={70} fill="none" />
            <path d={d} stroke={theme.accent} strokeWidth={5} strokeDasharray="22 18" strokeDashoffset={dash} fill="none" />
          </g>
        ))}
        {/* the plot */}
        <g transform={`translate(540, 830) scale(${interpolate(draw(10), [0, 1], [0.6, 1])})`} opacity={draw(10)}>
          <path d="M-120,-90 L130,-110 L150,90 L-130,110 Z" fill={hexToRgba(theme.accent, 0.25)} stroke={theme.accent} strokeWidth={6} />
        </g>
      </svg>
      {/* plot label */}
      <div style={{ position: "absolute", top: 790, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <Pop delay={18}>
          <Chip text="أرض المزاد" theme={theme} size={46} />
        </Pop>
      </div>
      {roads.map((r, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            ...(i === 0 ? { top: 1080, left: 560, transform: "rotate(-33deg)" } : { top: 1530, left: 520, transform: "rotate(77deg)" }),
            color: "#fff",
            fontSize: 34,
            fontWeight: 700,
            opacity: draw(14 + i * 6),
            whiteSpace: "nowrap",
            textShadow: "0 2px 10px rgba(0,0,0,0.6)",
          }}
        >
          {r.name}
        </div>
      ))}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {landmarks.map((l, i) => {
          const [x, y] = SLOTS[i];
          const p = draw(28 + i * per);
          return (
            <g key={i} transform={`translate(${x}, ${y - 70}) scale(${p})`} opacity={p}>
              <circle r={52} fill={hexToRgba(theme.primary, 0.9)} stroke={theme.accent} strokeWidth={3} />
              {iconFor(l.kind)("#ffffff")}
            </g>
          );
        })}
      </svg>
      {landmarks.map((l, i) => {
        const [x, y] = SLOTS[i];
        const p = draw(32 + i * per);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - 220,
              width: 440,
              top: y,
              textAlign: "center",
              opacity: p,
              transform: `translateY(${(1 - p) * 20}px)`,
            }}
          >
            {l.note ? <div style={{ color: "#fff", opacity: 0.75, fontSize: 28, fontWeight: 600 }}>{l.note}</div> : null}
            <div
              style={{
                display: "inline-block",
                background: hexToRgba(theme.primary, 0.92),
                border: `2px solid ${theme.accent}`,
                color: "#fff",
                fontSize: 36,
                fontWeight: 800,
                borderRadius: 14,
                padding: "4px 18px",
              }}
            >
              {l.name}
            </div>
          </div>
        );
      })}
      <Top top={140}>
        <Headline text={scene.headline ?? "ما حول الأرض"} delay={0} size={92} />
      </Top>
      <div style={{ position: "absolute", bottom: 150, left: 0, right: 0, textAlign: "center", color: "#fff", opacity: 0.45, fontSize: 26 }}>
        مخطط توضيحي — غير مقياس
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- brand / schedule / contact ---------------------- */

const BrandMark: React.FC<{ theme: Theme; size?: number }> = ({ theme, size = 150 }) => {
  const frame = useCurrentFrame();
  const shift = (frame * 1.5) % 40;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: `${size * 0.45}px ${size * 0.08}px ${size * 0.08}px ${size * 0.08}px`,
        background: `repeating-linear-gradient(135deg, ${theme.accent} ${shift}px, ${theme.accent} ${shift + 14}px, ${hexToRgba(
          "#ffffff",
          0.35,
        )} ${shift + 16}px, ${theme.accent} ${shift + 22}px)`,
        boxShadow: `0 10px 40px ${hexToRgba(theme.accent, 0.4)}`,
        flexShrink: 0,
      }}
    />
  );
};

function splitName(name: string): [string | null, string] {
  const m = name.trim().match(/^(مزاد)\s+(.+)$/);
  return m ? [m[1], m[2]] : [null, name.trim()];
}

const AuctionTitle: React.FC<{ auction: AuctionInfo; theme: Theme; scale?: number; delay?: number }> = ({ auction, theme, scale = 1, delay = 0 }) => {
  const [pre, name] = splitName(auction.auctionName);
  return (
    <Rise delay={delay}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 30 * scale, direction: "rtl" }}>
        <div style={{ textAlign: "right", color: "#fff" }}>
          {pre ? <div style={{ fontSize: 70 * scale, fontWeight: 700, lineHeight: 1.1 }}>{pre}</div> : null}
          <div style={{ fontSize: 100 * scale, fontWeight: 900, lineHeight: 1.15 }}>{name}</div>
        </div>
        <BrandMark theme={theme} size={170 * scale} />
      </div>
    </Rise>
  );
};

const Organizers: React.FC<{ auction: AuctionInfo; logos: string[]; theme: Theme; delay?: number }> = ({ auction, logos, theme, delay = 16 }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, color: "#fff" }}>
    {logos.length ? (
      <Rise delay={delay}>
        <div style={{ display: "flex", gap: 24, justifyContent: "center", flexWrap: "wrap" }}>
          {logos.slice(0, 3).map((l, i) => (
            <LogoTile key={i} src={l} height={100} />
          ))}
        </div>
      </Rise>
    ) : null}
    {auction.organizer ? (
      <Rise delay={delay + 4}>
        <div style={{ fontSize: 30, opacity: 0.8, textAlign: "center" }}>تقديم</div>
        <div style={{ fontSize: 50, fontWeight: 800, textAlign: "center" }}>{auction.organizer}</div>
      </Rise>
    ) : null}
    {auction.supervisor ? (
      <Rise delay={delay + 8}>
        <div style={{ fontSize: 36, fontWeight: 600, textAlign: "center" }}>بإشراف {auction.supervisor.replace(/^بإشراف\s*(من\s*)?/, "")}</div>
      </Rise>
    ) : null}
    {auction.legalNote ? (
      <Pop delay={delay + 12}>
        <div style={{ background: "#fff", color: theme.primary, borderRadius: 14, padding: "4px 22px", fontSize: 34, fontWeight: 800 }}>
          {auction.legalNote}
        </div>
      </Pop>
    ) : null}
  </div>
);

export const BrandScene: React.FC<SceneProps> = ({ scene, auction, theme, logos, index }) => (
  <AbsoluteFill>
    <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} darken={0.6} />
    <Top top={200}>
      <Kicker text={scene.kicker} theme={theme} />
      <AuctionTitle auction={auction} theme={theme} delay={2} />
      {scene.headline && scene.headline !== auction.auctionName ? <Headline text={scene.headline} delay={10} size={60} /> : null}
    </Top>
    <Bottom bottom={260}>
      <Organizers auction={auction} logos={logos} theme={theme} />
    </Bottom>
  </AbsoluteFill>
);

const DateCard: React.FC<{ label: string; d: DateInfo; theme: Theme; delay: number }> = ({ label, d, theme, delay }) => (
  <Pop delay={delay}>
    <div
      style={{
        width: 760,
        background: hexToRgba(theme.primary, 0.72),
        border: `3px solid ${hexToRgba(theme.accent, 0.8)}`,
        borderRadius: 40,
        padding: "34px 30px",
        textAlign: "center",
        color: "#fff",
        boxShadow: `0 20px 60px rgba(0,0,0,0.35)`,
      }}
    >
      <div style={{ color: theme.accent, fontSize: 46, fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 70, fontWeight: 900, lineHeight: 1.3 }}>{[d.dayName, d.date].filter(Boolean).join(" ")}</div>
      {d.year ? <div style={{ fontSize: 80, fontWeight: 900, lineHeight: 1.1 }}>{d.year}</div> : null}
      {d.time ? <div style={{ fontSize: 46, fontWeight: 600, marginTop: 6 }}>{d.time}</div> : null}
    </div>
  </Pop>
);

export const ScheduleScene: React.FC<SceneProps> = ({ scene, auction, theme, index }) => {
  const per = Math.floor(scene.durationInFrames / 4);
  return (
    <AbsoluteFill>
      <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} darken={0.75} />
      <Top top={130}>
        <AuctionTitle auction={auction} theme={theme} scale={0.62} />
      </Top>
      <div style={{ position: "absolute", top: 520, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 40 }}>
        {auction.startDate ? <DateCard label="يبدأ المزاد" d={auction.startDate} theme={theme} delay={6} /> : null}
        {auction.endDate ? <DateCard label="ويغلق" d={auction.endDate} theme={theme} delay={6 + per} /> : null}
        {auction.platform ? (
          <Rise delay={6 + per * 2}>
            <div style={{ textAlign: "center", color: "#fff" }}>
              <div style={{ fontSize: 38, opacity: 0.85, marginBottom: 10 }}>إلكترونيًا عبر</div>
              <Chip text={auction.platform} theme={theme} size={56} />
            </div>
          </Rise>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export const ContactScene: React.FC<SceneProps> = ({ scene, auction, theme, logos, index }) => (
  <AbsoluteFill>
    <Backdrop src={scene.imageUrl} aspect={scene.imageAspect} theme={theme} duration={scene.durationInFrames} variant={index} darken={0.75} />
    <Top top={150}>
      <AuctionTitle auction={auction} theme={theme} scale={0.7} />
    </Top>
    <div style={{ position: "absolute", top: 640, left: 0, right: 0, textAlign: "center", color: "#fff" }}>
      <Rise delay={6}>
        <div style={{ color: theme.accent, fontSize: 56, fontWeight: 700, marginBottom: 20 }}>{scene.headline ?? "للتفاصيل والاستفسار"}</div>
      </Rise>
      {auction.phones.slice(0, 3).map((p, i) => (
        <Rise key={i} delay={12 + i * 8}>
          <div style={{ fontSize: 104, fontWeight: 900, direction: "ltr", lineHeight: 1.3, letterSpacing: 2 }}>{p}</div>
        </Rise>
      ))}
      {auction.website ? (
        <Rise delay={30}>
          <div style={{ fontSize: 40, direction: "ltr", opacity: 0.85 }}>{auction.website}</div>
        </Rise>
      ) : null}
    </div>
    <Bottom bottom={230}>
      {logos.length ? (
        <Rise delay={34}>
          <div style={{ display: "flex", gap: 24 }}>
            {logos.slice(0, 3).map((l, i) => (
              <LogoTile key={i} src={l} height={90} />
            ))}
          </div>
        </Rise>
      ) : auction.organizer ? (
        <Rise delay={34}>
          <div style={{ fontSize: 48, fontWeight: 800 }}>{auction.organizer}</div>
        </Rise>
      ) : null}
    </Bottom>
  </AbsoluteFill>
);

export const SCENES: Record<RenderScene["type"], React.FC<SceneProps>> = {
  hook: HookScene,
  title: TitleScene,
  stat: StatScene,
  features: FeaturesScene,
  location: LocationScene,
  image: ImageScene,
  brand: BrandScene,
  schedule: ScheduleScene,
  contact: ContactScene,
};
