// Guarda cadastros e fotos no próprio aparelho (IndexedDB), sem servidor.
const banco = new Promise((ok, no) => {
  const q = indexedDB.open('asbuilt', 1);
  q.onupgradeneeded = () => { q.result.createObjectStore('docs'); q.result.createObjectStore('blobs'); };
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
});
const tx = async (loja, modo, fn) => { const b = await banco; return new Promise((ok, no) => {
  const t = b.transaction(loja, modo), r = fn(t.objectStore(loja));
  t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
const tudo = async loja => { const [k, v] = [await tx(loja, 'readonly', s => s.getAllKeys()), await tx(loja, 'readonly', s => s.getAll())]; return k.map((x, i) => [x, v[i]]); };
const urls = {}, ouvintes = {};
window.blobUrl = id => urls[id] || '';
const pronto = tudo('blobs').then(l => l.forEach(([k, b]) => urls[k] = URL.createObjectURL(b)));
const avisa = async c => { await pronto; const l = (await tudo('docs')).filter(([k]) => k.startsWith(c + '/')).map(([k, d]) => ({ id: k.slice(c.length + 1), data: () => d })); (ouvintes[c] || []).forEach(f => f({ docs: l })); };
const db = {
  doc: p => ({ set: async d => { await tx('docs', 'readwrite', s => s.put(d, p)); await avisa(p.split('/')[0]); },
    delete: async () => { await tx('docs', 'readwrite', s => s.delete(p)); await avisa(p.split('/')[0]); } }),
  collection: c => ({ onSnapshot: (f, erro) => { (ouvintes[c] ??= []).push(f); avisa(c).catch(erro); } })
};
const guarda = async (id, b) => { await tx('blobs', 'readwrite', s => s.put(b, id)); urls[id] ??= URL.createObjectURL(b); };
const assets = {
  upload: async b => { const id = crypto.randomUUID(); await guarda(id, b); return { id }; },
  delete: async id => { await tx('blobs', 'readwrite', s => s.delete(id)); if (urls[id]) URL.revokeObjectURL(urls[id]); delete urls[id]; }
};
window.claude = { use: async n => ({ db, assets })[n] ?? null };

const lerUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
window.copia = async () => {
  const partes = ['{"formato":"asbuilt-1","docs":' + JSON.stringify(await tudo('docs')) + ',"blobs":['];
  let i = 0; for (const [k, b] of await tudo('blobs')) partes.push((i++ ? ',' : '') + JSON.stringify([k, await lerUrl(b)]));
  partes.push(']}'); return new Blob(partes, { type: 'application/json' });
};
window.restaura = async arq => {
  const j = JSON.parse(await arq.text()); if (j.formato !== 'asbuilt-1') throw new Error('formato');
  for (const [k, u] of j.blobs) { const [cab, b64] = u.split(','), bin = atob(b64); if (!/^data:image\/jpeg/.test(cab)) continue; await guarda(k, new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: 'image/jpeg' })); }
  for (const [k, d] of j.docs) if (/^(predios|ambientes|fotos)\/[\w-]+$/.test(k)) await tx('docs', 'readwrite', s => s.put(d, k));
  for (const c of ['predios', 'ambientes', 'fotos']) await avisa(c);
};
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
