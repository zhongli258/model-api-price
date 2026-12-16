// v20: byte framing for passing several invocation answers through a step without decoding them (Free-plan CPU).
// frame = ASCII decimal byte length + '\n' + bytes, repeated. Parts are Uint8Array | ArrayBuffer | string.
const enc = new TextEncoder();
const dec = new TextDecoder();
export const u8 = x => (typeof x === 'string' ? enc.encode(x) : x instanceof Uint8Array ? x : new Uint8Array(x));
export function concat(parts) {
  const a = parts.map(u8);
  let n = 0; for (const p of a) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of a) { out.set(p, o); o += p.length; }
  return out;
}
export function frame(parts) {
  const out = [];
  for (const p of parts) { const b = u8(p); out.push(enc.encode(b.length + '\n'), b); }
  return concat(out);
}
export function unframe(buf) {
  const b = u8(buf); const out = []; let i = 0;
  while (i < b.length) {
    let j = i, n = 0;
    while (b[j] !== 10) { n = n * 10 + (b[j] - 48); j++; }
    out.push(b.subarray(j + 1, j + 1 + n)); i = j + 1 + n;
  }
  return out;
}
export const text = b => dec.decode(b);
// split "head JSON line \n rest" without decoding the rest
export function headOf(buf) {
  const b = u8(buf); const nl = b.indexOf(10);
  return nl < 0 ? [dec.decode(b), new Uint8Array(0)] : [dec.decode(b.subarray(0, nl)), b.subarray(nl + 1)];
}
