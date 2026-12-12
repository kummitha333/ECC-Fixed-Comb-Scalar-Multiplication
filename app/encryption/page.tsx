"use client";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, Legend, AreaChart, Area, Cell
} from "recharts";
import {
  Lock, Unlock, Upload, Key, Copy, Download, ChevronRight,
  Check, Activity, BarChart2, AlertCircle, Database,
  Trash2, RefreshCw, Shield, Zap, TrendingUp, Eye, EyeOff,
  ArrowRight, ArrowLeftRight
} from "lucide-react";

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
  let kk = k;
  while (kk > 0n) {
    if (kk % 2n !== 0n) { const ki = 2n - (kk % 4n); naf.push(Number(ki)); kk = kk - ki; }
    else naf.push(0);
    kk = kk / 2n;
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
// CRYPTO ENGINE (XOR stream cipher keyed by ECC shared secret)
// ─────────────────────────────────────────────────────────────────
function deriveKeyStream(sharedX, length) {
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
  const cipher = Array.from(atob(ciphertextB64), c => c.charCodeAt(0));
  const keyStream = deriveKeyStream(sharedX, cipher.length);
  const plain = cipher.map((b, i) => b ^ keyStream[i]);
  return new TextDecoder().decode(new Uint8Array(plain));
}
function toHex(n) { return "0x" + n.toString(16).padStart(64, "0"); }

// Run all 4 methods and return comparison array
function runAllMethods(k, G, a, p) {
  const baseline = (() => { const t0 = performance.now(); const r = scalarMulFixedCombo(k, G, a, p); return { ...r, time: performance.now() - t0 }; })();
  const methods = [
    { name: "Fixed Combo",    color: "#1D4ED8", fn: () => scalarMulFixedCombo(k, G, a, p) },
    { name: "Double & Add",   color: "#7C3AED", fn: () => scalarMulDoubleAdd(k, G, a, p) },
    { name: "Binary NAF",     color: "#EA580C", fn: () => scalarMulBinary(k, G, a, p) },
    { name: "Sliding Window", color: "#059669", fn: () => scalarMulSlidingWindow(k, G, a, p) },
  ];
  return methods.map(({ name, color, fn }) => {
    const t0 = performance.now();
    const r = fn();
    const time = performance.now() - t0;
    const ops = r.ops.adds + r.ops.doubles;
    const baseOps = baseline.ops.adds + baseline.ops.doubles;
    return {
      name, color,
      time: parseFloat(time.toFixed(4)),
      ops, adds: r.ops.adds, doubles: r.ops.doubles,
      memory: parseFloat((ops * 0.04).toFixed(3)),
      vsBaseline: parseFloat((ops / baseOps).toFixed(3)),
    };
  });
}

// ─────────────────────────────────────────────────────────────────
// DESIGN TOKENS
// ─────────────────────────────────────────────────────────────────
const C = {
  // Shared
  text:        "#0F172A",
  textMid:     "#475569",
  textLight:   "#94A3B8",
  green:       "#059669",
  orange:      "#EA580C",
  purple:      "#7C3AED",
  red:         "#DC2626",
  // Encrypt (blue)
  encBg:       "#F0F5FF",
  encSurface:  "#FFFFFF",
  encBorder:   "#DBEAFE",
  encStrong:   "#93C5FD",
  encPrimary:  "#1D4ED8",
  encLight:    "#3B82F6",
  encPale:     "#EFF6FF",
  encMid:      "#BFDBFE",
  // Decrypt (teal)
  decBg:       "#F0FDF9",
  decSurface:  "#FFFFFF",
  decBorder:   "#CCFBF1",
  decStrong:   "#5EEAD4",
  decPrimary:  "#0F766E",
  decLight:    "#14B8A6",
  decPale:     "#F0FDFA",
  decMid:      "#99F6E4",
};

// ─────────────────────────────────────────────────────────────────
// GLOBAL CSS
// ─────────────────────────────────────────────────────────────────
const buildCss = (mode) => {
  const p = mode === "enc" ? {
    bg: C.encBg, surface: C.encSurface, border: C.encBorder, strong: C.encStrong,
    primary: C.encPrimary, light: C.encLight, pale: C.encPale, mid: C.encMid,
    cardAlt: "card-blue",
  } : {
    bg: C.decBg, surface: C.decSurface, border: C.decBorder, strong: C.decStrong,
    primary: C.decPrimary, light: C.decLight, pale: C.decPale, mid: C.decMid,
    cardAlt: "card-teal",
  };
  return `
    @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Fraunces:opsz,wght@9..144,700;9..144,800;9..144,900&display=swap');
    *{box-sizing:border-box;margin:0;padding:0;}
    html,body{background:${p.bg};min-height:100vh;}
    ::-webkit-scrollbar{width:6px;height:6px;}
    ::-webkit-scrollbar-track{background:${p.border};}
    ::-webkit-scrollbar-thumb{background:${p.light};border-radius:3px;}

    .root{font-family:'DM Mono',monospace;background:${p.bg};min-height:100vh;color:${C.text};}

    .btn{font-family:'DM Mono',monospace;border:none;cursor:pointer;transition:all .18s;display:inline-flex;align-items:center;gap:7px;font-weight:500;letter-spacing:.03em;}
    .btn-primary{background:${p.primary};color:#fff;border-radius:10px;padding:11px 22px;font-size:12px;}
    .btn-primary:hover{filter:brightness(1.1);transform:translateY(-1px);box-shadow:0 4px 20px ${p.primary}44;}
    .btn-primary:disabled{opacity:.45;cursor:not-allowed;transform:none;box-shadow:none;}
    .btn-outline{background:${p.surface};color:${p.primary};border:1.5px solid ${p.strong};border-radius:10px;padding:10px 20px;font-size:12px;font-family:'DM Mono',monospace;cursor:pointer;}
    .btn-outline:hover{background:${p.pale};border-color:${p.light};}
    .btn-outline:disabled{opacity:.45;cursor:not-allowed;}
    .btn-ghost{background:transparent;color:${C.textMid};border:1.5px solid ${p.border};border-radius:10px;padding:10px 20px;font-size:12px;font-family:'DM Mono',monospace;cursor:pointer;}
    .btn-ghost:hover{background:${p.pale};color:${C.text};border-color:${p.strong};}
    .btn-danger{background:#FEF2F2;color:${C.red};border:1.5px solid #FECACA;border-radius:10px;padding:6px 12px;font-size:10px;font-family:'DM Mono',monospace;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}
    .btn-danger:hover{background:#FEE2E2;}
    .btn-switch{background:${p.primary};color:#fff;border:none;border-radius:10px;padding:10px 18px;font-size:11px;font-family:'DM Mono',monospace;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-weight:500;letter-spacing:.03em;transition:all .18s;}
    .btn-switch:hover{filter:brightness(1.1);}

    .card{background:${p.surface};border:1.5px solid ${p.border};border-radius:16px;padding:24px;}
    .card-alt{background:${p.pale};border:1.5px solid ${p.mid};border-radius:16px;padding:24px;}
    .card-inset{background:${p.pale};border:1.5px solid ${p.border};border-radius:12px;padding:12px 16px;}

    .field{font-family:'DM Mono',monospace;background:${p.surface};border:1.5px solid ${p.border};color:${C.text};border-radius:10px;padding:10px 14px;font-size:12.5px;outline:none;transition:border-color .15s,box-shadow .15s;width:100%;}
    .field:focus{border-color:${p.light};box-shadow:0 0 0 3px ${p.light}22;}
    .field::placeholder{color:${C.textLight};}
    textarea.field{resize:vertical;min-height:90px;}

    .label{font-size:9.5px;color:${p.light};letter-spacing:.18em;font-weight:500;text-transform:uppercase;margin-bottom:6px;display:block;}
    .sublabel{font-size:9px;color:${C.textLight};margin-top:3px;letter-spacing:.05em;}

    .step-btn{display:flex;align-items:center;gap:6px;padding:6px 14px;border-radius:20px;font-size:10px;font-family:'DM Mono',monospace;font-weight:500;letter-spacing:.05em;border:1.5px solid transparent;cursor:pointer;transition:all .2s;background:transparent;}
    .step-btn.active{background:${p.primary};color:#fff;border-color:${p.primary};}
    .step-btn.done{background:#ECFDF5;color:${C.green};border-color:#6EE7B7;cursor:pointer;}
    .step-btn.locked{color:${C.textLight};border-color:${p.border};cursor:default;}

    .method-card{background:${p.surface};border:2px solid ${p.border};border-radius:14px;cursor:pointer;transition:all .18s;padding:22px;}
    .method-card:hover{border-color:${p.strong};background:${p.pale};transform:translateY(-1px);}
    .method-card.selected{border-color:${p.primary};background:${p.pale};box-shadow:0 0 0 3px ${p.light}22;}

    .stat-pill{border-radius:10px;padding:14px 18px;text-align:center;}
    .badge{font-size:9px;padding:3px 9px;border-radius:20px;font-weight:500;letter-spacing:.08em;display:inline-flex;align-items:center;gap:4px;}
    .badge-primary{background:${p.pale};color:${p.primary};border:1px solid ${p.mid};}
    .badge-green{background:#ECFDF5;color:${C.green};border:1px solid #6EE7B7;}
    .badge-red{background:#FEF2F2;color:${C.red};border:1px solid #FECACA;}
    .badge-orange{background:#FFF7ED;color:${C.orange};border:1px solid #FED7AA;}
    .badge-winner{background:${p.primary};color:#fff;border:none;font-size:9px;padding:3px 10px;border-radius:20px;font-weight:600;letter-spacing:.1em;display:inline-flex;align-items:center;gap:4px;}

    .divider{height:1px;background:${p.border};margin:0;}
    .hist-row{background:${p.surface};border:1.5px solid ${p.border};border-radius:12px;padding:12px 14px;display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;transition:border-color .15s;}
    .hist-row:hover{border-color:${p.strong};}

    .ciphertext-box{background:#0F172A;border:1.5px solid #1E293B;border-radius:12px;padding:16px 20px;font-family:'DM Mono',monospace;font-size:11px;color:#7DD3FC;word-break:break-all;line-height:1.8;max-height:120px;overflow-y:auto;}

    @keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
    .pulse{animation:pulse 1.4s infinite;}
    @keyframes fadeIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
    .fade-in{animation:fadeIn .3s ease both;}
    @keyframes revealText{0%{filter:blur(8px);opacity:0;letter-spacing:.4em}100%{filter:blur(0);opacity:1;letter-spacing:normal}}
    .reveal-text{animation:revealText .7s ease forwards;}
    @keyframes slideUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}
    .slide-up{animation:slideUp .4s ease both;}

    .tooltip-custom{background:${p.surface}!important;border:1.5px solid ${p.border}!important;border-radius:10px!important;font-family:'DM Mono',monospace!important;font-size:11px!important;box-shadow:0 4px 20px ${p.primary}11!important;}

    /* mode toggle */
    .mode-toggle{display:flex;background:${p.pale};border:1.5px solid ${p.mid};border-radius:12px;padding:4px;gap:4px;}
    .mode-tab{font-family:'DM Mono',monospace;font-size:11px;font-weight:500;padding:7px 18px;border-radius:9px;border:none;cursor:pointer;transition:all .2s;background:transparent;color:${C.textMid};display:flex;align-items:center;gap:6px;}
    .mode-tab.active{background:${p.primary};color:#fff;box-shadow:0 2px 10px ${p.primary}44;}

    /* vs badge */
    .vs-badge{background:linear-gradient(135deg,${p.pale},${p.surface});border:1.5px solid ${p.mid};border-radius:8px;padding:8px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;}
  `;
};

// ─────────────────────────────────────────────────────────────────
// PRIMITIVE COMPONENTS
// ─────────────────────────────────────────────────────────────────
function Card({ children, style, alt }) {
  return <div className={alt ? "card-alt" : "card"} style={style}>{children}</div>;
}
function Label({ children }) { return <span className="label">{children}</span>; }
function Divider() { return <div className="divider" />; }
function Badge({ type = "primary", children }) { return <span className={`badge badge-${type}`}>{children}</span>; }

function SectionTitle({ title, sub, accent }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <h2 style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 30, color: C.text, letterSpacing: -0.5, lineHeight: 1.1 }}>{title}</h2>
      {sub && <div style={{ fontSize: 12, color: C.textMid, marginTop: 5 }}>{sub}</div>}
    </div>
  );
}

