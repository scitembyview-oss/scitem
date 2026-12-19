// Build a phone lesson (Duolingo style) from a content file kept OUTSIDE this public repo.
//   node tools/build-light-go.mjs <content.mjs> public/light-m4-go/index.html <key password>
// key password = what the hidden screen (#watch) asks for to show the answer key; keep it outside the repo.
// The content file has the answers. The page gets only salted hashes of the right answer
// and the "why" text encrypted with a key made from the right answer (AES-GCM),
// so nothing in the committed page says which option is right.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [src, out, keyPw] = process.argv.slice(2);
if (!src || !out || !keyPw) { console.error('usage: node tools/build-light-go.mjs <content.mjs> <out.html> <key password>'); process.exit(1); }
const content = (await import(pathToFileURL(resolve(src)).href)).default;
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const hex = (b) => Buffer.from(b).toString('hex');
const sha = (s) => subtle.digest('SHA-256', enc.encode(s));
const hashOf = async (id, canon) => hex(await sha(`m4go:${id}:${canon}`)).slice(0, 20);
async function lock(id, canon, text) {
  const key = await subtle.importKey('raw', await sha(`m4key:${id}:${canon}`), 'AES-GCM', false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return Buffer.from(iv).toString('base64') + '.' + Buffer.from(ct).toString('base64');
}
const byText = (a, b) => String(a).localeCompare(String(b));
// written answers: must match normText() in the shell exactly
function normText(v, arts) {
  const t = String(v || '').toLowerCase().replace(/[‘’]/g, "'").replace(/\bcan't\b/g, 'cannot').replace(/\bwon't\b/g, 'will not').replace(/n't\b/g, ' not').replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d)\.(\d)/g, '$1#$2').replace(/[^a-z0-9#°%\s-]/g, ' ').replace(/#/g, '.').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  const w = t ? t.split(' ') : [];
  if (arts) while (w.length > 1 && /^(a|an|the)$/.test(w[0])) w.shift();
  return w.map((x) => (x.length > 3 && /[^s]s$/.test(x) ? x.slice(0, -1) : x)).join(' ');
}

const lessons = [], key = {};
for (const [li, L] of content.lessons.entries()) {
  const cards = [];
  for (const [ci, c] of L.cards.entries()) {
    const id = `${li}-${ci}`;
    if (c.type === 'teach') { cards.push(c); continue; }
    let canon, pub;
    if (c.type === 'choice') {
      const keys = c.opts.map((o) => (typeof o === 'object' ? o.k : o));
      if (!keys.includes(c.ans)) throw new Error(`${id}: ans is not one of the options`);
      canon = c.ans;
      pub = { opts: [...c.opts].sort((a, b) => byText(a.k ?? a, b.k ?? b)) };
    } else if (c.type === 'order') {
      canon = c.tiles.join('|');   // c.decoys = extra trap tiles that must be left in the bank
      pub = { tiles: [...c.tiles, ...(c.decoys || [])].sort(byText), n: c.decoys?.length ? c.tiles.length : undefined };
    } else if (c.type === 'match') {
      canon = c.pairs.map(([l, r]) => `${l}=${r}`).join('|');
      pub = { lefts: c.pairs.map((p) => p[0]), rights: c.pairs.map((p) => p[1]).sort(byText) };
    } else if (c.type === 'draw') {   // one-trait cross drawn from a blank page (see renderDraw in the shell)
      const [p1, p2] = c.par, L = c.L, l = c.l, gn = (g) => [...g].sort((a, b) => (a === L ? -1 : b === L ? 1 : 0)).join('');
      if (![p1, p2].every((g) => g.length === 2 && [...g].every((x) => x === L || x === l))) throw new Error(`${id}: bad parents`);
      const kids = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([i, j]) => gn(p1[i] + p2[j]));
      const n = (g) => kids.filter((k) => k === g).length, pd = n(L + L) + n(L + l), pr = n(l + l);
      const pct = 25 * (c.ask === c.dom ? pd : pr);
      canon = `${L}=${c.dom}|${[p1, p2].sort().join('×')}|${[...kids].sort().join(',')}|g:${n(L + L)}:${n(L + l)}:${n(l + l)}|p:${pd}:${pr}|${pct}`;
      const start = c.start || 1;
      pub = { L, l, traits: [c.dom, c.rec].sort(byText), ask: c.ask, start,
        pre: { dom: start > 1 ? `${L}=${c.dom}` : undefined, par: start > 3 ? [p1, p2] : undefined },
        hD: await hashOf(id, `dom:${L}=${c.dom}`), hP: await hashOf(id, `par:${[p1, p2].sort().join('×')}`) };
    } else if (c.type === 'type') {   // a word or a number typed in; c.ans = every accepted answer (first = the one shown in the key)
      const accepted = [...new Set(c.ans.map((x) => normText(x, 1)))];
      if (!accepted.length || accepted.some((x) => !x)) throw new Error(`${id}: bad ans`);
      canon = accepted[0];
      pub = { num: c.num, unit: c.unit, ph: c.ph, alt: await Promise.all(accepted.slice(1).map(async (x) => [await hashOf(id, x), await lock(id, x, c.why)])) };
      key[id] = { k: c.ans.join(' / '), why: c.why };
    } else if (c.type === 'write') {   // explain in a sentence: c.kw = key-idea groups, each a list of words/phrases (any one counts)
      if (!c.model || !c.kw?.length) throw new Error(`${id}: write needs model and kw`);
      const reps = [], kw = [];
      for (const grp of c.kw) {
        const words = [...new Set(grp.map((x) => normText(x)))];
        if (words.some((x) => !x || x.split(' ').length > 3)) throw new Error(`${id}: key words are 1-3 words`);
        reps.push(words[0]);
        kw.push(await Promise.all(words.map(async (x) => [await hashOf(id, `kw:${x}`), await lock(id, `kw:${x}`, words[0])])));
      }
      canon = reps.join('|');
      pub = { ph: c.ph, kw };
      key[id] = { k: `${c.model}  [ต้องมี: ${c.kw.map((g) => g.join(' / ')).join(' + ')}]`, why: c.why };
    } else throw new Error(`${id}: unknown type ${c.type}`);
    if (!key[id]) key[id] = { k: canon, why: c.why };
    if (!c.hint || !c.why || !c.tag) throw new Error(`${id}: needs tag, hint and why`);
    cards.push({ type: c.type, tag: c.tag, q: c.q, pic: c.pic, boss: c.boss, spare: c.spare ? 1 : undefined, sheet: c.sheet, hint: c.hint, ...pub, h: await hashOf(id, canon), x: await lock(id, canon, c.why) });
  }
  lessons.push({ title: L.title, color: L.color, photo: L.photo, open: L.open, cards });
}
// answer key for #watch: AES-GCM, key from the password with PBKDF2 (same numbers as openKey() in the shell)
async function lockKey(obj, pw) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const base = await subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']);
  const k = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify(obj)));
  return [salt, iv, new Uint8Array(ct)].map((b) => Buffer.from(b).toString('base64')).join('.');
}
// optional: unit (end text), mascot ("bot") or mascotSvg, pics {name: svg} for card.pic, photo (send a photo of the sheet page
// after each lesson; lesson.photo names the page), card.sheet (the "from your sheet" chip)
const data = { id: content.id, title: content.title, sub: content.sub, badge: content.badge, unit: content.unit, mascot: content.mascot, mascotSvg: content.mascotSvg, pics: content.pics, photo: content.photo, wtag: content.wtag, wnote: content.wnote, lessons, key: await lockKey(key, keyPw) };
const shell = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'light-go-shell.html'), 'utf8');
const html = shell.replace('/*DATA*/null', JSON.stringify(data)).replace('<!--TITLE-->', content.title);
mkdirSync(dirname(resolve(out)), { recursive: true });
writeFileSync(out, html);
console.log('wrote', out, lessons.map((l) => l.cards.length).join('+'), 'cards');
