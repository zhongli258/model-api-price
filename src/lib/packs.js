// 2026-12-15: vendor rows are stored packed, one KV key per hash bucket (rows:pack:<0..PACKS-1>),
// instead of one rows:<id> key per vendor (216 puts per full refresh blew the KV free-tier write quota).
// Pack value = frame([id, rowsJSON, id, rowsJSON, …]) (lib/frame.js); segments are byte views, so a
// reader decodes only the vendor it needs. Legacy rows:<id> keys are read as a migration fallback only.
import { frame, unframe, text } from './frame.js';

export const PACKS = 24; // 2026-12-16: 12 -> 24 (855 vendors: vg subrequests 36/group, pack ~3 MB)
export function packIdx(id, n = PACKS) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % n;
}
export const OLD_PACKS = 12; // pre-2026-12-16 bucket count, read as migration fallback
export const packKey = idx => 'rows:pack:' + idx;

// pack bytes -> Map id -> rowsJSON bytes (subarray view, not decoded)
export function packSegments(buf) {
  const m = new Map();
  if (!buf) return m;
  const parts = unframe(buf);
  for (let i = 0; i + 1 < parts.length; i += 2) m.set(text(parts[i]), parts[i + 1]);
  return m;
}
export const buildPack = entries => frame(entries.flatMap(([id, rows]) => [id, rows]));

// one vendor's stored rows JSON string, or null. Pack first, legacy rows:<id> as fallback.
export async function readVendorRows(env, id) {
  const buf = await env.KV.get(packKey(packIdx(id)), 'arrayBuffer').catch(() => null);
  const seg = packSegments(buf).get(id);
  if (seg) return text(seg);
  const old = packSegments(await env.KV.get(packKey(packIdx(id, OLD_PACKS)), 'arrayBuffer').catch(() => null)).get(id);
  if (old) return text(old);
  return env.KV.get('rows:' + id);
}
