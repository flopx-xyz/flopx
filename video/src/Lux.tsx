import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, staticFile, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadCond } from "@remotion/google-fonts/BarlowCondensed";
import { loadFont as loadBarlow } from "@remotion/google-fonts/Barlow";
import { loadFont as loadMono } from "@remotion/google-fonts/IBMPlexMono";

const { fontFamily: COND } = loadCond("normal", { weights: ["700"], subsets: ["latin"] });
const { fontFamily: BODY } = loadBarlow("normal", { weights: ["400", "500"], subsets: ["latin"] });
const { fontFamily: MONO } = loadMono("normal", { weights: ["400", "500"], subsets: ["latin"] });

// FLOPX new look video (v0.12). Light grey paper, black ink and greys. Every frame of the site is a real
// screenshot of the new theme with live prices, captured on 04 Dec 2026.
export type LuxProps = { date: string };

const BG = "#ededea";
const INK = "#111111";
const MUTED = "#6b6b68";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.bezier(0.2, 0.7, 0.1, 1);

// The FLOPX mark: white rounded frame and three lines on a black tile (same in every theme).
const LOGO = (size: number) => (
  <svg width={size} height={size} viewBox="0 0 40 40"><rect width="40" height="40" fill="#000" /><rect x="9.5" y="9.5" width="21" height="21" rx="2.5" fill="none" stroke="#fff" strokeWidth="2" /><path d="M13.5 15.5h13M13.5 20h9.5M13.5 24.5h6" stroke="#fff" strokeWidth="2" /></svg>
);

