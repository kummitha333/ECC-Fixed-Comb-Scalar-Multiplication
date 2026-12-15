"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Play, ShieldCheck } from "lucide-react";
import {
  C,
  Card,
  ComparisonTable,
  getStyles,
  RESEARCH_BENCHMARK_CONFIG,
  runFixedBaseResearchBenchmark,
  SectionTitle,
  type ECCMethodResult,
} from "@/app/engine/ECCShared";

const BATCH_CHOICES = [1, 4, 16, 32];

export default function ResearchBenchmarkPage() {
  const [batchSize, setBatchSize] = useState(16);
  const [results, setResults] = useState<ECCMethodResult[] | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function runBenchmark() {
    setRunning(true);
    window.setTimeout(() => {
      try {
        setResults(runFixedBaseResearchBenchmark(batchSize));
        setError(null);
      } catch (cause) {
        setResults(null);
        setError(cause instanceof Error ? cause.message : "Benchmark failed");
      } finally {
        setRunning(false);
      }
    }, 30);
  }

  function downloadReport() {
    if (!results) return;
    const report = {
      suite: "Setup-aware fixed-base ECC scalar multiplication benchmark",
      suiteVersion: 1,
      generatedAt: new Date().toISOString(),
      environment: { userAgent: navigator.userAgent },
      domainParameters: RESEARCH_BENCHMARK_CONFIG,
      scalarBits: 256,
      scalarSequence: `${RESEARCH_BENCHMARK_CONFIG.scalarSeed} + i; 0 <= i < batchSize`,
      batchSize,
      warmupBatches: 1,
      measuredBatches: 3,
      allPointsMatchReference: results.every(result => result.matches),
      accounting: "Setup built once per batch and included in aggregate operation totals; time is batch duration divided by batch size.",
      testVectors: results[0]?.testVectors ?? [],
      results: results.map(({ name, ops, setupOps, onlineOps, adds, doubles, time, timeSamples, matches }) => ({
        method: name,
        totalPointOperations: ops,
        setupOperations: setupOps,
        onlineOperationsAcrossBatch: onlineOps,
        pointAdditions: adds,
        pointDoublings: doubles,
        meanMillisecondsPerScalar: time,
        measuredMillisecondsPerScalar: timeSamples ?? [],
        matchesReferenceForEveryScalar: matches,
      })),
      limitations: [
        "Browser JavaScript timing is environment-dependent and is not a certified performance result.",
        "This implementation is not constant-time and is not for production cryptography.",
      ],
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ecc-fixed-comb-benchmark-${batchSize}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="root">
      <style>{getStyles("enc")}</style>
      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "30px 32px 72px" }}>
        <Link href="/engine" style={{ display: "inline-flex", alignItems: "center", gap: 7, color: C.mid, fontSize: 11, textDecoration: "none", marginBottom: 20 }}>
          <ArrowLeft size={14} /> Back to ECC Workstation
        </Link>

        <SectionTitle
          title="Fixed-Base Comb Research Bench"
          sub="Setup-aware, repeatable comparison on a 256-bit curve"
        />

        <Card alt style={{ padding: 20, margin: "18px 0", borderLeft: `4px solid ${C.encPri}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, color: C.encPri, fontWeight: 700, fontSize: 12, marginBottom: 8 }}>
            <ShieldCheck size={17} /> What this experiment measures
          </div>
          <p style={{ color: C.mid, fontSize: 11, lineHeight: 1.7, margin: 0 }}>
            Four scalar multiplication methods compute the same outputs on secp256k1 using the same base point and a reproducible sequence of 256-bit scalars. The fixed-base methods build their lookup tables once per batch; that setup cost is included once, then online work is counted across every scalar. Every output is checked against Double-and-Add. The standard comb algorithm is established research; this project contribution is the integrated correctness check and setup-aware batch comparison.
          </p>
        </Card>

        <Card style={{ padding: 18, marginBottom: 18 }}>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <div>
              <div style={{ color: C.text, fontWeight: 700, fontSize: 11, marginBottom: 5 }}>Repeated fixed-base batch size</div>
              <div style={{ color: C.light, fontSize: 9 }}>Choose how many distinct scalars reuse G and its precomputation table.</div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {BATCH_CHOICES.map(size => (
                <button
                  key={size}
                  type="button"
                  onClick={() => { setBatchSize(size); setResults(null); setError(null); }}
                  disabled={running}
                  aria-pressed={batchSize === size}
                  style={{ border: `1px solid ${batchSize === size ? C.encPri : "#d8e1eb"}`, background: batchSize === size ? `${C.encPri}12` : "#fff", color: batchSize === size ? C.encPri : C.mid, borderRadius: 8, padding: "7px 11px", fontSize: 10, cursor: "pointer" }}
                >{size}×</button>
              ))}
            </div>
            <button className="btn-primary" onClick={runBenchmark} disabled={running} style={{ marginLeft: "auto" }}>
              <Play size={12} /> {running ? "Running…" : `Run ${batchSize}-scalar benchmark`}
            </button>
            <button className="btn-ghost" onClick={downloadReport} disabled={!results || running}>
              <Download size={12} /> Export JSON
            </button>
          </div>
          <div style={{ color: C.light, fontSize: 9, marginTop: 12 }}>
            Curve: secp256k1 · w = 4 · deterministic 256-bit scalar seed · 1 warm-up batch + 3 measured batches · time shown per scalar · browser JavaScript benchmark
          </div>
        </Card>

        {error && <div className="err-box" style={{ marginBottom: 16, fontSize: 11 }}>{error}</div>}

        {results ? <ComparisonTable results={results} /> : (
          <Card style={{ padding: 28, textAlign: "center", color: C.mid, fontSize: 11 }}>
            Select a batch size and run the benchmark to see operation counts, timing, setup costs, and point-equality checks.
          </Card>
        )}

        <Card alt style={{ padding: 18, marginTop: 18 }}>
          <div style={{ color: C.text, fontSize: 11, fontWeight: 700, marginBottom: 7 }}>How to explain the result in your interview</div>
          <p style={{ color: C.mid, fontSize: 10, lineHeight: 1.7, margin: 0 }}>
            “Fixed-base comb is not universally faster for a single multiplication because table construction has a cost. This bench measures its intended case: many scalars multiplied by the same generator. It separates setup from online operations, charges setup once per batch for both comb and sliding-window methods, checks every computed point against a reference method, and reports timing over repeated batches. As the batch grows, the one-time comb setup is amortized. The winning method is reported from the measurements rather than forced in the UI.”
          </p>
        </Card>
      </main>
    </div>
  );
}
