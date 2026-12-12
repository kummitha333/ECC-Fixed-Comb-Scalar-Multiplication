"use client";

import React, { useRef, useState } from "react";
import { motion } from "framer-motion";
import { 
  Shield, Zap, Code2, Cpu, Activity, Binary, 
  Play, Trophy, Clock, Lock, FileText, ArrowRight 
} from "lucide-react";
import { Navbar } from "@/app/components/ui/Navbar";

// --- SUB-COMPONENT: HORIZONTAL STACK ---
const HorizontalStack = ({ items }: { items: any[] }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <div className="relative group overflow-hidden">
      <div ref={scrollRef} className="flex overflow-x-auto no-scrollbar snap-x snap-mandatory h-[550px] items-center px-[5vw]">
        {items.map((algo, i) => (
          <div key={i} className="snap-center shrink-0 w-[85vw] max-w-[650px] mr-[-10vw] last:mr-0 z-[10]">
            <AlgoCard algo={algo} index={i} />
          </div>
        ))}
      </div>
      <div className="mt-8 flex items-center justify-center gap-4 text-blue-600 font-black text-[10px] uppercase tracking-[0.3em] animate-pulse">
        <ArrowRight size={14} /> Swipe to witness the performance jump
      </div>
    </div>
  );
};

const AlgoCard = ({ algo, index }: { algo: any, index: number }) => (
  <motion.div 
    whileHover={{ y: -10 }}
    className={`relative h-[480px] p-12 rounded-[4rem] border-2 transition-all duration-700 shadow-2xl flex flex-col justify-between ${
      algo.optimized ? 'bg-blue-600 text-white border-blue-400' : 'bg-white text-slate-900 border-slate-100'
    }`}
  >
    <div className={`absolute top-12 right-12 opacity-10 text-9xl font-black italic ${algo.optimized ? 'text-white' : 'text-blue-600'}`}>
      {index + 1}
    </div>
    <div className="relative z-10">
      <h4 className="text-4xl font-black tracking-tighter mb-4">{algo.name}</h4>
      <p className={`text-lg font-medium leading-relaxed max-w-[85%] ${algo.optimized ? 'text-blue-50' : 'text-slate-500'}`}>
        {algo.desc}
      </p>
    </div>
    <div className={`p-8 rounded-[2.5rem] font-mono text-sm border-2 ${
      algo.optimized ? 'bg-slate-950/50 border-white/10 text-blue-200' : 'bg-slate-50 border-slate-100 text-blue-600'
    }`}>
      <pre className="whitespace-pre-wrap font-bold">{algo.code}</pre>
    </div>
  </motion.div>
);

