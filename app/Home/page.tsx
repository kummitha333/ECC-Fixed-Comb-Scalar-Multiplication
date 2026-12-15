"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence, useScroll, useTransform } from "framer-motion";
import { Shield, Zap, ArrowRight, Github, Code2, LineChart, ExternalLink, Menu, X } from "lucide-react";
import Link from "next/link";

// REUSABLE UI IMPORTS
import { FicoUltraLoader } from "@/app/components/ui/Loader";

/**
 * COMPONENT: ADAPTIVE NAV
 * Responsive design with mobile hamburger menu and glass-morphism.
 */
const Navbar = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { scrollY } = useScroll();
  
  const width = useTransform(scrollY, [0, 100], ["100%", "92%"]);
  const borderRadius = useTransform(scrollY, [0, 100], ["0px", "24px"]);
  const y = useTransform(scrollY, [0, 100], [0, 20]);
  const backgroundColor = useTransform(
    scrollY, [0, 100], ["rgba(248, 250, 255, 0)", "rgba(255, 255, 255, 0.9)"]
  );

  return (
    <>
      <motion.nav
        style={{ width, borderRadius, backgroundColor, y }}
        className="fixed left-1/2 -translate-x-1/2 z-[100] px-6 md:px-10 py-5 flex items-center justify-between backdrop-blur-md border border-transparent border-slate-200/50 transition-shadow duration-300 shadow-sm"
      >
        <div className="flex items-center gap-2 font-black text-xl md:text-2xl text-slate-900 tracking-tighter">
          <div className="bg-blue-600 p-1.5 rounded-lg text-white shadow-lg shadow-blue-500/20">
            <Shield size={22} fill="currentColor" fillOpacity={0.2} />
          </div>
          FiCO
        </div>

        {/* Desktop Navigation */}
        <div className="hidden md:flex items-center gap-10 text-sm font-bold text-slate-600">
          <Link href="/docs" className="hover:text-blue-600 transition-colors">Documentation</Link>
          <Link href="/research-bench" className="hover:text-blue-600 transition-colors">Research Benchmark</Link>
          <Link href="/auth">
            <button className="bg-blue-600 text-white px-8 py-3 rounded-2xl shadow-xl shadow-blue-100 hover:scale-105 active:scale-95 transition-all">
              Get Started
            </button>
          </Link>
        </div>

        {/* Mobile Menu Trigger */}
        <button className="md:hidden p-2 text-slate-900" onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? <X size={28} /> : <Menu size={28} />}
        </button>
      </motion.nav>

      {/* Mobile Full-Screen Overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 50 }}
            className="fixed inset-0 z-[90] bg-white pt-32 px-12 flex flex-col gap-10 md:hidden"
          >
            {['Documentation', 'Research Benchmark', 'Vault'].map((item) => (
              <Link 
                key={item} 
                href={item === 'Vault' ? '/auth' : item === 'Documentation' ? '/docs' : '/research-bench'}
                onClick={() => setIsOpen(false)}
                className="text-5xl font-black text-slate-900 tracking-tighter border-b border-slate-100 pb-6"
              >
                {item}
              </Link>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default function FiCOHomepage() {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Artificial delay to allow deterministic loader reconstruction
    const timer = setTimeout(() => setLoading(false), 2500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="bg-[#F8FAFF] selection:bg-blue-600 selection:text-white min-h-screen">
      
      {/* TRIGGER GOD-TIER LOADER FROM UI COMPONENTS */}
      <AnimatePresence mode="wait">
        {loading && <FicoUltraLoader key="fico-loader" />}
      </AnimatePresence>

      <Navbar />

      {/* HERO SECTION - MOBILE OPTIMIZED */}
      <section className="relative pt-48 md:pt-64 pb-32 px-6 overflow-hidden">
        <div className="max-w-6xl mx-auto text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white border border-slate-200 text-blue-600 text-[10px] font-black uppercase tracking-[0.2em] mb-12 shadow-sm"
          >
            <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
            ECC Validation Workbench
          </motion.div>

          <motion.h1 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
            className="text-6xl md:text-[10rem] font-black text-slate-900 tracking-tighter leading-[0.8] mb-12"
          >
            ECC Methods <br />
            <span className="text-blue-600">Measured.</span>
          </motion.h1>

          <motion.p 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
            className="text-xl md:text-3xl text-slate-500 max-w-3xl mx-auto mb-16 leading-relaxed font-medium px-4"
          >
            Compare four scalar multiplication methods with correctness checks and setup-aware fixed-base benchmarks.
          </motion.p>

          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
            className="flex flex-col sm:flex-row justify-center gap-6 px-4"
          >
            <Link href="/research-bench" className="w-full sm:w-auto">
              <button className="w-full px-12 py-6 bg-slate-900 text-white rounded-[2rem] font-bold flex items-center justify-center gap-3 hover:bg-blue-600 transition-all shadow-2xl hover:scale-105 active:scale-95">
                Run Research Benchmark <ArrowRight size={20} />
              </button>
            </Link>
            <Link href="/docs" className="w-full sm:w-auto">
              <button className="w-full px-12 py-6 bg-white text-slate-700 border border-slate-200 rounded-[2rem] font-bold flex items-center justify-center gap-2 hover:bg-slate-50 transition-all">
                <Code2 size={20} /> Read Manual
              </button>
            </Link>
          </motion.div>
        </div>

        {/* Parallax Background Glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -z-10 opacity-30">
          <div className="w-[1000px] h-[1000px] bg-blue-100 rounded-full blur-[140px]" />
        </div>
      </section>

      {/* RE-ARCHITECTED CORE FEATURES */}
      <section className="py-32 px-6 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-12">
          {[
            { 
              title: "Fixed Comb logic", 
              icon: <Zap />, 
              text: "Uses a weighted lookup table for repeated fixed-base scalar multiplication. This JavaScript demo does not claim constant-time security." 
            },
            { 
              title: "Race Benchmarking", 
              icon: <LineChart />, 
              text: "Compare four methods with setup cost counted once per fixed-base batch and verify each result against a reference." 
            },
            { 
              title: "Educational File Demo", 
              icon: <Shield />, 
              text: "The file round-trip uses a deterministic XOR demonstration only. It is not secure encryption and should not be used for sensitive files." 
            }
          ].map((item, i) => (
            <motion.div 
              key={i}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              whileHover={{ y: -15 }}
              className="p-10 md:p-14 bg-white border border-slate-100 rounded-[4rem] shadow-sm hover:shadow-2xl hover:shadow-blue-50 transition-all group"
            >
              <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-3xl flex items-center justify-center mb-10 group-hover:bg-blue-600 group-hover:text-white transition-all duration-300">
                {item.icon}
              </div>
              <h3 className="text-3xl font-black text-slate-900 mb-6 tracking-tighter leading-none">{item.title}</h3>
              <p className="text-slate-500 text-lg leading-relaxed font-medium">{item.text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-white border-t border-slate-100 pt-32 pb-16 px-10">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-20 mb-24">
          <div className="col-span-1 md:col-span-2 space-y-8">
            <div className="flex items-center gap-2 font-black text-4xl text-slate-900 tracking-tighter">
              <div className="bg-blue-600 p-2 rounded-xl text-white shadow-lg shadow-blue-500/20"><Shield size={28} /></div>
              FiCO
            </div>
            <p className="text-slate-500 max-w-sm text-xl leading-relaxed font-medium">
              The premium implementation of Elliptic Curve Optimization. Speed without security compromise.
            </p>
          </div>
          <div className="flex flex-col gap-6 text-lg font-bold text-slate-400">
            <h4 className="font-black text-slate-900 uppercase text-xs tracking-widest mb-4">Internal</h4>
            <Link href="/auth" className="hover:text-blue-600">Vault</Link>
            <Link href="/docs" className="hover:text-blue-600">Manual</Link>
            <Link href="/benchmarks" className="hover:text-blue-600">Race</Link>
          </div>
          <div className="flex flex-col gap-6 text-lg font-bold text-slate-400">
            <h4 className="font-black text-slate-900 uppercase text-xs tracking-widest mb-4">Engineer</h4>
            <a href="#" className="flex items-center gap-2 hover:text-blue-600"><Github size={22} /> Repository</a>
            <a href="#" className="flex items-center gap-2 hover:text-blue-600"><ExternalLink size={22} /> Portfolio</a>
          </div>
        </div>
        <div className="max-w-7xl mx-auto pt-10 border-t border-slate-100 flex flex-col md:row justify-between items-center gap-6 text-xs font-black text-slate-400 uppercase tracking-[0.3em]">
          <p>© 2026 FiCO Engine • Optimized Cryptography</p>
          <div className="flex gap-10">
            <Link href="/privacy" className="hover:text-slate-900">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-slate-900">Security Terms</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
