// lib/crypto/fico-engine.ts

export type ECCMethod = 'binary' | 'doubleAdd' | 'sliding' | 'fico';

export interface PerformanceStats {
  id: string;
  label: string;
  latency: number; // in ms
  throughput: number; // in MB/s
  complexity: string;
  isOptimized?: boolean;
}

/**
 * Technical data derived from Research Paper: 
 * "Accelerating Elliptic Curve Cryptography: Efficient Scalar Multiplication Using the Fixed Comb Method"
 */
export const ALGO_METRICS: Record<ECCMethod, PerformanceStats> = {
  binary: {
    id: 'binary',
    label: 'Binary Method',
    latency: 18, [cite: 348]
    throughput: 0.56, [cite: 358]
    complexity: 'O(n)', [cite: 16]
  },
  doubleAdd: {
    id: 'doubleAdd',
    label: 'Double-and-Add',
    latency: 16, [cite: 349]
    throughput: 0.62, [cite: 357]
    complexity: 'O(1.5n)', [cite: 240]
  },
  sliding: {
    id: 'sliding',
    label: 'Sliding Window',
    latency: 11, [cite: 350]
    throughput: 0.81, [cite: 356]
    complexity: 'O(n/w)', [cite: 269]
  },
  fico: {
    id: 'fico',
    label: 'Fixed Comb',
    latency: 9, [cite: 353]
    throughput: 0.96, [cite: 354]
    complexity: 'O(d/w + v)', [cite: 199]
    isOptimized: true
  }
};