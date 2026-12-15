"use client";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis,
  PolarRadiusAxis, Legend, LineChart, Line, AreaChart, Area,
  Cell
} from "recharts";
import {
  ChevronRight, Check, AlertCircle, AlertTriangle, HelpCircle,
  Download, Eye, EyeOff, FileUp, Shield, Database, Trash2
} from "lucide-react";
import type { ComponentType, CSSProperties, Dispatch, ReactNode, SetStateAction } from "react";

export type ECCParams = { p: string; a: string; b: string; gx: string; gy: string };
export type ECCHistoryEntry = { mode?: string; method?: string; ops?: number; latency?: number; success?: boolean; fileName?: string; fileType?: string; created_at?: string; id?: number };

export type ECCSharedState = {
  lastEnvelope: string;
  setLastEnvelope: (value: string) => void;
  lastParams: ECCParams | null;
  setLastParams: Dispatch<SetStateAction<ECCParams | null>>;
  lastKey: string | null;
  setLastKey: Dispatch<SetStateAction<string | null>>;
  addHistory: (entry: ECCHistoryEntry) => void;
};

export type ECPoint = { x: bigint; y: bigint } | null;
type ECCTraceEntry = { step: number; op: string; opsTotal: number; [key: string]: string | number | undefined };
type ScalarResult = {
  point: ECPoint;
  ops: { adds: number; doubles: number };
  setupOps?: { adds: number; doubles: number };
  onlineOps?: { adds: number; doubles: number };
  trace: ECCTraceEntry[];
};
export type ECCMethodResult = {
  name: string;
  color: string;
  time: number;
  timeSamples?: number[];
  ops: number;
  adds: number;
  doubles: number;
  setupOps?: number;
  onlineOps?: number;
  batchSize?: number;
  matches: boolean;
  testVectors?: Array<{ scalarHex: string; qxHex: string | null; qyHex: string | null }>;
  trace: ECCTraceEntry[];
};
type ECCValidation =
  | { valid: false; issues: string[]; warnings: string[] }
  | { valid: true; issues: string[]; warnings: string[]; p: bigint; a: bigint; b: bigint; G: { x: bigint; y: bigint }; k: bigint };

// ═══════════════════════════════════════════════════════════════
// ECC MATH ENGINE
// ═══════════════════════════════════════════════════════════════
export function modInv(a: bigint, m: bigint): bigint {
  let [old_r, r] = [a, m], [old_s, s] = [1n, 0n];
  while (r !== 0n) {
    const q = old_r / r;
    [old_r, r] = [r, old_r - q * r];
    [old_s, s] = [s, old_s - q * s];
  }
  return ((old_s % m) + m) % m;
}

export function pointAdd(P: ECPoint, Q: ECPoint, a: bigint, p: bigint): ECPoint {
  if (!P) return Q; if (!Q) return P;
  if (P.x === Q.x && P.y === Q.y) return pointDouble(P, a, p);
  if (P.x === Q.x) return null;
  const lam = (((Q.y - P.y) % p + p) % p * modInv((Q.x - P.x + p) % p, p)) % p;
  const x = ((lam * lam - P.x - Q.x) % p + p) % p;
  const y = ((lam * (P.x - x) - P.y) % p + p) % p;
  return { x, y };
}

export function pointDouble(P: ECPoint, a: bigint, p: bigint): ECPoint {
  if (!P || P.y === 0n) return null;
  const lam = ((3n * P.x * P.x + a) % p * modInv(2n * P.y % p, p)) % p;
  const x = ((lam * lam - 2n * P.x) % p + p) % p;
  const y = ((lam * (P.x - x) - P.y) % p + p) % p;
  return { x, y };
}

export function scalarMulDoubleAdd(k: bigint, G: ECPoint, a: bigint, p: bigint): ScalarResult {
  const ops = { adds: 0, doubles: 0 };
  const trace: ECCTraceEntry[] = [];
  const bits = k.toString(2);
  if (k <= 0n || !G) return { point: null, ops, trace };
  let R: ECPoint = G;
  for (let i = 1; i < bits.length; i++) {
    R = pointDouble(R, a, p); ops.doubles++;
    trace.push({ step: ops.adds + ops.doubles, op: "double", bit: bits[i], opsTotal: ops.adds + ops.doubles });
    if (bits[i] === "1") {
      R = pointAdd(R, G, a, p); ops.adds++;
      trace.push({ step: ops.adds + ops.doubles, op: "add", bit: bits[i], opsTotal: ops.adds + ops.doubles });
    }
  }
  return { point: R, ops, setupOps: { adds: 0, doubles: 0 }, onlineOps: ops, trace };
}

export function scalarMulBinary(k: bigint, G: ECPoint, a: bigint, p: bigint): ScalarResult {
  const ops = { adds: 0, doubles: 0 };
  const trace: ECCTraceEntry[] = [];
  if (k <= 0n || !G) return { point: null, ops, trace };
  let scalar = k;
  let current: ECPoint = G;
  let R: ECPoint = null;
  let bitIndex = 0;
  while (scalar > 0n) {
    if ((scalar & 1n) !== 0n) {
      const hadAccumulator = R !== null;
      R = pointAdd(R, current, a, p);
      if (hadAccumulator) ops.adds++;
      trace.push({ step: ops.adds + ops.doubles, op: `add-bit${bitIndex}`, opsTotal: ops.adds + ops.doubles });
    }
    scalar >>= 1n;
    if (scalar > 0n) {
      current = pointDouble(current, a, p);
      ops.doubles++;
      trace.push({ step: ops.adds + ops.doubles, op: `double-bit${bitIndex}`, opsTotal: ops.adds + ops.doubles });
    }
    bitIndex++;
  }
  return { point: R, ops, setupOps: { adds: 0, doubles: 0 }, onlineOps: ops, trace };
}

type SlidingWindowTable = { points: Record<number, ECPoint>; setupOps: { adds: number; doubles: number } };

function prepareSlidingWindow(G: ECPoint, a: bigint, p: bigint, w: number): SlidingWindowTable {
  const setupOps = { adds: 0, doubles: 0 };
  const points: Record<number, ECPoint> = { 1: G };
  const G2 = pointDouble(G, a, p);
  if (G) setupOps.doubles++;
  for (let value = 3; value < (1 << w); value += 2) {
    points[value] = pointAdd(points[value - 2], G2, a, p);
    setupOps.adds++;
  }
  return { points, setupOps };
}

function scalarMulSlidingWindowPrepared(k: bigint, G: ECPoint, a: bigint, p: bigint, w: number, table: SlidingWindowTable): ScalarResult {
  const onlineOps = { adds: 0, doubles: 0 };
  const trace: ECCTraceEntry[] = [];
  const bits = k.toString(2);
  let i = 0;
  let R: ECPoint = null;
  while (i < bits.length) {
    if (bits[i] === "0") {
      R = pointDouble(R, a, p);
      if (R) onlineOps.doubles++;
      trace.push({ step: onlineOps.adds + onlineOps.doubles, op: "double", opsTotal: onlineOps.adds + onlineOps.doubles }); i++;
    } else {
      let len = Math.min(w, bits.length - i);
      let window = bits.slice(i, i + len);
      while (window[window.length - 1] === "0") { window = window.slice(0, -1); len--; }
      const val = parseInt(window, 2);
      if (R) {
        for (let j = 0; j < len; j++) { R = pointDouble(R, a, p); onlineOps.doubles++; }
        R = pointAdd(R, table.points[val] || G, a, p); onlineOps.adds++;
      } else {
        R = table.points[val] || G;
      }
      trace.push({ step: onlineOps.adds + onlineOps.doubles, op: `window[${val}]`, opsTotal: onlineOps.adds + onlineOps.doubles });
      i += len;
    }
  }
  const setupOps = table.setupOps;
  return {
    point: R,
    ops: { adds: setupOps.adds + onlineOps.adds, doubles: setupOps.doubles + onlineOps.doubles },
    setupOps,
    onlineOps,
    trace,
  };
}

export function scalarMulSlidingWindow(k: bigint, G: ECPoint, a: bigint, p: bigint, w = 4): ScalarResult {
  const table = prepareSlidingWindow(G, a, p, w);
  return scalarMulSlidingWindowPrepared(k, G, a, p, w, table);
}

type FixedComboTable = { width: number; columns: number; points: ECPoint[]; setupOps: { adds: number; doubles: number } };

