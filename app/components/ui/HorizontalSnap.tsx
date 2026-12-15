"use client";
import React from "react";
import { motion } from "framer-motion";

export const HorizontalSnap = ({ children }: { children: React.ReactNode }) => {
  return (
    <div className="relative w-full overflow-x-auto no-scrollbar snap-x snap-mandatory flex gap-8 px-4 py-10">
      {React.Children.map(children, (child) => (
        <motion.div
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="snap-center shrink-0 first:pl-4 last:pr-4"
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
};