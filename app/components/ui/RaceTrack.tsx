"use client";
import { motion } from "framer-motion";

type RaceTrackProps = { label: string; value: number; color: string; maxValue: number };

export const RaceTrack = ({ label, value, color, maxValue }: RaceTrackProps) => {
  const percentage = (value / maxValue) * 100;
  
  return (
    <div className="w-full">
      <div className="flex justify-between text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2 px-1">
        <span>{label}</span>
        <span className={color.includes('blue') ? 'text-blue-600' : ''}>{value}μs</span>
      </div>
      <div className="h-4 w-full bg-slate-50 rounded-full overflow-hidden border border-slate-100">
        <motion.div 
          initial={{ width: 0 }} 
          animate={{ width: `${100 - (percentage / 1.5)}%` }} 
          className={`h-full ${color}`} 
          transition={{ duration: 1.5, ease: "circOut" }} 
        />
      </div>
    </div>
  );
};