function prepareFixedCombo(G: ECPoint, a: bigint, p: bigint, bitLen: number, w: number): FixedComboTable {
  const setupOps = { adds: 0, doubles: 0 };
  const d = Math.ceil(Math.max(1, bitLen) / w);
  const powers: ECPoint[] = [];

  // Fixed-base comb columns use G, 2^d G, 2^(2d) G, ... .
  let power = G;
  for (let row = 0; row < w; row++) {
    powers.push(power);
    if (row < w - 1) {
      for (let step = 0; step < d; step++) {
        power = pointDouble(power, a, p);
        setupOps.doubles++;
      }
    }
  }

  // Precompute every subset sum addressed by one comb column.
  const table: ECPoint[] = Array(1 << w).fill(null);
  for (let mask = 1; mask < (1 << w); mask++) {
    const bit = 31 - Math.clz32(mask & -mask);
    const rest = mask & (mask - 1);
    if (rest === 0) {
      table[mask] = powers[bit];
    } else {
      table[mask] = pointAdd(table[rest], powers[bit], a, p);
      setupOps.adds++;
    }
  }
  return { width: w, columns: d, points: table, setupOps };
}

function scalarMulFixedComboPrepared(k: bigint, a: bigint, p: bigint, table: FixedComboTable): ScalarResult {
  const { width: w, columns: d } = table;
  const setupOps = table.setupOps;
  const onlineOps = { adds: 0, doubles: 0 };
  const trace: ECCTraceEntry[] = [];
  let R: ECPoint = null;
  for (let column = d - 1; column >= 0; column--) {
    if (column !== d - 1) {
      R = pointDouble(R, a, p);
      onlineOps.doubles++;
    }
    let mask = 0;
    for (let row = 0; row < w; row++) {
      if (((k >> BigInt(row * d + column)) & 1n) !== 0n) mask |= 1 << row;
    }
    if (mask !== 0) {
      const hadAccumulator = R !== null;
      R = pointAdd(R, table.points[mask], a, p);
      if (hadAccumulator) onlineOps.adds++;
    }
    trace.push({ step: setupOps.adds + setupOps.doubles + onlineOps.adds + onlineOps.doubles, op: `comb-column[${mask}]`, opsTotal: setupOps.adds + setupOps.doubles + onlineOps.adds + onlineOps.doubles });
  }

  const ops = {
    adds: setupOps.adds + onlineOps.adds,
    doubles: setupOps.doubles + onlineOps.doubles,
  };
  return { point: R, ops, setupOps, onlineOps, trace };
}

export function scalarMulFixedCombo(k: bigint, G: ECPoint, a: bigint, p: bigint, w = 4): ScalarResult {
  const table = prepareFixedCombo(G, a, p, k.toString(2).length, w);
  return scalarMulFixedComboPrepared(k, a, p, table);
}

export function runAllMethods(k: bigint, G: ECPoint, a: bigint, p: bigint, requestedBatchSize = 1): ECCMethodResult[] {
  const RUNS = 3;
  const BATCH_SIZE = Math.max(1, Math.min(64, Math.floor(requestedBatchSize)));
  const scalars = Array.from({ length: BATCH_SIZE }, (_, i) => k + BigInt(i));
  const referencePoints = scalars.map(value => scalarMulDoubleAdd(value, G, a, p).point);
  const maxBitLength = Math.max(...scalars.map(value => value.toString(2).length));
  const testVectors = scalars.map((scalar, index) => ({
    scalarHex: `0x${scalar.toString(16)}`,
    qxHex: referencePoints[index]?.x.toString(16) ?? null,
    qyHex: referencePoints[index]?.y.toString(16) ?? null,
  }));
  const methods = [
    { name: "Fixed-Combo", color: "#0F766E", run: (values: bigint[]) => {
      const table = prepareFixedCombo(G, a, p, maxBitLength, 4);
      const online = { adds: 0, doubles: 0 };
      let last: ScalarResult | undefined;
      for (const value of values) {
        last = scalarMulFixedComboPrepared(value, a, p, table);
        online.adds += last.onlineOps?.adds ?? 0;
        online.doubles += last.onlineOps?.doubles ?? 0;
      }
      if (!last) throw new Error("Fixed-Combo batch was empty");
      return { point: last.point, setup: table.setupOps, online, total: { adds: table.setupOps.adds + online.adds, doubles: table.setupOps.doubles + online.doubles }, trace: last.trace };
    } },
    { name: "Double & Add", color: "#7C3AED", run: (values: bigint[]) => {
      const online = { adds: 0, doubles: 0 }; let last: ScalarResult | undefined;
      for (const value of values) { last = scalarMulDoubleAdd(value, G, a, p); online.adds += last.ops.adds; online.doubles += last.ops.doubles; }
      if (!last) throw new Error("Double & Add batch was empty");
      return { point: last.point, setup: { adds: 0, doubles: 0 }, online, total: online, trace: last.trace };
    } },
    { name: "Binary Method", color: "#EA580C", run: (values: bigint[]) => {
      const online = { adds: 0, doubles: 0 }; let last: ScalarResult | undefined;
      for (const value of values) { last = scalarMulBinary(value, G, a, p); online.adds += last.ops.adds; online.doubles += last.ops.doubles; }
      if (!last) throw new Error("Binary Method batch was empty");
      return { point: last.point, setup: { adds: 0, doubles: 0 }, online, total: online, trace: last.trace };
    } },
    { name: "Sliding Window", color: "#1D4ED8", run: (values: bigint[]) => {
      const table = prepareSlidingWindow(G, a, p, 4);
      const online = { adds: 0, doubles: 0 }; let last: ScalarResult | undefined;
      for (const value of values) {
        last = scalarMulSlidingWindowPrepared(value, G, a, p, 4, table);
        online.adds += last.onlineOps?.adds ?? 0;
        online.doubles += last.onlineOps?.doubles ?? 0;
      }
      if (!last) throw new Error("Sliding Window batch was empty");
      return { point: last.point, setup: table.setupOps, online, total: { adds: table.setupOps.adds + online.adds, doubles: table.setupOps.doubles + online.doubles }, trace: last.trace };
    } },
  ];

  return methods.map(({ name, color, run }) => {
    let totalTime = 0;
    let aggregate: ReturnType<typeof run> | undefined;
    const timeSamples: number[] = [];
    // Run one untimed batch first so JIT compilation is less likely to dominate the sample.
    run(scalars);
    for (let i = 0; i < RUNS; i++) {
      const start = performance.now();
      const result = run(scalars);
      const batchMs = performance.now() - start;
      totalTime += batchMs;
      timeSamples.push(parseFloat((batchMs / BATCH_SIZE).toFixed(4)));
      aggregate = result;
    }
    if (!aggregate) throw new Error("ECC benchmark did not produce a result");
    // Verify all batch outputs independently from the timing measurements.
    const verificationCombo = name === "Fixed-Combo" ? prepareFixedCombo(G, a, p, maxBitLength, 4) : null;
    const verificationWindow = name === "Sliding Window" ? prepareSlidingWindow(G, a, p, 4) : null;
    const verified = scalars.every((value, index) => {
      let point: ECPoint;
      if (verificationCombo) point = scalarMulFixedComboPrepared(value, a, p, verificationCombo).point;
      else if (name === "Double & Add") point = scalarMulDoubleAdd(value, G, a, p).point;
      else if (name === "Binary Method") point = scalarMulBinary(value, G, a, p).point;
      else if (verificationWindow) point = scalarMulSlidingWindowPrepared(value, G, a, p, 4, verificationWindow).point;
      else return false;
      const reference = referencePoints[index];
      return reference === null ? point === null : point !== null && reference.x === point.x && reference.y === point.y;
    });
    const setupOps = aggregate.setup.adds + aggregate.setup.doubles;
    const onlineOps = aggregate.online.adds + aggregate.online.doubles;
    const totalOps = aggregate.total.adds + aggregate.total.doubles;
    return {
      name,
      color,
      time: parseFloat((totalTime / (RUNS * BATCH_SIZE)).toFixed(4)),
      timeSamples,
      ops: totalOps,
      adds: aggregate.total.adds,
      doubles: aggregate.total.doubles,
      setupOps,
      onlineOps,
      batchSize: BATCH_SIZE,
      matches: verified,
      testVectors,
      trace: aggregate.trace,
    };
  });
}

export const RESEARCH_BENCHMARK_CONFIG = {
  curve: "secp256k1",
  p: "0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f",
  a: "0x0",
  b: "0x7",
  gx: "0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798",
  gy: "0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8",
  scalarSeed: "0x800000000000000000000000000000000123456789abcdef0123456789abcdef",
  width: 4,
} as const;

/** Reproducible 256-bit fixed-base benchmark using the published secp256k1 domain parameters. */
export function runFixedBaseResearchBenchmark(batchSize = 16): ECCMethodResult[] {
  const p = BigInt(RESEARCH_BENCHMARK_CONFIG.p);
  const G: ECPoint = {
    x: BigInt(RESEARCH_BENCHMARK_CONFIG.gx),
    y: BigInt(RESEARCH_BENCHMARK_CONFIG.gy),
  };
  const reproducibleSeed = BigInt(RESEARCH_BENCHMARK_CONFIG.scalarSeed);
  return runAllMethods(reproducibleSeed, G, 0n, p, batchSize);
}

