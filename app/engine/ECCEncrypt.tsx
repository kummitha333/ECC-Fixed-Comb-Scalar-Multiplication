"use client";

import { useState, useMemo, useRef } from "react";
import type { ECCSharedState, ECCParams, ECCMethodResult, ECPoint } from "./ECCShared";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Upload, Activity, BarChart2, TrendingUp,
  Copy, Download, Check, ChevronRight, ArrowRight, RefreshCw
} from "lucide-react";
import {  scalarMulFixedCombo, runAllMethods,  encryptBytes,validateECCParams,  C, modeTokens, getStyles,  Card, Label, SectionTitle,  StepNav, EccParamsPanel, PublicKeyCard,  KeyHeroCard, OperationStatsCard, ComparisonTable, LiveBenchmark,
} from "./ECCShared";

type EncryptResult = { point: NonNullable<ECPoint>; ops: { adds: number; doubles: number }; trace: Array<{ step: number; op: string; opsTotal: number; [key: string]: string | number | undefined }>; envelope: string; encTime: number; totalTime: number };

export default function ECCEncrypt({ shared, onSwitchToDecrypt }: { shared: ECCSharedState; onSwitchToDecrypt: () => void }) {
  const [step, setStep] = useState(0);
  const [params, setParams] = useState<ECCParams>({ p: "17", a: "2", b: "2", gx: "5", gy: "1" });
  const [privateKey, setPrivateKey] = useState("7");
  const [showKey, setShowKey] = useState(false);
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState("");
  const [fileType, setFileType] = useState("");
  const [computing, setComputing] = useState(false);
  const [encResult, setEncResult] = useState<EncryptResult | null>(null);
  const [results, setResults] = useState<ECCMethodResult[] | null>(null);
  const [copied, setCopied] = useState(false);
  // resultKey increments on every new encryption — forces OperationStatsCard re-mount
  const [resultKey, setResultKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const t = modeTokens("enc");
  const validation = useMemo(() => validateECCParams(params, privateKey), [params, privateKey]);

  const handleFile = (file?: File) => {
    if (!file) return;
    setFileName(file.name);
    setFileType(file.type || "application/octet-stream");
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (ev.target?.result instanceof ArrayBuffer) setFileBytes(new Uint8Array(ev.target.result));
    };
    reader.readAsArrayBuffer(file);
  };

  const doEncrypt = () => {
    if (!validation.valid || !fileBytes) return;
    setComputing(true);
    setTimeout(() => {
      try {
        const { p, a, G, k } = validation;
        const t0 = performance.now();
        const { point, ops, trace } = scalarMulFixedCombo(k, G, a, p);
        if (!point) throw new Error("The selected private key produced the point at infinity");
        const encTime = performance.now() - t0;
        const envelope = encryptBytes(fileBytes, point.x, fileType, fileName);
        const totalTime = performance.now() - t0;
        const res = {
          point, ops, trace, envelope,
          encTime: parseFloat(encTime.toFixed(4)),
          totalTime: parseFloat(totalTime.toFixed(4)),
        };
        setEncResult(res);
        setResultKey(k => k + 1); // bump so OperationStatsCard re-mounts with new values
        shared.setLastEnvelope(envelope);
        shared.setLastParams({ ...params });
        shared.setLastKey(privateKey);
        shared.addHistory({
          mode: "encrypt", method: "Fixed-Combo",
          ops: ops.adds + ops.doubles, latency: totalTime,
          fileName, fileType, success: true,
        });
        setStep(1);
      } catch (e) { alert("Encryption error: " + (e instanceof Error ? e.message : String(e))); }
      finally { setComputing(false); }
    }, 500);
  };

  const buildResults = () => {
    if (!validation.valid) return;
    const { p, a, G, k } = validation;
    const data = runAllMethods(k, G, a, p);
    data.forEach(d => shared.addHistory({ mode: "encrypt", method: d.name, ops: d.ops, latency: d.time, success: true }));
    setResults(data);
    setStep(3);
  };

  const reset = () => { setStep(0); setEncResult(null); setResults(null); setFileBytes(null); setFileName(""); setFileType(""); };

  const STEPS = ["Input & Params", "Encrypted Output", "Benchmark", "Comparison"];
  const STEP_ICONS = [Upload, Lock, Activity, BarChart2];

  return (
    <div className="root">
      <style>{getStyles("enc")}</style>
      <StepNav steps={STEPS} icons={STEP_ICONS} currentStep={step} onBack={setStep} />
      <AnimatePresence mode="wait">

        {step === 0 && (
          <motion.div key="e0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <SectionTitle title="Configure Encryption" sub="Upload any file · Set ECC curve parameters · Enter private scalar k" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <Card>
                  <Label>File to Encrypt (any format)</Label>
                  <div
                    onClick={() => fileRef.current?.click()}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
                    style={{
                      border: `2px dashed ${fileName ? t.pri : t.border}`,
                      borderRadius: 12, padding: "26px 16px", textAlign: "center",
                      cursor: "pointer", background: fileName ? t.pale : "#F8FAFC",
                      transition: "all .2s", marginBottom: 8,
                    }}
                  >
                    <Upload size={24} color={fileName ? t.pri : C.light} style={{ margin: "0 auto 8px", display: "block" }} />
                    <div style={{ fontSize: 12, color: fileName ? t.pri : C.mid, fontWeight: 600 }}>
                      {fileName || "Click or drag any file here"}
                    </div>
                    {fileType && (
                      <div style={{ fontSize: 10, color: C.light, marginTop: 3 }}>
                        {fileType} · {fileBytes ? (fileBytes.length / 1024).toFixed(1) + " KB" : ""}
                      </div>
                    )}
                    <div style={{ fontSize: 9.5, color: C.light, marginTop: 3 }}>PDF, DOCX, PNG, JPG, TXT, ZIP, MP4… any format</div>
                    <input ref={fileRef} type="file" style={{ display: "none" }} onChange={e => handleFile(e.target.files?.[0])} />
                  </div>
                  <div style={{ fontSize: 9.5, color: C.light, lineHeight: 1.6 }}>
                    Educational demonstration: file bytes are XOR-transformed using a deterministic stream seeded from Q.x. Filename and MIME type are stored in the envelope and restored on decryption.
                  </div>
                </Card>
                <Card alt style={{ padding: "16px 20px" }}>
                  <div style={{ fontSize: 10, color: t.pri, letterSpacing: ".15em", fontWeight: 700, marginBottom: 8, textTransform: "uppercase" }}>Encryption Flow</div>
                  <div style={{ fontSize: 10.5, color: C.mid, lineHeight: 1.7 }}>
                    Compute <strong>Q = k·G</strong> via Fixed-Combo. Use <strong>Q.x</strong> to seed a deterministic XOR key stream. XOR against raw file bytes → base64 envelope with embedded file metadata.
                  </div>
                  <div style={{ marginTop: 10, display: "flex", gap: 8, fontSize: 10, color: t.pri, fontWeight: 600, flexWrap: "wrap", alignItems: "center" }}>
                    <span>k·G → Q</span><ChevronRight size={10} /><span>Q.x → KeyStream</span><ChevronRight size={10} /><span>XOR bytes → Envelope</span>
                  </div>
                </Card>
                
              </div>
              <EccParamsPanel
                params={params} setParams={setParams}
                privateKey={privateKey} setPrivateKey={setPrivateKey}
                validation={validation} showKey={showKey} setShowKey={setShowKey}
                mode="enc"
              />
            </div>
            <div style={{ marginTop: 20 }}>
              <button className="btn btn-primary" onClick={doEncrypt}
                disabled={!validation.valid || computing || !fileBytes}
                style={{ width: "100%", justifyContent: "center", padding: "14px 0", fontSize: 14 }}>
                {computing
                  ? <span className="pulse"><Lock size={15} /> Encrypting…</span>
                  : <><Lock size={15} /> Encrypt File</>}
              </button>
            </div>
          </motion.div>
        )}

        {step === 1 && encResult && (
          <motion.div key="e1" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <SectionTitle title="Encryption Successful" sub={`Fixed-Combo · Q = ${privateKey}·G · ${fileName} encrypted`} />
            <KeyHeroCard point={encResult.point} privateKey={privateKey} mode="enc" />
            <OperationStatsCard
              ops={encResult.ops}
              encTime={encResult.encTime}
              privateKey={privateKey}
              mode="enc"
              resultKey={resultKey}
            />

            <div style={{ marginBottom: 18 }}>
              <PublicKeyCard point={encResult.point} privateKey={privateKey} mode="enc" />
            </div>
            <Card style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Label>Encrypted Envelope (Base64)</Label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn-outline" style={{ padding: "6px 12px", fontSize: 10 }}
                    onClick={() => { navigator.clipboard.writeText(encResult.envelope); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
                    {copied ? <><Check size={11} /> Copied!</> : <><Copy size={11} /> Copy</>}
                  </button>
                  <button className="btn-outline" style={{ padding: "6px 12px", fontSize: 10 }}
                    onClick={() => {
                      const b = new Blob([encResult.envelope], { type: "text/plain" });
                      Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: fileName + ".enc" }).click();
                    }}>
                    <Download size={11} /> Download .enc
                  </button>
                </div>
              </div>
              <div className="cipherbox">{encResult.envelope}</div>
              <div style={{ marginTop: 10, fontSize: 10, color: C.mid }}>
                <span style={{ color: C.green }}>✓</span> {encResult.envelope.length.toLocaleString()} chars · Contains embedded file type & name · Decrypts to original {fileType}
              </div>
            </Card>
            <div className="card-alt" style={{ padding: "16px 20px", marginBottom: 18, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <div style={{ fontSize: 10, color: t.pri, fontWeight: 700, letterSpacing: ".1em", marginBottom: 4, textTransform: "uppercase" }}>Ready to Decrypt?</div>
                <div style={{ fontSize: 11, color: C.mid }}>Envelope and parameters are pre-loaded in the Decrypt tab.</div>
              </div>
              <button className="btn-switch" onClick={onSwitchToDecrypt}><ArrowRight size={13} /> Go to Decrypt</button>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn-ghost" onClick={() => setStep(0)}>← Back</button>
              <button className="btn btn-primary" onClick={() => setStep(2)} style={{ flex: 1, justifyContent: "center" }}>
                <Activity size={13} /> Benchmark Methods →
              </button>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div key="e2" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <LiveBenchmark validation={validation} primary={t.pri} />
            <div style={{ display: "flex", gap: 10, marginTop: 28 }}>
              <button className="btn-ghost" onClick={() => setStep(1)}>← Back</button>
              <button className="btn btn-primary" onClick={buildResults} style={{ flex: 1, justifyContent: "center" }}>
                <TrendingUp size={13} /> Full Comparison →
              </button>
            </div>
          </motion.div>
        )}

        {step === 3 && results && (
          <motion.div key="e3" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .22 }}>
            <SectionTitle title="Full Method Comparison" sub="4 scalar multiplication methods — real op counts, 3-run avg timing, verified point equality" />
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
