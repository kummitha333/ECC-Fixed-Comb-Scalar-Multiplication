import { NextResponse } from 'next/server';
import { createClient } from '@/app/lib/server';
type ECPoint = { x: bigint; y: bigint };
// --- MATH KERNEL HELPERS ---
function modInv(a: bigint, m: bigint) {
  let [old_r, r] = [a, m], [old_s, s] = [1n, 0n];
  while (r !== 0n) {
    const q = old_r / r;
    [old_r, r] = [r, old_r - q * r];
    [old_s, s] = [s, old_s - q * s];
  }
  return ((old_s % m) + m) % m;
}

function pointAdd(
  P: ECPoint | null,
  Q: ECPoint | null,
  a: bigint,
  p: bigint
): ECPoint | null {
  if (!P) return Q; if (!Q) return P;
  if (P.x === Q.x && P.y === Q.y) {
    const lam = ((3n * P.x * P.x + a) % p * modInv(2n * P.y, p)) % p;
    const x = (lam * lam - 2n * P.x + 2n * p) % p;
    const y = ((lam * (P.x - x) % p + p) % p - P.y + p) % p;
    return { x, y };
  }
  const lam = (((Q.y - P.y) % p + p) % p * modInv((Q.x - P.x + p) % p, p)) % p;
  const x = (lam * lam - P.x - Q.x + 2n * p) % p;
  const y = ((lam * (P.x - x) % p + p) % p - P.y + p) % p;
  return { x, y };
}

// --- API HANDLER ---
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { p, a, gx, gy, k } = body;

    const prime = BigInt(p);
    const coeffA = BigInt(a);
    const G = { x: BigInt(gx), y: BigInt(gy) };
    const scalar = BigInt(k);

    const startTime = performance.now();

    // 1. FIXED-COMB EXECUTION (w=4)
    // Precompute window table
    const table: (ECPoint | null)[] = [null];
    let current: ECPoint | null = G;
    let adds = 0;
    for (let j = 1; j < 16; j++) {
      if (!current) {
        throw new Error('Invalid point during precomputation');
      }

      table.push(current);
      const next = pointAdd(current, G, coeffA, prime);

      if (!next) {
        throw new Error('Point addition returned infinity');
      }

      current = next;
      adds++;
    }

    // Scalar Multiplication Loop
    const d = Math.ceil(scalar.toString(2).length / 4);
    let R: ECPoint | null = null;
    let doubles = 0;
    for (let i = d - 1; i >= 0; i--) {
      if (R) { R = pointAdd(R, R, coeffA, prime); doubles++; } // Doubling step
      const idx = Number((scalar >> BigInt(i * 4)) & 0xfn);
      if (idx > 0 && table[idx]) {
        R = pointAdd(R, table[idx], coeffA, prime);
        adds++;
      }
    }

    const endTime = performance.now();
    const latency = endTime - startTime;

    // 2. BACKEND PERSISTENCE (Supabase)
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (user) {
      await supabase.from('vault_history').insert([{
        user_id: user.id,
        prime_field: p,
        ops_count: adds + doubles,
        latency_ms: latency,
        public_key_point: R ? `(${R.x}, ${R.y})` : 'Error'
      }]);
    }

    return NextResponse.json({
      success: true,
      publicKey: { x: R?.x.toString(), y: R?.y.toString() },
      stats: { adds, doubles, totalOps: adds + doubles, latency: latency.toFixed(4) }
    });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Encryption request failed";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
