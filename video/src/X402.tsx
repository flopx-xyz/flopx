import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";

const { fontFamily: GEIST } = loadGeist("normal", { weights: ["500", "600", "700"], subsets: ["latin"] });
const { fontFamily: MONO } = loadGeistMono("normal", { weights: ["400", "500"], subsets: ["latin"] });

// FLOPX x402 release video (v0.11). White and grey only. The 402 body and the answer are real API output
// captured on 04 Dec 2026; the payment step shows the protocol, not a real transaction.
export type X402Props = { date: string; question: string; answer: string };

const BLACK = "#050506";
const MUTED = "#8a8a90";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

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

const Copy: React.FC<{ n: string; title: string; line: string }> = ({ n, title, line }) => (
  <div style={{ position: "absolute", left: 110, top: 0, bottom: 0, width: 640, display: "flex", flexDirection: "column", justifyContent: "center" }}>
    <FadeUp><div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: "0.2em", color: MUTED }}>{`FLOPX AI · x402 · ${n} / 03`}</div></FadeUp>
    <FadeUp d={3}><div style={{ fontFamily: GEIST, fontWeight: 700, fontSize: 120, lineHeight: 0.95, letterSpacing: "-0.055em", marginTop: 24,
      background: "linear-gradient(180deg,#fff 50%,#8a8a8a)", WebkitBackgroundClip: "text", color: "transparent" }} dangerouslySetInnerHTML={{ __html: title }} /></FadeUp>
    <FadeUp d={8}><div style={{ fontFamily: GEIST, fontWeight: 500, fontSize: 32, lineHeight: 1.4, color: "#a4a4aa", marginTop: 30 }}>{line}</div></FadeUp>
  </div>
);

const Window: React.FC<{ url: string; children: React.ReactNode; height?: number }> = ({ url, children, height = 700 }) => {
  const p = useIn(4, 26);
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: 800, top: 170, perspective: 2400 }}>
      <div style={{ width: 1400, borderRadius: 20, overflow: "hidden", border: "1px solid rgba(255,255,255,.22)", background: "#0b0b0c",
        boxShadow: "0 60px 140px rgba(0,0,0,.85), 0 0 120px rgba(255,255,255,.07)", transformOrigin: "left center",
        transform: `translateX(${interpolate(p, [0, 1], [500, 0])}px) rotateY(${-14 + frame * 0.025}deg) rotateX(5deg) rotateZ(1deg)`, opacity: p }}>
        <div style={{ height: 50, display: "flex", alignItems: "center", gap: 10, padding: "0 20px", borderBottom: "1px solid rgba(255,255,255,.1)", background: "#111113" }}>
          {[0, 1, 2].map((i) => <i key={i} style={{ width: 13, height: 13, borderRadius: 7, background: "#3a3a3d" }} />)}
          <span style={{ marginLeft: 18, padding: "7px 18px", borderRadius: 9, background: "#1b1b1e", fontFamily: MONO, fontSize: 17, color: "#9a9aa0" }}>{url}</span>
        </div>
        <div style={{ height, overflow: "hidden", position: "relative" }}>{children}</div>
      </div>
    </div>
  );
};

/** Typewriter terminal: lines appear one after another. [prefix, text, bright?] */
const Terminal: React.FC<{ lines: [string, string, boolean?][]; speed?: number; start?: number; size?: number }> = ({ lines, speed = 5, start = 8, size = 27 }) => {
  const frame = useCurrentFrame();
  let budget = Math.max(0, (frame - start) * speed);
  return (
    <div style={{ padding: "40px 48px", fontFamily: MONO, fontSize: size, lineHeight: `${Math.round(size * 1.95)}px`, color: "#e8e8e8" }}>
      {lines.map(([pre, text, bright], i) => {
        const shown = text.slice(0, Math.max(0, Math.min(text.length, budget)));
        budget -= text.length + 8;
        if (!shown && i > 0) return null;
        return <div key={i} style={{ whiteSpace: "pre", color: bright ? "#fff" : pre ? "#e8e8e8" : "#a9a9ae", fontWeight: bright ? 500 : 400 }}><span style={{ color: MUTED }}>{pre ? pre + " " : "  "}</span>{shown}</div>;
      })}
      <span style={{ opacity: Math.floor(frame / 12) % 2 ? 0 : 1 }}>▍</span>
    </div>
  );
};

// ---------- 0: title ----------
const Title: React.FC<{ date: string }> = ({ date }) => {
  const frame = useCurrentFrame();
  const p = useIn(0, 16);
  const out = interpolate(frame, [52, 64], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BLACK, justifyContent: "center", alignItems: "center", opacity: out }}>
      <div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: "0.3em", color: MUTED, opacity: p }}>FLOPX AI · PAY PER ANSWER · {date}</div>
      <div style={{ fontFamily: GEIST, fontWeight: 700, fontSize: 380, letterSpacing: "-0.07em", lineHeight: 1, color: "#f2f2f0",
        transform: `scale(${interpolate(frame, [0, 64], [1.12, 1], { ...clamp, easing: Easing.out(Easing.cubic) })})`, opacity: p }}>x402</div>
      <div style={{ height: 3, width: 900, background: "rgba(255,255,255,.6)", transform: `scaleX(${useIn(10)})` }} />
    </AbsoluteFill>
  );
};

