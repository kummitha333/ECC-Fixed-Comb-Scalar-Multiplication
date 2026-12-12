"use client";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";

/**
 * Deterministic Pseudo-random Generator
 * Ensures idempotency without calling impure Math.random during render.
 */
const getDeterministicValue = (i: number, seed: number) => {
  const val = Math.sin(i + seed) * 10000;
  return val - Math.floor(val);
};

export const FicoUltraLoader = () => {
  const [percent, setPercent] = useState(0);

  // We generate the elements directly in the render path using a deterministic loop.
  // Because it's based on the index 'i', it will be identical on every render.
  const elements = [...Array(20)].map((_, i) => {
    const randomSeed = i * 1337.42; // A stable seed for this specific index
    return {
      id: i,
      left: `${Math.floor(getDeterministicValue(i, 1) * 100)}%`,
      top: `${Math.floor(getDeterministicValue(i, 2) * 100)}%`,
      duration: getDeterministicValue(i, 3) * 5 + 3,
      hex: Math.floor(getDeterministicValue(i, 4) * 16777215).toString(16).toUpperCase().padStart(6, '0'),
    };
  });

  useEffect(() => {
    const interval = setInterval(() => {
      setPercent((prev) => (prev < 100 ? prev + 1 : 100));
    }, 40);
    return () => clearInterval(interval);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.8, ease: [0.76, 0, 0.24, 1] } }}
      className="fixed inset-0 z-[100] bg-[#020617] flex flex-col items-center justify-center overflow-hidden"
    >
      {/* Background Neural Grid */}
      <div className="absolute inset-0 opacity-20 [mask-image:radial-gradient(ellipse_at_center,black,transparent)]">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:40px_40px]" />
      </div>

      <div className="relative flex flex-col items-center">
        <div className="relative w-72 h-72">
          <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[0_0_20px_rgba(59,130,246,0.4)]">
            <motion.path
              d="M 10 50 Q 25 10 50 50 T 90 50"
              fill="none"
              stroke="url(#ficoGradient)"
              strokeWidth="0.5"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
            />
            <defs>
              <linearGradient id="ficoGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0" />
                <stop offset="50%" stopColor="#60a5fa" stopOpacity="1" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>

          {/* Central Crypto Core */}
          <motion.div 
            animate={{ 
              scale: [1, 1.15, 1],
              rotate: [0, 360],
              boxShadow: ["0 0 20px #3b82f6", "0 0 60px #2563eb", "0 0 20px #3b82f6"]
            }}
            transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-2xl bg-blue-600/10 border border-blue-500/40 backdrop-blur-xl flex items-center justify-center"
          >
            <div className="w-6 h-6 bg-white rounded-md animate-pulse shadow-[0_0_15px_white]" />
          </motion.div>
        </div>

        {/* Percentage Tracker */}
        <div className="mt-16 text-center">
          <motion.div 
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 2, repeat: Infinity }}
            className="font-mono text-[10px] tracking-[0.6em] text-blue-400 uppercase mb-4"
          >
            Computing_Fixed_Combo_Precomputations
          </motion.div>
          
          <div className="text-5xl font-black text-white font-mono tabular-nums tracking-tighter">
            {percent}<span className="text-blue-600 text-2xl">%</span>
          </div>

          <div className="mt-8 w-64 h-[3px] bg-slate-800/50 rounded-full overflow-hidden relative">
            <motion.div 
              className="h-full bg-blue-500"
              initial={{ width: "0%" }}
              animate={{ width: `${percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Determinisitc Floating Assets */}
      <div className="absolute inset-0 pointer-events-none font-mono text-[9px] text-blue-500/20">
        {elements.map((el) => (
          <motion.div
            key={el.id}
            initial={{ opacity: 0 }}
            animate={{ y: [0, -120], opacity: [0, 1, 0] }}
            transition={{ duration: el.duration, repeat: Infinity, ease: "linear" }}
            style={{ position: 'absolute', left: el.left, top: el.top }}
          >
            0x{el.hex}
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
};