// ═══════════════════════════════════════════════════════════════
// CRYPTO ENGINE
// ═══════════════════════════════════════════════════════════════
export function deriveKeyStream(sharedX: bigint, length: number): Uint8Array {
  const seed = Number(sharedX % BigInt(Number.MAX_SAFE_INTEGER));
  const stream = new Uint8Array(length);
  let state = (seed ^ 0xDEADBEEF) >>> 0;
  for (let i = 0; i < length; i++) {
    state = Math.imul(state ^ (state >>> 16), 0x45d9f3b);
    state = Math.imul(state ^ (state >>> 16), 0x45d9f3b);
    state ^= state >>> 16;
    stream[i] = (state >>> 8) & 0xff;
  }
  return stream;
}

export function encryptBytes(bytes: Uint8Array, sharedX: bigint, fileType: string, fileName: string): string {
  const ks = deriveKeyStream(sharedX, bytes.length);
  const cipher = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) cipher[i] = bytes[i] ^ ks[i];
  const header = JSON.stringify({ fileType, fileName, size: bytes.length, v: 1 });
  const headerB64 = btoa(unescape(encodeURIComponent(header)));
  const cipherB64 = btoa(String.fromCharCode(...cipher));
  return `${headerB64}.${cipherB64}`;
}

export function decryptEnvelope(envelope: string, sharedX: bigint): { bytes: Uint8Array; fileType: string; fileName: string } {
  const dot = envelope.indexOf(".");
  if (dot === -1) throw new Error("Malformed ciphertext: missing header separator");
  const headerB64 = envelope.slice(0, dot);
  const cipherB64 = envelope.slice(dot + 1);
  let header;
  try { header = JSON.parse(decodeURIComponent(escape(atob(headerB64)))); }
  catch { throw new Error("Malformed ciphertext header — wrong key or corrupted data"); }
  const cipher = Uint8Array.from(atob(cipherB64), c => c.charCodeAt(0));
  const ks = deriveKeyStream(sharedX, cipher.length);
  const plain = new Uint8Array(cipher.length);
  for (let i = 0; i < cipher.length; i++) plain[i] = cipher[i] ^ ks[i];
  return { bytes: plain, fileType: header.fileType, fileName: header.fileName };
}

export function toHex(n: bigint, pad = 64): string { return "0x" + n.toString(16).padStart(pad, "0"); }

// ═══════════════════════════════════════════════════════════════
// VALIDATION
// ═══════════════════════════════════════════════════════════════
function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n; base %= mod;
  while (exp > 0n) {
    if (exp % 2n === 1n) result = result * base % mod;
    exp >>= 1n; base = base * base % mod;
  }
  return result;
}
function millerRabin(n: bigint): boolean {
  if (n < 2n) return false;
  if (n === 2n || n === 3n) return true;
  if (n % 2n === 0n) return false;
  let d = n - 1n, r = 0;
  while (d % 2n === 0n) { d /= 2n; r++; }
  const witnesses = [2n, 3n, 5n, 7n, 11n].filter(w => w < n);
  for (const a of witnesses) {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let composite = true;
    for (let i = 0; i < r - 1; i++) { x = modPow(x, 2n, n); if (x === n - 1n) { composite = false; break; } }
    if (composite) return false;
  }
  return true;
}
function pointOnCurve(x: bigint, y: bigint, a: bigint, b: bigint, p: bigint): boolean {
  const lhs = (y * y) % p;
  const rhs = (((x * x * x) % p + a * x % p) % p + b + 2n * p) % p;
  return lhs === rhs;
}
export function validateECCParams(params: ECCParams, privateKey: string): ECCValidation {
  const issues: string[] = []; const warnings: string[] = [];
  let p, a, b, gx, gy, k;
  try {
    p = BigInt(params.p); a = BigInt(params.a); b = BigInt(params.b);
    gx = BigInt(params.gx); gy = BigInt(params.gy); k = BigInt(privateKey);
  } catch { return { valid: false, issues: ["All parameters must be valid integers"], warnings }; }
  if (p <= 3n) issues.push("p must be > 3");
  else if (!millerRabin(p)) issues.push("p is not prime — the field modulus must be a prime number");
  const disc = (4n * a * a * a + 27n * b * b) % p;
  if (disc === 0n) issues.push("Curve is singular (4a³+27b² ≡ 0 mod p) — choose different a or b");
  if (gx < 0n || gx >= p) issues.push("G.x must be in [0, p-1]");
  if (gy < 0n || gy >= p) issues.push("G.y must be in [0, p-1]");
  if (issues.length === 0 && !pointOnCurve(gx, gy, a, b, p))
    issues.push("Base point G = (Gx, Gy) does not lie on the curve y² = x³ + ax + b (mod p)");
  if (k <= 0n) issues.push("Private scalar k must be a positive integer");
  if (k >= p) warnings.push("k ≥ p — will work but k should typically be in [1, n-1]");
  if (p < 100n) warnings.push("Very small prime — suitable for learning only, not cryptographically secure");
  else if (p < 2n ** 128n) warnings.push("Prime < 128-bit — academic use only; production needs 256+ bit primes");
  if (issues.length > 0) return { valid: false, issues, warnings };
  return { valid: true, issues, warnings, p, a, b, G: { x: gx, y: gy }, k };
}

// ═══════════════════════════════════════════════════════════════
// DESIGN TOKENS
// ═══════════════════════════════════════════════════════════════
export const C = {
  encPri: "#1D4ED8", encLight: "#3B82F6", encPale: "#EFF6FF", encBorder: "#BFDBFE", encMid: "#93C5FD",
  decPri: "#0F766E", decLight: "#14B8A6", decPale: "#F0FDFA", decBorder: "#99F6E4", decMid: "#5EEAD4",
  text: "#0F172A", mid: "#475569", light: "#94A3B8",
  green: "#059669", orange: "#EA580C", purple: "#7C3AED", red: "#DC2626", yellow: "#D97706",
};

export const modeTokens = (mode: "enc" | "dec") => mode === "enc"
  ? { pri: C.encPri, soft: C.encLight, pale: C.encPale, border: C.encBorder, accent: C.encMid, bg: "#F0F5FF" }
  : { pri: C.decPri, soft: C.decLight, pale: C.decPale, border: C.decBorder, accent: C.decMid, bg: "#F0FDF9" };

export const TT = {
  contentStyle: { background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 10, fontFamily: "'Space Grotesk',sans-serif", fontSize: 11, boxShadow: "0 4px 20px #00000011" },
  labelStyle: { color: C.mid, fontSize: 10, fontWeight: 600 },
};

