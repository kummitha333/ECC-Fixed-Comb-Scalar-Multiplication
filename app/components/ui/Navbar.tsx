"use client";
import { motion, useScroll, useTransform } from "framer-motion";
import { Shield, ChevronRight, Menu } from "lucide-react";
import Link from "next/link";

export const Navbar = () => {
  const { scrollY } = useScroll();
  
  // Transform effects for the glass pill
  const width = useTransform(scrollY, [0, 100], ["100%", "92%"]);
  const borderRadius = useTransform(scrollY, [0, 100], ["0px", "32px"]);
  const y = useTransform(scrollY, [0, 100], [0, 20]);
  
  // Adaptive colors: White text on dark hero, Dark text on light scroll
  const textColor = useTransform(scrollY, [0, 100], ["#ffffff", "#0f172a"]);
  const backgroundColor = useTransform(
    scrollY,
    [0, 100],
    ["rgba(2, 6, 23, 0)", "rgba(255, 255, 255, 0.8)"]
  );

  return (
    <motion.nav
      style={{ width, borderRadius, backgroundColor, y }}
      className="fixed left-1/2 -translate-x-1/2 z-[100] px-8 py-4 flex items-center justify-between backdrop-blur-md border border-transparent transition-all duration-300"
    >
      <motion.div style={{ color: textColor }} className="flex items-center gap-2 font-black text-2xl tracking-tighter">
        <div className="bg-blue-600 p-1.5 rounded-lg text-white shadow-lg shadow-blue-500/20">
          <Shield size={22} fill="currentColor" fillOpacity={0.3} />
        </div>
        FiCO
      </motion.div>

      <motion.div style={{ color: textColor }} className="hidden md:flex items-center gap-8 text-sm font-bold opacity-90">
        <Link href="#usage" className="hover:text-blue-500 transition-colors">Usage</Link>
        <Link href="#algorithms" className="hover:text-blue-500 transition-colors">Algorithms</Link>
        <Link href="#race" className="hover:text-blue-500 transition-colors">Performance</Link>
        <Link href="/auth">
          <button className="bg-blue-600 text-white px-7 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-xl shadow-blue-500/20 hover:bg-blue-700 transition-all hover:scale-105">
            Vault <ChevronRight size={16} />
          </button>
        </Link>
      </motion.div>
      
      <motion.button style={{ color: textColor }} className="md:hidden">
        <Menu size={24} />
      </motion.button>
    </motion.nav>
  );
};