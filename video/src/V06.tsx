import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, staticFile, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";

const { fontFamily: GEIST } = loadGeist("normal", { weights: ["500", "600", "700"], subsets: ["latin"] });
const { fontFamily: MONO } = loadGeistMono("normal", { weights: ["400", "500"], subsets: ["latin"] });

// FLOPX v0.6 release video. White and grey only, real product UI. Numbers are live values passed as props.
export type V06Props = {
  date: string;
  /** RTX 4090 per-provider medians and the resulting index. */
  rtx4090: { akash: number; lium: number; nosana: number; index: number };
  /** /v1/fit result for Llama 3.1 70B fp16. */
  fit: { needGb: number; setup: string; perHour: number };
  h100: number;
};

const BLACK = "#050506";
const MUTED = "#8a8a90";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const usd = (x: number) => "$" + (x < 1 ? x.toFixed(3) : x.toFixed(2));

const useIn = (delay = 0, dur = 20) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: dur });
};
const FadeUp: React.FC<{ d?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ d = 0, children, style }) => {
  const p = useIn(d);
  return <div style={{ opacity: p, transform: `translateY(${interpolate(p, [0, 1], [34, 0])}px)`, ...style }}>{children}</div>;
};

const Backdrop: React.FC = () => (
  <>
    <AbsoluteFill style={{ background: `radial-gradient(1200px 760px at 78% 42%, rgba(255,255,255,.12), transparent 62%), radial-gradient(700px 420px at 8% 100%, rgba(255,255,255,.05), transparent 70%), ${BLACK}` }} />
    <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.03) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.03) 1px,transparent 1px)", backgroundSize: "64px 64px" }} />
  </>
);

/** Left column used by every feature scene: index, headline, one line. */
const Copy: React.FC<{ n: string; title: string; line: string }> = ({ n, title, line }) => (
  <div style={{ position: "absolute", left: 110, top: 0, bottom: 0, width: 640, display: "flex", flexDirection: "column", justifyContent: "center" }}>
    <FadeUp><div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: "0.2em", color: MUTED }}>{`FLOPX v0.6 · ${n} / 05`}</div></FadeUp>
    <FadeUp d={3}><div style={{ fontFamily: GEIST, fontWeight: 700, fontSize: 128, lineHeight: 0.95, letterSpacing: "-0.055em", marginTop: 24,
      background: "linear-gradient(180deg,#fff 50%,#8a8a8a)", WebkitBackgroundClip: "text", color: "transparent" }} dangerouslySetInnerHTML={{ __html: title }} /></FadeUp>
    <FadeUp d={8}><div style={{ fontFamily: GEIST, fontWeight: 500, fontSize: 32, lineHeight: 1.4, color: "#a4a4aa", marginTop: 30 }}>{line}</div></FadeUp>
  </div>
);

/** Tilted browser window on the right, sliding in. */
const Window: React.FC<{ url: string; children: React.ReactNode; height?: number }> = ({ url, children, height = 760 }) => {
  const p = useIn(4, 26);
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: 800, top: 150, perspective: 2400 }}>
      <div style={{ width: 1400, borderRadius: 20, overflow: "hidden", border: "1px solid rgba(255,255,255,.22)", background: "#0b0b0c",
        boxShadow: "0 60px 140px rgba(0,0,0,.85), 0 0 120px rgba(255,255,255,.07)", transformOrigin: "left center",
        transform: `translateX(${interpolate(p, [0, 1], [500, 0])}px) rotateY(${-16 + frame * 0.03}deg) rotateX(6deg) rotateZ(1deg)`, opacity: p }}>
        <div style={{ height: 50, display: "flex", alignItems: "center", gap: 10, padding: "0 20px", borderBottom: "1px solid rgba(255,255,255,.1)", background: "#111113" }}>
          {[0, 1, 2].map((i) => <i key={i} style={{ width: 13, height: 13, borderRadius: 7, background: "#3a3a3d" }} />)}
          <span style={{ marginLeft: 18, padding: "7px 18px", borderRadius: 9, background: "#1b1b1e", fontFamily: MONO, fontSize: 17, color: "#9a9aa0" }}>{url}</span>
        </div>
        <div style={{ height, overflow: "hidden", position: "relative" }}>{children}</div>
      </div>
    </div>
  );
};