// ═══════════════════════════════════════════════════════════════
// GLOBAL STYLES FACTORY
// ═══════════════════════════════════════════════════════════════
export const getStyles = (mode: "enc" | "dec") => {
  const t = modeTokens(mode);
  return `
    @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=Syne+Mono&family=Instrument+Serif:ital@0;1&display=swap');
    *{box-sizing:border-box;margin:0;padding:0;}
    html,body{background:${t.bg};min-height:100vh;}
    ::-webkit-scrollbar{width:5px;height:5px;}
    ::-webkit-scrollbar-track{background:${t.border};}
    ::-webkit-scrollbar-thumb{background:${t.soft};border-radius:3px;}
    .root{font-family:'Space Grotesk',sans-serif;background:${t.bg};min-height:100vh;color:${C.text};}
    .mono{font-family:'Syne Mono',monospace;}
    .btn{font-family:'Space Grotesk',sans-serif;border:none;cursor:pointer;transition:all .18s;display:inline-flex;align-items:center;gap:7px;font-weight:600;}
    .btn-primary{background:${t.pri};color:#fff;border-radius:10px;padding:11px 22px;font-size:13px;}
    .btn-primary:hover{filter:brightness(1.1);transform:translateY(-1px);box-shadow:0 4px 20px ${t.pri}44;}
    .btn-primary:disabled{opacity:.4;cursor:not-allowed;transform:none;box-shadow:none;filter:none;}
    .btn-outline{background:#fff;color:${t.pri};border:1.5px solid ${t.accent};border-radius:10px;padding:9px 18px;font-size:12px;font-family:'Space Grotesk',sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-weight:600;transition:all .15s;}
    .btn-outline:hover{background:${t.pale};border-color:${t.soft};}
    .btn-outline:disabled{opacity:.4;cursor:not-allowed;}
    .btn-ghost{background:transparent;color:${C.mid};border:1.5px solid ${t.border};border-radius:10px;padding:9px 18px;font-size:12px;font-family:'Space Grotesk',sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-weight:600;transition:all .15s;}
    .btn-ghost:hover{background:${t.pale};color:${C.text};border-color:${t.accent};}
    .btn-danger{background:#FEF2F2;color:${C.red};border:1.5px solid #FECACA;border-radius:8px;padding:6px 12px;font-size:11px;font-family:'Space Grotesk',sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:4px;font-weight:600;transition:all .15s;}
    .btn-danger:hover{background:#FEE2E2;}
    .btn-switch{background:${t.pri};color:#fff;border:none;border-radius:10px;padding:10px 18px;font-size:12px;font-family:'Space Grotesk',sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-weight:700;transition:all .18s;}
    .btn-switch:hover{filter:brightness(1.1);}
    .card{background:#fff;border:1.5px solid ${t.border};border-radius:16px;padding:24px;}
    .card-alt{background:${t.pale};border:1.5px solid ${t.accent};border-radius:16px;padding:24px;}
    .card-inset{background:${t.pale};border:1.5px solid ${t.border};border-radius:10px;padding:10px 14px;}
    .card-dark{background:#0F172A;border:1.5px solid #1E293B;border-radius:14px;padding:20px;}
    .field{font-family:'Syne Mono',monospace;background:#fff;border:1.5px solid ${t.border};color:${C.text};border-radius:10px;padding:10px 14px;font-size:12px;outline:none;transition:border-color .15s,box-shadow .15s;width:100%;}
    .field:focus{border-color:${t.soft};box-shadow:0 0 0 3px ${t.soft}22;}
    .field::placeholder{color:${C.light};}
    textarea.field{resize:vertical;min-height:80px;}
    .label{font-size:10px;color:${t.soft};letter-spacing:.15em;font-weight:700;text-transform:uppercase;margin-bottom:5px;display:block;}
    .step-btn{display:flex;align-items:center;gap:5px;padding:6px 13px;border-radius:20px;font-size:10.5px;font-family:'Space Grotesk',sans-serif;font-weight:700;letter-spacing:.04em;border:1.5px solid transparent;cursor:pointer;transition:all .2s;background:transparent;text-transform:uppercase;}
    .step-btn.active{background:${t.pri};color:#fff;border-color:${t.pri};}
    .step-btn.done{background:#ECFDF5;color:${C.green};border-color:#6EE7B7;}
    .step-btn.locked{color:${C.light};border-color:${t.border};cursor:default;}
    .badge{font-size:9px;padding:3px 9px;border-radius:20px;font-weight:700;letter-spacing:.08em;display:inline-flex;align-items:center;gap:4px;text-transform:uppercase;}
    .badge-primary{background:${t.pale};color:${t.pri};border:1px solid ${t.accent};}
    .badge-green{background:#ECFDF5;color:${C.green};border:1px solid #6EE7B7;}
    .badge-red{background:#FEF2F2;color:${C.red};border:1px solid #FECACA;}
    .badge-orange{background:#FFF7ED;color:${C.orange};border:1px solid #FED7AA;}
    .badge-yellow{background:#FEFCE8;color:${C.yellow};border:1px solid #FDE68A;}
    .badge-winner{background:${t.pri};color:#fff;border:none;font-size:9.5px;padding:4px 12px;border-radius:20px;font-weight:700;display:inline-flex;align-items:center;gap:4px;}
    .method-card{background:#fff;border:2px solid ${t.border};border-radius:14px;cursor:pointer;transition:all .18s;padding:20px;}
    .method-card:hover{border-color:${t.accent};background:${t.pale};transform:translateY(-1px);}
    .method-card.selected{border-color:${t.pri};background:${t.pale};box-shadow:0 0 0 3px ${t.soft}22;}
    .stat-pill{border-radius:12px;padding:16px 14px;text-align:center;}
    .divider{height:1px;background:${t.border};margin:0;}
    .cipherbox{background:#0F172A;border:1.5px solid #1E293B;border-radius:12px;padding:16px;font-family:'Syne Mono',monospace;font-size:11px;color:#7DD3FC;word-break:break-all;line-height:1.8;max-height:110px;overflow-y:auto;}
    .info-box{background:${t.pale};border:1.5px solid ${t.accent};border-radius:12px;padding:14px 18px;}
    .warn-box{background:#FEFCE8;border:1.5px solid #FDE68A;border-radius:12px;padding:14px 18px;}
    .err-box{background:#FEF2F2;border:1.5px solid #FECACA;border-radius:12px;padding:14px 18px;}
    .ok-box{background:#ECFDF5;border:1.5px solid #6EE7B7;border-radius:12px;padding:14px 18px;}
    .param-row{display:flex;flex-direction:column;gap:4px;}
    @keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}.pulse{animation:pulse 1.4s infinite;}
    @keyframes fadeIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}.fade-in{animation:fadeIn .3s ease both;}
    @keyframes reveal{0%{filter:blur(10px);opacity:0;letter-spacing:.5em}100%{filter:blur(0);opacity:1;letter-spacing:normal}}.reveal-text{animation:reveal .8s ease forwards;}
    @keyframes slideUp{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}.slide-up{animation:slideUp .35s ease both;}
    @keyframes countUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}.count-up{animation:countUp .4s ease both;}
    .mode-toggle{display:flex;background:${t.pale};border:1.5px solid ${t.accent};border-radius:12px;padding:3px;gap:3px;}
    .mode-tab{font-family:'Space Grotesk',sans-serif;font-size:12px;font-weight:700;padding:7px 18px;border-radius:9px;border:none;cursor:pointer;transition:all .2s;background:transparent;color:${C.mid};display:flex;align-items:center;gap:6px;}
    .mode-tab.active{background:${t.pri};color:#fff;box-shadow:0 2px 10px ${t.pri}44;}
  `;
};

// ═══════════════════════════════════════════════════════════════
// PRIMITIVE ATOMS
// ═══════════════════════════════════════════════════════════════
export function Card({ children, style, alt = false, dark = false }: { children: ReactNode; style?: CSSProperties; alt?: boolean; dark?: boolean }) {
  return <div className={dark ? "card-dark" : alt ? "card-alt" : "card"} style={style}>{children}</div>;
}
export function Label({ children }: { children: ReactNode }) { return <span className="label">{children}</span>; }
export function Badge({ type = "primary", children }: { type?: string; children: ReactNode }) { return <span className={`badge badge-${type}`}>{children}</span>; }
export function Divider() { return <div className="divider" />; }

// ── AnimatedNumber: smoothly transitions between values ──────
function AnimatedNumber({ value, style }: { value: number | string; style?: CSSProperties }) {
  const [display, setDisplay] = useState(value);
  const [flash, setFlash] = useState(false);
  const prev = useRef(value);

  useEffect(() => {
    if (prev.current !== value) {
      const flashTimer = setTimeout(() => setFlash(true), 0);
      const displayTimer = setTimeout(() => setDisplay(value), 50);
      const resetTimer = setTimeout(() => setFlash(false), 350);
      prev.current = value;
      return () => {
        clearTimeout(flashTimer);
        clearTimeout(displayTimer);
        clearTimeout(resetTimer);
      };
    }
  }, [value]);

  return (
    <span
      key={String(value)}
      className="count-up"
      style={{
        ...style,
        transition: "color 0.3s",
        color: flash ? "#F59E0B" : style?.color,
      }}
    >
      {display}
    </span>
  );
}

export function StatPill({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="stat-pill" style={{ background: color + "11", border: `1.5px solid ${color}33` }}>
      <AnimatedNumber
        value={value}
        style={{ fontSize: 28, fontFamily: "'Instrument Serif',serif", fontStyle: "italic", color, lineHeight: 1, display: "block" }}
      />
      <div style={{ fontSize: 9, color: C.light, marginTop: 5, letterSpacing: "0.1em", textTransform: "uppercase", fontWeight: 600 }}>{label}</div>
    </div>
  );
}

export function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div style={{ marginBottom: 26 }}>
      <h2 style={{ fontFamily: "'Instrument Serif',serif", fontWeight: 400, fontStyle: "italic", fontSize: 32, color: C.text, letterSpacing: -0.5, lineHeight: 1.1 }}>{title}</h2>
      {sub && <div style={{ fontSize: 12, color: C.mid, marginTop: 5, fontWeight: 500 }}>{sub}</div>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// STEP NAV
// ═══════════════════════════════════════════════════════════════
export function StepNav({ steps, icons: Icons, currentStep, onBack }: { steps: string[]; icons: ComponentType<{ size?: number }>[]; currentStep: number; onBack: (step: number) => void }) {
  return (
    <nav style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 30 }}>
      {steps.map((s, i) => {
        const Icon = Icons[i];
        const cls = i === currentStep ? "step-btn active" : i < currentStep ? "step-btn done" : "step-btn locked";
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button className={cls} onClick={() => i < currentStep && onBack(i)} disabled={i > currentStep}>
              <Icon size={10} />{s}
            </button>
            {i < steps.length - 1 && <ChevronRight size={11} color={C.light} />}
          </div>
        );
      })}
    </nav>
  );
}