/** Words rise from a mask, one after another. */
const Rise: React.FC<{ text: string; size: number; d?: number; color?: string; lh?: number }> = ({ text, size, d = 0, color = INK, lh = 0.95 }) => {
  const frame = useCurrentFrame();
  const lines = text.split("|");
  let i = 0;
  return (
    <div style={{ fontFamily: COND, fontWeight: 700, fontSize: size, lineHeight: lh, textTransform: "uppercase", color }}>
      {lines.map((ln, li) => (
        <div key={li}>
          {ln.split(" ").map((w, wi) => {
            const k = i++;
            const p = interpolate(frame - d - k * 3, [0, 22], [0, 1], { ...clamp, easing: ease });
            return (
              <span key={wi} style={{ display: "inline-block", overflow: "hidden", verticalAlign: "top", marginRight: "0.22em", paddingBottom: "0.06em" }}>
                <span style={{ display: "inline-block", transform: `translateY(${(1 - p) * 105}%)` }}>{w}</span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

const Fade: React.FC<{ d?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ d = 0, children, style }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame - d, [0, 24], [0, 1], { ...clamp, easing: ease });
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * 20}px)`, ...style }}>{children}</div>;
};

const Label: React.FC<{ children: React.ReactNode; d?: number }> = ({ children, d = 0 }) => (
  <Fade d={d}><div style={{ fontFamily: BODY, fontWeight: 500, fontSize: 20, letterSpacing: "0.24em", textTransform: "uppercase", color: MUTED }}>{children}</div></Fade>
);

/** A fine line field, like the site hero. */
const Waves: React.FC<{ opacity?: number }> = ({ opacity = 0.3 }) => {
  const frame = useCurrentFrame();
  const t = frame * 0.012;
  const paths = Array.from({ length: 40 }, (_, i) => {
    const k = i / 40, amp = 1080 * (0.1 + 0.2 * Math.sin(k * Math.PI)), ph = k * 6 + t;
    let d = "";
    for (let x = 0; x <= 1920; x += 16) {
      const y = 1080 * 0.55 + Math.sin(x * 0.0035 + ph) * amp * Math.sin(x * 0.0011 + t * 0.4 + k * 2) + Math.sin(x * 0.01 - t + k * 9) * 6;
      d += (x ? "L" : "M") + x + " " + y.toFixed(1);
    }
    return <path key={i} d={d} fill="none" stroke={INK} strokeOpacity={0.05 + 0.2 * Math.sin(k * Math.PI) ** 2} strokeWidth={1} />;
  });
  return <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity }}>{paths}</svg>;
};

/** Browser frame with a hairline border; the screenshot can pan (y) and zoom. */
const Frame: React.FC<{ src: string; url: string; y0?: number; y1?: number; z0?: number; z1?: number; dur: number; left?: number; top?: number; w?: number; h?: number }> =
  ({ src, url, y0 = 0, y1 = 0, z0 = 1, z1 = 1.04, dur, left = 760, top = 150, w = 1260, h = 780 }) => {
    const frame = useCurrentFrame();
    const inP = interpolate(frame, [0, 30], [0, 1], { ...clamp, easing: ease });
    const p = interpolate(frame, [10, dur], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    const y = y0 + (y1 - y0) * p, z = z0 + (z1 - z0) * p;
    return (
      <div style={{ position: "absolute", left, top, width: w, opacity: inP, transform: `translateX(${(1 - inP) * 160}px)`, border: "1px solid rgba(0,0,0,.28)", background: BG, boxShadow: "0 40px 80px -40px rgba(0,0,0,.25)" }}>
        <div style={{ height: 46, display: "flex", alignItems: "center", gap: 10, padding: "0 18px", borderBottom: "1px solid rgba(0,0,0,.12)" }}>
          {[0, 1, 2].map((i) => <i key={i} style={{ width: 9, height: 9, background: "#bdbdb9" }} />)}
          <span style={{ marginLeft: 16, fontFamily: MONO, fontSize: 16, color: MUTED, letterSpacing: "0.04em" }}>{url}</span>
        </div>
        <div style={{ height: h, overflow: "hidden", position: "relative" }}>
          <Img src={staticFile(src)} style={{ width: w, transformOrigin: "0 0", transform: `translateY(${-y}px) scale(${z})` }} />
        </div>
      </div>
    );
  };

/** Light page with the dark theme sweeping across it, like the header switch. */
const ThemeSwap: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const inP = interpolate(frame, [0, 30], [0, 1], { ...clamp, easing: ease });
  const wipe = interpolate(frame, [40, dur - 30], [0, 100], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const w = 1260, h = 780;
  return (
    <div style={{ position: "absolute", left: 760, top: 150, width: w, opacity: inP, transform: `translateX(${(1 - inP) * 160}px)`, border: "1px solid rgba(0,0,0,.28)", boxShadow: "0 40px 80px -40px rgba(0,0,0,.25)" }}>
      <div style={{ height: 46, display: "flex", alignItems: "center", gap: 10, padding: "0 18px", borderBottom: "1px solid rgba(0,0,0,.12)", background: BG }}>
        {[0, 1, 2].map((i) => <i key={i} style={{ width: 9, height: 9, background: "#bdbdb9" }} />)}
        <span style={{ marginLeft: 16, fontFamily: MONO, fontSize: 16, color: MUTED }}>flopx.xyz</span>
      </div>
      <div style={{ height: h, overflow: "hidden", position: "relative" }}>
        <Img src={staticFile("lux-index.png")} style={{ width: w, position: "absolute", top: 0, left: 0 }} />
        <Img src={staticFile("lux-index-dark.png")} style={{ width: w, position: "absolute", top: 0, left: 0, clipPath: `inset(0 0 0 ${100 - wipe}%)` }} />
        <div style={{ position: "absolute", top: 0, bottom: 0, left: `${100 - wipe}%`, width: 2, background: "#888", opacity: wipe > 0 && wipe < 100 ? 1 : 0 }} />
      </div>
    </div>
  );
};

const Scene: React.FC<{ n: string; title: string; line: string; children: React.ReactNode }> = ({ n, title, line, children }) => (
  <AbsoluteFill style={{ background: BG }}>
    <Waves opacity={0.18} />
    <div style={{ position: "absolute", left: 110, top: 0, bottom: 0, width: 600, display: "flex", flexDirection: "column", justifyContent: "center", gap: 28 }}>
      <Label>{`FLOPX · new look · ${n}`}</Label>
      <Rise text={title} size={124} d={4} />
      <Fade d={18}><div style={{ fontFamily: BODY, fontSize: 30, lineHeight: 1.45, color: "#4a4a48" }}>{line}</div></Fade>
    </div>
    {children}
  </AbsoluteFill>
);

const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const line = interpolate(frame, [26, 70], [0, 1], { ...clamp, easing: ease });
  return (
    <AbsoluteFill style={{ background: BG }}>
      <Waves opacity={0.35} />
      <div style={{ position: "absolute", left: 160, top: 250 }}>
        <Fade><div style={{ display: "flex", alignItems: "center", gap: 20 }}>{LOGO(64)}<span style={{ fontFamily: COND, fontWeight: 700, fontSize: 60, color: INK }}>FLOPX</span></div></Fade>
        <div style={{ marginTop: 50 }}><Rise text="A new look|for the price|of compute." size={170} d={8} lh={0.92} /></div>
        <div style={{ height: 1, background: INK, opacity: 0.5, width: 1100 * line, marginTop: 40 }} />
      </div>
    </AbsoluteFill>
  );
};

const CtaBand: React.FC = () => {
  const frame = useCurrentFrame();
  const typed = "h100".slice(0, Math.max(0, Math.floor((frame - 40) / 6)));
  const press = interpolate(frame, [78, 84, 92], [1, 0.94, 1], clamp);
  return (
    <AbsoluteFill style={{ background: "#111111" }}>
      <div style={{ position: "absolute", left: 160, top: 300 }}><Rise text="Need a GPU price?|Read it in one call." size={130} color="#ededea" /></div>
      <Fade d={20} style={{ position: "absolute", left: 160, top: 660, display: "flex", width: 1000, border: "3px solid #ededea", background: "#ededea" }}>
        <div style={{ flex: 1, padding: "28px 30px", fontFamily: MONO, fontSize: 34, color: typed ? "#111111" : "#8a8a87" }}>{typed || "h100, b200, rtx 4090"}<span style={{ opacity: frame % 30 < 15 ? 1 : 0 }}>|</span></div>
        <div style={{ background: "#111111", color: "#ededea", borderLeft: "3px solid #ededea", fontFamily: COND, fontWeight: 700, fontSize: 38, letterSpacing: "0.06em", padding: "0 46px", display: "flex", alignItems: "center", transform: `scale(${press})` }}>GET PRICE</div>
      </Fade>
    </AbsoluteFill>
  );
};

const Outro: React.FC<{ date: string }> = ({ date }) => (
  <AbsoluteFill style={{ background: BG, alignItems: "center", justifyContent: "center" }}>
    <Waves opacity={0.3} />
    <Fade><div style={{ display: "flex", alignItems: "center", gap: 26 }}>{LOGO(96)}<span style={{ fontFamily: COND, fontWeight: 700, fontSize: 120, color: INK }}>FLOPX</span></div></Fade>
    <Fade d={12}><div style={{ fontFamily: COND, fontWeight: 700, fontSize: 64, color: INK, marginTop: 40, letterSpacing: "0.02em" }}>FLOPX.XYZ</div></Fade>
    <Fade d={20}><div style={{ fontFamily: BODY, fontWeight: 500, fontSize: 22, letterSpacing: "0.24em", color: MUTED, marginTop: 24 }}>{`GPU SPOT INDEX · ROBINHOOD CHAIN · $XFLOP · ${date}`}</div></Fade>
  </AbsoluteFill>
);

const S = { title: 100, hero: 130, board: 160, markets: 130, theme: 130, docs: 110, cta: 120, outro: 100 };
export const LUX_FRAMES = Object.values(S).reduce((a, b) => a + b, 0);

export const Lux: React.FC<LuxProps> = ({ date }) => {
  const { durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  let at = 0;
  const seq = (len: number, el: React.ReactNode) => { const from = at; at += len; return <Sequence from={from} durationInFrames={len}>{el}</Sequence>; };
  const vol = interpolate(frame, [0, 20, durationInFrames - 40, durationInFrames], [0, 0.8, 0.8, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <Audio src={staticFile("track-lunar.mp3")} volume={vol} />
      {seq(S.title, <Title />)}
      {seq(S.hero, <Scene n="01" title="Live price.|Every GPU." line="One verifiable price per GPU-hour, refreshed every five minutes."><Frame src="lux-index.png" url="flopx.xyz" dur={S.hero} z1={1.06} /></Scene>)}
      {seq(S.board, <Scene n="02" title="One number|per GPU." line="Every tracked GPU, four open marketplaces, one board."><Frame src="lux-index-full.png" url="flopx.xyz/#board" y0={1950} y1={3500} z0={1} z1={1} dur={S.board} /></Scene>)}
      {seq(S.markets, <Scene n="03" title="Markets,|live." line="Candles, provider depth and the index tape for every GPU."><Frame src="lux-markets.png" url="flopx.xyz/markets" dur={S.markets} z1={1.08} /></Scene>)}
      {seq(S.theme, <Scene n="04" title="Light|or dark." line="Pick a theme in the header. The site remembers it."><ThemeSwap dur={S.theme} /></Scene>)}
      {seq(S.docs, <Scene n="05" title="Built for|agents." line="Free JSON without a key, an on-chain oracle, x402 per answer."><Frame src="lux-docs.png" url="flopx.xyz/docs" dur={S.docs} z1={1.06} /></Scene>)}
      {seq(S.cta, <CtaBand />)}
      {seq(S.outro, <Outro date={date} />)}
    </AbsoluteFill>
  );
};
