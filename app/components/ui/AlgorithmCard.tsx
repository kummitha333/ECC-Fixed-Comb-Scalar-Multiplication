"use client";
import { motion } from "framer-motion";
import { Clock, Box, Zap } from "lucide-react";

interface AlgoProps {
  name: string;
  complexity: string;
  space: string;
  code: string;
  isOptimized?: boolean;
}

export const AlgorithmCard = ({ name, complexity, space, code, isOptimized }: AlgoProps) => (
  <motion.div 
    whileHover={{ y: -10 }}
    className={`min-w-[320px] md:min-w-[450px] p-8 rounded-[3rem] border snap-center transition-all duration-500 ${
      isOptimized 
        ? 'bg-blue-600 text-white border-blue-400 shadow-2xl shadow-blue-200' 
        : 'bg-white text-slate-900 border-slate-100 shadow-sm'
    }`}
  >
    <div className="flex justify-between items-start mb-6">
      <h3 className="text-2xl font-black tracking-tight">{name}</h3>
      {isOptimized && <div className="bg-white p-2 rounded-lg text-blue-600"><Zap size={16} fill="currentColor"/></div>}
    </div>
    <div className="grid grid-cols-2 gap-4 mb-8 text-sm">
      <div className={`p-4 rounded-2xl ${isOptimized ? 'bg-white/10' : 'bg-slate-50'}`}>
        <p className="font-bold opacity-60 flex items-center gap-2 mb-1 uppercase text-[10px]"><Clock size={14}/> Time</p>
        <p className="font-mono font-bold tracking-tight">{complexity}</p>
      </div>
      <div className={`p-4 rounded-2xl ${isOptimized ? 'bg-white/10' : 'bg-slate-50'}`}>
        <p className="font-bold opacity-60 flex items-center gap-2 mb-1 uppercase text-[10px]"><Box size={14}/> Space</p>
        <p className="font-mono font-bold tracking-tight">{space}</p>
      </div>
    </div>
    <div className={`p-5 rounded-2xl font-mono text-xs overflow-hidden ${isOptimized ? 'bg-slate-950/40 text-blue-200' : 'bg-slate-900 text-blue-400'}`}>
      <pre className="whitespace-pre-wrap leading-relaxed">{code}</pre>
    </div>
  </motion.div>
);