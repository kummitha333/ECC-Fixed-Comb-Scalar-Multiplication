"use client";
import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";

export const StackedCard = ({ children, index }: { children: React.ReactNode; index: number }) => {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "start start"],
  });

  // Scale and darken the card as it gets "covered" by the next one
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1 - index * 0.05]);
  const opacity = useTransform(scrollYProgress, [0, 1], [1, 0.9]);

  return (
    <div ref={ref} className="sticky top-24 h-[60vh] mb-[10vh]">
      <motion.div
        style={{ scale, opacity }}
        className="w-full h-full bg-white border border-slate-100 rounded-[3.5rem] shadow-2xl shadow-slate-200/50 p-12 overflow-hidden"
      >
        {children}
      </motion.div>
    </div>
  );
};