export default function DocumentationPage() {
  const [racing, setRacing] = useState(false);
  const [raceResults, setRaceResults] = useState<any[]>([]);

  const algos = [
    { name: "Binary Method", desc: "Foundational baseline. Processes bits individually from LSB to MSB.", code: "while k > 0:\n  if bit: Q = add(Q, P)\n  P = double(P)" },
    { name: "Sliding Window", desc: "Groups bits into windows to reduce total additions via precomputation.", code: "add(Q, precomputed[window])" },
    { name: "Fixed Comb", desc: "The FiCO Standard. Uses fixed matrix teeth for constant-time performance.", optimized: true, code: "Q = add(Q, precompute[teeth])" }
  ];

  const startRace = () => {
    setRacing(true);
    setTimeout(() => {
      setRaceResults([
        { id: 'Binary', time: 18, throughput: 0.56, color: 'bg-slate-200' },
        { id: 'Sliding Window', time: 11, throughput: 0.81, color: 'bg-blue-300' },
        { id: 'Fixed Comb', time: 9, throughput: 0.96, color: 'bg-blue-600' }
      ]);
      setRacing(false);
    }, 1500);
  };

  return (
    <div className="bg-white min-h-screen">
      <Navbar />

      {/* --- SCREEN 1: CONCEPTUAL OVERVIEW --- */}
      <section className="bg-slate-950 text-white pt-52 pb-40 px-8 rounded-b-[6rem] relative overflow-hidden">
        <div className="max-w-7xl mx-auto relative z-10">
          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-8xl md:text-[10rem] font-black tracking-tighter mb-12 leading-[0.85]">
            Technical <br /><span className="text-blue-600">Manual.</span>
          </motion.h1>
          <p className="text-slate-400 text-2xl max-w-2xl font-medium">Accelerating ECC through application-level evaluation and Fixed Comb optimization.</p>
        </div>
      </section>

      <section id="usage" className="max-w-7xl mx-auto px-8 py-32 grid lg:grid-cols-2 gap-24 items-center">
        <div className="space-y-12">
          <h2 className="text-6xl font-black text-slate-900 tracking-tighter">Vault <br />Workflow</h2>
          <div className="space-y-8">
            {[
              { step: "01", title: "Select Curve", desc: "Configure parameters p, a, b, and scalar k." },
              { step: "02", title: "Encrypt Docs", desc: "Local ECC derivation for TXT, PDF, and DOCX." },
              { step: "03", title: "Sync & Analyze", desc: "Benchmark results are saved to your vault history." }
            ].map((item, i) => (
              <div key={i} className="flex gap-6 items-start">
                <span className="text-3xl font-black text-blue-600">{item.step}</span>
                <p className="text-slate-500 font-medium leading-relaxed"><strong className="text-slate-900">{item.title}:</strong> {item.desc}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-slate-50 rounded-[5rem] p-16 border-2 border-slate-100 aspect-square flex items-center justify-center">
          <FileText size={120} className="text-blue-600" />
        </div>
      </section>

      {/* --- SCREEN 2: TECHNICAL CORE --- */}
      <section id="algorithms" className="py-32 bg-slate-50 rounded-[6rem] mx-4">
        <div className="text-center mb-24">
          <h2 className="text-7xl font-black text-slate-900 tracking-tighter">The Algorithm Stack</h2>
        </div>
        <HorizontalStack items={algos} />
      </section>

      <section id="race" className="max-w-7xl mx-auto px-8 py-32">
        <div className="bg-slate-950 rounded-[5rem] p-20 text-white relative overflow-hidden shadow-2xl">
          <div className="flex flex-col md:flex-row justify-between items-center mb-20 relative z-10">
            <h2 className="text-6xl font-black tracking-tighter">Performance Race</h2>
            <button onClick={startRace} disabled={racing} className="bg-blue-600 text-white px-10 py-5 rounded-3xl font-black text-lg hover:bg-blue-700 transition-all active:scale-95 disabled:opacity-50">
              {racing ? "Analyzing..." : "Run Race"}
            </button>
          </div>
          <div className="space-y-10 relative z-10">
            {raceResults.map((res, i) => (
              <div key={i}>
                <div className="flex justify-between text-[10px] font-black uppercase mb-4 text-slate-500">
                  <span className={res.id === 'Fixed Comb' ? 'text-blue-500' : ''}>{res.id}</span>
                  <span>{res.time}ms | {res.throughput} MB/s</span>
                </div>
                <div className="h-3 w-full bg-white/5 rounded-full overflow-hidden">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${(9/res.time)*100}%` }} className={`h-full ${res.color}`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-8 py-32 pb-60">
        <div className="grid lg:grid-cols-2 gap-24 items-start">
          <div className="space-y-12">
            <h2 className="text-6xl font-black text-slate-900 tracking-tighter">Fixed Comb <br />Summation</h2>
            <div className="bg-blue-50 p-12 rounded-[4rem] border-2 border-blue-100">
              <p className="text-blue-800 text-lg font-medium leading-relaxed">
                The Fixed Comb method reduces computational overhead by restructuring the scalar k into a d-row × w-column matrix. This ensures constant-time execution, protecting against SPA attacks.
              </p>
            </div>
          </div>
          <div className="bg-slate-900 p-16 rounded-[6rem] text-white shadow-2xl">
            <div className="flex items-center gap-4 mb-10 text-blue-400 font-black uppercase tracking-widest text-xs">
              <Code2 /> Mathematical Model
            </div>
            <div className="flex justify-center items-center py-10 bg-white/5 rounded-[3rem] border border-white/10 mb-10">
              <div className="flex items-center gap-3 text-4xl md:text-5xl font-light text-blue-300">
                <span className="text-blue-500 italic">k = </span>
                <div className="flex flex-col items-center"><span className="text-[10px] italic">w-1</span><span className="text-7xl font-extralight">Σ</span><span className="text-[10px] italic">i=0</span></div>
                <div className="flex flex-col items-center"><span className="text-[10px] italic">d-1</span><span className="text-7xl font-extralight">Σ</span><span className="text-[10px] italic">j=0</span></div>
                <span className="ml-2 font-mono text-white text-3xl">k<sub className="text-blue-500">j,i</sub> · 2<sup className="text-blue-500">i+jw</sup></span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}