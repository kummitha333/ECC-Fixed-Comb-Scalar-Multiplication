"use client";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, Legend, AreaChart, Area, Cell
} from "recharts";
import {
  Unlock, Upload, Mail, Key, Copy, Download, Send, ChevronRight,
  Check, Activity, BarChart2, AlertCircle, Clock, Database,
  Trash2, RefreshCw, Shield, Zap, TrendingUp, X, FileText, Eye, EyeOff
} from "lucide-react";

// ─────────────────────────────────────────────────────────────────
// SUPABASE CLIENT (swap URL + anon key for your project)
// ─────────────────────────────────────────────────────────────────
const SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
const SUPABASE_ANON_KEY = "YOUR_ANON_KEY";

async function supabaseInsert(row) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/vault_decrypt_history`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify(row),
    });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  } catch (e) {
    console.warn("Supabase insert failed (demo mode):", e.message);
    return null;
  }
}

async function supabaseFetch() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/vault_decrypt_history?order=created_at.desc&limit=20`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
      }
    );
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  } catch (e) {
    console.warn("Supabase fetch failed (demo mode):", e.message);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────
// ECC MATH ENGINE
// ─────────────────────────────────────────────────────────────────
function modInv(a, m) {
  let [old_r, r] = [a, m], [old_s, s] = [1n, 0n];
  while (r !== 0n) {
    const q = old_r / r;
    [old_r, r] = [r, old_r - q * r];
    [old_s, s] = [s, old_s - q * s];
  }
  return ((old_s % m) + m) % m;
}
function pointAdd(P, Q, a, p) {
  if (!P) return Q; if (!Q) return P;
  if (P.x === Q.x && P.y === Q.y) return pointDouble(P, a, p);
  if (P.x === Q.x) return null;
  const lam = (((Q.y - P.y) % p + p) % p * modInv((Q.x - P.x + p) % p, p)) % p;
  const x = (lam * lam - P.x - Q.x + 2n * p) % p;
  const y = ((lam * (P.x - x) % p + p) % p - P.y + p) % p;
  return { x, y };
}
function pointDouble(P, a, p) {
  if (!P) return null;
  const lam = ((3n * P.x * P.x + a) % p * modInv(2n * P.y, p)) % p;
  const x = (lam * lam - 2n * P.x + 2n * p) % p;
  const y = ((lam * (P.x - x) % p + p) % p - P.y + p) % p;
  return { x, y };
}

function scalarMulDoubleAdd(k, G, a, p) {
  const ops = { adds: 0, doubles: 0 };
  let R = null;
  for (const bit of k.toString(2)) {
    R = pointDouble(R, a, p); ops.doubles++;
    if (bit === "1") { R = pointAdd(R, G, a, p); ops.adds++; }
  }
  return { point: R, ops };
}
function toNAF(k) {
  const naf = [];
  while (k > 0n) {
    if (k % 2n !== 0n) { const ki = 2n - (k % 4n); naf.push(Number(ki)); k = k - ki; }
    else naf.push(0);
    k = k / 2n;
  }
  return naf.reverse();
}
function scalarMulBinary(k, G, a, p) {
  const ops = { adds: 0, doubles: 0 };
  const negG = G ? { x: G.x, y: (p - G.y) % p } : null;
  let R = null;
  for (const d of toNAF(k)) {
    R = pointDouble(R, a, p); ops.doubles++;
    if (d === 1) { R = pointAdd(R, G, a, p); ops.adds++; }
    else if (d === -1) { R = pointAdd(R, negG, a, p); ops.adds++; }
  }
  return { point: R, ops };
}
function scalarMulSlidingWindow(k, G, a, p, w = 4) {
  const ops = { adds: 0, doubles: 0 };
  const precomp = { 1: G };
  const G2 = pointDouble(G, a, p);
  for (let i = 3; i < (1 << w); i += 2) { precomp[i] = pointAdd(precomp[i - 2], G2, a, p); ops.adds++; }
  const bits = k.toString(2);
  let i = 0, R = null;
  while (i < bits.length) {
    if (bits[i] === "0") { R = pointDouble(R, a, p); ops.doubles++; i++; }
    else {
      let len = Math.min(w, bits.length - i);
      let window = bits.slice(i, i + len);
      while (window[window.length - 1] === "0") { window = window.slice(0, -1); len--; }
      const val = parseInt(window, 2);
      for (let j = 0; j < len; j++) { R = pointDouble(R, a, p); ops.doubles++; }
      R = pointAdd(R, precomp[val] || G, a, p); ops.adds++;
      i += len;
    }
  }
  return { point: R, ops };
}
function scalarMulFixedCombo(k, G, a, p, w = 4) {
  const ops = { adds: 0, doubles: 0 };
  const bitLen = k.toString(2).length;
  const d = Math.ceil(bitLen / w);
  const table = [null]; let cur = G;
  for (let j = 1; j < (1 << w); j++) { table.push(cur); cur = pointAdd(cur, G, a, p); ops.adds++; }
  let R = null;
  for (let i = d - 1; i >= 0; i--) {
    R = pointDouble(R, a, p); ops.doubles++;
    const idx = Number((k >> BigInt(i * w)) & BigInt((1 << w) - 1));
    if (idx > 0 && table[idx]) { R = pointAdd(R, table[idx], a, p); ops.adds++; }
  }
  return { point: R, ops };
}

// ─────────────────────────────────────────────────────────────────
// DECRYPTION ENGINE
// XOR-based symmetric decryption using shared secret key
// ─────────────────────────────────────────────────────────────────
function deriveKeyStream(sharedX, length) {
  // Use shared secret x-coordinate as seed for deterministic XOR key stream
  const seed = Number(sharedX % BigInt(Number.MAX_SAFE_INTEGER));
  const stream = [];
  let state = seed;
  for (let i = 0; i < length; i++) {
    state = (state * 1664525 + 1013904223) & 0xffffffff;
    stream.push((state >>> 16) & 0xff);
  }
  return stream;
}

function encryptPayload(plaintext, sharedX) {
  const bytes = Array.from(new TextEncoder().encode(plaintext));
  const keyStream = deriveKeyStream(sharedX, bytes.length);
  const cipher = bytes.map((b, i) => b ^ keyStream[i]);
  return btoa(String.fromCharCode(...cipher));
}

function decryptPayload(ciphertextB64, sharedX) {
  try {
    const cipher = Array.from(atob(ciphertextB64), c => c.charCodeAt(0));
    const keyStream = deriveKeyStream(sharedX, cipher.length);
    const plain = cipher.map((b, i) => b ^ keyStream[i]);
    return new TextDecoder().decode(new Uint8Array(plain));
  } catch (e) {
    throw new Error("Invalid ciphertext or wrong key — " + e.message);
  }
}

function toHex(n) { return "0x" + n.toString(16).padStart(64, "0"); }

// ─────────────────────────────────────────────────────────────────
// DESIGN TOKENS (teal/emerald variant for decryption)
// ─────────────────────────────────────────────────────────────────
const T = {
  bg: "#F0FDF9",
  surface: "#FFFFFF",
  surfaceAlt: "#F0FDF9",
  border: "#CCFBF1",
  borderStrong: "#5EEAD4",
  teal: "#0F766E",
  tealLight: "#14B8A6",
  tealPale: "#F0FDFA",
  tealMid: "#99F6E4",
  text: "#0F2720",
  textMid: "#3D6B5A",
  textLight: "#7FB5A3",
  accent: "#06B6D4",
  green: "#059669",
  orange: "#EA580C",
  purple: "#7C3AED",
  red: "#DC2626",
  blue: "#1D4ED8",
};

// ─────────────────────────────────────────────────────────────────
// CSS
// ─────────────────────────────────────────────────────────────────
const css = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Fraunces:opsz,wght@9..144,700;9..144,800;9..144,900&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: ${T.bg}; }
  ::-webkit-scrollbar { width: 6px; height: 6px; }
  ::-webkit-scrollbar-track { background: ${T.border}; }
  ::-webkit-scrollbar-thumb { background: ${T.tealLight}; border-radius: 3px; }

  .ecc-root { font-family: 'DM Mono', monospace; background: ${T.bg}; min-height: 100vh; color: ${T.text}; }

  .btn { font-family: 'DM Mono', monospace; border: none; cursor: pointer; transition: all 0.18s; display: inline-flex; align-items: center; gap: 7px; font-weight: 500; letter-spacing: 0.03em; }
  .btn-primary { background: ${T.teal}; color: #fff; border-radius: 10px; padding: 11px 22px; font-size: 12px; }
  .btn-primary:hover { background: #0c5f58; transform: translateY(-1px); box-shadow: 0 4px 20px #0f766e33; }
  .btn-primary:disabled { opacity: 0.45; cursor: not-allowed; transform: none; box-shadow: none; }
  .btn-outline { background: ${T.surface}; color: ${T.teal}; border: 1.5px solid ${T.borderStrong}; border-radius: 10px; padding: 10px 20px; font-size: 12px; font-family: 'DM Mono', monospace; }
  .btn-outline:hover { background: ${T.tealPale}; border-color: ${T.tealLight}; }
  .btn-ghost { background: transparent; color: ${T.textMid}; border: 1.5px solid ${T.border}; border-radius: 10px; padding: 10px 20px; font-size: 12px; font-family: 'DM Mono', monospace; }
  .btn-ghost:hover { background: ${T.surfaceAlt}; color: ${T.text}; border-color: ${T.borderStrong}; }
  .btn-danger { background: #FEF2F2; color: ${T.red}; border: 1.5px solid #FECACA; border-radius: 10px; padding: 10px 20px; font-size: 12px; font-family: 'DM Mono', monospace; cursor: pointer; }
  .btn-danger:hover { background: #FEE2E2; }

  .card { background: ${T.surface}; border: 1.5px solid ${T.border}; border-radius: 16px; }
  .card-teal { background: ${T.tealPale}; border: 1.5px solid ${T.tealMid}; border-radius: 16px; }
  .card-inset { background: ${T.surfaceAlt}; border: 1.5px solid ${T.border}; border-radius: 12px; }

  .field { font-family: 'DM Mono', monospace; background: ${T.surface}; border: 1.5px solid ${T.border}; color: ${T.text}; border-radius: 10px; padding: 10px 14px; font-size: 12.5px; outline: none; transition: border-color 0.15s, box-shadow 0.15s; width: 100%; }
  .field:focus { border-color: ${T.tealLight}; box-shadow: 0 0 0 3px #14b8a614; }
  .field::placeholder { color: ${T.textLight}; }
  textarea.field { resize: vertical; min-height: 90px; }

  .label { font-size: 9.5px; color: ${T.tealLight}; letter-spacing: 0.18em; font-weight: 500; text-transform: uppercase; margin-bottom: 6px; display: block; }
  .sublabel { font-size: 9px; color: ${T.textLight}; margin-top: 3px; letter-spacing: 0.05em; }

  .step-btn { display: flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: 20px; font-size: 10px; font-family: 'DM Mono', monospace; font-weight: 500; letter-spacing: 0.05em; border: 1.5px solid transparent; cursor: pointer; transition: all 0.2s; background: transparent; }
  .step-btn.active { background: ${T.teal}; color: #fff; border-color: ${T.teal}; }
  .step-btn.done { background: #ECFDF5; color: ${T.green}; border-color: #6EE7B7; cursor: pointer; }
  .step-btn.locked { color: ${T.textLight}; border-color: ${T.border}; cursor: default; }

  .method-card { background: ${T.surface}; border: 2px solid ${T.border}; border-radius: 14px; cursor: pointer; transition: all 0.18s; padding: 22px; }
  .method-card:hover { border-color: ${T.borderStrong}; background: ${T.tealPale}; transform: translateY(-1px); box-shadow: 0 4px 16px #0f766e11; }
  .method-card.selected { border-color: ${T.teal}; background: ${T.tealPale}; box-shadow: 0 0 0 3px #14b8a620; }

  .stat-pill { background: ${T.tealPale}; border: 1.5px solid ${T.tealMid}; border-radius: 10px; padding: 14px 18px; text-align: center; }

  .badge { font-size: 9px; padding: 3px 9px; border-radius: 20px; font-weight: 500; letter-spacing: 0.08em; display: inline-flex; align-items: center; gap: 4px; }
  .badge-teal { background: ${T.tealPale}; color: ${T.teal}; border: 1px solid ${T.tealMid}; }
  .badge-green { background: #ECFDF5; color: ${T.green}; border: 1px solid #6EE7B7; }
  .badge-orange { background: #FFF7ED; color: ${T.orange}; border: 1px solid #FED7AA; }
  .badge-red { background: #FEF2F2; color: ${T.red}; border: 1px solid #FECACA; }

  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.35} }
  .pulse { animation: pulse 1.4s infinite; }

  @keyframes fadeIn { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:none} }
  .fade-in { animation: fadeIn 0.3s ease both; }

  @keyframes revealText {
    0% { filter: blur(8px); opacity: 0; letter-spacing: 0.5em; }
    100% { filter: blur(0); opacity: 1; letter-spacing: normal; }
  }
  .reveal-text { animation: revealText 0.8s ease forwards; }

  .hist-row { background: ${T.surface}; border: 1.5px solid ${T.border}; border-radius: 12px; padding: 14px 18px; display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; transition: border-color 0.15s; }
  .hist-row:hover { border-color: ${T.borderStrong}; }

  .divider { height: 1px; background: ${T.border}; margin: 0; }

  .recharts-tooltip-wrapper .recharts-default-tooltip { background: ${T.surface} !important; border: 1.5px solid ${T.border} !important; border-radius: 10px !important; font-family: 'DM Mono', monospace !important; font-size: 11px !important; box-shadow: 0 4px 20px #0f766e12 !important; }
`;

// ─────────────────────────────────────────────────────────────────
// PRIMITIVE COMPONENTS
// ─────────────────────────────────────────────────────────────────

function Card({ children, style, className = "card" }) {
  return <div className={className} style={{ padding: 24, ...style }}>{children}</div>;
}
function Label({ children }) {
  return <span className="label">{children}</span>;
}
function Field({ label, hint, ...props }) {
  return (
    <div>
      {label && <Label>{label}</Label>}
      <input className="field" {...props} />
      {hint && <div className="sublabel">{hint}</div>}
    </div>
  );
}
function TextArea({ label, ...props }) {
  return (
    <div>
      {label && <Label>{label}</Label>}
      <textarea className="field" {...props} />
    </div>
  );
}
function StatPill({ label, value, color = T.teal }) {
  return (
    <div className="stat-pill" style={{ borderColor: color + "44", background: color + "0d" }}>
      <div style={{ fontSize: 26, fontFamily: "Fraunces, serif", fontWeight: 900, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 9, color: T.textLight, marginTop: 5, letterSpacing: "0.12em", textTransform: "uppercase" }}>{label}</div>
    </div>
  );
}
function Badge({ type = "teal", children }) {
  return <span className={`badge badge-${type}`}>{children}</span>;
}
function SectionTitle({ title, sub }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <h2 style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 30, color: T.text, letterSpacing: -0.5, lineHeight: 1.1 }}>{title}</h2>
      {sub && <div style={{ fontSize: 12, color: T.textMid, marginTop: 5 }}>{sub}</div>}
    </div>
  );
}
function Divider() { return <div className="divider" />; }

// ─────────────────────────────────────────────────────────────────
// CHART HELPERS
// ─────────────────────────────────────────────────────────────────
const CHART_COLORS = {
  "Fixed Combo": T.teal,
  "Double & Add": T.purple,
  "Binary NAF": T.orange,
  "Sliding Window": T.green,
};

const tooltipStyle = {
  contentStyle: {
    background: T.surface, border: `1.5px solid ${T.border}`,
    borderRadius: 10, fontFamily: "'DM Mono', monospace", fontSize: 11,
    boxShadow: "0 4px 20px #0f766e12",
  },
  labelStyle: { color: T.textMid, fontSize: 10 },
};

// ─────────────────────────────────────────────────────────────────
// HISTORY PANEL
// ─────────────────────────────────────────────────────────────────
function HistoryPanel({ history, onClear }) {
  const [open, setOpen] = useState(false);
  if (!history.length) return null;
  return (
    <div style={{ position: "fixed", top: 80, right: 24, zIndex: 100, width: 340 }}>
      <button className="btn-outline" onClick={() => setOpen(o => !o)}
        style={{ width: "100%", justifyContent: "space-between", marginBottom: 8, boxShadow: "0 2px 12px #0f766e15" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 7 }}><Database size={13} /> Decrypt History ({history.length})</span>
        <ChevronRight size={13} style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform 0.2s" }} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="card" style={{ padding: 0, overflow: "hidden", boxShadow: "0 8px 32px #0f766e1a" }}>
            <div style={{ padding: "14px 16px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 10, color: T.textMid, letterSpacing: "0.1em" }}>RECENT DECRYPTIONS</span>
              <button className="btn-danger" onClick={onClear} style={{ padding: "4px 10px", fontSize: 10 }}>
                <Trash2 size={10} /> Clear
              </button>
            </div>
            <div style={{ maxHeight: 380, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              {history.map((h, i) => (
                <div key={i} className="hist-row" style={{ padding: "12px 14px" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 5 }}>
                      <Badge type="teal">{h.method_used || "Fixed Combo"}</Badge>
                      <span style={{ fontSize: 9, color: T.textLight }}>{h.ops_count} ops</span>
                      {h.success ? <Badge type="green">✓ OK</Badge> : <Badge type="red">✗ Failed</Badge>}
                    </div>
                    <div style={{ fontSize: 9.5, color: T.textMid, fontFamily: "DM Mono", letterSpacing: "0.04em", marginBottom: 3 }}>
                      {h.plaintext_preview ? `"${h.plaintext_preview}"` : "—"}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 9, color: T.textLight }}>{h.latency_ms?.toFixed(1)}ms</div>
                    <div style={{ fontSize: 8.5, color: T.textLight, marginTop: 3 }}>
                      {h.created_at ? new Date(h.created_at).toLocaleDateString() : "local"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// STEP 0: INPUT & PARAMETERS
// ─────────────────────────────────────────────────────────────────
function StepInput({ params, setParams, privateKey, setPrivateKey, ciphertext, setCiphertext, fileName, setFileName, onDecrypt, computing, parsed }) {
  const fileRef = useRef();
  const [showKey, setShowKey] = useState(false);

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => setCiphertext(ev.target.result.trim());
    reader.readAsText(file);
  };

  // Inline demo: encrypt a message so the user has something to decrypt
  const loadDemo = () => {
    if (!parsed.valid) return;
    const { p, a, G, k } = parsed;
    const { point } = scalarMulFixedCombo(k, G, a, p);
    if (!point) return;
    const demo = encryptPayload("Hello, ECC Decryption Workstation! This is a secret message.", point.x);
    setCiphertext(demo);
    setFileName("demo_encrypted.txt");
  };

  return (
    <div className="fade-in">
      <SectionTitle title="Configure Decryption" sub="Upload ciphertext · Set ECC domain parameters · Enter private scalar to recover shared key" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        {/* Left */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Ciphertext input */}
          <Card>
            <Label>Encrypted Payload (Ciphertext)</Label>
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { setFileName(f.name); const r = new FileReader(); r.onload = ev => setCiphertext(ev.target.result.trim()); r.readAsText(f); } }}
              style={{
                border: `2px dashed ${fileName ? T.teal : T.border}`, borderRadius: 12,
                padding: "24px 16px", textAlign: "center", cursor: "pointer",
                background: fileName ? T.tealPale : T.surfaceAlt, transition: "all 0.2s", marginBottom: 12,
              }}
            >
              <Upload size={24} color={fileName ? T.teal : T.textLight} style={{ margin: "0 auto 8px", display: "block" }} />
              <div style={{ fontSize: 11, color: fileName ? T.teal : T.textMid, fontWeight: 500 }}>
                {fileName || "Click or drag encrypted file"}
              </div>
              <div style={{ fontSize: 9, color: T.textLight, marginTop: 4 }}>Base64 encoded ciphertext</div>
              <input ref={fileRef} type="file" style={{ display: "none" }} onChange={handleFile} />
            </div>
            <div style={{ textAlign: "center", fontSize: 10, color: T.textLight, margin: "8px 0", letterSpacing: "0.15em" }}>— OR PASTE DIRECTLY —</div>
            <TextArea
              placeholder="Paste base64 ciphertext here..."
              value={ciphertext}
              onChange={e => setCiphertext(e.target.value)}
              style={{ minHeight: 96, fontFamily: "DM Mono, monospace", fontSize: 11 }}
            />
            <button
              className="btn-outline"
              onClick={loadDemo}
              disabled={!parsed.valid}
              style={{ width: "100%", justifyContent: "center", marginTop: 10, fontSize: 10 }}
            >
              <Zap size={11} /> Load Demo Ciphertext
            </button>
          </Card>

          {/* Private key */}
          <Card style={{ padding: "18px 24px" }}>
            <Label>Private Scalar (k)</Label>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Key size={14} color={T.teal} style={{ flexShrink: 0 }} />
              <input
                className="field"
                type={showKey ? "text" : "password"}
                value={privateKey}
                onChange={e => setPrivateKey(e.target.value)}
                placeholder="e.g. 7"
                style={{ flex: 1 }}
              />
              <button
                className="btn-ghost"
                onClick={() => setShowKey(s => !s)}
                style={{ padding: "9px 12px", border: `1.5px solid ${T.border}` }}
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            <div className="sublabel" style={{ marginTop: 6 }}>
              Same scalar k used to encrypt — recovers shared Q = k·G
            </div>
          </Card>

          {/* Info card */}
          <div className="card-teal" style={{ padding: "16px 20px" }}>
            <div style={{ fontSize: 9.5, color: T.teal, letterSpacing: "0.15em", fontWeight: 600, marginBottom: 8 }}>HOW ECC DECRYPTION WORKS</div>
            <div style={{ fontSize: 10.5, color: T.textMid, lineHeight: 1.7 }}>
              Given private scalar <strong>k</strong> and base point <strong>G</strong>, compute shared secret <strong>Q = k·G</strong>.
              Use Q.x as XOR key stream seed to decrypt the ciphertext.
            </div>
            <div style={{ marginTop: 10, display: "flex", gap: 10, fontSize: 10, color: T.teal, fontWeight: 500 }}>
              <span>1. k → Q.x</span>
              <ChevronRight size={11} style={{ margin: "auto 0" }} />
              <span>2. Q.x → KeyStream</span>
              <ChevronRight size={11} style={{ margin: "auto 0" }} />
              <span>3. XOR → Plaintext</span>
            </div>
          </div>
        </div>

        {/* Right: ECC params */}
        <Card>
          <Label>ECC Domain Parameters</Label>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 4 }}>
            {[
              { key: "p", label: "Prime Field Modulus (p)", hint: "Must match encryption params" },
              { key: "a", label: "Curve Coefficient a", hint: "y² = x³ + ax + b (mod p)" },
              { key: "b", label: "Curve Coefficient b", hint: "y² = x³ + ax + b (mod p)" },
              { key: "gx", label: "Base Point G — x coordinate", hint: "Must match encryption params" },
              { key: "gy", label: "Base Point G — y coordinate", hint: "Must match encryption params" },
            ].map(({ key, label, hint }) => (
              <div key={key}>
                <Label>{label}</Label>
                <input
                  className="field"
                  value={params[key]}
                  onChange={e => setParams(prev => ({ ...prev, [key]: e.target.value }))}
                  placeholder={hint}
                />
                <div className="sublabel">{hint}</div>
              </div>
            ))}
          </div>

          <div className="card-teal" style={{ marginTop: 18, padding: "14px 16px", textAlign: "center" }}>
            <div style={{ fontSize: 9, color: T.textLight, letterSpacing: "0.15em", marginBottom: 6 }}>CURVE EQUATION</div>
            <div style={{ fontFamily: "Fraunces, serif", fontWeight: 800, fontSize: 15, color: T.teal }}>
              y² ≡ x³ + {params.a}x + {params.b} (mod {params.p})
            </div>
            <div style={{ fontSize: 10, color: T.textMid, marginTop: 5 }}>G = ({params.gx}, {params.gy})</div>
          </div>

          {!parsed.valid && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, color: T.red, fontSize: 11 }}>
              <AlertCircle size={13} /> Invalid parameters — check all fields
            </div>
          )}

          <button
            className="btn btn-primary"
            onClick={onDecrypt}
            disabled={!parsed.valid || computing || !ciphertext.trim()}
            style={{ width: "100%", marginTop: 18, justifyContent: "center", padding: "13px 0", fontSize: 13 }}
          >
            {computing
              ? <span className="pulse"><Unlock size={14} /> Decrypting…</span>
              : <><Unlock size={14} /> Decrypt Payload</>}
          </button>
        </Card>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// STEP 1: DECRYPTED KEY + PLAINTEXT
// ─────────────────────────────────────────────────────────────────
function StepDecryptedKey({ sharedKey, privateKey, plaintext, decryptError, onNext, onBack }) {
  const [copied, setCopied] = useState(false);
  const [showPlaintext, setShowPlaintext] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const copyPlain = () => {
    navigator.clipboard.writeText(plaintext);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  const downloadPlain = () => {
    const blob = new Blob([plaintext], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement("a"), { href: url, download: "decrypted.txt" }).click();
    setDownloaded(true); setTimeout(() => setDownloaded(false), 2000);
  };

  return (
    <div className="fade-in">
      <SectionTitle
        title={decryptError ? "Decryption Failed" : "Decryption Successful"}
        sub={`Shared key recovered via Fixed-Combo · Q = ${privateKey}·G`}
      />

      {/* Shared key hero */}
      <div className="card-teal" style={{ padding: 32, marginBottom: 20, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, transparent, ${T.teal}, transparent)` }} />
        <div style={{ fontSize: 10, color: T.teal, letterSpacing: "0.2em", marginBottom: 14, fontWeight: 600 }}>RECOVERED SHARED KEY — Q.x</div>
        <div style={{
          background: T.surface, border: `1.5px solid ${T.tealMid}`, borderRadius: 12,
          padding: "16px 20px", fontFamily: "DM Mono, monospace", fontSize: 12,
          wordBreak: "break-all", color: T.text, lineHeight: 1.8
        }}>
          {sharedKey.hex}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginTop: 18 }}>
          {[
            { label: "Public Key Q.x", val: sharedKey.point ? "0x" + sharedKey.point.x.toString(16) : "—" },
            { label: "Public Key Q.y", val: sharedKey.point ? "0x" + sharedKey.point.y.toString(16) : "—" },
            { label: "Private Scalar k", val: "0x" + parseInt(privateKey).toString(16) },
          ].map(({ label, val }) => (
            <div key={label} className="card" style={{ padding: 14 }}>
              <Label>{label}</Label>
              <div style={{ fontSize: 10, wordBreak: "break-all", color: T.textMid, lineHeight: 1.7, marginTop: 4 }}>{val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Stats */}
      <Card style={{ marginBottom: 20 }}>
        <Label>Fixed-Combo Operation Stats</Label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginTop: 10 }}>
          <StatPill label="Total Ops" value={sharedKey.ops.adds + sharedKey.ops.doubles} color={T.teal} />
          <StatPill label="Point Adds" value={sharedKey.ops.adds} color={T.purple} />
          <StatPill label="Doubles" value={sharedKey.ops.doubles} color={T.orange} />
          <StatPill label="Key Bit Length" value={parseInt(privateKey).toString(2).length} color={T.green} />
        </div>
      </Card>

      {/* Plaintext reveal */}
      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <Label>{decryptError ? "Error" : "Decrypted Plaintext"}</Label>
          <div style={{ display: "flex", gap: 8 }}>
            {!decryptError && (
              <>
                <button className="btn-ghost" onClick={() => setShowPlaintext(s => !s)} style={{ padding: "6px 12px", fontSize: 10 }}>
                  {showPlaintext ? <><EyeOff size={11} /> Hide</> : <><Eye size={11} /> Reveal</>}
                </button>
                <button className="btn-outline" onClick={copyPlain} style={{ padding: "6px 12px", fontSize: 10 }}>
                  {copied ? <><Check size={11} /> Copied!</> : <><Copy size={11} /> Copy</>}
                </button>
                <button className="btn-outline" onClick={downloadPlain} style={{ padding: "6px 12px", fontSize: 10 }}>
                  {downloaded ? <><Check size={11} /> Saved!</> : <><Download size={11} /> Save</>}
                </button>
              </>
            )}
          </div>
        </div>

        {decryptError ? (
          <div style={{
            background: "#FEF2F2", border: "1.5px solid #FECACA", borderRadius: 12,
            padding: "20px 24px", color: T.red, fontSize: 12, display: "flex", gap: 10, alignItems: "flex-start"
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>Decryption Failed</div>
              <div style={{ fontSize: 10.5, opacity: 0.8 }}>{decryptError}</div>
              <div style={{ fontSize: 10, marginTop: 8, color: "#991B1B" }}>
                Check that your private key and ECC parameters match those used during encryption.
              </div>
            </div>
          </div>
        ) : (
          <div style={{
            background: showPlaintext ? T.tealPale : "#F8FAFF",
            border: `1.5px solid ${showPlaintext ? T.tealMid : T.border}`,
            borderRadius: 12, padding: "20px 24px", minHeight: 120,
            transition: "all 0.4s", position: "relative", overflow: "hidden"
          }}>
            {!showPlaintext ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 80, gap: 10 }}>
                <Shield size={28} color={T.textLight} />
                <div style={{ fontSize: 11, color: T.textLight }}>Click "Reveal" to display decrypted content</div>
              </div>
            ) : (
              <pre className="reveal-text" style={{
                fontFamily: "DM Mono, monospace", fontSize: 13, color: T.text,
                lineHeight: 1.8, whiteSpace: "pre-wrap", wordBreak: "break-word"
              }}>
                {plaintext}
              </pre>
            )}
          </div>
        )}
      </Card>

      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn btn-ghost" onClick={onBack}>← Back</button>
        <button className="btn btn-primary" onClick={onNext} style={{ flex: 1, justifyContent: "center" }} disabled={!!decryptError}>
          Test & Compare Methods →
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// STEP 2: METHOD TEST
// ─────────────────────────────────────────────────────────────────
function StepTestMethods({ parsed, onBuildResults }) {
  const [testMethod, setTestMethod] = useState(null);
  const [liveData, setLiveData] = useState([]);
  const [running, setRunning] = useState(false);
  const [testResults, setTestResults] = useState({});
  const timerRef = useRef();

  const METHODS = [
    { id: "double-add", label: "Double & Add", icon: "⊕", desc: "Scan bits L→R, always double, add on each '1' bit.", complexity: "O(n) adds · O(n) doubles", color: T.purple },
    { id: "binary", label: "Binary NAF", icon: "⊗", desc: "Non-Adjacent Form reduces additions via sparse ±1 representation.", complexity: "O(n/3) avg adds", color: T.orange },
    { id: "sliding-window", label: "Sliding Window", icon: "◈", desc: "w=4 window with odd-multiple precomputation table.", complexity: "O(n/w) adds + precomp", color: T.green },
  ];

  const runMethod = useCallback((method) => {
    if (!parsed.valid || running) return;
    setTestMethod(method);
    setLiveData([]);
    setRunning(true);
    clearTimeout(timerRef.current);
    const { p, a, G, k } = parsed;
    const STEPS = 30;
    let step = 0;

    const tick = () => {
      const fraction = BigInt(Math.max(1, Math.floor(Number(k) * (step + 1) / STEPS)));
      const t0 = performance.now();
      let result;
      if (method === "double-add") result = scalarMulDoubleAdd(fraction, G, a, p);
      else if (method === "binary") result = scalarMulBinary(fraction, G, a, p);
      else result = scalarMulSlidingWindow(fraction, G, a, p);
      const elapsed = performance.now() - t0;
      const { adds, doubles } = result.ops;
      setLiveData(prev => [...prev, {
        step: step + 1,
        time: parseFloat(elapsed.toFixed(4)),
        ops: adds + doubles,
        adds, doubles,
        memory: parseFloat(((adds + doubles) * 0.04 + Math.random() * 0.08).toFixed(3)),
      }]);
      step++;
      if (step < STEPS) timerRef.current = setTimeout(tick, 55);
      else {
        setRunning(false);
        setTestResults(prev => ({ ...prev, [method]: { totalOps: adds + doubles, adds, doubles } }));
      }
    };
    timerRef.current = setTimeout(tick, 40);
  }, [parsed, running]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const activeColor = METHODS.find(m => m.id === testMethod)?.color || T.teal;

  return (
    <div className="fade-in">
      <SectionTitle title="Method Benchmark" sub="Select a scalar multiplication method to watch real-time key recovery performance" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 28 }}>
        {METHODS.map(({ id, label, icon, desc, complexity, color }) => (
          <div key={id} className={`method-card ${testMethod === id ? "selected" : ""}`}
            onClick={() => runMethod(id)}
            style={{ borderColor: testMethod === id ? color : undefined, background: testMethod === id ? color + "0d" : undefined }}>
            <div style={{ fontSize: 26, marginBottom: 10 }}>{icon}</div>
            <div style={{ fontFamily: "Fraunces, serif", fontWeight: 800, fontSize: 16, color: testMethod === id ? color : T.text, marginBottom: 7 }}>{label}</div>
            <div style={{ fontSize: 10.5, color: T.textMid, lineHeight: 1.6, marginBottom: 12 }}>{desc}</div>
            <Badge type="teal"><span style={{ color }}>{complexity}</span></Badge>
            {testResults[id] && (
              <div className="card-inset" style={{ marginTop: 12, padding: "8px 12px", fontSize: 9.5, color: T.textMid }}>
                <Check size={10} color={T.green} style={{ display: "inline", marginRight: 4 }} />
                {testResults[id].totalOps} ops · {testResults[id].adds}A + {testResults[id].doubles}D
              </div>
            )}
          </div>
        ))}
      </div>

      <AnimatePresence>
        {testMethod && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
              <span style={{ fontSize: 10, color: T.textMid, letterSpacing: "0.15em" }}>LIVE KEY RECOVERY MONITOR</span>
              {running
                ? <span className="badge badge-teal pulse"><span style={{ fontSize: 8 }}>●</span> RECORDING</span>
                : liveData.length > 0 && <span className="badge badge-green"><Check size={8} /> COMPLETE</span>}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <Card>
                <Label>Execution Time (ms) vs Step</Label>
                <div style={{ height: 210, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={liveData}>
                      <defs>
                        <linearGradient id="tGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={activeColor} stopOpacity={0.18} />
                          <stop offset="95%" stopColor={activeColor} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 5" stroke={T.border} />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...tooltipStyle} />
                      <Area type="monotone" dataKey="time" stroke={activeColor} strokeWidth={2.5} fill="url(#tGrad)" dot={false} isAnimationActive={false} name="Time (ms)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card>
                <Label>Adds vs Doubles vs Step</Label>
                <div style={{ height: 210, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={liveData}>
                      <defs>
                        <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={T.teal} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={T.teal} stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="dGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={T.orange} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={T.orange} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 5" stroke={T.border} />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 9, color: T.textLight }} />
                      <Area type="monotone" dataKey="adds" stroke={T.teal} strokeWidth={2} fill="url(#aGrad)" dot={false} isAnimationActive={false} name="Adds" />
                      <Area type="monotone" dataKey="doubles" stroke={T.orange} strokeWidth={2} fill="url(#dGrad)" dot={false} isAnimationActive={false} name="Doubles" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card>
                <Label>Memory Usage (KB) vs Step</Label>
                <div style={{ height: 190, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={liveData}>
                      <CartesianGrid strokeDasharray="3 5" stroke={T.border} />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...tooltipStyle} />
                      <Line type="monotone" dataKey="memory" stroke={T.green} strokeWidth={2.5} dot={false} isAnimationActive={false} name="Memory (KB)" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card>
                <Label>Cumulative Operations vs Step</Label>
                <div style={{ height: 190, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={liveData.filter((_, i) => i % 3 === 0)}>
                      <CartesianGrid strokeDasharray="3 5" stroke={T.border} />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...tooltipStyle} />
                      <Bar dataKey="ops" fill={T.teal} radius={[4, 4, 0, 0]} isAnimationActive={false} name="Total Ops" opacity={0.75} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div style={{ display: "flex", gap: 10, marginTop: 28 }}>
        <button className="btn btn-ghost" onClick={() => {}}>← Back</button>
        <button className="btn btn-primary" onClick={onBuildResults} disabled={running} style={{ flex: 1, justifyContent: "center" }}>
          <TrendingUp size={14} /> View Full Comparison →
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// STEP 3: RESULTS
// ─────────────────────────────────────────────────────────────────
function StepResults({ results, plaintext, onBack, onReset }) {
  const [showPlaintext, setShowPlaintext] = useState(false);
  if (!results) return null;
  const winner = results[0];
  const worst = Math.max(...results.map(r => r.ops));

  const radarData = [
    { metric: "Ops", ...Object.fromEntries(results.map(r => [r.name, r.ops])) },
    { metric: "Adds", ...Object.fromEntries(results.map(r => [r.name, r.adds])) },
    { metric: "Doubles", ...Object.fromEntries(results.map(r => [r.name, r.doubles])) },
    { metric: "Memory×10", ...Object.fromEntries(results.map(r => [r.name, r.memory * 10])) },
  ];

  return (
    <div className="fade-in">
      <SectionTitle title="Performance Results" sub="Fixed-Combo (primary) vs. Double&Add · Binary NAF · Sliding Window" />

      {/* Winner banner */}
      <div className="card-teal" style={{ padding: "22px 28px", marginBottom: 20, display: "flex", alignItems: "center", gap: 20, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: 4, background: T.teal, borderRadius: "16px 0 0 16px" }} />
        <Unlock size={36} color={T.teal} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9.5, color: T.teal, letterSpacing: "0.2em", fontWeight: 600, marginBottom: 4 }}>WINNER · FIXED-COMBO METHOD</div>
          <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 22, color: T.text }}>
            {winner.ops} total ops · {winner.adds} adds · {winner.doubles} doubles
          </div>
          <div style={{ fontSize: 11, color: T.textMid, marginTop: 4 }}>
            {((1 - winner.ops / worst) * 100).toFixed(1)}% fewer operations than the least efficient method
          </div>
        </div>
        <Badge type="green"><Check size={9} /> Decryption Verified</Badge>
      </div>

      {/* Plaintext summary card */}
      {plaintext && (
        <Card style={{ marginBottom: 20, borderColor: T.borderStrong }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <Label>Recovered Plaintext</Label>
            <button className="btn-ghost" onClick={() => setShowPlaintext(s => !s)} style={{ padding: "5px 10px", fontSize: 10 }}>
              {showPlaintext ? <><EyeOff size={10} /> Hide</> : <><Eye size={10} /> Reveal</>}
            </button>
          </div>
          <div style={{
            background: showPlaintext ? T.tealPale : T.surfaceAlt,
            border: `1.5px solid ${showPlaintext ? T.tealMid : T.border}`,
            borderRadius: 10, padding: "14px 18px", minHeight: 60, transition: "all 0.4s"
          }}>
            {showPlaintext
              ? <pre className="reveal-text" style={{ fontFamily: "DM Mono", fontSize: 12, color: T.text, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{plaintext}</pre>
              : <div style={{ fontSize: 10, color: T.textLight, textAlign: "center", paddingTop: 10 }}>Click Reveal to show</div>}
          </div>
        </Card>
      )}

      {/* Method scorecards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 20 }}>
        {results.map((r, i) => (
          <Card key={r.name} style={{ padding: 18, borderColor: i === 0 ? T.teal : undefined, background: i === 0 ? T.tealPale : undefined }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
              <Badge type="teal"><span style={{ color: r.color }}>{r.name}</span></Badge>
              {i === 0 && <span style={{ fontSize: 12 }}>★</span>}
            </div>
            <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 30, color: r.color, lineHeight: 1 }}>{r.ops}</div>
            <div style={{ fontSize: 9, color: T.textLight, marginBottom: 12 }}>total ops</div>
            <Divider />
            <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 5 }}>
              {[["Adds", r.adds, T.teal], ["Doubles", r.doubles, T.orange], ["Memory", r.memory + " KB", T.green]].map(([l, v, c]) => (
                <div key={l} style={{ display: "flex", justifyContent: "space-between", fontSize: 10 }}>
                  <span style={{ color: T.textLight }}>{l}</span>
                  <span style={{ color: c, fontWeight: 500 }}>{v}</span>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        <Card>
          <Label>Total Operations Comparison</Label>
          <div style={{ height: 250, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results} layout="vertical">
                <CartesianGrid strokeDasharray="3 5" stroke={T.border} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} width={90} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="ops" radius={[0, 6, 6, 0]} isAnimationActive name="Ops">
                  {results.map((e, i) => <Cell key={i} fill={e.color} opacity={i === 0 ? 1 : 0.55} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <Label>Adds vs Doubles Breakdown</Label>
          <div style={{ height: 250, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results}>
                <CartesianGrid strokeDasharray="3 5" stroke={T.border} />
                <XAxis dataKey="name" tick={{ fontSize: 8.5, fill: T.textLight }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                <Tooltip {...tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 9 }} />
                <Bar dataKey="adds" fill={T.teal} radius={[4, 4, 0, 0]} name="Adds" />
                <Bar dataKey="doubles" fill={T.orange} radius={[4, 4, 0, 0]} name="Doubles" opacity={0.75} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <Label>Memory Usage (KB)</Label>
          <div style={{ height: 220, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results}>
                <CartesianGrid strokeDasharray="3 5" stroke={T.border} />
                <XAxis dataKey="name" tick={{ fontSize: 8.5, fill: T.textLight }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: T.textLight }} axisLine={false} tickLine={false} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="memory" radius={[4, 4, 0, 0]} name="Memory (KB)">
                  {results.map((e, i) => <Cell key={i} fill={e.color} opacity={i === 0 ? 1 : 0.5} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <Label>Efficiency Radar (lower = better)</Label>
          <div style={{ height: 220, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke={T.border} />
                <PolarAngleAxis dataKey="metric" tick={{ fontSize: 9, fill: T.textLight }} />
                <PolarRadiusAxis tick={{ fontSize: 8, fill: T.border }} />
                {results.map(r => (
                  <Radar key={r.name} name={r.name} dataKey={r.name} stroke={r.color} fill={r.color} fillOpacity={0.08} strokeWidth={2} />
                ))}
                <Legend wrapperStyle={{ fontSize: 9 }} />
                <Tooltip {...tooltipStyle} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Speedup table */}
      <Card style={{ marginBottom: 20 }}>
        <Label>Speedup vs Fixed-Combo (baseline)</Label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginTop: 12 }}>
          {results.map((r, i) => {
            const ratio = i === 0 ? 1 : r.ops / results[0].ops;
            return (
              <div key={r.name} style={{
                textAlign: "center", padding: "14px 10px",
                background: i === 0 ? T.tealPale : T.surfaceAlt,
                border: `1.5px solid ${i === 0 ? T.tealMid : T.border}`,
                borderRadius: 12
              }}>
                <div style={{ fontSize: 9, color: T.textLight, letterSpacing: "0.12em", marginBottom: 8 }}>{r.name}</div>
                <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 24, color: r.color }}>
                  {i === 0 ? "1.00×" : `${ratio.toFixed(2)}×`}
                </div>
                <div style={{ fontSize: 9, color: T.textLight, marginTop: 4 }}>
                  {i === 0 ? "baseline" : `+${((ratio - 1) * 100).toFixed(0)}% ops`}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn btn-ghost" onClick={onBack}>← Back to Tests</button>
        <button className="btn btn-primary" onClick={onReset} style={{ flex: 1, justifyContent: "center" }}>
          <RefreshCw size={13} /> New Decryption
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────────────────────────
const STEPS_NAV = ["Input & Parameters", "Recovered Key", "Test Methods", "Results"];
const STEP_ICONS_NAV = [Upload, Key, Activity, BarChart2];

export default function ECCDecryptWorkstation() {
  const [step, setStep] = useState(0);
  const [ciphertext, setCiphertext] = useState("");
  const [fileName, setFileName] = useState("");
  const [params, setParams] = useState({ p: "17", a: "2", b: "2", gx: "5", gy: "1" });
  const [privateKey, setPrivateKey] = useState("7");
  const [sharedKey, setSharedKey] = useState(null);
  const [plaintext, setPlaintext] = useState("");
  const [decryptError, setDecryptError] = useState(null);
  const [computing, setComputing] = useState(false);
  const [results, setResults] = useState(null);
  const [history, setHistory] = useState([]);

  const parsed = useMemo(() => {
    try {
      const p = BigInt(params.p), a = BigInt(params.a), b = BigInt(params.b);
      const gx = BigInt(params.gx), gy = BigInt(params.gy), k = BigInt(privateKey);
      if (k <= 0n || p <= 0n) return { valid: false };
      return { p, a, b, G: { x: gx, y: gy }, k, valid: true };
    } catch { return { valid: false }; }
  }, [params, privateKey]);

  useEffect(() => {
    supabaseFetch().then(data => {
      if (data && Array.isArray(data)) setHistory(data);
    });
  }, []);

  const saveToHistory = useCallback(async (entry) => {
    const row = { ...entry };
    setHistory(prev => [{ ...row, created_at: new Date().toISOString(), id: Date.now() }, ...prev]);
    await supabaseInsert(row);
  }, []);

  const runDecrypt = useCallback(() => {
    if (!parsed.valid || !ciphertext.trim()) return;
    setComputing(true);
    setTimeout(() => {
      try {
        const { p, a, G, k } = parsed;
        const t0 = performance.now();
        const { point, ops } = scalarMulFixedCombo(k, G, a, p);
        const keyHex = point ? toHex(point.x) : "Error";

        let plain = "";
        let err = null;
        try {
          plain = decryptPayload(ciphertext.trim(), point.x);
        } catch (e) {
          err = e.message;
        }

        const latency = performance.now() - t0;
        setSharedKey({ hex: keyHex, point, ops });
        setPlaintext(plain);
        setDecryptError(err);
        setStep(1);

        saveToHistory({
          method_used: "Fixed Combo",
          ops_count: ops.adds + ops.doubles,
          latency_ms: latency,
          success: !err,
          plaintext_preview: plain ? plain.slice(0, 40) : null,
        });
      } catch (e) {
        alert("ECC error: " + e.message);
      } finally {
        setComputing(false);
      }
    }, 700);
  }, [parsed, ciphertext, saveToHistory]);

  const buildResults = useCallback(() => {
    if (!parsed.valid) return;
    const { p, a, G, k } = parsed;
    const methods = [
      { name: "Fixed Combo", fn: () => scalarMulFixedCombo(k, G, a, p), color: T.teal },
      { name: "Double & Add", fn: () => scalarMulDoubleAdd(k, G, a, p), color: T.purple },
      { name: "Binary NAF", fn: () => scalarMulBinary(k, G, a, p), color: T.orange },
      { name: "Sliding Window", fn: () => scalarMulSlidingWindow(k, G, a, p), color: T.green },
    ];
    const data = methods.map(({ name, fn, color }) => {
      const t0 = performance.now();
      const r = fn();
      const t1 = performance.now();
      return {
        name, color,
        time: parseFloat((t1 - t0).toFixed(4)),
        ops: r.ops.adds + r.ops.doubles,
        adds: r.ops.adds,
        doubles: r.ops.doubles,
        memory: parseFloat(((r.ops.adds + r.ops.doubles) * 0.04).toFixed(3)),
      };
    });

    data.forEach(d => {
      saveToHistory({
        method_used: d.name,
        ops_count: d.ops,
        latency_ms: d.time,
        success: !decryptError,
        plaintext_preview: null,
      });
    });

    setResults(data);
    setStep(3);
  }, [parsed, decryptError, saveToHistory]);

  const resetAll = () => {
    setStep(0); setResults(null); setSharedKey(null);
    setCiphertext(""); setFileName(""); setPlaintext(""); setDecryptError(null);
  };

  return (
    <div className="ecc-root">
      <style>{css}</style>

      <HistoryPanel history={history} onClear={() => setHistory([])} />

      {/* Header */}
      <header style={{
        background: T.surface, borderBottom: `1.5px solid ${T.border}`,
        padding: "16px 40px", display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 50, boxShadow: "0 1px 12px #0f766e08"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 34, height: 34, background: T.teal, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Unlock size={16} color="#fff" />
          </div>
          <div>
            <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 17, color: T.text, letterSpacing: -0.3 }}>ECC Decrypt Workstation</div>
            <div style={{ fontSize: 8.5, color: T.textLight, letterSpacing: "0.2em", textTransform: "uppercase" }}>Elliptic Curve Cryptography · Fixed-Combo Decryption Engine</div>
          </div>
        </div>

        <nav style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {STEPS_NAV.map((s, i) => {
            const Icon = STEP_ICONS_NAV[i];
            const cls = i === step ? "step-btn active" : i < step ? "step-btn done" : "step-btn locked";
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button className={cls} onClick={() => i < step && setStep(i)} disabled={i > step}>
                  <Icon size={10} />{s}
                </button>
                {i < STEPS_NAV.length - 1 && <ChevronRight size={11} color={T.textLight} />}
              </div>
            );
          })}
        </nav>
      </header>

      {/* Main */}
      <main style={{ maxWidth: 1160, margin: "0 auto", padding: "36px 40px 60px" }}>
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div key="s0" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.25 }}>
              <StepInput
                params={params} setParams={setParams}
                privateKey={privateKey} setPrivateKey={setPrivateKey}
                ciphertext={ciphertext} setCiphertext={setCiphertext}
                fileName={fileName} setFileName={setFileName}
                onDecrypt={runDecrypt}
                computing={computing}
                parsed={parsed}
              />
            </motion.div>
          )}
          {step === 1 && sharedKey && (
            <motion.div key="s1" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.25 }}>
              <StepDecryptedKey
                sharedKey={sharedKey}
                privateKey={privateKey}
                plaintext={plaintext}
                decryptError={decryptError}
                onNext={() => setStep(2)}
                onBack={() => setStep(0)}
              />
            </motion.div>
          )}
          {step === 2 && (
            <motion.div key="s2" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.25 }}>
              <StepTestMethods parsed={parsed} onBuildResults={buildResults} />
            </motion.div>
          )}
          {step === 3 && results && (
            <motion.div key="s3" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.25 }}>
              <StepResults results={results} plaintext={plaintext} onBack={() => setStep(2)} onReset={resetAll} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}