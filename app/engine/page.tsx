"use client";

import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Lock, Unlock, ArrowLeftRight, Check,ArrowBigLeft } from "lucide-react";
import { C, modeTokens, getStyles, Badge, HistoryPanel } from "./ECCShared";
import type { ECCHistoryEntry, ECCParams } from "./ECCShared";
import ECCEncrypt from "./ECCEncrypt";
import ECCDecrypt from "./ECCDecrypt";
import Link from "next/link";

export default function ECCWorkstation() {
  const [mode, setMode] = useState<"encrypt" | "decrypt">("encrypt");
  const [history, setHistory] = useState<ECCHistoryEntry[]>([]);
  const [lastEnvelope, setLastEnvelope] = useState("");
  const [lastParams, setLastParams] = useState<ECCParams | null>(null);
  const [lastKey, setLastKey] = useState<string | null>(null);

  const addHistory = useCallback((entry: ECCHistoryEntry) =>
    setHistory(prev => [{ ...entry, created_at: new Date().toISOString(), id: Date.now() }, ...prev.slice(0, 49)]),
    []
  );

  const shared = { lastEnvelope, setLastEnvelope, lastParams, setLastParams, lastKey, setLastKey, addHistory };
  const isEnc = mode === "encrypt";
  const t = modeTokens(isEnc ? "enc" : "dec");

  return (
    <div className="root">
      <style>{getStyles(isEnc ? "enc" : "dec")}</style>

      {/* Floating history panel */}
      <HistoryPanel history={history} onClear={() => setHistory([])} />

      {/* ── Sticky header ──────────────────────────────────── */}
      <header style={{
        background: "#fff",
        borderBottom: `1.5px solid ${t.border}`,
        padding: "14px 40px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 50,
        boxShadow: "0 1px 12px #00000008",
      }}>
        {/* Logo / wordmark */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
         <Link href="/dashboard">
          <div style={{ width: 36, height: 36, background: "black", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {isEnc ? <ArrowBigLeft size={16} color="#fff" /> : <ArrowBigLeft size={16} color="#fff" />}
          </div>
          </Link>
          <div style={{ width: 36, height: 36, background: t.pri, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {isEnc ? <Lock size={16} color="#fff" /> : <Unlock size={16} color="#fff" />}
          </div>
          <div>
            <div style={{ fontFamily: "'Instrument Serif',serif", fontStyle: "italic", fontWeight: 400, fontSize: 19, color: C.text, letterSpacing: -0.3 }}>
              ECC Workstation
            </div>
            <div style={{ fontSize: 8.5, color: C.light, letterSpacing: ".2em", textTransform: "uppercase", fontWeight: 600 }}>
              Elliptic Curve Cryptography · Fixed-Combo Engine
            </div>
          </div>
        </div>

        {/* Mode toggle */}
        <Link href="/research-bench" style={{ color: C.encPri, border: `1px solid ${C.encBorder}`, background: C.encPale, borderRadius: 9, padding: "8px 11px", fontSize: 9, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>
          Research Bench
        </Link>
        <div className="mode-toggle">
          <button className={`mode-tab ${isEnc ? "active" : ""}`} onClick={() => setMode("encrypt")}>
            <Lock size={12} /> Encrypt
          </button>
          <button className={`mode-tab ${!isEnc ? "active" : ""}`} onClick={() => setMode("decrypt")}>
            <Unlock size={12} /> Decrypt
          </button>
        </div>

        {/* Session linked indicator */}
        {lastEnvelope && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 10, color: C.light }}>
            <ArrowLeftRight size={12} />
            <Badge type="green"><Check size={8} /> Session linked</Badge>
          </div>
        )}
      </header>

      {/* ── Main content ───────────────────────────────────── */}
      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "36px 40px 80px" }}>
        <AnimatePresence mode="wait">
          {isEnc ? (
            <motion.div key="enc" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: .22 }}>
              <ECCEncrypt shared={shared} onSwitchToDecrypt={() => setMode("decrypt")} />
            </motion.div>
          ) : (
            <motion.div key="dec" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: .22 }}>
              <ECCDecrypt shared={shared} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
