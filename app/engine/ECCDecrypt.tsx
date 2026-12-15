"use client";
import { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Unlock, Upload, Key, Activity, BarChart2, TrendingUp,
  Check, ChevronRight, Download, AlertCircle, AlertTriangle,
  Eye, EyeOff, RefreshCw, Edit2, X,
} from "lucide-react";
import {
  scalarMulFixedCombo, runAllMethods,
  decryptEnvelope,
  validateECCParams,
  C, modeTokens, getStyles,
  Card, Label, SectionTitle,
  StepNav, EccParamsPanel, PublicKeyCard,
  KeyHeroCard, OperationStatsCard, ComparisonTable, LiveBenchmark,
} from "./ECCShared";
import type { ECCSharedState, ECCMethodResult, ECPoint, ECCParams } from "./ECCShared";

type DecryptResult = {
  point: NonNullable<ECPoint>; ops: { adds: number; doubles: number };
  trace: Array<{ step: number; op: string; opsTotal: number; [key: string]: string | number | undefined }>;
  eccTime: number; totalTime: number; decBytes: Uint8Array | null;
  decFileType: string | null; decFileName: string | null; decError: string | null; keyMismatch: string | null;
};

export default function ECCDecrypt({ shared }: { shared: ECCSharedState }) {
  const [step, setStep] = useState(0);
  const [params, setParams] = useState<ECCParams>(() => shared.lastParams || { p: "17", a: "2", b: "2", gx: "5", gy: "1" });
  const [privateKey, setPrivateKey] = useState(() => shared.lastKey || "7");
  const [showKey, setShowKey] = useState(false);
  const [envelope, setEnvelope] = useState(() => shared.lastEnvelope || "");
  // locked = true when envelope was loaded via file upload or pre-loaded from encrypt session
  const [envelopeLocked, setEnvelopeLocked] = useState(() => !!shared.lastEnvelope);
  const [showUnlockToast, setShowUnlockToast] = useState(false);
  const [uploadedKeyData, setUploadedKeyData] = useState<{ Qx: string; Qx_hex?: string } | null>(null);
  const [computing, setComputing] = useState(false);
  const [decResult, setDecResult] = useState<DecryptResult | null>(null);
  const [results, setResults] = useState<ECCMethodResult[] | null>(null);
  const [showPlain, setShowPlain] = useState(false);
  const [resultKey, setResultKey] = useState(0);
  const encFileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const t = modeTokens("dec");
  const validation = useMemo(() => validateECCParams(params, privateKey), [params, privateKey]);

  useEffect(() => {
    if (shared.lastEnvelope && step === 0) {
      setEnvelope(shared.lastEnvelope);
      setEnvelopeLocked(true);
    }
    if (shared.lastParams && step === 0) setParams(shared.lastParams);
    if (shared.lastKey && step === 0) setPrivateKey(shared.lastKey);
  }, [shared.lastEnvelope, shared.lastParams, shared.lastKey]);

  // ── File loader ──────────────────────────────────────────────
  const handleEncFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result !== "string") return;
      setEnvelope(ev.target.result.trim());
      setEnvelopeLocked(true);
      setShowUnlockToast(false);
    };
    reader.readAsText(file);
  };

  // ── Textarea interaction ─────────────────────────────────────
  // When locked, clicking/focusing the textarea shows the confirmation toast
  // instead of letting the user type.
  const handleTextareaFocus = () => {
    if (envelopeLocked && envelope.trim()) {
      setShowUnlockToast(true);
      textareaRef.current?.blur();
    }
  };

  const handleTextareaClick = () => {
    if (envelopeLocked && envelope.trim()) {
      setShowUnlockToast(true);
    }
  };

  const confirmUnlock = () => {
    setEnvelopeLocked(false);
    setShowUnlockToast(false);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const cancelUnlock = () => setShowUnlockToast(false);

  const handleEnvelopeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (envelopeLocked) return;
    setEnvelope(e.target.value);
  };

  const clearEnvelope = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setEnvelope("");
    setEnvelopeLocked(false);
    setShowUnlockToast(false);
  };

  const handleKeyLoaded = (keyData: { Qx: string; Qx_hex?: string }) => setUploadedKeyData(keyData);

  // ── Core decrypt ─────────────────────────────────────────────
  const doDecrypt = () => {
    if (!validation.valid || !envelope.trim()) return;
    setComputing(true);
    setTimeout(() => {
      try {
        const { p, a, G, k } = validation;
        const t0 = performance.now();
        const { point, ops, trace } = scalarMulFixedCombo(k, G, a, p);
        if (!point) throw new Error("The selected private key produced the point at infinity");
        const eccTime = performance.now() - t0;

        let keyMismatch: string | null = null;
        if (uploadedKeyData) {
          const uploadedQx = BigInt(uploadedKeyData.Qx);
          if (point.x !== uploadedQx) keyMismatch = `Uploaded key Q.x does not match computed Q.x — verify your private key and curve parameters.`;
        }

        let decBytes: Uint8Array | null = null;
        let decFileType: string | null = null;
        let decFileName: string | null = null;
        let decError: string | null = null;
        try {
          const res = decryptEnvelope(envelope.trim(), point.x);
          decBytes = res.bytes; decFileType = res.fileType; decFileName = res.fileName;
        } catch (e) { decError = e instanceof Error ? e.message : String(e); }

        const totalTime = performance.now() - t0;
        setDecResult({
          point, ops, trace,
          eccTime: parseFloat(eccTime.toFixed(4)),
          totalTime: parseFloat(totalTime.toFixed(4)),
          decBytes, decFileType, decFileName, decError, keyMismatch,
        });
        setResultKey(k => k + 1);
        shared.addHistory({
          mode: "decrypt", method: "Fixed-Combo",
          ops: ops.adds + ops.doubles, latency: totalTime,
          fileName: decFileName ?? undefined, fileType: decFileType ?? undefined,
          success: !decError && !keyMismatch,
        });
        setStep(1);
      } catch (e) { alert("ECC error: " + (e instanceof Error ? e.message : String(e))); }
      finally { setComputing(false); }
    }, 500);
  };

  const buildResults = () => {
    if (!validation.valid) return;
    const { p, a, G, k } = validation;
    const data = runAllMethods(k, G, a, p);
    data.forEach(d => shared.addHistory({ mode: "decrypt", method: d.name, ops: d.ops, latency: d.time, success: true }));
    setResults(data);
    setStep(3);
  };

  const downloadDecrypted = () => {
    if (!decResult?.decBytes) return;
    const bytes = Uint8Array.from(decResult.decBytes);
    const blob = new Blob([bytes.buffer], { type: decResult.decFileType || "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement("a"), { href: url, download: decResult.decFileName || "decrypted_file" }).click();
    URL.revokeObjectURL(url);
  };

  const reset = () => {
    setStep(0); setDecResult(null); setResults(null);
    setEnvelope(""); setEnvelopeLocked(false);
    setShowPlain(false); setUploadedKeyData(null);
    setShowUnlockToast(false);
  };

  const STEPS = ["Input & Params", "Recovered Key & File", "Benchmark", "Comparison"];
  const STEP_ICONS = [Upload, Key, Activity, BarChart2];

  const isTextContent = decResult?.decFileType?.startsWith("text") || decResult?.decFileName?.match(/\.(txt|md|csv|json|xml|js|ts|py|html|css)$/i);
  const textContent = decResult?.decBytes && isTextContent ? new TextDecoder().decode(decResult.decBytes) : null;
  const isImage = decResult?.decFileType?.startsWith("image");
  const imageSrc = decResult?.decBytes && isImage ? URL.createObjectURL(new Blob([Uint8Array.from(decResult.decBytes).buffer], { type: decResult.decFileType ?? undefined })) : null;

  const envelopeSourceLabel = shared.lastEnvelope && envelope === shared.lastEnvelope
    ? "Pre-loaded from encryption session"
    : envelopeLocked && envelope
    ? "Loaded from file"
    : null;

  return (
    <div className="root">
      <style>{getStyles("dec")}</style>
      <StepNav steps={STEPS} icons={STEP_ICONS} currentStep={step} onBack={setStep} />
      <AnimatePresence mode="wait">

        {/* ── STEP 0: Configure ─────────────────────────────── */}
        {step === 0 && (
          <motion.div key="d0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <SectionTitle title="Configure Decryption" sub="Paste or upload the .enc envelope · Match curve params and private scalar k" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

                <Card>
                  <Label>Encrypted Envelope (.enc file or pasted base64)</Label>

                  {/* Drop zone */}
                  <div
                    onClick={() => encFileRef.current?.click()}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => { e.preventDefault(); handleEncFile(e.dataTransfer.files[0]); }}
                    style={{
                      border: `2px dashed ${envelope ? t.pri : t.border}`,
                      borderRadius: 12, padding: "18px 16px", textAlign: "center",
                      cursor: "pointer", background: envelope ? t.pale : "#F8FAFC",
                      transition: "all .2s", marginBottom: 10,
                    }}
                  >
                    <Upload size={20} color={envelope ? t.pri : C.light} style={{ margin: "0 auto 6px", display: "block" }} />
                    <div style={{ fontSize: 11, color: envelope ? t.pri : C.mid, fontWeight: 600 }}>Click or drag .enc file</div>
                    <input ref={encFileRef} type="file" style={{ display: "none" }} accept=".enc,.txt" onChange={e => handleEncFile(e.target.files?.[0])} />
                  </div>

                  {/* Textarea wrapper */}
                  <div style={{ position: "relative" }}>
                    <textarea
                      ref={textareaRef}
                      className="field mono"
                      placeholder="…or paste base64 envelope here"
                      value={envelope}
                      onChange={handleEnvelopeChange}
                      onFocus={handleTextareaFocus}
                      onClick={handleTextareaClick}
                      readOnly={envelopeLocked}
                      style={{
                        minHeight: 90,
                        fontSize: 10,
                        cursor: envelopeLocked ? "not-allowed" : "text",
                        background: envelopeLocked && envelope ? t.pale : "#fff",
                        color: envelopeLocked ? C.mid : C.text,
                        paddingRight: envelope ? 70 : 14,
                        resize: envelopeLocked ? "none" : "vertical",
                      }}
                    />

                    {/* Overlay buttons: Edit? badge + Clear */}
                    {envelope && (
                      <div style={{
                        position: "absolute", top: 8, right: 8,
                        display: "flex", gap: 4, alignItems: "center",
                        pointerEvents: "auto",
                      }}>
                        {envelopeLocked && (
                          <button
                            onClick={() => setShowUnlockToast(v => !v)}
                            style={{
                              background: t.pale,
                              border: `1px solid ${t.accent}`,
                              borderRadius: 6, padding: "3px 8px",
                              fontSize: 9, color: t.pri, fontWeight: 700,
                              letterSpacing: ".06em", textTransform: "uppercase",
                              display: "flex", alignItems: "center", gap: 3,
                              cursor: "pointer", fontFamily: "'Space Grotesk',sans-serif",
                            }}
                          >
                            <Edit2 size={8} /> Edit?
                          </button>
                        )}
                        <button
                          onClick={clearEnvelope}
                          style={{
                            background: "#FEF2F2",
                            border: "1px solid #FECACA",
                            borderRadius: 6, padding: "3px 7px",
                            cursor: "pointer",
                            display: "flex", alignItems: "center", gap: 3,
                            fontSize: 9, color: C.red, fontWeight: 700,
                            fontFamily: "'Space Grotesk',sans-serif",
                          }}
                          title="Clear envelope"
                        >
                          <X size={9} /> Clear
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Source label */}
                  {envelopeSourceLabel && (
                    <div style={{ marginTop: 7, fontSize: 10, color: t.pri, display: "flex", alignItems: "center", gap: 5 }}>
                      <Check size={11} /> {envelopeSourceLabel} — click <strong>Edit?</strong> to modify manually
                    </div>
                  )}

                  {/* Inline confirmation toast */}
                  <AnimatePresence>
                    {showUnlockToast && (
                      <motion.div
                        key="unlock-toast"
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.97 }}
                        transition={{ duration: 0.15 }}
                        style={{
                          marginTop: 10,
                          background: "#FFFBEB",
                          border: "1.5px solid #FDE68A",
                          borderRadius: 10,
                          padding: "12px 14px",
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 10,
                        }}
                      >
                        <AlertTriangle size={15} color="#D97706" style={{ flexShrink: 0, marginTop: 1 }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#92400E", marginBottom: 3 }}>
                            Unlock envelope for editing?
                          </div>
                          <div style={{ fontSize: 10, color: "#B45309", lineHeight: 1.55 }}>
                            The envelope was loaded automatically. Manual edits may corrupt the base64 data and cause decryption to fail.
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 5, flexShrink: 0 }}>
                          <button
                            onClick={confirmUnlock}
                            style={{
                              background: "#92400E", border: "none",
                              borderRadius: 7, padding: "5px 12px",
                              cursor: "pointer", fontSize: 10,
                              color: "#fff", fontWeight: 700,
                              fontFamily: "'Space Grotesk',sans-serif",
                              whiteSpace: "nowrap",
                            }}
                          >
                            Yes, edit
                          </button>
                          <button
                            onClick={cancelUnlock}
                            style={{
                              background: "#fff",
                              border: "1.5px solid #FDE68A",
                              borderRadius: 7, padding: "5px 12px",
                              cursor: "pointer", fontSize: 10,
                              color: "#92400E", fontWeight: 700,
                              fontFamily: "'Space Grotesk',sans-serif",
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Card>

                  <PublicKeyCard point={null} privateKey={privateKey} mode="dec" onKeyLoaded={handleKeyLoaded} />
                {uploadedKeyData && (
                  <div className="ok-box" style={{ padding: "10px 14px" }}>
                    <div style={{ fontSize: 10.5, color: C.green, fontWeight: 600, marginBottom: 3 }}>✓ Public key loaded for verification</div>
                    <div style={{ fontSize: 9.5, color: C.mid, fontFamily: "'Syne Mono',monospace", wordBreak: "break-all" }}>
                      Q.x: {uploadedKeyData.Qx_hex?.slice(0, 40)}…
                    </div>
                    <div style={{ fontSize: 9.5, color: C.mid, marginTop: 3 }}>Computed Q.x will be compared against this key during decryption.</div>
                  </div>
                )}

                <Card alt style={{ padding: "14px 18px" }}>
                  <div style={{ fontSize: 10, color: t.pri, letterSpacing: ".15em", fontWeight: 700, marginBottom: 7, textTransform: "uppercase" }}>Decryption Flow</div>
                  <div style={{ fontSize: 10.5, color: C.mid, lineHeight: 1.7 }}>
                    Compute <strong>Q = k·G</strong> via Fixed-Combo. Use <strong>Q.x</strong> to reconstruct key stream. XOR against cipher bytes → restores original bytes + file type.
                  </div>
                  <div style={{ marginTop: 10, display: "flex", gap: 6, fontSize: 10, color: t.pri, fontWeight: 600, flexWrap: "wrap", alignItems: "center" }}>
                    <span>k·G → Q</span><ChevronRight size={10} /><span>Q.x → KeyStream</span><ChevronRight size={10} /><span>XOR → Original file</span>
                  </div>
                </Card>
                <div className="err-box" style={{ fontSize: 10, lineHeight: 1.6 }}>
                  Demo only: this envelope uses a deterministic XOR transform and has no integrity protection. It is not secure document encryption.
                </div>
              </div>

              <EccParamsPanel
                params={params} setParams={setParams}
                privateKey={privateKey} setPrivateKey={setPrivateKey}
                validation={validation} showKey={showKey} setShowKey={setShowKey}
                mode="dec"
              />
            </div>

            <div style={{ marginTop: 20 }}>
              <button className="btn btn-primary" onClick={doDecrypt}
                disabled={!validation.valid || computing || !envelope.trim()}
                style={{ width: "100%", justifyContent: "center", padding: "14px 0", fontSize: 14, background: t.pri }}>
                {computing
                  ? <span className="pulse"><Unlock size={15} /> Decrypting…</span>
                  : <><Unlock size={15} /> Decrypt Envelope</>}
              </button>
            </div>
          </motion.div>
        )}

        {/* ── STEP 1: Result ────────────────────────────────── */}
        {step === 1 && decResult && (
          <motion.div key="d1" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <SectionTitle
              title={decResult.decError || decResult.keyMismatch ? "Decryption Failed" : "Decryption Successful"}
              sub={`Fixed-Combo · Q = ${privateKey}·G · Shared key recovered`}
            />
            {decResult.keyMismatch && (
              <div className="err-box" style={{ marginBottom: 16, display: "flex", gap: 10 }}>
                <AlertTriangle size={14} color={C.red} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: 11, color: C.red }}>{decResult.keyMismatch}</span>
              </div>
            )}
            <KeyHeroCard point={decResult.point} privateKey={privateKey} mode="dec" />
            <OperationStatsCard
              ops={decResult.ops}
              encTime={decResult.eccTime}
              privateKey={privateKey}
              mode="dec"
              resultKey={resultKey}
            />
            <Card style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <Label>{decResult.decError ? "Decryption Error" : `Decrypted File — ${decResult.decFileName || "unknown"}`}</Label>
                {!decResult.decError && (
                  <div style={{ display: "flex", gap: 8 }}>
                    {(isTextContent || isImage) && (
                      <button className="btn-ghost" onClick={() => setShowPlain(s => !s)} style={{ padding: "5px 10px", fontSize: 10 }}>
                        {showPlain ? <><EyeOff size={11} /> Hide</> : <><Eye size={11} /> Preview</>}
                      </button>
                    )}
                    <button className="btn-outline" onClick={downloadDecrypted} style={{ padding: "5px 10px", fontSize: 10 }}>
                      <Download size={11} /> Download {decResult.decFileName}
                    </button>
                  </div>
                )}
              </div>
              {decResult.decError ? (
                <div className="err-box" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <AlertCircle size={15} color={C.red} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.red, marginBottom: 4 }}>Decryption Failed</div>
                    <div style={{ fontSize: 10.5, color: C.red, opacity: .85 }}>{decResult.decError}</div>
                    <div style={{ fontSize: 10, color: "#991B1B", marginTop: 8 }}>
                      Ensure private key k and all curve parameters exactly match those used during encryption.
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="ok-box" style={{ marginBottom: 12, display: "flex", gap: 10, alignItems: "center", padding: "10px 14px" }}>
                    <Check size={13} color={C.green} />
                    <div>
                      <span style={{ fontSize: 11, color: C.green, fontWeight: 700 }}>✓ Decryption successful</span>
                      <span style={{ fontSize: 10.5, color: C.mid, marginLeft: 8 }}>
                        {decResult.decFileName} · {decResult.decFileType} · {(decResult.decBytes?.length ?? 0).toLocaleString()} bytes
                      </span>
                    </div>
                  </div>
                  {showPlain && isTextContent && textContent && (
                    <div style={{ background: t.pale, border: `1.5px solid ${t.accent}`, borderRadius: 10, padding: "16px 18px", maxHeight: 200, overflowY: "auto" }}>
                      <pre className="reveal-text" style={{ fontFamily: "'Syne Mono',monospace", fontSize: 12, color: C.text, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        {textContent}
                      </pre>
                    </div>
                  )}
                  {showPlain && isImage && imageSrc && (
                    <div style={{ textAlign: "center", padding: 12 }}>
                      <img src={imageSrc} alt="Decrypted" style={{ maxWidth: "100%", maxHeight: 300, borderRadius: 10, border: `1.5px solid ${t.accent}` }} />
                    </div>
                  )}
                  {showPlain && !isTextContent && !isImage && (
                    <div className="info-box" style={{ padding: "12px 16px" }}>
                      <span style={{ fontSize: 10.5, color: C.mid }}>
                        Binary format ({decResult.decFileType}) — download to open in the appropriate application.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </Card>
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn-ghost" onClick={() => setStep(0)}>← Back</button>
              <button className="btn btn-primary" onClick={() => setStep(2)} disabled={!!decResult.decError}
                style={{ flex: 1, justifyContent: "center", background: t.pri }}>
                <Activity size={13} /> Benchmark Methods →
              </button>
            </div>
          </motion.div>
        )}

        {/* ── STEP 2: Live benchmark ────────────────────────── */}
        {step === 2 && (
          <motion.div key="d2" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <LiveBenchmark validation={validation} primary={t.pri} />
            <div style={{ display: "flex", gap: 10, marginTop: 28 }}>
              <button className="btn-ghost" onClick={() => setStep(1)}>← Back</button>
              <button className="btn btn-primary" onClick={buildResults} style={{ flex: 1, justifyContent: "center", background: t.pri }}>
                <TrendingUp size={13} /> Full Comparison →
              </button>
            </div>
          </motion.div>
        )}

        {/* ── STEP 3: Comparison table ──────────────────────── */}
        {step === 3 && results && (
          <motion.div key="d3" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <SectionTitle title="Full Method Comparison" sub="4 scalar multiplication methods — real op counts, 3-run avg timing, verified point equality" />
            {decResult?.decBytes && !decResult.decError && (
              <Card style={{ marginBottom: 18, borderColor: t.accent }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <Label>Decrypted File Summary</Label>
                  <button className="btn-outline" onClick={downloadDecrypted} style={{ padding: "5px 10px", fontSize: 10 }}>
                    <Download size={11} /> Download {decResult.decFileName}
                  </button>
                </div>
                <div style={{ marginTop: 10, fontSize: 11, color: C.mid }}>
                  📄 <strong>{decResult.decFileName}</strong> · {decResult.decFileType} · {decResult.decBytes.length.toLocaleString()} bytes restored to original format
                </div>
              </Card>
            )}
            <ComparisonTable results={results} />
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button className="btn-ghost" onClick={() => setStep(2)}>← Back</button>
              <button className="btn btn-primary" onClick={reset} style={{ flex: 1, justifyContent: "center", background: t.pri }}>
                <RefreshCw size={13} /> New Decryption
              </button>
            </div>
          </motion.div>
        )}

      </AnimatePresence>
    </div>
  );
}
