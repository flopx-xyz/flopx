import React from "react";
import {
  AbsoluteFill,
  Audio,
  staticFile,
  Easing,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";

const { fontFamily: GEIST } = loadGeist("normal", { weights: ["500", "600", "700"], subsets: ["latin"] });
const { fontFamily: MONO } = loadGeistMono("normal", { weights: ["400", "500"], subsets: ["latin"] });

export type LaunchProps = {
  /** Headline index price shown in the final scene, USD per GPU-hour. */
  h100: number;
  /** Date line on the final card. */
  dateLine: string;
};

const BLACK = "#050506";
const PAPER = "#f2f2f0";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// ---------- Scene 1: kinetic ticker band ----------
const TickerBand: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const open = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 18 });
  const close = interpolate(frame, [62, 75], [1, 0], { ...clamp, easing: Easing.in(Easing.cubic) });
  const h = 560 * open * close;
  const phrase = "THE PRICE OF COMPUTE  ·  FLOPX  ·  ";
  const line = phrase.repeat(8);
  return (
    <AbsoluteFill style={{ backgroundColor: BLACK, justifyContent: "center", alignItems: "center" }}>
      <div style={{ width: 2400, height: h, overflow: "hidden", transform: "rotate(-4deg)", background: "#0d0d0e",
        borderTop: "2px solid rgba(255,255,255,.7)", borderBottom: "2px solid rgba(255,255,255,.7)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        {Array.from({ length: 8 }).map((_, i) => {
          const dir = i % 2 ? 1 : -1;
          const x = dir * frame * (6 + (i % 3) * 2) - 600;
          return (
            <div key={i} style={{ whiteSpace: "nowrap", transform: `translateX(${x}px)`, fontFamily: MONO, fontWeight: 500,
              fontSize: 44, letterSpacing: "0.22em", lineHeight: "66px", color: i % 2 ? "rgba(255,255,255,.38)" : "#ffffff" }}>
              {line}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------- Scene 2: word cards ----------
const Corner: React.FC<{ pos: "tl" | "tr" | "bl" | "br" }> = ({ pos }) => {
  const s: React.CSSProperties = { position: "absolute", width: 28, height: 28, borderColor: "#111", borderStyle: "solid", borderWidth: 0 };
  const m = 36;
  if (pos === "tl") Object.assign(s, { left: m, top: m, borderLeftWidth: 2, borderTopWidth: 2 });
  if (pos === "tr") Object.assign(s, { right: m, top: m, borderRightWidth: 2, borderTopWidth: 2 });
  if (pos === "bl") Object.assign(s, { left: m, bottom: m, borderLeftWidth: 2, borderBottomWidth: 2 });
  if (pos === "br") Object.assign(s, { right: m, bottom: m, borderRightWidth: 2, borderBottomWidth: 2 });
  return <div style={s} />;
};

const WordCard: React.FC<{ word: string; index: number; left: string; right: string }> = ({ word, index, left, right }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rise = spring({ frame, fps, config: { damping: 18, stiffness: 140 }, durationInFrames: 22 });
  const ty = interpolate(rise, [0, 1], [180, 0]);
  const line = interpolate(frame, [8, 26], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const zoom = interpolate(frame, [0, 50], [1.04, 1], clamp);
  const label: React.CSSProperties = { position: "absolute", fontFamily: MONO, fontSize: 24, letterSpacing: "0.26em", color: "#3a3a3a", fontWeight: 500 };
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1100px 620px at 50% 45%, #ffffff, ${PAPER} 60%, #cfcfcc)` }}>
      <Corner pos="tl" /><Corner pos="tr" /><Corner pos="bl" /><Corner pos="br" />
      <div style={{ ...label, left: 84, top: 64 }}>FLOPX</div>
      <div style={{ ...label, right: 84, top: 64 }}>{`0${index} / 03`}</div>
      <div style={{ ...label, left: 84, bottom: 64 }}>{left}</div>
      <div style={{ ...label, right: 84, bottom: 64 }}>{right}</div>
      <AbsoluteFill style={{ justifyContent: "center", padding: "0 110px", transform: `scale(${zoom})` }}>
        <div style={{ overflow: "hidden", paddingBottom: 10 }}>
          <div style={{ fontFamily: GEIST, fontWeight: 700, fontSize: 330, lineHeight: 1, letterSpacing: "-0.06em", color: "#0a0a0a", transform: `translateY(${ty}px)` }}>
            {word}
          </div>
        </div>
        <div style={{ height: 10, background: "#0a0a0a", marginTop: 26, transformOrigin: "left", transform: `scaleX(${line})` }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- Scene 3: logo reveal ----------
const LogoReveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const draw = interpolate(frame, [0, 22], [1, 0], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const bar = (i: number) => spring({ frame: frame - 16 - i * 5, fps, config: { damping: 14, stiffness: 160 } });
  const flash = interpolate(frame, [50, 54, 60], [0, 1, 1], clamp);
  const per = 4 * 22; // square perimeter in viewBox units
  return (
    <AbsoluteFill style={{ background: PAPER, justifyContent: "center", alignItems: "center" }}>
      <svg viewBox="0 0 26 26" width={520} height={520}>
        <rect x="2" y="2" width="22" height="22" rx="1.2" fill="none" stroke="#0a0a0a" strokeWidth="2.2"
          strokeDasharray={per} strokeDashoffset={per * draw} />
        {[ [7, 8, 12], [7, 13, 8], [7, 18, 4] ].map(([x, y, w], i) => (
          <rect key={i} x={x} y={y - 1.25} height={2.5} width={w} fill="#0a0a0a"
            style={{ transformBox: "fill-box", transformOrigin: "left", transform: `scaleX(${bar(i)})` }} />
        ))}
      </svg>
      <AbsoluteFill style={{ background: BLACK, opacity: flash }} />
    </AbsoluteFill>
  );
};

// ---------- Scene 4: final card ----------
const Waves: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / 30;
  const paths = Array.from({ length: 26 }).map((_, i) => {
    const k = i / 26;
    const amp = 60 + 130 * Math.sin(k * Math.PI);
    let d = "";
    for (let x = 0; x <= 1920; x += 16) {
      const y = 820 + Math.sin(x * 0.004 + k * 6 + t * 0.8) * amp * Math.sin(x * 0.0013 + k * 2 + t * 0.3) + Math.sin(x * 0.011 + k * 9 - t) * 5;
      d += `${x ? "L" : "M"}${x},${y.toFixed(1)}`;
    }
    return <path key={i} d={d} fill="none" stroke={`rgba(255,255,255,${0.04 + 0.16 * Math.sin(k * Math.PI) ** 2})`} strokeWidth={1.2} />;
  });
  return <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>{paths}</svg>;
};

const Strip: React.FC<{ top: boolean }> = ({ top }) => {
  const frame = useCurrentFrame();
  const text = "FLOPX  ·  THE PRICE OF COMPUTE  ·  ROBINHOOD CHAIN  ·  $XFLOP  ·  ".repeat(6);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, [top ? "top" : "bottom"]: 0, height: 44, overflow: "hidden",
      borderTop: top ? undefined : "1px solid rgba(255,255,255,.14)", borderBottom: top ? "1px solid rgba(255,255,255,.14)" : undefined }}>
      <div style={{ whiteSpace: "nowrap", transform: `translateX(${(top ? -1 : 1) * frame * 3 - 400}px)`, fontFamily: MONO, fontSize: 17,
        letterSpacing: "0.3em", lineHeight: "44px", color: "rgba(255,255,255,.5)" }}>{text}</div>
    </div>
  );
};

const Final: React.FC<{ h100: number; dateLine: string }> = ({ h100, dateLine }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const inn = (d: number) => spring({ frame: frame - d, fps, config: { damping: 200 }, durationInFrames: 20 });
  const fadeUp = (d: number): React.CSSProperties => ({ opacity: inn(d), transform: `translateY(${interpolate(inn(d), [0, 1], [30, 0])}px)` });
  const count = interpolate(frame, [18, 60], [0, h100], { ...clamp, easing: Easing.out(Easing.cubic) });
  const bars = [0.62, 0.7, 0.66, 0.74, 0.69, 0.8, 0.77, 0.86, 0.83, 0.92, 0.88, 1];
  const cursor = Math.floor(frame / 15) % 2 === 0;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1000px 600px at 75% 20%, rgba(255,255,255,.09), transparent 70%), ${BLACK}`, color: PAPER }}>
      <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px)", backgroundSize: "64px 64px" }} />
      <Waves />
      <Strip top /><Strip top={false} />
      <div style={{ position: "absolute", left: 130, top: 210 }}>
        <div style={{ ...fadeUp(0), fontFamily: MONO, fontSize: 26, letterSpacing: "0.28em", color: "#9a9aa2" }}>{dateLine}</div>
        <div style={{ ...fadeUp(4), fontFamily: GEIST, fontWeight: 700, fontSize: 210, letterSpacing: "-0.06em", lineHeight: 0.95, marginTop: 26,
          background: "linear-gradient(180deg,#fff 40%,#8f8f8f)", WebkitBackgroundClip: "text", color: "transparent" }}>FLOPX</div>
        <div style={{ ...fadeUp(9), fontFamily: GEIST, fontWeight: 600, fontSize: 96, letterSpacing: "-0.04em", marginTop: 6 }}>WE ARE LIVE.</div>
        <div style={{ height: 2, width: 760, background: "rgba(255,255,255,.5)", marginTop: 34, transformOrigin: "left", transform: `scaleX(${inn(14)})` }} />
        <div style={{ ...fadeUp(18), fontFamily: MONO, fontSize: 30, letterSpacing: "0.22em", marginTop: 34, color: "#cfcfcf" }}>THE PRICE OF COMPUTE.</div>
        <div style={{ ...fadeUp(22), fontFamily: MONO, fontSize: 40, marginTop: 18 }}>flopx.xyz</div>
      </div>
      <div style={{ position: "absolute", right: 130, top: 250, width: 620, padding: "34px 36px", borderRadius: 24, border: "1px solid rgba(255,255,255,.2)",
        background: "linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.02))", ...fadeUp(10) }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 20, letterSpacing: "0.14em", color: "#9a9aa2" }}>
          <span>● H100 SXM INDEX</span><span>LIVE</span>
        </div>
        <div style={{ fontFamily: MONO, fontWeight: 500, fontSize: 120, letterSpacing: "-0.04em", marginTop: 20 }}>
          ${count.toFixed(2)}<span style={{ fontSize: 30, color: "#9a9aa2", marginLeft: 12, letterSpacing: "0.02em" }}>/GPU-hr</span>
          <span style={{ opacity: cursor ? 1 : 0, fontSize: 90 }}>_</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 150, marginTop: 24 }}>
          {bars.map((b, i) => {
            const g = spring({ frame: frame - 24 - i * 3, fps, config: { damping: 16, stiffness: 120 } });
            return <div key={i} style={{ flex: 1, height: `${b * 100 * g}%`, background: i === bars.length - 1 ? "#ffffff" : `rgba(255,255,255,${0.25 + i * 0.05})`, borderRadius: 4 }} />;
          })}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, fontFamily: MONO, fontSize: 19, color: "#9a9aa2", letterSpacing: "0.08em" }}>
          <span>ONE PRICE PER GPU-HOUR</span><span>EVERY 5 MIN</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Timeline ----------
export const FLOPX_LAUNCH_FRAMES = 405;

export const Launch: React.FC<LaunchProps> = ({ h100, dateLine }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: BLACK }}>
      {/* Soundtrack starts at 29.9 s of the track, so its beat drop (32.4 s) hits the cut to "INDEX." at 2.5 s (frame 75).
          Short fade-in, 1.5 s fade-out at the end. */}
      <Audio
        src={staticFile("music.mp3")}
        trimBefore={Math.round(29.9 * 30)}
        volume={(f) => interpolate(f, [0, 8, FLOPX_LAUNCH_FRAMES - 45, FLOPX_LAUNCH_FRAMES], [0, 0.9, 0.9, 0], clamp)}
      />
      <Sequence name="Ticker band" durationInFrames={75}><TickerBand /></Sequence>
      <Sequence name="INDEX." from={75} durationInFrames={50}><WordCard word="INDEX." index={1} left="PRICE" right="ONE NUMBER PER GPU-HOUR" /></Sequence>
      <Sequence name="ORACLE." from={125} durationInFrames={50}><WordCard word="ORACLE." index={2} left="ON-CHAIN" right="ROBINHOOD CHAIN" /></Sequence>
      <Sequence name="AGENTS." from={175} durationInFrames={50}><WordCard word="AGENTS." index={3} left="API" right="BUILT FOR MACHINES" /></Sequence>
      <Sequence name="Logo" from={225} durationInFrames={60}><LogoReveal /></Sequence>
      <Sequence name="Final" from={285} durationInFrames={120}><Final h100={h100} dateLine={dateLine} /></Sequence>
    </AbsoluteFill>
  );
};
