import Link from "next/link";
import { ArrowRight, Cpu, FileCheck2, Gauge, ShieldAlert } from "lucide-react";
import { Navbar } from "@/app/components/ui/Navbar";

const methods = [
  { name: "Double-and-Add", detail: "Processes scalar bits from most significant to least significant. Each remaining bit causes one doubling; a 1 bit also causes an addition." },
  { name: "Binary Method", detail: "Processes bits from least significant to most significant while repeatedly doubling the current base point." },
  { name: "Sliding Window", detail: "Uses a table of odd multiples of the base point to reduce online additions. For a fixed base, the table can be reused." },
  { name: "Fixed-Base Comb", detail: "Interleaves scalar bits into columns and looks up weighted sums of a fixed base point. Its table setup is reusable across scalars." },
];

export default function DocumentationPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <Navbar />
      <main className="mx-auto max-w-6xl px-6 py-20">
        <p className="mb-4 text-xs font-bold uppercase tracking-[0.25em] text-blue-700">ECC Scalar Multiplication Validation Workbench</p>
        <h1 className="max-w-4xl text-5xl font-black tracking-tight md:text-7xl">Measure the setup. Verify the point. Compare the methods.</h1>
        <p className="mt-6 max-w-3xl text-lg leading-8 text-slate-600">
          This project compares four scalar multiplication algorithms on the same elliptic-curve inputs. The research benchmark uses secp256k1 and repeated fixed-base scalar multiplications so precomputation can be measured and amortized explicitly.
        </p>
        <Link href="/research-bench" className="mt-9 inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white no-underline hover:bg-blue-800">
          Open the research benchmark <ArrowRight size={16} />
        </Link>

        <section className="mt-20">
          <h2 className="text-3xl font-black">Methods compared</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {methods.map((method, index) => (
              <article key={method.name} className="rounded-2xl border border-slate-200 p-6">
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-sm font-black text-blue-700">{index + 1}</span>
                  <h3 className="text-lg font-bold">{method.name}</h3>
                </div>
                <p className="text-sm leading-6 text-slate-600">{method.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-20 grid gap-5 md:grid-cols-3">
          <article className="rounded-2xl bg-slate-50 p-6">
            <Cpu className="mb-4 text-blue-700" />
            <h3 className="font-bold">Setup-aware accounting</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">Comb and sliding-window table construction is charged once for a batch sharing the same base point. Both setup and online operation totals are shown.</p>
          </article>
          <article className="rounded-2xl bg-slate-50 p-6">
            <FileCheck2 className="mb-4 text-blue-700" />
            <h3 className="font-bold">Output validation</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">A deterministic sequence of 256-bit scalars is evaluated by each method. Every resulting point is checked against the Double-and-Add reference.</p>
          </article>
          <article className="rounded-2xl bg-slate-50 p-6">
            <Gauge className="mb-4 text-blue-700" />
            <h3 className="font-bold">Repeatable timing</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">The browser runs one warm-up batch followed by three measured batches and reports average time per scalar. Timing is exploratory and depends on the device and browser.</p>
          </article>
        </section>

        <section className="mt-20 rounded-3xl border border-amber-200 bg-amber-50 p-7">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-1 shrink-0 text-amber-700" />
            <div>
              <h2 className="font-black text-amber-950">Research and security scope</h2>
              <p className="mt-2 text-sm leading-6 text-amber-950/80">
                Fixed-base comb is an established algorithm; this project does not claim to invent it. The project contribution is the interactive, setup-aware comparison with per-scalar point verification. The file round-trip screen is an educational XOR demonstration and is not secure document encryption. The JavaScript BigInt implementation is not constant-time and must not be used to protect sensitive files or secrets.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
