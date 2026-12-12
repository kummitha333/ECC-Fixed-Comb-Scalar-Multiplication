"use client";

import React from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Home, Search, LifeBuoy } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#020617] flex items-center justify-center overflow-hidden relative selection:bg-cyan-500/30">
      
      {/* 1. LAYER: Background Parallax Points */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/10 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-cyan-600/10 blur-[150px] rounded-full" />
      </div>

      {/* 2. LAYER: Kinetic Typography */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 text-center px-6 max-w-2xl"
      >
        <motion.h1 
          className="text-[12rem] md:text-[18rem] font-black leading-none tracking-tighter text-white/5 select-none"
          initial={{ scale: 0.8 }}
          animate={{ scale: 1 }}
          transition={{ duration: 1.2, ease: "easeOut" }}
        >
          404
        </motion.h1>

        <div className="mt-[-4rem] md:mt-[-8rem]">
          <h2 className="text-4xl md:text-6xl font-black text-white tracking-tight mb-6">
            LOST IN <span className="text-cyan-400 italic font-serif">SPACE.</span>
          </h2>
          <p className="text-slate-400 text-lg md:text-xl font-medium mb-12 leading-relaxed">
            The coordinates you requested lead to a void in the workstation. 
            Your node is currently out of sync with the main kernel.
          </p>

          {/* 3. LAYER: Smart Recovery Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md mx-auto">
            <Link href="/">
              <motion.button 
                whileHover={{ scale: 1.02, backgroundColor: "#fff", color: "#000" }}
                whileTap={{ scale: 0.98 }}
                className="w-full flex items-center justify-center gap-3 bg-white/5 border border-white/10 py-4 rounded-2xl text-white font-bold transition-all backdrop-blur-md"
              >
                <Home size={18} /> Return Home
              </motion.button>
            </Link>

            <Link href="/dashboard">
              <motion.button 
                whileHover={{ scale: 1.02, borderColor: "#22d3ee", color: "#22d3ee" }}
                whileTap={{ scale: 0.98 }}
                className="w-full flex items-center justify-center gap-3 bg-transparent border border-white/10 py-4 rounded-2xl text-slate-400 font-bold transition-all backdrop-blur-md"
              >
                <Search size={18} /> Sync Kernel
              </motion.button>
            </Link>
          </div>
          
          <Link href="/support" className="inline-block mt-8 text-slate-500 hover:text-cyan-400 transition-colors text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2">
            <LifeBuoy size={14} /> Contact Mission Control
          </Link>
        </div>
      </motion.div>

      {/* 4. LAYER: Technical Meta Decor */}
      <div className="absolute bottom-10 left-10 hidden lg:block opacity-20 pointer-events-none">
        <div className="text-[10px] font-black text-white uppercase tracking-[0.4em] space-y-1">
          <div>STATUS: NULL_POINTER_EXCEPTION</div>
          <div>LOC: KERNEL_VOID_04</div>
          <div>IDENTITY: UNMAPPED_NODE</div>
        </div>
      </div>
    </div>
  );
}