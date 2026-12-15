import { Code2, ShieldCheck, Cpu } from "lucide-react";

export const FixedCombDeepDive = () => (
  <section id="fixed-comb-deep-dive" className="scroll-mt-32">
    <div className="bg-slate-900 rounded-[3.5rem] p-12 text-white relative overflow-hidden">
      <div className="relative z-10 grid md:grid-cols-2 gap-12">
        <div>
          <h2 className="text-3xl font-black mb-6 flex items-center gap-3">
            <Cpu className="text-blue-500" /> The Fixed Comb Engine
          </h2>
          <p className="text-slate-400 text-lg leading-relaxed mb-8">
            The Fixed Comb method leverages structured scalar representation
            and large precomputation tables to reduce runtime operations.
          </p>
          <div className="space-y-4">
            <div className="flex items-start gap-3 bg-white/5 p-4 rounded-2xl border border-white/10">
              <ShieldCheck className="text-blue-500 mt-1" />
              <p className="text-sm text-slate-300">
                A regular operation schedule can help a constant-time implementation, but this JavaScript BigInt demo uses data-dependent table indexes and is not constant-time or side-channel hardened.
              </p>
            </div>
          </div>
        </div>
        <div className="bg-slate-950 p-8 rounded-[2rem] border border-white/10">
          <div className="flex items-center gap-2 text-blue-500 font-mono text-[10px] uppercase mb-4 tracking-widest">
            <Code2 size={16} /> Scalar Representation
          </div>

          <div className="bg-white/5 p-8 rounded-3xl border border-white/10 font-mono text-blue-300 text-lg mb-10 overflow-x-auto whitespace-nowrap">
            {`$d = \\lceil \\ell / w \\rceil,  k = \\sum_{r=0}^{w-1} \\sum_{c=0}^{d-1} k_{r,c} \\cdot 2^{rd+c}$`}
          </div>

          <p className="text-xs text-slate-500 leading-relaxed italic">
            &quot;By restructuring the scalar into a fixed comb representation,
            runtime overhead is minimized.&quot;
          </p>
        </div>
      </div>
    </div>
  </section>
);
