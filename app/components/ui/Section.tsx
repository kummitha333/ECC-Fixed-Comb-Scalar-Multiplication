"use client";
import { motion } from "framer-motion";
import type { ReactNode } from "react";

type SectionProps = { id?: string; title: string; subtitle?: string; children: ReactNode };

export const Section = ({ id, title, subtitle, children }: SectionProps) => (
  <section id={id} className="py-24 border-b border-slate-50 last:border-0 scroll-mt-32">
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.8 }}
    >
      <div className="flex items-center gap-4 mb-12">
        <div className="h-12 w-1.5 bg-blue-600 rounded-full shadow-sm" />
        <div>
          <h2 className="text-4xl font-black text-slate-900 tracking-tight">{title}</h2>
          {subtitle && <p className="text-slate-500 font-medium mt-1">{subtitle}</p>}
        </div>
      </div>
      {children}
    </motion.div>
  </section>
);
