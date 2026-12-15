# ECC Fixed-Base Comb Validation Workbench

A browser-based teaching and evaluation tool for comparing elliptic-curve scalar multiplication methods. The research benchmark compares Double-and-Add, the LSB-first Binary Method, Sliding Window, and Fixed-Base Comb on secp256k1.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`, then choose **Research Benchmark** or navigate directly to `/research-bench`.

Run a batch of 1, 4, 16, or 32 reproducible 256-bit scalars against the same generator point. The comb and sliding-window tables are built once per batch; their setup operations are included in aggregate totals. Each result is checked against Double-and-Add. The benchmark performs one warm-up batch, then three measured batches, and reports mean time per scalar. You can export the result and browser details as JSON.

## What the project demonstrates

- Fixed-Base Comb uses weighted point multiples in a precomputation table and processes scalar bits by columns.
- Precomputation can make one-off operations slower, while reuse over a batch can reduce total point operations and latency per scalar.
- All methods use the same curve, generator, and scalar sequence; every output is compared with a reference result.
- Setup cost, online cost, aggregate operation counts, and measured time are reported separately.

Fixed-Base Comb is an established algorithm. The project contribution is the interactive, setup-aware batch comparison and correctness-report workflow; it does not claim to invent the comb method.

## Security scope

The file round-trip screen is an educational deterministic XOR demonstration, not secure document encryption. The custom JavaScript `BigInt` curve arithmetic is not constant-time. Do not use the demo to protect real files, keys, or secrets.

## Production build

```bash
npm run build
```