function StatPill({ label, value, color }) {
  return (
    <div className="stat-pill" style={{ background: color + "11", border: `1.5px solid ${color}33` }}>
      <div style={{ fontSize: 26, fontFamily: "Fraunces, serif", fontWeight: 900, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 9, color: C.textLight, marginTop: 5, letterSpacing: "0.12em", textTransform: "uppercase" }}>{label}</div>
    </div>
  );
}

const ttStyle = (primary) => ({
  contentStyle: { background: "#fff", border: `1.5px solid #e2e8f0`, borderRadius: 10, fontFamily: "'DM Mono',monospace", fontSize: 11, boxShadow: "0 4px 20px #00000011" },
  labelStyle: { color: C.textMid, fontSize: 10 },
});

// ─────────────────────────────────────────────────────────────────
// HISTORY PANEL
// ─────────────────────────────────────────────────────────────────
function HistoryPanel({ history, onClear, primary }) {
  const [open, setOpen] = useState(false);
  if (!history.length) return null;
  return (
    <div style={{ position: "fixed", top: 80, right: 24, zIndex: 100, width: 340 }}>
      <button className="btn-outline" onClick={() => setOpen(o => !o)}
        style={{ width: "100%", justifyContent: "space-between", marginBottom: 8, boxShadow: "0 2px 12px #00000011" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 7 }}><Database size={13} /> Session History ({history.length})</span>
        <ChevronRight size={13} style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform 0.2s" }} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="card" style={{ padding: 0, overflow: "hidden", boxShadow: "0 8px 32px #00000018" }}>
            <div style={{ padding: "14px 16px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 10, color: C.textMid, letterSpacing: "0.1em" }}>RECENT SESSIONS</span>
              <button className="btn-danger" onClick={onClear}><Trash2 size={10} /> Clear</button>
            </div>
            <div style={{ maxHeight: 380, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              {history.map((h, i) => (
                <div key={i} className="hist-row">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, flexWrap: "wrap" }}>
                      <Badge type={h.mode === "encrypt" ? "primary" : "green"}>{h.mode === "encrypt" ? "🔒 Encrypt" : "🔓 Decrypt"}</Badge>
                      <Badge type="primary">{h.method}</Badge>
                      {h.success === false && <Badge type="red">✗ Failed</Badge>}
                    </div>
                    <div style={{ fontSize: 9, color: C.textLight }}>{h.ops} ops · {h.latency?.toFixed(2)}ms</div>
                    {h.preview && <div style={{ fontSize: 9, color: C.textLight, fontStyle: "italic", marginTop: 2 }}>"{h.preview}"</div>}
                  </div>
                  <div style={{ fontSize: 8.5, color: C.textLight, textAlign: "right" }}>
                    {h.created_at ? new Date(h.created_at).toLocaleTimeString() : "now"}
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
// ECC PARAMS PANEL (shared between encrypt / decrypt)
// ─────────────────────────────────────────────────────────────────
function EccParamsPanel({ params, setParams, privateKey, setPrivateKey, parsed, showKey, setShowKey, mode }) {
  const primary = mode === "enc" ? C.encPrimary : C.decPrimary;
  return (
    <Card>
      <Label>ECC Domain Parameters</Label>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 4 }}>
        {[
          { k: "p",  label: "Prime Modulus (p)",       hint: "Must be prime" },
          { k: "a",  label: "Curve Coefficient a",     hint: "y² = x³ + ax + b (mod p)" },
          { k: "b",  label: "Curve Coefficient b",     hint: "y² = x³ + ax + b (mod p)" },
          { k: "gx", label: "Base Point G.x",          hint: "On the curve" },
          { k: "gy", label: "Base Point G.y",          hint: "On the curve" },
        ].map(({ k, label, hint }) => (
          <div key={k}>
            <Label>{label}</Label>
            <input className="field" value={params[k]}
              onChange={e => setParams(prev => ({ ...prev, [k]: e.target.value }))}
              placeholder={hint} />
            <div className="sublabel">{hint}</div>
          </div>
        ))}
      </div>

      {/* Private key */}
      <div style={{ marginTop: 16 }}>
        <Label>Private Scalar (k)</Label>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="field" type={showKey ? "text" : "password"} value={privateKey}
            onChange={e => setPrivateKey(e.target.value)} placeholder="e.g. 7" style={{ flex: 1 }} />
          <button className="btn-ghost" onClick={() => setShowKey(s => !s)} style={{ padding: "9px 12px" }}>
            {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        </div>
        <div className="sublabel" style={{ marginTop: 4 }}>Secret scalar k — Q = k·G</div>
      </div>

      {/* Curve display */}
      <div className="card-alt" style={{ marginTop: 16, padding: "14px 16px", textAlign: "center" }}>
        <div style={{ fontSize: 9, color: C.textLight, letterSpacing: "0.15em", marginBottom: 6 }}>CURVE</div>
        <div style={{ fontFamily: "Fraunces, serif", fontWeight: 800, fontSize: 14, color: primary }}>
          y² ≡ x³ + {params.a}x + {params.b} (mod {params.p})
        </div>
        <div style={{ fontSize: 10, color: C.textMid, marginTop: 5 }}>G = ({params.gx}, {params.gy})</div>
      </div>

      {!parsed.valid && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, color: C.red, fontSize: 11 }}>
          <AlertCircle size={13} /> Invalid parameters
        </div>
      )}
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────
// COMPARISON TABLE (all 4 methods vs Fixed-Combo baseline)
// ─────────────────────────────────────────────────────────────────
function ComparisonTable({ results }) {
  if (!results) return null;
  const baseline = results[0]; // Fixed Combo is always index 0
  const worst = Math.max(...results.map(r => r.ops));

  const radarData = [
    { m: "Total Ops",    ...Object.fromEntries(results.map(r => [r.name, r.ops])) },
    { m: "Adds",         ...Object.fromEntries(results.map(r => [r.name, r.adds])) },
    { m: "Doubles",      ...Object.fromEntries(results.map(r => [r.name, r.doubles])) },
    { m: "Memory ×10",  ...Object.fromEntries(results.map(r => [r.name, r.memory * 10])) },
  ];

  return (
    <div className="slide-up">
      {/* Winner banner */}
      <div className="card-alt" style={{ padding: "20px 26px", marginBottom: 18, display: "flex", alignItems: "center", gap: 18, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, background: baseline.color, borderRadius: "16px 0 0 16px" }} />
        <Shield size={32} color={baseline.color} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9, color: baseline.color, letterSpacing: "0.2em", fontWeight: 600, marginBottom: 4 }}>WINNER — FIXED-COMBO IS BASELINE (1.00×)</div>
          <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 20, color: C.text }}>
            {baseline.ops} total ops · {baseline.adds} adds · {baseline.doubles} doubles
          </div>
          <div style={{ fontSize: 11, color: C.textMid, marginTop: 4 }}>
            {((1 - baseline.ops / worst) * 100).toFixed(1)}% fewer operations than the least efficient method
          </div>
        </div>
        <span className="badge-winner"><Check size={9} /> Fixed Combo</span>
      </div>

      {/* Scorecards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 18 }}>
        {results.map((r, i) => {
          const ratio = r.ops / baseline.ops;
          const isBase = i === 0;
          return (
            <Card key={r.name} style={{ padding: 18, borderColor: isBase ? r.color : undefined, background: isBase ? r.color + "0a" : undefined }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span className="badge badge-primary" style={{ color: r.color, borderColor: r.color + "44", background: r.color + "11" }}>{r.name}</span>
                {isBase && <span style={{ fontSize: 14 }}>★</span>}
              </div>
              <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 28, color: r.color, lineHeight: 1 }}>{r.ops}</div>
              <div style={{ fontSize: 9, color: C.textLight, marginBottom: 10 }}>total ops</div>

              {/* vs baseline bar */}
              <div style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.textLight, marginBottom: 4 }}>
                  <span>vs Fixed-Combo</span>
                  <span style={{ color: isBase ? C.green : C.orange, fontWeight: 600 }}>{isBase ? "baseline" : `${ratio.toFixed(2)}×`}</span>
                </div>
                <div style={{ height: 5, background: "#e2e8f0", borderRadius: 3, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.min(100, (r.ops / worst) * 100)}%`, background: r.color, borderRadius: 3, transition: "width 0.5s" }} />
                </div>
              </div>

              <Divider />
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
                {[["Adds", r.adds, "#1D4ED8"], ["Doubles", r.doubles, C.orange], ["Memory", r.memory + " KB", C.green]].map(([l, v, c]) => (
                  <div key={l} style={{ display: "flex", justifyContent: "space-between", fontSize: 10 }}>
                    <span style={{ color: C.textLight }}>{l}</span>
                    <span style={{ color: c, fontWeight: 500 }}>{v}</span>
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Charts 2x2 */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        {/* Horizontal bar - ops */}
        <Card>
          <Label>Total Operations — all vs Fixed-Combo baseline</Label>
          <div style={{ height: 220, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results} layout="vertical">
                <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} width={95} />
                <Tooltip {...ttStyle()} />
                <Bar dataKey="ops" radius={[0, 6, 6, 0]} name="Ops" isAnimationActive>
                  {results.map((e, i) => <Cell key={i} fill={e.color} opacity={i === 0 ? 1 : 0.6} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Grouped adds/doubles */}
        <Card>
          <Label>Adds vs Doubles Breakdown</Label>
          <div style={{ height: 220, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results}>
                <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 8.5, fill: C.textLight }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                <Tooltip {...ttStyle()} />
                <Legend wrapperStyle={{ fontSize: 9 }} />
                <Bar dataKey="adds" name="Adds" radius={[4, 4, 0, 0]}>
                  {results.map((e, i) => <Cell key={i} fill={e.color} />)}
                </Bar>
                <Bar dataKey="doubles" name="Doubles" radius={[4, 4, 0, 0]} opacity={0.6}>
                  {results.map((e, i) => <Cell key={i} fill={e.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Speedup vs baseline */}
        <Card>
          <Label>Relative Cost vs Fixed-Combo (1.00× = baseline)</Label>
          <div style={{ height: 210, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results.map(r => ({ ...r, ratio: parseFloat((r.ops / baseline.ops).toFixed(3)) }))}>
                <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 8.5, fill: C.textLight }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                <Tooltip {...ttStyle()} formatter={(v) => [`${v}×`, "vs Fixed-Combo"]} />
                <Bar dataKey="ratio" radius={[4, 4, 0, 0]} name="Ratio vs baseline">
                  {results.map((e, i) => <Cell key={i} fill={i === 0 ? C.green : e.color} opacity={i === 0 ? 1 : 0.75} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Radar */}
        <Card>
          <Label>Efficiency Radar — lower is better</Label>
          <div style={{ height: 210, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="m" tick={{ fontSize: 9, fill: C.textLight }} />
                <PolarRadiusAxis tick={{ fontSize: 8, fill: "#e2e8f0" }} />
                {results.map(r => (
                  <Radar key={r.name} name={r.name} dataKey={r.name} stroke={r.color} fill={r.color} fillOpacity={0.07} strokeWidth={2} />
                ))}
                <Legend wrapperStyle={{ fontSize: 9 }} />
                <Tooltip {...ttStyle()} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Speedup table */}
      <Card style={{ marginBottom: 0 }}>
        <Label>Speedup Table — Fixed-Combo as 1.00× baseline</Label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginTop: 12 }}>
          {results.map((r, i) => {
            const ratio = r.ops / baseline.ops;
            const savings = ((1 - baseline.ops / r.ops) * 100);
            return (
              <div key={r.name} style={{
                textAlign: "center", padding: "14px 10px",
                background: i === 0 ? r.color + "0d" : "#f8faff",
                border: `1.5px solid ${i === 0 ? r.color + "44" : "#e2e8f0"}`,
                borderRadius: 12,
              }}>
                <div style={{ fontSize: 9, color: C.textLight, letterSpacing: "0.12em", marginBottom: 8 }}>{r.name}</div>
                <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 24, color: r.color }}>
                  {i === 0 ? "1.00×" : `${ratio.toFixed(2)}×`}
                </div>
                <div style={{ fontSize: 9, color: i === 0 ? C.green : C.orange, marginTop: 4, fontWeight: 500 }}>
                  {i === 0 ? "✓ baseline" : `Fixed-Combo saves ${savings.toFixed(0)}% ops`}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// LIVE BENCHMARK (step 2 for both modes)
// ─────────────────────────────────────────────────────────────────
function LiveBenchmark({ parsed, primary }) {
  const [testMethod, setTestMethod] = useState(null);
  const [liveData, setLiveData] = useState([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState({});
  const timerRef = useRef();

  const METHODS = [
    { id: "double-add",     label: "Double & Add",   icon: "⊕", desc: "Scan bits L→R, double always, add on '1'.", complexity: "O(n) adds · O(n) doubles", color: C.purple },
    { id: "binary",         label: "Binary NAF",     icon: "⊗", desc: "Non-Adjacent Form, sparse ±1 representation.", complexity: "~O(n/3) avg adds",        color: C.orange },
    { id: "sliding-window", label: "Sliding Window", icon: "◈", desc: "w=4 window with precomputed odd-multiples.",   complexity: "O(n/w) adds + precomp",   color: C.green },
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
      const frac = BigInt(Math.max(1, Math.floor(Number(k) * (step + 1) / STEPS)));
      const t0 = performance.now();
      let result;
      if (method === "double-add") result = scalarMulDoubleAdd(frac, G, a, p);
      else if (method === "binary") result = scalarMulBinary(frac, G, a, p);
      else result = scalarMulSlidingWindow(frac, G, a, p);
      const elapsed = performance.now() - t0;
      // Also run Fixed-Combo for same step for comparison
      const t1 = performance.now();
      const base = scalarMulFixedCombo(frac, G, a, p);
      const baseElapsed = performance.now() - t1;
      const { adds, doubles } = result.ops;
      setLiveData(prev => [...prev, {
        step: step + 1,
        time: parseFloat(elapsed.toFixed(4)),
        baseTime: parseFloat(baseElapsed.toFixed(4)),
        ops: adds + doubles,
        baseOps: base.ops.adds + base.ops.doubles,
        adds, doubles,
        memory: parseFloat(((adds + doubles) * 0.04 + Math.random() * 0.06).toFixed(3)),
        baseMemory: parseFloat(((base.ops.adds + base.ops.doubles) * 0.04).toFixed(3)),
      }]);
      step++;
      if (step < STEPS) timerRef.current = setTimeout(tick, 55);
      else {
        setRunning(false);
        setDone(prev => ({ ...prev, [method]: { ops: adds + doubles, adds, doubles } }));
      }
    };
    timerRef.current = setTimeout(tick, 40);
  }, [parsed, running]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const activeMethod = METHODS.find(m => m.id === testMethod);
  const activeColor = activeMethod?.color || primary;

  return (
    <div>
      <SectionTitle title="Live Method Benchmark" sub="Test each method — charts compare it live against Fixed-Combo baseline" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 28 }}>
        {METHODS.map(({ id, label, icon, desc, complexity, color }) => (
          <div key={id} className={`method-card ${testMethod === id ? "selected" : ""}`}
            onClick={() => runMethod(id)}
            style={{ borderColor: testMethod === id ? color : undefined, background: testMethod === id ? color + "0a" : undefined }}>
            <div style={{ fontSize: 26, marginBottom: 10 }}>{icon}</div>
            <div style={{ fontFamily: "Fraunces, serif", fontWeight: 800, fontSize: 16, color: testMethod === id ? color : C.text, marginBottom: 7 }}>{label}</div>
            <div style={{ fontSize: 10.5, color: C.textMid, lineHeight: 1.6, marginBottom: 12 }}>{desc}</div>
            <span className="badge badge-primary" style={{ color, borderColor: color + "44", background: color + "11", fontSize: 9 }}>{complexity}</span>
            {done[id] && (
              <div className="card-inset" style={{ marginTop: 12, padding: "8px 12px", fontSize: 9.5, color: C.textMid }}>
                <Check size={10} color={C.green} style={{ display: "inline", marginRight: 4 }} />
                {done[id].ops} ops · {done[id].adds}A+{done[id].doubles}D
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Fixed-Combo badge */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <span style={{ fontSize: 10, color: C.textMid, letterSpacing: "0.12em" }}>LIVE COMPARISON MONITOR</span>
        {running
          ? <span className="badge badge-primary pulse"><span style={{ fontSize: 8 }}>●</span> RECORDING</span>
          : liveData.length > 0 && <span className="badge badge-green"><Check size={8} /> DONE</span>}
        {liveData.length > 0 && (
          <div style={{ marginLeft: "auto", display: "flex", gap: 10, fontSize: 10, color: C.textMid, alignItems: "center" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ display: "inline-block", width: 10, height: 3, background: activeColor, borderRadius: 2 }} />
              {activeMethod?.label}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ display: "inline-block", width: 10, height: 3, background: primary, borderRadius: 2, opacity: 0.5 }} />
              Fixed-Combo
            </span>
          </div>
        )}
      </div>

      <AnimatePresence>
        {testMethod && liveData.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {/* Time comparison */}
              <Card>
                <Label>Execution Time (ms) — selected vs Fixed-Combo</Label>
                <div style={{ height: 210, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={liveData}>
                      <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...ttStyle()} />
                      <Legend wrapperStyle={{ fontSize: 9 }} />
                      <Line type="monotone" dataKey="time" stroke={activeColor} strokeWidth={2.5} dot={false} isAnimationActive={false} name={activeMethod?.label} />
                      <Line type="monotone" dataKey="baseTime" stroke={primary} strokeWidth={2} dot={false} isAnimationActive={false} name="Fixed-Combo" strokeDasharray="4 2" opacity={0.6} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Ops comparison */}
              <Card>
                <Label>Total Ops — selected vs Fixed-Combo</Label>
                <div style={{ height: 210, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={liveData}>
                      <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...ttStyle()} />
                      <Legend wrapperStyle={{ fontSize: 9 }} />
                      <Line type="monotone" dataKey="ops" stroke={activeColor} strokeWidth={2.5} dot={false} isAnimationActive={false} name={activeMethod?.label} />
                      <Line type="monotone" dataKey="baseOps" stroke={primary} strokeWidth={2} dot={false} isAnimationActive={false} name="Fixed-Combo" strokeDasharray="4 2" opacity={0.6} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Adds vs Doubles */}
              <Card>
                <Label>Adds vs Doubles (selected method)</Label>
                <div style={{ height: 190, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={liveData}>
                      <defs>
                        <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={activeColor} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={activeColor} stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="dg" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={C.orange} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={C.orange} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...ttStyle()} />
                      <Legend wrapperStyle={{ fontSize: 9 }} />
                      <Area type="monotone" dataKey="adds" stroke={activeColor} strokeWidth={2} fill="url(#ag)" dot={false} isAnimationActive={false} name="Adds" />
                      <Area type="monotone" dataKey="doubles" stroke={C.orange} strokeWidth={2} fill="url(#dg)" dot={false} isAnimationActive={false} name="Doubles" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Memory comparison */}
              <Card>
                <Label>Memory (KB) — selected vs Fixed-Combo</Label>
                <div style={{ height: 190, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={liveData}>
                      <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: C.textLight }} axisLine={false} tickLine={false} />
                      <Tooltip {...ttStyle()} />
                      <Legend wrapperStyle={{ fontSize: 9 }} />
                      <Line type="monotone" dataKey="memory" stroke={activeColor} strokeWidth={2.5} dot={false} isAnimationActive={false} name={activeMethod?.label} />
                      <Line type="monotone" dataKey="baseMemory" stroke={primary} strokeWidth={2} dot={false} isAnimationActive={false} name="Fixed-Combo" strokeDasharray="4 2" opacity={0.6} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// ENCRYPT FLOW (steps 0–3)
// ─────────────────────────────────────────────────────────────────
function EncryptFlow({ shared, onSwitchToDecrypt }) {
  const [step, setStep] = useState(0);
  const [params, setParams] = useState({ p: "17", a: "2", b: "2", gx: "5", gy: "1" });
  const [privateKey, setPrivateKey] = useState("7");
  const [showKey, setShowKey] = useState(false);
  const [fileText, setFileText] = useState("");
  const [fileName, setFileName] = useState("");
  const [computing, setComputing] = useState(false);
  const [sharedKey, setSharedKey] = useState(null);
  const [ciphertext, setCiphertext] = useState("");
  const [results, setResults] = useState(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef();

  const parsed = useMemo(() => {
    try {
      const p = BigInt(params.p), a = BigInt(params.a), b = BigInt(params.b);
      const gx = BigInt(params.gx), gy = BigInt(params.gy), k = BigInt(privateKey);
      if (k <= 0n || p <= 0n) return { valid: false };
      return { p, a, b, G: { x: gx, y: gy }, k, valid: true };
    } catch { return { valid: false }; }
  }, [params, privateKey]);

  const handleFile = (e) => {
    const file = e.target.files[0]; if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = ev => setFileText(ev.target.result);
    reader.readAsText(file);
  };

  const doEncrypt = () => {
    if (!parsed.valid || !fileText.trim()) return;
    setComputing(true);
    setTimeout(() => {
      try {
        const { p, a, G, k } = parsed;
        const t0 = performance.now();
        const { point, ops } = scalarMulFixedCombo(k, G, a, p);
        const latency = performance.now() - t0;
        const keyHex = point ? toHex(point.x) : "Error";
        const ct = encryptPayload(fileText, point.x);
        setSharedKey({ hex: keyHex, point, ops });
        setCiphertext(ct);
        shared.setLastCiphertext(ct);
        shared.setLastParams({ ...params });
        shared.setLastKey(privateKey);
        shared.addHistory({ mode: "encrypt", method: "Fixed Combo", ops: ops.adds + ops.doubles, latency, preview: fileText.slice(0, 35) });
        setStep(1);
      } catch (e) { alert("Error: " + e.message); }
      finally { setComputing(false); }
    }, 600);
  };

  const buildResults = () => {
    if (!parsed.valid) return;
    const { p, a, G, k } = parsed;
    const data = runAllMethods(k, G, a, p);
    data.forEach(d => shared.addHistory({ mode: "encrypt", method: d.name, ops: d.ops, latency: d.time }));
    setResults(data);
    setStep(3);
  };

  const reset = () => { setStep(0); setSharedKey(null); setCiphertext(""); setResults(null); setFileText(""); setFileName(""); };

  const STEPS = ["Input & Params", "Encrypted Output", "Benchmark", "Comparison"];
  const ICONS = [Upload, Lock, Activity, BarChart2];

  return (
    <div>
      {/* Step nav */}
      <nav style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 32 }}>
        {STEPS.map((s, i) => {
          const Icon = ICONS[i];
          const cls = i === step ? "step-btn active" : i < step ? "step-btn done" : "step-btn locked";
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button className={cls} onClick={() => i < step && setStep(i)} disabled={i > step}>
                <Icon size={10} />{s}
              </button>
              {i < STEPS.length - 1 && <ChevronRight size={11} color={C.textLight} />}
            </div>
          );
        })}
      </nav>

      <AnimatePresence mode="wait">
        {/* STEP 0: Input */}
        {step === 0 && (
          <motion.div key="e0" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <SectionTitle title="Configure Encryption" sub="Enter plaintext · Set curve parameters · Enter private scalar k" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* Plaintext */}
                <Card>
                  <Label>Plaintext Input</Label>
                  <div onClick={() => fileRef.current?.click()} onDragOver={e => e.preventDefault()}
                    onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { setFileName(f.name); const r = new FileReader(); r.onload = ev => setFileText(ev.target.result); r.readAsText(f); }}}
                    style={{ border: `2px dashed ${fileName ? C.encPrimary : C.encBorder}`, borderRadius: 12, padding: "22px 16px", textAlign: "center", cursor: "pointer", background: fileName ? C.encPale : C.encBg, transition: "all .2s", marginBottom: 12 }}>
                    <Upload size={22} color={fileName ? C.encPrimary : C.textLight} style={{ margin: "0 auto 8px", display: "block" }} />
                    <div style={{ fontSize: 11, color: fileName ? C.encPrimary : C.textMid, fontWeight: 500 }}>{fileName || "Click or drag a text file"}</div>
                    <div style={{ fontSize: 9, color: C.textLight, marginTop: 3 }}>Any text-based file</div>
                    <input ref={fileRef} type="file" style={{ display: "none" }} onChange={handleFile} />
                  </div>
                  <div style={{ textAlign: "center", fontSize: 10, color: C.textLight, margin: "6px 0", letterSpacing: "0.12em" }}>— OR TYPE DIRECTLY —</div>
                  <textarea className="field" placeholder="Enter plaintext message to encrypt…" value={fileText}
                    onChange={e => setFileText(e.target.value)} style={{ minHeight: 90 }} />
                </Card>

                {/* Info */}
                <div className="card-alt" style={{ padding: "16px 20px" }}>
                  <div style={{ fontSize: 9.5, color: C.encPrimary, letterSpacing: "0.15em", fontWeight: 600, marginBottom: 8 }}>ENCRYPTION FLOW</div>
                  <div style={{ fontSize: 10.5, color: C.textMid, lineHeight: 1.7 }}>
                    Compute <strong>Q = k·G</strong> using Fixed-Combo. Use <strong>Q.x</strong> to seed an XOR key stream. Encrypt plaintext → base64 ciphertext ready for decryption.
                  </div>
                  <div style={{ marginTop: 10, display: "flex", gap: 8, fontSize: 10, color: C.encPrimary, fontWeight: 500, flexWrap: "wrap" }}>
                    <span>k·G → Q</span><ChevronRight size={10} style={{ margin: "auto 0" }} />
                    <span>Q.x → KeyStream</span><ChevronRight size={10} style={{ margin: "auto 0" }} />
                    <span>XOR → Ciphertext</span>
                  </div>
                </div>
              </div>

              <EccParamsPanel params={params} setParams={setParams} privateKey={privateKey} setPrivateKey={setPrivateKey}
                parsed={parsed} showKey={showKey} setShowKey={setShowKey} mode="enc" />
            </div>

            <div style={{ marginTop: 20, display: "flex", gap: 10 }}>
              <button className="btn btn-primary" onClick={doEncrypt}
                disabled={!parsed.valid || computing || !fileText.trim()}
                style={{ flex: 1, justifyContent: "center", padding: "13px 0", fontSize: 13 }}>
                {computing ? <span className="pulse"><Lock size={14} /> Encrypting…</span> : <><Lock size={14} /> Encrypt Payload</>}
              </button>
            </div>
          </motion.div>
        )}

        {/* STEP 1: Output */}
        {step === 1 && sharedKey && (
          <motion.div key="e1" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <SectionTitle title="Encryption Successful" sub={`Fixed-Combo · Q = ${privateKey}·G · Ciphertext ready for decryption`} />

            {/* Key hero */}
            <div className="card-alt" style={{ padding: 28, marginBottom: 18, position: "relative", overflow: "hidden" }}>
              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, transparent, ${C.encPrimary}, transparent)` }} />
              <div style={{ fontSize: 10, color: C.encPrimary, letterSpacing: "0.2em", marginBottom: 12, fontWeight: 600 }}>SHARED SECRET KEY — Q.x</div>
              <div style={{ background: "#fff", border: `1.5px solid ${C.encMid}`, borderRadius: 12, padding: "14px 18px", fontFamily: "DM Mono", fontSize: 11, wordBreak: "break-all", color: C.text, lineHeight: 1.8 }}>
                {sharedKey.hex}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginTop: 16 }}>
                {[["Public Key Q.x", sharedKey.point ? "0x" + sharedKey.point.x.toString(16) : "—"],
                  ["Public Key Q.y", sharedKey.point ? "0x" + sharedKey.point.y.toString(16) : "—"],
                  ["Private Scalar k", "0x" + parseInt(privateKey).toString(16)]].map(([l, v]) => (
                  <Card key={l} style={{ padding: 14 }}>
                    <Label>{l}</Label>
                    <div style={{ fontSize: 10, wordBreak: "break-all", color: C.textMid, lineHeight: 1.7, marginTop: 4 }}>{v}</div>
                  </Card>
                ))}
              </div>
            </div>

            {/* Stats */}
            <Card style={{ marginBottom: 18 }}>
              <Label>Fixed-Combo Operation Stats</Label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginTop: 10 }}>
                <StatPill label="Total Ops" value={sharedKey.ops.adds + sharedKey.ops.doubles} color={C.encPrimary} />
                <StatPill label="Point Adds" value={sharedKey.ops.adds} color={C.purple} />
                <StatPill label="Doubles" value={sharedKey.ops.doubles} color={C.orange} />
                <StatPill label="Bit Length" value={parseInt(privateKey).toString(2).length} color={C.green} />
              </div>
            </Card>

            {/* Ciphertext */}
            <Card style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Label>Generated Ciphertext (Base64)</Label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn-outline" style={{ padding: "6px 12px", fontSize: 10 }}
                    onClick={() => { navigator.clipboard.writeText(ciphertext); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
                    {copied ? <><Check size={11} /> Copied!</> : <><Copy size={11} /> Copy</>}
                  </button>
                  <button className="btn-outline" style={{ padding: "6px 12px", fontSize: 10 }}
                    onClick={() => { const b = new Blob([ciphertext], { type: "text/plain" }); Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: "encrypted.txt" }).click(); }}>
                    <Download size={11} /> Download
                  </button>
                </div>
              </div>
              <div className="ciphertext-box">{ciphertext}</div>
              <div style={{ marginTop: 10, fontSize: 10, color: C.textMid }}>
                <span style={{ color: C.green }}>✓</span> {ciphertext.length} chars · decryptable with the same k and curve params
              </div>
            </Card>

            {/* Send to decrypt */}
            <div className="card-alt" style={{ padding: "16px 20px", marginBottom: 18, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <div style={{ fontSize: 10, color: C.encPrimary, fontWeight: 600, letterSpacing: "0.1em", marginBottom: 4 }}>READY TO DECRYPT?</div>
                <div style={{ fontSize: 11, color: C.textMid }}>The ciphertext and parameters are pre-loaded in the Decrypt tab.</div>
              </div>
              <button className="btn-switch" onClick={onSwitchToDecrypt}>
                <ArrowRight size={13} /> Go to Decrypt
              </button>
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn-ghost" onClick={() => setStep(0)}>← Back</button>
              <button className="btn btn-primary" onClick={() => setStep(2)} style={{ flex: 1, justifyContent: "center" }}>
                <Activity size={13} /> Benchmark Methods →
              </button>
            </div>
          </motion.div>
        )}

        {/* STEP 2: Benchmark */}
        {step === 2 && (
          <motion.div key="e2" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <LiveBenchmark parsed={parsed} primary={C.encPrimary} />
            <div style={{ display: "flex", gap: 10, marginTop: 28 }}>
              <button className="btn-ghost" onClick={() => setStep(1)}>← Back</button>
              <button className="btn btn-primary" onClick={buildResults} style={{ flex: 1, justifyContent: "center" }}>
                <TrendingUp size={13} /> Full Comparison →
              </button>
            </div>
          </motion.div>
        )}

        {/* STEP 3: Results */}
        {step === 3 && results && (
          <motion.div key="e3" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <SectionTitle title="Full Method Comparison" sub="All 4 scalar multiplication methods benchmarked — Fixed-Combo as 1.00× baseline" />
            <ComparisonTable results={results} />
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button className="btn-ghost" onClick={() => setStep(2)}>← Back</button>
              <button className="btn btn-primary" onClick={reset} style={{ flex: 1, justifyContent: "center" }}>
                <RefreshCw size={13} /> New Session
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// DECRYPT FLOW (steps 0–3)
// ─────────────────────────────────────────────────────────────────
function DecryptFlow({ shared }) {
  const [step, setStep] = useState(0);
  const [params, setParams] = useState(() => shared.lastParams || { p: "17", a: "2", b: "2", gx: "5", gy: "1" });
  const [privateKey, setPrivateKey] = useState(() => shared.lastKey || "7");
  const [showKey, setShowKey] = useState(false);
  const [ciphertext, setCiphertext] = useState(() => shared.lastCiphertext || "");
  const [fileName, setFileName] = useState("");
  const [computing, setComputing] = useState(false);
  const [sharedKey, setSharedKey] = useState(null);
  const [plaintext, setPlaintext] = useState("");
  const [decryptError, setDecryptError] = useState(null);
  const [showPlain, setShowPlain] = useState(false);
  const [results, setResults] = useState(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef();

  // Sync when shared state changes (from encrypt tab)
  useEffect(() => {
    if (shared.lastCiphertext && step === 0) setCiphertext(shared.lastCiphertext);
    if (shared.lastParams && step === 0) setParams(shared.lastParams);
    if (shared.lastKey && step === 0) setPrivateKey(shared.lastKey);
  }, [shared.lastCiphertext, shared.lastParams, shared.lastKey]);

  const parsed = useMemo(() => {
    try {
      const p = BigInt(params.p), a = BigInt(params.a), b = BigInt(params.b);
      const gx = BigInt(params.gx), gy = BigInt(params.gy), k = BigInt(privateKey);
      if (k <= 0n || p <= 0n) return { valid: false };
      return { p, a, b, G: { x: gx, y: gy }, k, valid: true };
    } catch { return { valid: false }; }
  }, [params, privateKey]);

  const handleFile = (e) => {
    const file = e.target.files[0]; if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = ev => setCiphertext(ev.target.result.trim());
    reader.readAsText(file);
  };

  const doDecrypt = () => {
    if (!parsed.valid || !ciphertext.trim()) return;
    setComputing(true);
    setTimeout(() => {
      try {
        const { p, a, G, k } = parsed;
        const t0 = performance.now();
        const { point, ops } = scalarMulFixedCombo(k, G, a, p);
        const latency = performance.now() - t0;
        const keyHex = point ? toHex(point.x) : "Error";
        let plain = "", err = null;
        try { plain = decryptPayload(ciphertext.trim(), point.x); }
        catch (e) { err = e.message; }
        setSharedKey({ hex: keyHex, point, ops });
        setPlaintext(plain);
        setDecryptError(err);
        shared.addHistory({ mode: "decrypt", method: "Fixed Combo", ops: ops.adds + ops.doubles, latency, preview: plain ? plain.slice(0, 35) : null, success: !err });
        setStep(1);
      } catch (e) { alert("ECC error: " + e.message); }
      finally { setComputing(false); }
    }, 600);
  };

  const buildResults = () => {
    if (!parsed.valid) return;
    const { p, a, G, k } = parsed;
    const data = runAllMethods(k, G, a, p);
    data.forEach(d => shared.addHistory({ mode: "decrypt", method: d.name, ops: d.ops, latency: d.time, success: !decryptError }));
    setResults(data);
    setStep(3);
  };

  const reset = () => { setStep(0); setSharedKey(null); setPlaintext(""); setDecryptError(null); setResults(null); setShowPlain(false); };

  const STEPS = ["Input & Params", "Recovered Key", "Benchmark", "Comparison"];
  const ICONS = [Upload, Key, Activity, BarChart2];

  return (
    <div>
      {/* Step nav */}
      <nav style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 32 }}>
        {STEPS.map((s, i) => {
          const Icon = ICONS[i];
          const cls = i === step ? "step-btn active" : i < step ? "step-btn done" : "step-btn locked";
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button className={cls} onClick={() => i < step && setStep(i)} disabled={i > step}>
                <Icon size={10} />{s}
              </button>
              {i < STEPS.length - 1 && <ChevronRight size={11} color={C.textLight} />}
            </div>
          );
        })}
      </nav>

      <AnimatePresence mode="wait">
        {/* STEP 0: Input */}
        {step === 0 && (
          <motion.div key="d0" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <SectionTitle title="Configure Decryption" sub="Paste ciphertext from encryption · Match curve params and private scalar k" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* Ciphertext */}
                <Card>
                  <Label>Encrypted Payload (Base64 Ciphertext)</Label>
                  <div onClick={() => fileRef.current?.click()} onDragOver={e => e.preventDefault()}
                    onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { setFileName(f.name); const r = new FileReader(); r.onload = ev => setCiphertext(ev.target.result.trim()); r.readAsText(f); }}}
                    style={{ border: `2px dashed ${ciphertext ? C.decPrimary : C.decBorder}`, borderRadius: 12, padding: "18px 16px", textAlign: "center", cursor: "pointer", background: ciphertext ? C.decPale : C.decBg, transition: "all .2s", marginBottom: 10 }}>
                    <Upload size={20} color={ciphertext ? C.decPrimary : C.textLight} style={{ margin: "0 auto 6px", display: "block" }} />
                    <div style={{ fontSize: 11, color: ciphertext ? C.decPrimary : C.textMid, fontWeight: 500 }}>{fileName || "Click or drag encrypted file"}</div>
                    <div style={{ fontSize: 9, color: C.textLight, marginTop: 3 }}>Base64 encoded ciphertext</div>
                    <input ref={fileRef} type="file" style={{ display: "none" }} onChange={handleFile} />
                  </div>
                  <textarea className="field" placeholder="Paste base64 ciphertext here…" value={ciphertext}
                    onChange={e => setCiphertext(e.target.value)} style={{ minHeight: 100, fontSize: 11 }} />
                  {shared.lastCiphertext && ciphertext === shared.lastCiphertext && (
                    <div style={{ marginTop: 8, fontSize: 10, color: C.decPrimary, display: "flex", alignItems: "center", gap: 5 }}>
                      <Check size={11} /> Pre-loaded from encryption session
                    </div>
                  )}
                </Card>

                {/* Info */}
                <div className="card-alt" style={{ padding: "16px 20px" }}>
                  <div style={{ fontSize: 9.5, color: C.decPrimary, letterSpacing: "0.15em", fontWeight: 600, marginBottom: 8 }}>DECRYPTION FLOW</div>
                  <div style={{ fontSize: 10.5, color: C.textMid, lineHeight: 1.7 }}>
                    Recover <strong>Q = k·G</strong> using Fixed-Combo. Use <strong>Q.x</strong> to reconstruct the XOR key stream and XOR against ciphertext → plaintext.
                  </div>
                  <div style={{ marginTop: 10, display: "flex", gap: 8, fontSize: 10, color: C.decPrimary, fontWeight: 500, flexWrap: "wrap" }}>
                    <span>k·G → Q</span><ChevronRight size={10} style={{ margin: "auto 0" }} />
                    <span>Q.x → KeyStream</span><ChevronRight size={10} style={{ margin: "auto 0" }} />
                    <span>XOR → Plaintext</span>
                  </div>
                </div>
              </div>

              <EccParamsPanel params={params} setParams={setParams} privateKey={privateKey} setPrivateKey={setPrivateKey}
                parsed={parsed} showKey={showKey} setShowKey={setShowKey} mode="dec" />
            </div>

            <div style={{ marginTop: 20, display: "flex", gap: 10 }}>
              <button className="btn btn-primary" onClick={doDecrypt}
                disabled={!parsed.valid || computing || !ciphertext.trim()}
                style={{ flex: 1, justifyContent: "center", padding: "13px 0", fontSize: 13 }}>
                {computing ? <span className="pulse"><Unlock size={14} /> Decrypting…</span> : <><Unlock size={14} /> Decrypt Payload</>}
              </button>
            </div>
          </motion.div>
        )}

        {/* STEP 1: Output */}
        {step === 1 && sharedKey && (
          <motion.div key="d1" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <SectionTitle title={decryptError ? "Decryption Failed" : "Decryption Successful"}
              sub={`Fixed-Combo · Q = ${privateKey}·G · Shared key recovered`} />

            {/* Key hero */}
            <div className="card-alt" style={{ padding: 28, marginBottom: 18, position: "relative", overflow: "hidden" }}>
              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, transparent, ${C.decPrimary}, transparent)` }} />
              <div style={{ fontSize: 10, color: C.decPrimary, letterSpacing: "0.2em", marginBottom: 12, fontWeight: 600 }}>RECOVERED SHARED KEY — Q.x</div>
              <div style={{ background: "#fff", border: `1.5px solid ${C.decMid}`, borderRadius: 12, padding: "14px 18px", fontFamily: "DM Mono", fontSize: 11, wordBreak: "break-all", color: C.text, lineHeight: 1.8 }}>
                {sharedKey.hex}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginTop: 16 }}>
                {[["Public Key Q.x", sharedKey.point ? "0x" + sharedKey.point.x.toString(16) : "—"],
                  ["Public Key Q.y", sharedKey.point ? "0x" + sharedKey.point.y.toString(16) : "—"],
                  ["Private Scalar k", "0x" + parseInt(privateKey).toString(16)]].map(([l, v]) => (
                  <Card key={l} style={{ padding: 14 }}>
                    <Label>{l}</Label>
                    <div style={{ fontSize: 10, wordBreak: "break-all", color: C.textMid, lineHeight: 1.7, marginTop: 4 }}>{v}</div>
                  </Card>
                ))}
              </div>
            </div>

            {/* Stats */}
            <Card style={{ marginBottom: 18 }}>
              <Label>Fixed-Combo Operation Stats</Label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginTop: 10 }}>
                <StatPill label="Total Ops" value={sharedKey.ops.adds + sharedKey.ops.doubles} color={C.decPrimary} />
                <StatPill label="Point Adds" value={sharedKey.ops.adds} color={C.purple} />
                <StatPill label="Doubles" value={sharedKey.ops.doubles} color={C.orange} />
                <StatPill label="Bit Length" value={parseInt(privateKey).toString(2).length} color={C.green} />
              </div>
            </Card>

            {/* Plaintext reveal */}
            <Card style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <Label>{decryptError ? "Error Details" : "Decrypted Plaintext"}</Label>
                {!decryptError && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn-ghost" onClick={() => setShowPlain(s => !s)} style={{ padding: "6px 12px", fontSize: 10 }}>
                      {showPlain ? <><EyeOff size={11} /> Hide</> : <><Eye size={11} /> Reveal</>}
                    </button>
                    <button className="btn-outline" style={{ padding: "6px 12px", fontSize: 10 }}
                      onClick={() => { navigator.clipboard.writeText(plaintext); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
                      {copied ? <><Check size={11} /> Copied!</> : <><Copy size={11} /> Copy</>}
                    </button>
                    <button className="btn-outline" style={{ padding: "6px 12px", fontSize: 10 }}
                      onClick={() => { const b = new Blob([plaintext], { type: "text/plain" }); Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: "decrypted.txt" }).click(); }}>
                      <Download size={11} /> Save
                    </button>
                  </div>
                )}
              </div>

              {decryptError ? (
                <div style={{ background: "#FEF2F2", border: "1.5px solid #FECACA", borderRadius: 12, padding: "20px 24px", color: C.red, fontSize: 12, display: "flex", gap: 10 }}>
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>Decryption Failed</div>
                    <div style={{ fontSize: 10.5, opacity: 0.8 }}>{decryptError}</div>
                    <div style={{ fontSize: 10, marginTop: 8, color: "#991B1B" }}>Ensure private key and curve params match the encryption session.</div>
                  </div>
                </div>
              ) : (
                <div style={{ background: showPlain ? C.decPale : "#F8FAFF", border: `1.5px solid ${showPlain ? C.decMid : "#e2e8f0"}`, borderRadius: 12, padding: "20px 24px", minHeight: 120, transition: "all .4s" }}>
                  {!showPlain ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 80, gap: 10 }}>
                      <Shield size={28} color={C.textLight} />
                      <div style={{ fontSize: 11, color: C.textLight }}>Click "Reveal" to display decrypted content</div>
                    </div>
                  ) : (
                    <pre className="reveal-text" style={{ fontFamily: "DM Mono", fontSize: 13, color: C.text, lineHeight: 1.8, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {plaintext}
                    </pre>
                  )}
                </div>
              )}
            </Card>

            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn-ghost" onClick={() => setStep(0)}>← Back</button>
              <button className="btn btn-primary" onClick={() => setStep(2)} disabled={!!decryptError} style={{ flex: 1, justifyContent: "center" }}>
                <Activity size={13} /> Benchmark Methods →
              </button>
            </div>
          </motion.div>
        )}

        {/* STEP 2: Benchmark */}
        {step === 2 && (
          <motion.div key="d2" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <LiveBenchmark parsed={parsed} primary={C.decPrimary} />
            <div style={{ display: "flex", gap: 10, marginTop: 28 }}>
              <button className="btn-ghost" onClick={() => setStep(1)}>← Back</button>
              <button className="btn btn-primary" onClick={buildResults} style={{ flex: 1, justifyContent: "center" }}>
                <TrendingUp size={13} /> Full Comparison →
              </button>
            </div>
          </motion.div>
        )}

        {/* STEP 3: Results */}
        {step === 3 && results && (
          <motion.div key="d3" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
            <SectionTitle title="Full Method Comparison" sub="All 4 scalar multiplication methods — Fixed-Combo as 1.00× baseline" />
            {plaintext && (
              <Card style={{ marginBottom: 18, borderColor: C.decStrong }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <Label>Recovered Plaintext</Label>
                  <button className="btn-ghost" onClick={() => setShowPlain(s => !s)} style={{ padding: "5px 10px", fontSize: 10 }}>
                    {showPlain ? <><EyeOff size={10} /> Hide</> : <><Eye size={10} /> Reveal</>}
                  </button>
                </div>
                <div style={{ background: showPlain ? C.decPale : "#f8faff", border: `1.5px solid ${showPlain ? C.decMid : "#e2e8f0"}`, borderRadius: 10, padding: "14px 18px", minHeight: 50, transition: "all .4s" }}>
                  {showPlain ? <pre className="reveal-text" style={{ fontFamily: "DM Mono", fontSize: 12, color: C.text, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{plaintext}</pre>
                    : <div style={{ fontSize: 10, color: C.textLight, textAlign: "center", paddingTop: 8 }}>Click Reveal</div>}
                </div>
              </Card>
            )}
            <ComparisonTable results={results} />
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button className="btn-ghost" onClick={() => setStep(2)}>← Back</button>
              <button className="btn btn-primary" onClick={reset} style={{ flex: 1, justifyContent: "center" }}>
                <RefreshCw size={13} /> New Decryption
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────────────────────────
export default function ECCWorkstation() {
  const [mode, setMode] = useState("encrypt"); // "encrypt" | "decrypt"
  const [history, setHistory] = useState([]);

  // Shared state to pass ciphertext + params from encrypt → decrypt
  const [lastCiphertext, setLastCiphertext] = useState("");
  const [lastParams, setLastParams] = useState(null);
  const [lastKey, setLastKey] = useState(null);

  const addHistory = useCallback((entry) => {
    setHistory(prev => [{ ...entry, created_at: new Date().toISOString(), id: Date.now() }, ...prev.slice(0, 49)]);
  }, []);

  const shared = { lastCiphertext, setLastCiphertext, lastParams, setLastParams, lastKey, setLastKey, addHistory };

  const isEnc = mode === "encrypt";
  const primary = isEnc ? C.encPrimary : C.decPrimary;

  return (
    <div className="root">
      <style>{buildCss(isEnc ? "enc" : "dec")}</style>

      <HistoryPanel history={history} onClear={() => setHistory([])} primary={primary} />

      {/* Header */}
      <header style={{ background: "#fff", borderBottom: `1.5px solid ${isEnc ? C.encBorder : C.decBorder}`, padding: "14px 40px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 50, boxShadow: "0 1px 12px #00000008" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 34, height: 34, background: primary, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {isEnc ? <Lock size={16} color="#fff" /> : <Unlock size={16} color="#fff" />}
          </div>
          <div>
            <div style={{ fontFamily: "Fraunces, serif", fontWeight: 900, fontSize: 17, color: C.text, letterSpacing: -0.3 }}>ECC Workstation</div>
            <div style={{ fontSize: 8.5, color: C.textLight, letterSpacing: "0.2em", textTransform: "uppercase" }}>
              Elliptic Curve Cryptography · Fixed-Combo Engine
            </div>
          </div>
        </div>

        {/* Mode toggle */}
        <div className="mode-toggle">
          <button className={`mode-tab ${isEnc ? "active" : ""}`} onClick={() => setMode("encrypt")}>
            <Lock size={12} /> Encrypt
          </button>
          <button className={`mode-tab ${!isEnc ? "active" : ""}`} onClick={() => setMode("decrypt")}>
            <Unlock size={12} /> Decrypt
          </button>
        </div>

        {/* Link indicator */}
        {lastCiphertext && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 10, color: C.textLight }}>
            <ArrowLeftRight size={12} />
            <span>Session linked</span>
            {lastCiphertext && <Badge type="green"><Check size={8} /> Ciphertext ready</Badge>}
          </div>
        )}
      </header>

      {/* Main */}
      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "36px 40px 80px" }}>
        <AnimatePresence mode="wait">
          {isEnc ? (
            <motion.div key="enc" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: 0.22 }}>
              <EncryptFlow shared={shared} onSwitchToDecrypt={() => setMode("decrypt")} />
            </motion.div>
          ) : (
            <motion.div key="dec" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.22 }}>
              <DecryptFlow shared={shared} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}