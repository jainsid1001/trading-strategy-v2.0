/**
 * Deterministic Mulberry32 PRNG (seeded, never uses Math.random in production engine).
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Box-Muller standard normal generator.
 */
export function createNormalRng(seed: number): () => number {
  const rand = createRng(seed);
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const val = spare;
      spare = null;
      return val;
    }
    let u = 0;
    let v = 0;
    while (u === 0) u = rand();
    while (v === 0) v = rand();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    spare = mag * Math.sin(2.0 * Math.PI * v);
    return mag * Math.cos(2.0 * Math.PI * v);
  };
}

/**
 * Canonical stable JSON stringify for hashing / cache keys.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJson).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return (
    '{' +
    keys
      .filter((k) => obj[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k]))
      .join(',') +
    '}'
  );
}

/**
 * Fast synchronous deterministic 64-bit FNV-1a-like hex digest (16 hex chars).
 * Works identically in browser, Web Worker, and Node without async WebCrypto requirements.
 */
export function syncHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  return p2 + p1;
}

/**
 * Short readable deterministic/unique ID generator.
 */
export function makeId(prefix: string): string {
  const ts = Date.now().toString(36);
  let randPart = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(2);
    crypto.getRandomValues(arr);
    randPart = arr[0].toString(36).slice(0, 4) + arr[1].toString(36).slice(0, 4);
  } else {
    randPart = syncHash(`${prefix}-${Date.now()}-${Math.random()}`).slice(0, 8);
  }
  return `${prefix}_${ts}_${randPart}`;
}
