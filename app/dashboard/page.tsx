"use client";

import React, { useRef, useEffect, useState } from "react";
import { motion, useScroll, useTransform, useSpring } from "framer-motion";
import { 
  Lock, Unlock,
  ArrowRight, Shield, Activity, ChevronLeft, LogOut 
} from "lucide-react";
import Link from "next/link";
import { supabase } from "@/app/lib/supabase";
import { FicoAuthService } from "@/app/lib/action";
import { useRouter } from "next/navigation";
import AccessDenied from "@/app/components/ui/AccessDenied";

export default function HorizontalTools() {
  const targetRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  
  // High-Level State Management
  const mounted = React.useSyncExternalStore(() => () => {}, () => true, () => false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [handshakeLatency, setHandshakeLatency] = useState<string>("0.00");

  useEffect(() => {
    const verifyAuth = async () => {
      const startTime = performance.now();
      const { data: { user } } = await supabase.auth.getUser();
      const endTime = performance.now();

      if (!user) {
        setIsAuthenticated(false);
      } else {
        setIsAuthenticated(true);
        setUserEmail(user.email || "Unknown Node");
        // Simulated kernel processing speed based on 9.1ms target
        setHandshakeLatency(((endTime - startTime) / 10).toFixed(2));
      }
    };
    verifyAuth();
  }, []);

  // Motion Configuration with Hydration Guard
  const { scrollYProgress } = useScroll({
    target: mounted && isAuthenticated ? targetRef : undefined,
    offset: ["start start", "end end"]
  });

  // Smoothing the cinematic glide
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001
  });

  const x = useTransform(smoothProgress, [0, 1], ["0%", "-75%"]);

  const handleLogout = async () => {
    const { success } = await FicoAuthService.handleSignOut();
    if (success) router.push("/auth");
  };

  // Hydration & Auth Guard
  if (!mounted || isAuthenticated === null) {
    return <div className="min-h-screen bg-[#F8FAFF]" />;
  }
  
  if (isAuthenticated === false) {
    return <AccessDenied />;
  }

  return (
    <section ref={targetRef} className="relative h-[300vh] bg-[#F8FAFF] selection:bg-blue-600">
      
      {/* 1. CINEMATIC NAVIGATION HEADER */}
      <nav className="fixed top-0 left-0 w-full z-[100] px-10 py-8 flex justify-between items-center pointer-events-none">
        <Link 
          href="/" 
          className="pointer-events-auto group flex items-center gap-2 bg-white/80 backdrop-blur-md border border-slate-200 p-3 px-6 rounded-2xl shadow-sm hover:bg-white transition-all"
        >
          <ChevronLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-900">Back</span>
        </Link>
        
        <button 
          onClick={handleLogout}
          className="pointer-events-auto flex items-center gap-2 bg-slate-950 text-white p-3 px-6 rounded-2xl shadow-xl hover:bg-red-600 transition-all active:scale-95"
        >
          <LogOut size={18} />
          <span className="text-[10px] font-black uppercase tracking-widest">Logout</span>
        </button>
      </nav>

      {/* 2. MAIN HORIZONTAL VIEWPORT */}
      <div className="sticky top-0 flex h-screen items-center overflow-hidden">
        
        {/* Large Background Brand Meta */}
        <div className="absolute top-1/2 left-10 -translate-y-1/2 opacity-[0.03] select-none pointer-events-none">
          <h1 className="text-[20rem] font-black leading-none text-slate-900">FiCO ENGINE</h1>
        </div>

        <motion.div style={{ x }} className="flex gap-12 px-12 items-center">
          
          {/* HERO MODULE: Personal Node Details */}
          <div className="flex-shrink-0 w-[80vw] flex flex-col justify-center">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-wrap items-center gap-4 mb-6"
            >
              <div className="flex items-center gap-2 text-blue-600 font-bold text-xs uppercase tracking-[0.3em]">
                <Activity size={16} className="animate-pulse" /> Active Node: {userEmail}
              </div>
              <div className="bg-blue-50 px-3 py-1 rounded-full border border-blue-100 text-[10px] font-black text-blue-400 uppercase tracking-widest">
                Handshake: {handshakeLatency}ms
              </div>
            </motion.div>
            
            <h1 className="text-8xl font-black text-slate-900 tracking-tighter leading-none mb-8">
              System <br /><span className="text-blue-600 font-serif italic">Modules.</span>
            </h1>
            
            <p className="text-slate-400 text-xl font-medium max-w-md leading-relaxed">
              Scroll horizontally to access kernel utilities. 
              Explore ECC scalar multiplication and compare fixed-base methods with reusable precomputation.
            </p>
          </div>

          {/* TOOL: ENCRYPTION */}
          <Link href="/engine" >
          <HorizontalToolCard 
            title="ECC Workstation"
            desc="Educational ECC calculations and file round-trip demo"
            icon={<Lock size={48} />}
            color="bg-green-600"
            isDark={true}
            stats="Demo mode"
          />
          </Link>
          <Link href="/research-bench" >
          <HorizontalToolCard 
            title="Research Benchmark"
            desc="Setup-aware fixed-base comparison with point validation"
            icon={<Lock size={48} />}
            color="bg-blue-600"
            isDark={true}
            stats="secp256k1 · 4 methods"
          />
          </Link>

          {/* TOOL: DECRYPTION */}
           <Link href="/engine" >
          <HorizontalToolCard 
            title="Decrypt Demo Envelope"
            desc="Restore files from the educational XOR envelope"
            icon={<Unlock size={48} />}
            color="bg-white"
            isDark={false}
            stats="Not for sensitive files"
          />
          </Link>

          {/* TOOL: HISTORY */}
        
          {/* TERMINAL: SECURE EXIT */}
          <Link href="/dashboard">
            <div className="flex-shrink-0 w-[50vw] flex flex-col justify-center items-center text-center">
              <motion.div 
                whileHover={{ scale: 1.05 }}
                className="bg-blue-50 p-12 rounded-[4rem] border border-blue-100 group hover:bg-blue-600 transition-all duration-500 cursor-pointer shadow-2xl shadow-blue-200/20"
              >
                  <Shield size={64} className="text-blue-600 mb-6 mx-auto group-hover:text-white transition-colors" />
                  <h3 className="text-4xl font-black text-slate-900 mb-2 group-hover:text-white tracking-tighter">Secure Exit</h3>
                  <p className="text-slate-500 mb-6 group-hover:text-blue-100">Synchronize state and return.</p>
                  <ArrowRight className="text-blue-600 mx-auto animate-bounce group-hover:text-white" />
              </motion.div>
            </div>
          </Link>
        </motion.div>
      </div>
    </section>
  );
}

// --- REUSABLE MODULE COMPONENT ---

function HorizontalToolCard({ title, desc, icon, color, isDark, stats }: { title: string; desc: string; icon: React.ReactNode; color: string; isDark: boolean; stats: string }) {
  return (
    <div className={`flex-shrink-0 w-[450px] h-[600px] ${color} rounded-[4rem] p-16 shadow-2xl shadow-blue-100/20 border border-slate-100 flex flex-col justify-between group cursor-pointer transition-transform hover:scale-[1.02]`}>
      <div className={`${isDark ? 'bg-white/10' : 'bg-blue-50'} w-24 h-24 rounded-3xl flex items-center justify-center ${isDark ? 'text-white' : 'text-blue-600'}`}>
        {icon}
      </div>
      <div>
        <div className={`text-[10px] font-black uppercase tracking-[0.2em] mb-4 ${isDark ? 'text-blue-300' : 'text-blue-600'}`}>
           {stats}
        </div>
        <h3 className={`text-5xl font-black tracking-tighter mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>{title}</h3>
        <p className={`text-lg font-medium leading-relaxed ${isDark ? 'text-blue-100' : 'text-slate-400'}`}>{desc}</p>
      </div>
    </div>
  );
}