// ═══════════════════════════════════════════════════════════════
// VALIDATION MESSAGES
// ═══════════════════════════════════════════════════════════════
export function ValidationMessages({ issues, warnings }: { issues: string[]; warnings: string[] }) {
  return (
    <>
      {issues.length > 0 && (
        <div className="err-box" style={{ marginTop: 12 }}>
          {issues.map((e, i) => (
            <div key={i} style={{ display: "flex", gap: 7, alignItems: "flex-start", fontSize: 10.5, color: C.red, marginBottom: i < issues.length - 1 ? 6 : 0 }}>
              <AlertCircle size={12} style={{ flexShrink: 0, marginTop: 1 }} />{e}
            </div>
          ))}
        </div>
      )}
      {warnings.length > 0 && (
        <div className="warn-box" style={{ marginTop: 10 }}>
          {warnings.map((w, i) => (
            <div key={i} style={{ display: "flex", gap: 7, alignItems: "flex-start", fontSize: 10.5, color: C.yellow, marginBottom: i < warnings.length - 1 ? 5 : 0 }}>
              <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} />{w}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// PARAM GUIDE PANEL
// ═══════════════════════════════════════════════════════════════
export function ParamGuide({ mode }: { mode: "enc" | "dec" }) {
  const [open, setOpen] = useState(false);
  const t = modeTokens(mode);
  const ENTRIES = [
    { param: "p — Prime Field Modulus", what: "The prime number defining finite field GF(p). All arithmetic is done modulo p.", why: "Must be prime so every non-zero element has a multiplicative inverse. Composite moduli break the math.", mustBe: "A prime > 3. Production: ≥256-bit. Demo: small primes like 17, 97 are fine.", cannotBe: "Even numbers, 1, 0, composites, or negatives." },
    { param: "a — Curve Coefficient a", what: "Defines the shape of y² = x³ + ax + b (mod p).", why: "Together with b determines the curve structure and security properties.", mustBe: "Any integer. Demo: a=2.", cannotBe: "If 4a³+27b² ≡ 0 (mod p) the curve is singular." },
    { param: "b — Curve Coefficient b", what: "Constant term in y² = x³ + ax + b (mod p).", why: "The discriminant 4a³+27b² ≠ 0 (mod p) must hold.", mustBe: "Any integer. secp256k1: b=7, demo: b=2.", cannotBe: "Values making 4a³+27b² ≡ 0 (mod p)." },
    { param: "G.x and G.y — Base Point", what: "Point G=(Gx,Gy) on the curve used for scalar multiplication.", why: "All public keys are multiples of G. Security relies on the discrete log problem.", mustBe: "A valid point on the curve. Demo p=17,a=2,b=2: G=(5,1).", cannotBe: "A point not on the curve, or the point at infinity." },
    { param: "k — Private Scalar", what: "Your secret key. Public key Q = k·G.", why: "The entire security of ECC rests on k being secret. Shared secret for crypto is Q.x.", mustBe: "A positive integer in [1, n-1].", cannotBe: "0 or negative. Same k must be used for both encrypt & decrypt." },
  ];
  return (
    <div style={{ marginBottom: 12 }}>
      <button onClick={() => setOpen(o => !o)} className="btn-ghost" style={{ fontSize: 11, padding: "6px 12px", gap: 5 }}>
        <HelpCircle size={12} /> ECC Parameter Guide
        <ChevronRight size={11} style={{ transform: open ? "rotate(90deg)" : "none", transition: ".2s" }} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            style={{ marginTop: 10, background: t.pale, border: `1.5px solid ${t.accent}`, borderRadius: 14, padding: "20px 22px" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: t.pri, letterSpacing: ".1em", textTransform: "uppercase", marginBottom: 14 }}>Understanding ECC Parameters</div>
            {ENTRIES.map(({ param, what, why, mustBe, cannotBe }) => (
              <div key={param} style={{ marginBottom: 16, paddingBottom: 16, borderBottom: `1px solid ${t.accent}` }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: t.pri, marginBottom: 6, fontFamily: "'Syne Mono',monospace" }}>{param}</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div style={{ fontSize: 10.5, color: C.mid, lineHeight: 1.6 }}><strong style={{ color: C.text }}>What:</strong> {what}</div>
                  <div style={{ fontSize: 10.5, color: C.mid, lineHeight: 1.6 }}><strong style={{ color: C.text }}>Why:</strong> {why}</div>
                  <div style={{ fontSize: 10, background: "#ECFDF5", borderRadius: 6, padding: "5px 8px", color: C.green }}>✓ {mustBe}</div>
                  <div style={{ fontSize: 10, background: "#FEF2F2", borderRadius: 6, padding: "5px 8px", color: C.red }}>✗ {cannotBe}</div>
                </div>
              </div>
            ))}
            <div style={{ fontSize: 10.5, color: C.mid, fontStyle: "italic" }}>
              <strong>Preset demo curve:</strong> p=17, a=2, b=2, G=(5,1), k=7 — valid for learning. Production: secp256k1, NIST P-256.
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// ECC PARAMS PANEL
// ═══════════════════════════════════════════════════════════════
export function EccParamsPanel({ params, setParams, privateKey, setPrivateKey, validation, showKey, setShowKey, mode }: { params: ECCParams; setParams: Dispatch<SetStateAction<ECCParams>>; privateKey: string; setPrivateKey: (key: string) => void; validation: ECCValidation; showKey: boolean; setShowKey: Dispatch<SetStateAction<boolean>>; mode: "enc" | "dec" }) {
  const t = modeTokens(mode);
  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <Label>ECC Domain Parameters</Label>
        <ParamGuide mode={mode} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
        {[
          { k: "p",  label: "p — Prime Field Modulus", hint: "Must be prime (e.g. 17, 97, 2^256-2^32-977)" },
          { k: "a",  label: "a — Curve Coefficient",   hint: "Integer mod p (e.g. 2 for demo, 0 for secp256k1)" },
          { k: "b",  label: "b — Curve Coefficient",   hint: "Integer mod p (e.g. 2 for demo, 7 for secp256k1)" },
          { k: "gx", label: "G.x — Base Point x",      hint: "x-coordinate of generator point G" },
          { k: "gy", label: "G.y — Base Point y",      hint: "y-coordinate of generator point G" },
        ].map(({ k, label, hint }) => (
          <div key={k} className="param-row">
            <Label>{label}</Label>
            <input className="field mono" value={params[k as keyof ECCParams]}
              onChange={e => setParams(prev => ({ ...prev, [k]: e.target.value }))}
              placeholder={hint} style={{ fontSize: 11 }} />
            <div style={{ fontSize: 9.5, color: C.light }}>{hint}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 14 }}>
        <Label>k — Private Scalar</Label>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="field mono" type={showKey ? "text" : "password"} value={privateKey}
            onChange={e => setPrivateKey(e.target.value)} placeholder="e.g. 7" style={{ flex: 1, fontSize: 11 }} />
          <button className="btn-ghost" onClick={() => setShowKey(s => !s)} style={{ padding: "9px 12px", flexShrink: 0 }}>
            {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        </div>
        <div style={{ fontSize: 9.5, color: C.light, marginTop: 3 }}>Secret scalar k — must match between encrypt & decrypt</div>
      </div>
      <div className="card-alt" style={{ marginTop: 14, padding: "12px 16px", textAlign: "center" }}>
        <div style={{ fontSize: 9, color: C.light, letterSpacing: "0.15em", marginBottom: 5, fontWeight: 600 }}>CURVE EQUATION</div>
        <div style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontSize: 16, color: t.pri }}>
          y² ≡ x³ + {params.a}x + {params.b} (mod {params.p})
        </div>
        <div style={{ fontSize: 10, color: C.mid, marginTop: 4 }}>G = ({params.gx}, {params.gy})</div>
      </div>
      <ValidationMessages issues={validation.issues} warnings={validation.warnings} />
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════
// PUBLIC KEY CARD — download (encrypt) / upload (decrypt)
// ═══════════════════════════════════════════════════════════════
export function PublicKeyCard({ point, privateKey, mode, onKeyLoaded }: { point: ECPoint; privateKey: string; mode: "enc" | "dec"; onKeyLoaded?: (key: { Qx: string; Qx_hex?: string }) => void }) {
  const [shown, setShown] = useState(false);
  const keyFileRef = useRef<HTMLInputElement>(null);

  const publicKeyObj = point ? {
    type: "ECC-PUBLIC-KEY",
    Qx: point.x.toString(), Qy: point.y.toString(),
    Qx_hex: toHex(point.x), Qy_hex: toHex(point.y),
    created: new Date().toISOString(),
    note: "Demonstration key — not for production use",
  } : null;

  const downloadKey = () => {
    if (!publicKeyObj) return;
    const blob = new Blob([JSON.stringify(publicKeyObj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement("a"), { href: url, download: "ecc_public_key.json" }).click();
    URL.revokeObjectURL(url);
  };

  const handleKeyUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try { const parsed = JSON.parse(String(ev.target?.result ?? "")); if (parsed.Qx && onKeyLoaded) onKeyLoaded(parsed); }
      catch { alert("Invalid public key file"); }
    };
    reader.readAsText(file);
  };

  if (!point && !onKeyLoaded) return null;

  return (
    <Card style={{ padding: "18px 22px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <Label>{mode === "enc" ? "Generated Public Key" : "Public Key Verification:"}</Label>
        <div style={{ display: "flex", gap: 6 }}>
          {point && (<>
            <button className="btn-ghost" onClick={() => setShown(s => !s)} style={{ padding: "5px 10px", fontSize: 10 }}>
              {shown ? <><EyeOff size={11} /> Hide</> : <><Eye size={11} /> Reveal</>}
            </button>
            <button className="btn-outline" onClick={downloadKey} style={{ padding: "5px 10px", fontSize: 10 }}>
              <Download size={11} /> Download Key
            </button>
          </>)}
          {onKeyLoaded && (<>
            <button className="btn-outline" onClick={() => keyFileRef.current?.click()} style={{ padding: "5px 10px", fontSize: 10 }}>
              <FileUp size={11} /> Upload Key
            </button>
            <input ref={keyFileRef} type="file" accept=".json" style={{ display: "none" }} onChange={handleKeyUpload} />
          </>)}
        </div>
      </div>
      {point ? (
        <div>
          {!shown ? (
            <div style={{ background: "#0F172A", borderRadius: 10, padding: "14px 16px", textAlign: "center" }}>
              <Shield size={20} color="#475569" style={{ margin: "0 auto 6px", display: "block" }} />
              <div style={{ fontSize: 10, color: "#64748B" }}>Public key hidden — Reveal to display, or Download to save</div>
            </div>
          ) : (
            <div className="card-dark reveal-text" style={{ padding: "14px 16px" }}>
              <div style={{ fontSize: 10, color: "#64748B", marginBottom: 6, letterSpacing: ".1em" }}>PUBLIC KEY Q = k·G</div>
              <div style={{ fontSize: 10, color: "#7DD3FC", marginBottom: 4 }}><span style={{ color: "#475569" }}>Q.x: </span>{toHex(point.x)}</div>
              <div style={{ fontSize: 10, color: "#7DD3FC" }}><span style={{ color: "#475569" }}>Q.y: </span>{toHex(point.y)}</div>
            </div>
          )}
          <div style={{ fontSize: 9.5, color: C.light, marginTop: 8 }}>Public key Q = k·G can be shared openly.</div>
        </div>
      ) : (
        <div style={{ fontSize: 10.5, color: C.mid }}>Upload a downloaded ECC public key JSON. Q.x will be used as the decryption verification key.</div>
      )}
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════
// KEY HERO CARD
// ═══════════════════════════════════════════════════════════════
export function KeyHeroCard({ point, privateKey, mode }: { point: NonNullable<ECPoint>; privateKey: string; mode: "enc" | "dec" }) {
  const t = modeTokens(mode);
  const label = mode === "enc" ? "Shared Secret Key — Q.x" : "Recovered Shared Key — Q.x";
  return (
    <Card alt style={{ padding: 28, marginBottom: 18, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, transparent, ${t.pri}, transparent)` }} />
      <div style={{ fontSize: 10, color: t.pri, letterSpacing: ".2em", marginBottom: 12, fontWeight: 700, textTransform: "uppercase" }}>{label}</div>
     
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginTop: 16 }}>
        {[["Q.x", "0x" + point.x.toString(16)], ["Q.y", "0x" + point.y.toString(16)], ["k (private)", "0x" + parseInt(privateKey).toString(16)]].map(([l, v]) => (
          <Card key={l} style={{ padding: 12 }}>
            <Label>{l}</Label>
            <div style={{ fontSize: 9.5, wordBreak: "break-all", color: C.mid, lineHeight: 1.7, marginTop: 4, fontFamily: "'Syne Mono',monospace" }}>{v}</div>
          </Card>
        ))}
      </div>
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════
// OPERATION STATS CARD — FIXED: uses actual result ops/time,
// derives bit length from validation.k (BigInt), not privateKey string
// ═══════════════════════════════════════════════════════════════
export function OperationStatsCard({ ops, encTime, privateKey, mode, resultKey }: { ops: { adds: number; doubles: number }; encTime: number; privateKey: string; mode: "enc" | "dec"; resultKey: number }) {
  const t = modeTokens(mode);
  const label = mode === "enc" ? "from this encryption" : "from this decryption";

  // Derive bit length from the actual BigInt value of privateKey
  let bitLength = 0;
  try {
    bitLength = BigInt(privateKey).toString(2).length;
  } catch {
    bitLength = parseInt(privateKey, 10).toString(2).length;
  }

  // Total ops derived from the actual result ops object
  const totalOps = ops.adds + ops.doubles;

  return (
    // resultKey forces React to re-mount this card (and re-trigger count-up animation)
    // whenever a new encryption/decryption result comes in
    <Card key={resultKey} style={{ marginBottom: 18 }}>
      <Label>Fixed-Combo Operation Stats (actual — {label})</Label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12, marginTop: 10 }}>
        <StatPill key={`total-${resultKey}`}   label="Total Ops"   value={totalOps}                  color={t.pri} />
        <StatPill key={`adds-${resultKey}`}    label="Point Adds"  value={ops.adds}                   color={C.purple} />
        <StatPill key={`doubles-${resultKey}`} label="Doubles"     value={ops.doubles}                color={C.orange} />
        <StatPill key={`bits-${resultKey}`}    label="Bit Length"  value={bitLength}                  color={C.green} />
        <StatPill key={`time-${resultKey}`}    label="ECC Time"    value={encTime + "ms"}             color={mode === "enc" ? C.decPri : C.encPri} />
      </div>

      {/* Source annotation — makes it clear these are live computed values */}
      <div style={{ marginTop: 12, fontSize: 9.5, color: C.mid, display: "flex", alignItems: "center", gap: 6, fontStyle: "italic" }}>
        <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: C.green, flexShrink: 0 }} />
        Live result — computed from k={privateKey} ({bitLength}-bit) using Fixed-Combo (w=4).
        {totalOps} total ops = {ops.adds} adds + {ops.doubles} doubles in {encTime}ms.
      </div>

      {mode === "enc" && (
        <div style={{ marginTop: 16 }}>
          <Label>Operation Breakdown</Label>
          <div style={{ height: 130, marginTop: 6 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={[{ name: "Adds", value: ops.adds }, { name: "Doubles", value: ops.doubles }]}>
                <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: C.light }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                <Tooltip {...TT} formatter={(v) => [v, "Operations"]} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive>
                  <Cell fill={t.pri} /><Cell fill={C.orange} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════
// SESSION HISTORY PANEL
// ═══════════════════════════════════════════════════════════════
export function HistoryPanel({ history, onClear }: { history: ECCHistoryEntry[]; onClear: () => void }) {
  const [open, setOpen] = useState(false);
  if (!history.length) return null;
  return (
    <div style={{ position: "fixed", top: 80, right: 24, zIndex: 100, width: 320 }}>
      <button className="btn-outline" onClick={() => setOpen(o => !o)}
        style={{ width: "100%", justifyContent: "space-between", marginBottom: 8, boxShadow: "0 2px 12px #00000011" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Database size={12} /> Session History ({history.length})</span>
        <ChevronRight size={12} style={{ transform: open ? "rotate(90deg)" : "none", transition: ".2s" }} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="card" style={{ padding: 0, overflow: "hidden", boxShadow: "0 8px 32px #00000018" }}>
            <div style={{ padding: "12px 14px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 9.5, color: C.mid, letterSpacing: ".1em", fontWeight: 700, textTransform: "uppercase" }}>Recent Sessions</span>
              <button className="btn-danger" onClick={onClear}><Trash2 size={10} /> Clear</button>
            </div>
            <div style={{ maxHeight: 360, overflowY: "auto", padding: 10, display: "flex", flexDirection: "column", gap: 7 }}>
              {history.map((h, i) => (
                <div key={i} style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ display: "flex", gap: 5, marginBottom: 4, flexWrap: "wrap" }}>
                    <Badge type={h.mode === "encrypt" ? "primary" : "green"}>{h.mode === "encrypt" ? "🔒" : "🔓"} {String(h.mode ?? "")}</Badge>
                    <Badge type="primary">{String(h.method ?? "")}</Badge>
                    {h.success === false && <Badge type="red">Failed</Badge>}
                    {h.fileType && <Badge type="orange">{String(h.fileType)}</Badge>}
                  </div>
                  <div style={{ fontSize: 9, color: C.light }}>{String(h.ops ?? "")} ops · {typeof h.latency === "number" ? h.latency.toFixed(2) : "—"}ms</div>
                  {h.fileName && <div style={{ fontSize: 9, color: C.light }}>📄 {String(h.fileName)}</div>}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// COMPARISON TABLE
// ═══════════════════════════════════════════════════════════════
export function ComparisonTable({ results }: { results: ECCMethodResult[] }) {
  if (!results) return null;
  const baseline = results.find(result => result.name === "Fixed-Combo") ?? results[0];
  const minimumOps = Math.min(...results.map(result => result.ops));
  const fewestMethods = results.filter(result => result.ops === minimumOps);
  const fewestOps = fewestMethods[0];
  const fewestOpsLabel = fewestMethods.map(result => result.name).join(" & ");
  const worst = Math.max(...results.map(r => r.ops));
  const allAgree = results.every(r => r.matches);
  const radarData = [
    { m: "Ops",      ...Object.fromEntries(results.map(r => [r.name, r.ops])) },
    { m: "Adds",     ...Object.fromEntries(results.map(r => [r.name, r.adds])) },
    { m: "Doubles",  ...Object.fromEntries(results.map(r => [r.name, r.doubles])) },
    { m: "Time×100", ...Object.fromEntries(results.map(r => [r.name, r.time * 100])) },
  ];
  return (
    <div className="slide-up">
      {allAgree
        ? <div className="ok-box" style={{ marginBottom: 16, display: "flex", gap: 10, alignItems: "center" }}><Check size={14} color={C.green} /><span style={{ fontSize: 11, color: C.green, fontWeight: 600 }}>All methods match the Double-and-Add reference for every scalar in this batch ✓</span></div>
        : <div className="err-box" style={{ marginBottom: 16 }}><span style={{ fontSize: 11, color: C.red }}>⚠ Point mismatch detected — check parameter validity</span></div>
      }
      <Card alt style={{ padding: "20px 26px", marginBottom: 18, display: "flex", alignItems: "center", gap: 18, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, background: fewestOps.color, borderRadius: "16px 0 0 16px" }} />
        <Shield size={32} color={fewestOps.color} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9, color: fewestOps.color, letterSpacing: ".2em", fontWeight: 700, marginBottom: 4, textTransform: "uppercase" }}>Lowest aggregate point-op count — {fewestOpsLabel}{fewestMethods.length > 1 ? " (tie)" : ""} · Fixed-Combo baseline 1.00×</div>
          <div style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontSize: 22, color: C.text }}>{fewestOps.ops} ops across {fewestOps.batchSize ?? 1} scalar multiplications · {fewestOps.adds} adds · {fewestOps.doubles} doubles</div>
          <div style={{ fontSize: 11, color: C.mid, marginTop: 4 }}>1 warm-up + 3 measured batches · {fewestOps.time.toFixed(4)} ms per multiplication · {((1 - fewestOps.ops / worst) * 100).toFixed(1)}% fewer aggregate ops than the highest-count method. Precomputation is built once per batch and included in totals.</div>
        </div>
        <span className="badge-winner"><Check size={9} /> {fewestMethods.length > 1 ? `${fewestMethods.length}-way tie` : fewestOps.name}</span>
      </Card>
      <div className="ok-box" style={{ marginBottom: 16, fontSize: 10 }}>
        Fixed-base benchmark: each batch reuses the same generator point G for {results[0]?.batchSize ?? 1} different scalars. Lookup-table setup for each method is charged once per batch; all methods are checked against Double-and-Add for every scalar. This measures repeated fixed-base operation cost, not one-off multiplication or constant-time security.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 18 }}>
        {results.map(r => {
          const ratio = r.ops / baseline.ops;
          const isBase = r.name === baseline.name;
          return (
            <Card key={r.name} style={{ padding: 18, borderColor: isBase ? r.color : undefined, background: isBase ? r.color + "08" : undefined }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span style={{ fontSize: 9, fontWeight: 700, color: r.color, textTransform: "uppercase", letterSpacing: ".07em" }}>{r.name}</span>
                <div style={{ display: "flex", gap: 4 }}>{isBase && <span style={{ fontSize: 14 }}>★</span>}{r.matches ? <Badge type="green">✓</Badge> : <Badge type="red">✗</Badge>}</div>
              </div>
              <div style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontSize: 34, color: r.color, lineHeight: 1 }}>{r.ops}</div>
              <div style={{ fontSize: 9, color: C.light, marginBottom: 10, fontWeight: 600, textTransform: "uppercase" }}>batch ops · setup included</div>
              <div style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.light, marginBottom: 4 }}>
                  <span>vs Fixed-Combo</span>
                  <span style={{ color: isBase ? C.green : C.orange, fontWeight: 700 }}>{isBase ? "1.00×" : `${ratio.toFixed(2)}×`}</span>
                </div>
                <div style={{ height: 4, background: "#e2e8f0", borderRadius: 2, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.min(100, (r.ops / worst) * 100)}%`, background: r.color, borderRadius: 2, transition: "width .5s" }} />
                </div>
              </div>
              <Divider />
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
                {[
                  { label: "Setup Ops (once)", value: r.setupOps ?? 0, color: C.orange },
                  { label: "Online Ops (batch)", value: r.onlineOps ?? r.ops, color: r.color },
                  { label: "Mean Time / scalar", value: `${r.time.toFixed(4)}ms`, color: C.green },
                  { label: "3-run range", value: r.timeSamples?.length ? `${Math.min(...r.timeSamples).toFixed(4)}–${Math.max(...r.timeSamples).toFixed(4)}ms` : "—", color: C.mid },
                ].map(({ label, value, color }) => (
                  <div key={label} style={{ display: "flex", justifyContent: "space-between", fontSize: 10 }}>
                    <span style={{ color: C.light }}>{label}</span><span style={{ color, fontWeight: 600 }}>{value}</span>
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        <Card>
          <Label>Aggregate Ops per {results[0]?.batchSize ?? 1}-scalar batch</Label>
          <div style={{ height: 230, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results} layout="vertical">
                <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 8.5, fill: C.light }} axisLine={false} tickLine={false} width={90} />
                <Tooltip {...TT} formatter={(v) => [v, "Ops"]} />
                <Bar dataKey="ops" radius={[0, 6, 6, 0]} isAnimationActive>{results.map((e, i) => <Cell key={i} fill={e.color} opacity={i === 0 ? 1 : 0.6} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <Label>Adds vs Doubles Breakdown</Label>
          <div style={{ height: 230, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results}>
                <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 8, fill: C.light }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                <Tooltip {...TT} /><Legend wrapperStyle={{ fontSize: 9 }} />
                <Bar dataKey="adds" name="Point Adds" radius={[4, 4, 0, 0]}>{results.map((e, i) => <Cell key={i} fill={e.color} />)}</Bar>
                <Bar dataKey="doubles" name="Point Doubles" radius={[4, 4, 0, 0]} opacity={0.55}>{results.map((e, i) => <Cell key={i} fill={e.color} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <Label>Relative Cost vs Fixed-Combo</Label>
          <div style={{ height: 210, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={results.map(r => ({ ...r, ratio: parseFloat((r.ops / baseline.ops).toFixed(3)) }))}>
                <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 8, fill: C.light }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                <Tooltip {...TT} formatter={(v) => [`${v}×`, "Relative cost"]} />
                <Bar dataKey="ratio" radius={[4, 4, 0, 0]}>{results.map((e, i) => <Cell key={i} fill={i === 0 ? C.green : e.color} opacity={i === 0 ? 1 : 0.75} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <Label>Efficiency Radar</Label>
          <div style={{ height: 210, marginTop: 8 }}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="m" tick={{ fontSize: 9, fill: C.light }} />
                <PolarRadiusAxis tick={{ fontSize: 8, fill: "#e2e8f0" }} />
                {results.map(r => <Radar key={r.name} name={r.name} dataKey={r.name} stroke={r.color} fill={r.color} fillOpacity={0.07} strokeWidth={2} />)}
                <Legend wrapperStyle={{ fontSize: 9 }} /><Tooltip {...TT} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <Card style={{ marginBottom: 16 }}>
        <Label>Average Time per Scalar (3 measured batches, ms)</Label>
        <div style={{ height: 180, marginTop: 8 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={results}>
              <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 8, fill: C.light }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
              <Tooltip {...TT} formatter={(v) => [`${Number(v ?? 0).toFixed(4)} ms`, "Avg Time"]} />
              <Bar dataKey="time" radius={[4, 4, 0, 0]}>{results.map((e, i) => <Cell key={i} fill={i === 0 ? C.green : e.color} opacity={i === 0 ? 1 : 0.7} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card>
        <Label>Operation Count vs Fixed-Combo Baseline — 1.00×</Label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginTop: 12 }}>
          {results.map(r => {
            const ratio = r.ops / baseline.ops;
            const relativeOps = r.ops === baseline.ops
              ? "same operation count as Fixed-Combo"
              : `${Math.abs((r.ops - baseline.ops) / baseline.ops * 100).toFixed(0)}% ${r.ops < baseline.ops ? "fewer" : "more"} ops than Fixed-Combo`;
            return (
              <div key={r.name} style={{ textAlign: "center", padding: "14px 10px", background: r.name === baseline.name ? r.color + "0d" : "#f8faff", border: `1.5px solid ${r.name === baseline.name ? r.color + "44" : "#e2e8f0"}`, borderRadius: 12 }}>
                <div style={{ fontSize: 8.5, color: C.light, letterSpacing: ".12em", marginBottom: 8, textTransform: "uppercase", fontWeight: 700 }}>{r.name}</div>
                <div style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontSize: 26, color: r.color }}>{ratio.toFixed(2)}×</div>
                <div style={{ fontSize: 9, color: r.name === baseline.name ? C.green : C.orange, marginTop: 4, fontWeight: 600 }}>{relativeOps}</div>
                <div style={{ fontSize: 9, color: C.light, marginTop: 3 }}>{r.ops} ops · {r.time.toFixed(3)}ms</div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// LIVE BENCHMARK
// ═══════════════════════════════════════════════════════════════
export function LiveBenchmark({ validation, primary }: { validation: ECCValidation; primary: string }) {
  const [testMethod, setTestMethod] = useState<string | null>(null);
  const [liveData, setLiveData] = useState<Array<{ step: number; time: number; baseTime: number; ops: number; baseOps: number; adds: number; doubles: number }>>([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<Record<string, { adds: number; doubles: number }>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const METHODS = [
    { id: "double-add",     label: "Double & Add",   icon: "⊕", desc: "Scan bits L→R, double always, add on '1'.", complexity: "O(n) adds · O(n) doubles", color: C.purple },
    { id: "binary",         label: "Binary Method", icon: "⊗", desc: "Scan scalar bits LSB → MSB; conditionally add the current doubled point.", complexity: "O(n) adds + doubles", color: C.orange },
    { id: "sliding-window", label: "Sliding Window", icon: "◈", desc: "w=4 window with precomputed odd-multiples.", complexity: "O(n/w) adds + precomp", color: C.encPri },
  ];
  const runMethod = (method: string) => {
    if (!validation.valid || running) return;
    setTestMethod(method); setLiveData([]); setRunning(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    const { p, a, G, k } = validation;
    const STEPS = 30; let step = 0;
    const tick = () => {
      const frac = BigInt(Math.max(1, Math.floor(Number(k) * (step + 1) / STEPS)));
      const t0 = performance.now();
      let result;
      if (method === "double-add") result = scalarMulDoubleAdd(frac, G, a, p);
      else if (method === "binary") result = scalarMulBinary(frac, G, a, p);
      else result = scalarMulSlidingWindow(frac, G, a, p);
      const elapsed = performance.now() - t0;
      const t1 = performance.now();
      const base = scalarMulFixedCombo(frac, G, a, p);
      const baseElapsed = performance.now() - t1;
      setLiveData(prev => [...prev, { step: step + 1, time: parseFloat(elapsed.toFixed(4)), baseTime: parseFloat(baseElapsed.toFixed(4)), ops: result.ops.adds + result.ops.doubles, baseOps: base.ops.adds + base.ops.doubles, adds: result.ops.adds, doubles: result.ops.doubles }]);
      step++;
      if (step < STEPS) timerRef.current = setTimeout(tick, 55);
      else { setRunning(false); setDone(prev => ({ ...prev, [method]: result.ops })); }
    };
    timerRef.current = setTimeout(tick, 40);
  };
  const activeMethod = METHODS.find(m => m.id === testMethod);
  const activeColor = activeMethod?.color || primary;
  return (
    <div>
      <SectionTitle title="Live Method Benchmark" sub="Run each method live — compared against Fixed-Combo baseline in real time" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 26 }}>
        {METHODS.map(({ id, label, icon, desc, complexity, color }) => (
          <div key={id} className={`method-card ${testMethod === id ? "selected" : ""}`} onClick={() => runMethod(id)}
            style={{ borderColor: testMethod === id ? color : undefined, background: testMethod === id ? color + "0a" : undefined }}>
            <div style={{ fontSize: 28, marginBottom: 10 }}>{icon}</div>
            <div style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontSize: 18, color: testMethod === id ? color : C.text, marginBottom: 7 }}>{label}</div>
            <div style={{ fontSize: 10.5, color: C.mid, lineHeight: 1.6, marginBottom: 12 }}>{desc}</div>
            <Badge type="primary"><span style={{ color }}>{complexity}</span></Badge>
            {done[id] && (
              <div className="card-inset" style={{ marginTop: 12, padding: "8px 12px", fontSize: 9.5, color: C.mid }}>
                <Check size={10} color={C.green} style={{ display: "inline", marginRight: 4 }} />
                {done[id].adds + done[id].doubles} ops · {done[id].adds}A+{done[id].doubles}D
              </div>
            )}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <span style={{ fontSize: 10, color: C.mid, letterSpacing: ".12em", fontWeight: 600, textTransform: "uppercase" }}>Live Comparison Monitor</span>
        {running ? <span className="badge badge-primary pulse"><span style={{ fontSize: 8 }}>●</span> Recording</span>
          : liveData.length > 0 && <span className="badge badge-green"><Check size={8} /> Done</span>}
        {liveData.length > 0 && (
          <div style={{ marginLeft: "auto", display: "flex", gap: 10, fontSize: 10, color: C.mid, alignItems: "center" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}><span style={{ display: "inline-block", width: 10, height: 3, background: activeColor, borderRadius: 2 }} />{activeMethod?.label}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}><span style={{ display: "inline-block", width: 10, height: 3, background: primary, borderRadius: 2, opacity: .5 }} />Fixed-Combo</span>
          </div>
        )}
      </div>
      <AnimatePresence>
        {testMethod && liveData.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                { key: "time", label: "Execution Time (ms)", lines: [{ k: "time", c: activeColor, n: activeMethod?.label }, { k: "baseTime", c: primary, n: "Fixed-Combo", dash: "4 2" }] },
                { key: "ops", label: "Total Ops vs Fixed-Combo", lines: [{ k: "ops", c: activeColor, n: activeMethod?.label }, { k: "baseOps", c: primary, n: "Fixed-Combo", dash: "4 2" }] },
              ].map(({ key, label, lines }) => (
                <Card key={key}>
                  <Label>{label}</Label>
                  <div style={{ height: 200, marginTop: 8 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={liveData}>
                        <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                        <XAxis dataKey="step" tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                        <Tooltip {...TT} /><Legend wrapperStyle={{ fontSize: 9 }} />
                        {lines.map(l => <Line key={l.k} type="monotone" dataKey={l.k} stroke={l.c} strokeWidth={2.5} dot={false} isAnimationActive={false} name={l.n} strokeDasharray={l.dash} opacity={l.dash ? .6 : 1} />)}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              ))}
              <Card>
                <Label>Adds vs Doubles (selected)</Label>
                <div style={{ height: 180, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={liveData}>
                      <defs>
                        <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={activeColor} stopOpacity={.2} /><stop offset="95%" stopColor={activeColor} stopOpacity={0} /></linearGradient>
                        <linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={C.orange} stopOpacity={.2} /><stop offset="95%" stopColor={C.orange} stopOpacity={0} /></linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                      <Tooltip {...TT} /><Legend wrapperStyle={{ fontSize: 9 }} />
                      <Area type="monotone" dataKey="adds" stroke={activeColor} fill="url(#ag)" strokeWidth={2} dot={false} isAnimationActive={false} name="Adds" />
                      <Area type="monotone" dataKey="doubles" stroke={C.orange} fill="url(#dg)" strokeWidth={2} dot={false} isAnimationActive={false} name="Doubles" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card>
                <Label>Op Count: selected vs Fixed-Combo</Label>
                <div style={{ height: 180, marginTop: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={liveData.filter((_, i) => i % 3 === 0)}>
                      <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" />
                      <XAxis dataKey="step" tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: C.light }} axisLine={false} tickLine={false} />
                      <Tooltip {...TT} /><Legend wrapperStyle={{ fontSize: 9 }} />
                      <Bar dataKey="ops" fill={activeColor} radius={[3, 3, 0, 0]} name={activeMethod?.label} opacity={.8} isAnimationActive={false} />
                      <Bar dataKey="baseOps" fill={primary} radius={[3, 3, 0, 0]} name="Fixed-Combo" opacity={.5} isAnimationActive={false} />
                    </BarChart>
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