// ---------- 0: title ----------
const Title: React.FC<{ date: string }> = ({ date }) => {
  const frame = useCurrentFrame();
  const p = useIn(0, 16);
  const out = interpolate(frame, [48, 60], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BLACK, justifyContent: "center", alignItems: "center", opacity: out }}>
      <div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: "0.3em", color: MUTED, opacity: p }}>FLOPX · RELEASE · {date}</div>
      <div style={{ fontFamily: GEIST, fontWeight: 700, fontSize: 400, letterSpacing: "-0.07em", lineHeight: 1, color: "#f2f2f0",
        transform: `scale(${interpolate(frame, [0, 60], [1.12, 1], { ...clamp, easing: Easing.out(Easing.cubic) })})`, opacity: p }}>v0.6</div>
      <div style={{ height: 3, width: 900, background: "rgba(255,255,255,.6)", transform: `scaleX(${useIn(10)})` }} />
    </AbsoluteFill>
  );
};

// ---------- 1: model fit ----------
const FitScene: React.FC<{ fit: V06Props["fit"] }> = ({ fit }) => {
  const frame = useCurrentFrame();
  const scroll = interpolate(frame, [30, 90], [520, 700], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  return (
    <AbsoluteFill>
      <Backdrop />
      <Copy n="01" title="Model<br>fit." line={`Llama 3.1 70B needs ${fit.needGb} GB. Cheapest setup you can rent now: ${fit.setup}, ${usd(fit.perHour)}/h.`} />
      <Window url="flopx.xyz/fit">
        <Img src={staticFile("fit.png")} style={{ width: 1400, filter: "grayscale(1)", transform: `translateY(${-scroll}px)` }} />
      </Window>
    </AbsoluteFill>
  );
};

// ---------- 2: MCP server ----------
const MCP_LINES = [
  ["$", "claude mcp add flopx -- node flopx/mcp/index.js"],
  [">", "How much to serve Llama 3.1 70B in int4 right now?"],
  ["", "fit_model  llama-3.1-70b int4: needs ~41.8 GB"],
  ["", "1x L40 (48 GB)        $0.33/h   rentable now"],
  ["", "2x RTX 3090 (48 GB)   $0.34/h   rentable now"],
  ["", "1x L40S (48 GB)       $0.38/h   rentable now"],
];
const McpScene: React.FC = () => {
  const frame = useCurrentFrame();
  let budget = Math.max(0, (frame - 6) * 6);
  return (
    <AbsoluteFill>
      <Backdrop />
      <Copy n="02" title="MCP<br>server." line="Five tools for Claude, Cursor and any agent. Prices, history, model fit. No key." />
      <Window url="terminal · flopx-mcp" height={640}>
        <div style={{ padding: "44px 50px", fontFamily: MONO, fontSize: 30, lineHeight: "62px", color: "#e8e8e8" }}>
          {MCP_LINES.map(([pre, text], i) => {
            const shown = text.slice(0, Math.max(0, Math.min(text.length, budget)));
            budget -= text.length + 6;
            if (!shown && i > 0) return null;
            return <div key={i} style={{ whiteSpace: "pre", color: pre ? "#fff" : "#a9a9ae" }}><span style={{ color: MUTED }}>{pre ? pre + " " : "  "}</span>{shown}</div>;
          })}
          <span style={{ opacity: Math.floor(frame / 12) % 2 ? 0 : 1 }}>▍</span>
        </div>
      </Window>
    </AbsoluteFill>
  );
};

// ---------- 3: widget ----------
const WIDGET = [["H100 SXM", 0], ["H200 SXM", 1], ["RTX 4090", 2]] as const;
const WidgetScene: React.FC<{ prices: number[] }> = ({ prices }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      <Backdrop />
      <Copy n="03" title="Embed<br>widget." line="The live index on any site. Two lines of HTML, no key, no cookies." />
      <div style={{ position: "absolute", left: 900, top: 230, width: 880 }}>
        <FadeUp d={4}>
          <div style={{ fontFamily: MONO, fontSize: 24, lineHeight: "40px", color: "#a9a9ae", padding: "26px 32px", borderRadius: 18, border: "1px solid rgba(255,255,255,.14)", background: "#0b0b0c" }}>
            <div>{'<div data-flopx="H100_SXM,H200,RTX4090"></div>'}</div>
            <div>{'<script src="https://flopx.xyz/widget.js"></script>'}</div>
          </div>
        </FadeUp>
        <div style={{ marginTop: 40, width: 560, padding: "22px 28px", borderRadius: 20, border: "1px solid rgba(255,255,255,.22)", background: "#0b0b0c",
          boxShadow: "0 40px 120px rgba(0,0,0,.8)", fontFamily: MONO, opacity: useIn(16), transform: `scale(${interpolate(useIn(16), [0, 1], [0.9, 1])})` }}>
          {WIDGET.map(([label, i]) => {
            const s = spring({ frame: frame - 22 - i * 5, fps, config: { damping: 200 }, durationInFrames: 16 });
            return (
              <div key={label} style={{ display: "flex", alignItems: "baseline", padding: "12px 0", borderTop: i ? "1px solid #1c1c1f" : undefined, opacity: s }}>
                <span style={{ flex: 1, fontSize: 28, color: "#e8e8e8" }}>{label}</span>
                <span style={{ fontSize: 34, fontWeight: 500, color: "#fff" }}>{usd(prices[i] * s)}</span>
              </div>
            );
          })}
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 18, color: "#77777d" }}><span>per GPU-hour</span><span>FLOPX index</span></div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- 4: third source ----------
const SourcesScene: React.FC<{ r: V06Props["rtx4090"] }> = ({ r }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rows: [string, number][] = [["Akash", r.akash], ["Lium", r.lium], ["Nosana", r.nosana]];
  const max = Math.max(r.akash, r.lium, r.nosana) * 1.15;
  const idx = spring({ frame: frame - 34, fps, config: { damping: 200 }, durationInFrames: 20 });
  return (
    <AbsoluteFill>
      <Backdrop />
      <Copy n="04" title="Third<br>source." line="Nosana joins Akash and Lium. Its prices are on-chain parameters on Solana." />
      <div style={{ position: "absolute", left: 900, top: 250, width: 880 }}>
        <FadeUp><div style={{ fontFamily: MONO, fontSize: 24, letterSpacing: "0.16em", color: MUTED, marginBottom: 30 }}>RTX 4090 · PROVIDER MEDIANS</div></FadeUp>
        {rows.map(([name, v], i) => {
          const g = spring({ frame: frame - 8 - i * 6, fps, config: { damping: 18, stiffness: 120 } });
          const isNew = name === "Nosana";
          return (
            <div key={name} style={{ display: "flex", alignItems: "center", gap: 24, height: 86, fontFamily: MONO }}>
              <span style={{ width: 170, fontSize: 30, color: isNew ? "#fff" : "#bdbdc2" }}>{name}</span>
              <div style={{ flex: 1, height: 22, background: "rgba(255,255,255,.07)", borderRadius: 11, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${(v / max) * 100 * g}%`, background: isNew ? "#fff" : "rgba(255,255,255,.45)", borderRadius: 11 }} />
              </div>
              <span style={{ width: 130, textAlign: "right", fontSize: 30, color: "#fff" }}>{usd(v * g)}</span>
            </div>
          );
        })}
        <div style={{ height: 1, background: "rgba(255,255,255,.25)", margin: "26px 0" }} />
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", fontFamily: MONO, opacity: idx }}>
          <span style={{ fontSize: 26, letterSpacing: "0.14em", color: MUTED }}>INDEX · MEDIAN OF MEDIANS</span>
          <span style={{ fontSize: 76, fontWeight: 500, color: "#fff" }}>{usd(r.index)}</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- 5: oracle ----------
const CODE = [
  "(uint64 p, uint32 t) = IFlopxOracle(ORACLE)",
  '    .getPrice(bytes32("H100_SXM"));',
  "",
  'require(block.timestamp - t < 2 hours, "stale");',
];
const OracleScene: React.FC<{ h100: number }> = ({ h100 }) => {
  const frame = useCurrentFrame();
  const chars = Math.max(0, (frame - 8) * 3.4);
  let left = chars;
  const ret = interpolate(frame, [52, 64], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <Backdrop />
      <Copy n="05" title="On-chain<br>oracle." line="The same price, readable by any contract on Robinhood Chain. Pushed on a 1% move or hourly." />
      <Window url="FlopxOracle.sol · Robinhood Chain" height={560}>
        <div style={{ padding: "50px 54px", fontFamily: MONO, fontSize: 29, lineHeight: "58px", color: "#e8e8e8" }}>
          {CODE.map((l, i) => {
            const s = l.slice(0, Math.max(0, Math.min(l.length, left)));
            left -= l.length + 2;
            return <div key={i} style={{ whiteSpace: "pre", minHeight: 58 }}>{s}</div>;
          })}
          <div style={{ marginTop: 26, opacity: ret, color: "#fff", fontSize: 34 }}>
            <span style={{ color: MUTED }}>→ p = </span>{Math.round(h100 * 1e6).toLocaleString("en-US").replace(/,/g, "_")}
            <span style={{ color: MUTED }}>{`   // ${usd(h100)} per GPU-hour`}</span>
          </div>
        </div>
      </Window>
    </AbsoluteFill>
  );
};

// ---------- 6: final ----------
const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const list = ["Model fit", "MCP server", "Widget", "Nosana", "Oracle"];
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1100px 640px at 50% 40%, rgba(255,255,255,.1), transparent 65%), ${BLACK}`, justifyContent: "center", alignItems: "center" }}>
      <FadeUp><div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: "0.3em", color: MUTED, textAlign: "center" }}>FLOPX v0.6 · LIVE NOW</div></FadeUp>
      <FadeUp d={4}><div style={{ fontFamily: GEIST, fontWeight: 700, fontSize: 190, letterSpacing: "-0.06em", lineHeight: 1, marginTop: 20,
        background: "linear-gradient(180deg,#fff 45%,#8f8f8f)", WebkitBackgroundClip: "text", color: "transparent" }}>flopx.xyz</div></FadeUp>
      <div style={{ display: "flex", gap: 18, marginTop: 50 }}>
        {list.map((t, i) => (
          <FadeUp key={t} d={10 + i * 3}><div style={{ fontFamily: MONO, fontSize: 24, padding: "12px 22px", borderRadius: 999, border: "1px solid rgba(255,255,255,.25)", color: "#d6d6da" }}>{t}</div></FadeUp>
        ))}
      </div>
      <FadeUp d={28}><div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: "0.2em", color: "#6f6f75", marginTop: 56 }}>OPEN SOURCE · MIT · ROBINHOOD CHAIN · $XFLOP</div></FadeUp>
      <AbsoluteFill style={{ background: BLACK, opacity: interpolate(frame, [96, 110], [0, 1], clamp) }} />
    </AbsoluteFill>
  );
};

// ---------- Timeline ----------
const S = 78; // frames per feature scene
export const V06_FRAMES = 60 + S * 5 + 110;

export const V06: React.FC<V06Props> = ({ date, rtx4090, fit, h100 }) => (
  <AbsoluteFill style={{ backgroundColor: BLACK }}>
    {/* Track from 30.4 s, so its drop (32.4 s) lands on the cut into the first feature at 2.0 s. */}
    <Audio src={staticFile("music.mp3")} trimBefore={Math.round(30.4 * 30)}
      volume={(f) => interpolate(f, [0, 8, V06_FRAMES - 45, V06_FRAMES], [0, 0.9, 0.9, 0], clamp)} />
    <Sequence name="Title" durationInFrames={60}><Title date={date} /></Sequence>
    <Sequence name="Model fit" from={60} durationInFrames={S}><FitScene fit={fit} /></Sequence>
    <Sequence name="MCP" from={60 + S} durationInFrames={S}><McpScene /></Sequence>
    <Sequence name="Widget" from={60 + S * 2} durationInFrames={S}><WidgetScene prices={[h100, 4.0, rtx4090.index]} /></Sequence>
    <Sequence name="Sources" from={60 + S * 3} durationInFrames={S}><SourcesScene r={rtx4090} /></Sequence>
    <Sequence name="Oracle" from={60 + S * 4} durationInFrames={S}><OracleScene h100={h100} /></Sequence>
    <Sequence name="Outro" from={60 + S * 5} durationInFrames={110}><Outro /></Sequence>
  </AbsoluteFill>
);
