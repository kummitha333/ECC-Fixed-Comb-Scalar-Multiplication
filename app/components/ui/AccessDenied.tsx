"use client";

import React from "react";
import { motion } from "framer-motion";
import { AlertOctagon, ArrowRight, ShieldAlert } from "lucide-react";
import Link from "next/link";

export default function AccessDenied() {
  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center overflow-hidden relative">
      
      {/* 1. LAYER: Deep Space Atmosphere */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-blue-600/10 rounded-full blur-[140px] animate-pulse" />
        <div className="absolute top-1/4 left-1/4 w-[300px] h-[300px] bg-red-600/5 rounded-full blur-[100px]" />
      </div>

      {/* 2. LAYER: Scanned Lines/CRT Overlay */}
      <div className="absolute inset-0 pointer-events-none opacity-[0.03] z-50 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] bg-[length:100%_2px,3px_100%]" />

      {/* 3. CONTENT: Interactive Lockdown UI */}
      <motion.div 
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 text-center px-6"
      >
        <motion.div 
          initial={{ scale: 0.8, rotate: -10 }}
          animate={{ scale: 1, rotate: 0 }}
          className="bg-red-500/10 text-red-500 p-8 rounded-3xl w-24 h-24 flex items-center justify-center mx-auto mb-10 border border-red-500/20 shadow-[0_0_60px_rgba(239,68,68,0.15)]"
        >
          <ShieldAlert size={48} />
        </motion.div>
        
        <h1 className="text-white text-6xl md:text-8xl font-black tracking-tighter mb-6 leading-[0.9]">
          VAULT <br /><span className="text-red-600 italic font-serif">RESTRICTED.</span>
        </h1>
        
        <div className="flex items-center justify-center gap-3 mb-10">
          <div className="h-px w-8 bg-red-900" />
          <p className="text-slate-500 font-bold uppercase tracking-[0.4em] text-[10px]">
            Error: Null Scalar Identity
          </p>
          <div className="h-px w-8 bg-red-900" />
        </div>

        <p className="text-slate-400 font-medium max-w-sm mx-auto mb-12 text-lg leading-relaxed">
          The requested kernel module requires a valid ECC session. Your workstation is currently offline.
        </p>

        <Link href="/auth">
          <motion.button 
            whileHover={{ scale: 1.05, backgroundColor: "#fff" }}
            whileTap={{ scale: 0.95 }}
            className="bg-slate-100 text-slate-950 px-10 py-5 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-3 mx-auto shadow-2xl transition-colors"
          >
            Authenticate Node <ArrowRight size={18} />
          </motion.button>
        </Link>
      </motion.div>

      {/* 4. FOOTER: Technical Meta */}
      <div className="absolute bottom-10 left-0 w-full flex justify-center gap-10 opacity-20 pointer-events-none">
        <div className="text-[9px] font-black text-white uppercase tracking-widest">Fixed-Comb: Unavailable</div>
        <div className="text-[9px] font-black text-white uppercase tracking-widest">Protocol: ECC-KEM</div>
      </div>
    </div>
  );
}