// ---------- 1: the 402 ----------
const QuoteScene: React.FC<{ question: string }> = ({ question }) => (
  <AbsoluteFill>
    <Backdrop />
    <Copy n="01" title="A price,<br>not an error." line="Out of free questions? FLOPX AI answers HTTP 402 with a quote your agent can pay." />
    <Window url="agent · POST flopx.xyz/v1/ask">
      <Terminal speed={6} lines={[
        ["$", `ask "${question}"`],
        ["", "HTTP 402 Payment Required", true],
        ["", '"x402Version": 2,'],
        ["", '"network": "eip155:4663",      // Robinhood Chain'],
        ["", '"asset": "USDG",  "amount": "20000"   // $0.02'],
        ["", '"payTo": "0x363f…cafe"'],
      ]} />
    </Window>
  </AbsoluteFill>
);

// ---------- 2: pay ----------
const STEPS = [
  ["01", "Send $0.02", "USDG or ETH, from the agent's own wallet"],
  ["02", "Sign the tx hash", "proves the transfer is yours"],
  ["03", "Retry", "PAYMENT-SIGNATURE header"],
] as const;
const PayScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      <Backdrop />
      <Copy n="02" title="Wallet<br>pays." line="No card, no account. Pay more and the rest stays as credit for the next answers." />
      <div style={{ position: "absolute", left: 900, top: 230, width: 880 }}>
        {STEPS.map(([n, t, s], i) => {
          const g = spring({ frame: frame - 8 - i * 14, fps, config: { damping: 200 }, durationInFrames: 18 });
          const active = frame > 8 + i * 14;
          return (
            <div key={n} style={{ display: "flex", alignItems: "center", gap: 34, padding: "34px 36px", marginBottom: 22, borderRadius: 20,
              border: `1px solid rgba(255,255,255,${active ? 0.28 : 0.1})`, background: "#0b0b0c", opacity: g, transform: `translateX(${interpolate(g, [0, 1], [80, 0])}px)` }}>
              <span style={{ fontFamily: MONO, fontSize: 30, color: MUTED }}>{n}</span>
              <div>
                <div style={{ fontFamily: GEIST, fontWeight: 600, fontSize: 46, color: "#fff", letterSpacing: "-0.02em" }}>{t}</div>
                <div style={{ fontFamily: MONO, fontSize: 22, color: "#9a9aa0", marginTop: 6 }}>{s}</div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------- 3: answer ----------
const wrap = (s: string, n: number) => {
  const out: string[] = []; let cur = "";
  for (const w of s.split(" ")) { if ((cur + " " + w).trim().length > n) { out.push(cur.trim()); cur = w; } else cur += " " + w; }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
const AnswerScene: React.FC<{ answer: string }> = ({ answer }) => (
  <AbsoluteFill>
    <Backdrop />
    <Copy n="03" title="Answer<br>delivered." line="Checked on-chain, charged once, answered from the live FLOPX index." />
    <Window url="agent · retry with PAYMENT-SIGNATURE">
      <Terminal speed={16} size={25} lines={[
        ["$", "ask --pay <txHash> --sign"],
        ["", "HTTP 200 OK", true],
        ...wrap(answer, 62).map((l) => ["", l] as [string, string]),
        ["", "PAYMENT-RESPONSE  success · charged $0.02"],
      ]} />
    </Window>
  </AbsoluteFill>
);

// ---------- 4: final ----------
const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const list = ["$0.02 per answer", "USDG or ETH", "Robinhood Chain", "Extra = credit"];
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1100px 640px at 50% 40%, rgba(255,255,255,.1), transparent 65%), ${BLACK}`, justifyContent: "center", alignItems: "center" }}>
      <FadeUp><div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: "0.3em", color: MUTED, textAlign: "center" }}>FLOPX AI · x402 · LIVE NOW</div></FadeUp>
      <FadeUp d={4}><div style={{ fontFamily: GEIST, fontWeight: 700, fontSize: 150, letterSpacing: "-0.06em", lineHeight: 1, marginTop: 20,
        background: "linear-gradient(180deg,#fff 45%,#8f8f8f)", WebkitBackgroundClip: "text", color: "transparent" }}>flopx.xyz/docs#x402</div></FadeUp>
      <div style={{ display: "flex", gap: 18, marginTop: 50 }}>
        {list.map((t, i) => (
          <FadeUp key={t} d={10 + i * 3}><div style={{ fontFamily: MONO, fontSize: 24, padding: "12px 22px", borderRadius: 999, border: "1px solid rgba(255,255,255,.25)", color: "#d6d6da" }}>{t}</div></FadeUp>
        ))}
      </div>
      <FadeUp d={28}><div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: "0.2em", color: "#6f6f75", marginTop: 56 }}>FREE DAILY QUESTIONS STAY FREE · $XFLOP</div></FadeUp>
      <AbsoluteFill style={{ background: BLACK, opacity: interpolate(frame, [96, 110], [0, 1], clamp) }} />
    </AbsoluteFill>
  );
};

// ---------- Timeline ----------
const S = 105;
export const X402_FRAMES = 64 + S * 3 + 110;

export const X402: React.FC<X402Props> = ({ date, question, answer }) => (
  <AbsoluteFill style={{ backgroundColor: BLACK }}>
    <Audio src={staticFile("music.mp3")} trimBefore={Math.round(30.4 * 30)}
      volume={(f) => interpolate(f, [0, 8, X402_FRAMES - 45, X402_FRAMES], [0, 0.9, 0.9, 0], clamp)} />
    <Sequence name="Title" durationInFrames={64}><Title date={date} /></Sequence>
    <Sequence name="402" from={64} durationInFrames={S}><QuoteScene question={question} /></Sequence>
    <Sequence name="Pay" from={64 + S} durationInFrames={S}><PayScene /></Sequence>
    <Sequence name="Answer" from={64 + S * 2} durationInFrames={S}><AnswerScene answer={answer} /></Sequence>
    <Sequence name="Outro" from={64 + S * 3} durationInFrames={110}><Outro /></Sequence>
  </AbsoluteFill>
);
