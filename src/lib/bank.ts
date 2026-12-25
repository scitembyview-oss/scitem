// Reads the central question bank (/qbank/, owned by another project) for goal 4 of the "เป้าหมายรายคน" tab. Read only:
// nothing here writes to the bank. Levels come from the bank's own core.js + criteria, so both pages always agree.
import { FIREBASE } from '../data/catalog';
import { TOPICS, PACKS, nameKey } from './goals';

/** lv: 0 not yet, 1 basics, 2 can solve = passed, 3 deep; null = the topic is not in the bank yet. deep: the bank has enough hard questions for level 3 */
export type BankTopic = { lv: number | null; review: boolean; deep: boolean };
export type Bank = {
  roster: { sid: string; name: string }[];
  /** names typed in class -> sid, as matched by the teacher in /qbank/ */
  names: Record<string, string>;
  /** last time /qbank/ collected results from the class rooms (0 = never) */
  at: number;
  topics: Record<string, Record<string, BankTopic>>;
};

/** Goal 4 covers the seven tested topics plus momentum. Each one = the topics that its review pack has in the bank. */
export const BANK_PACKS: Record<string, string> = {
  ...Object.fromEntries(TOPICS.map((t) => [t, PACKS[t].href])),
  'โมเมนตัมและแนวโค้ง': '/class/rvmom/',
};
export const BANK_TOPICS = Object.keys(BANK_PACKS);
const srcOf = (href: string) => `c-${href.split('/')[2]}`;

const json = async (url: string, init?: RequestInit) => {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
const core = () => new Promise<any>((ok, no) => {
  const w = window as any;
  if (w.Core) return ok(w.Core);
  const s = document.createElement('script');
  s.src = '/qbank/core.js';
  s.onload = () => (w.Core?.judge ? ok(w.Core) : no(new Error('core')));
  s.onerror = () => no(new Error('core'));
  document.head.append(s);
});

/** pw = the teacher password: the bank's teacher account uses the same one */
export async function loadBank(pw: string): Promise<Bank> {
  const auth = await json(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE.key}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'teacher@scitem.net', password: pw, returnSecureToken: true }),
  });
  const get = (node: string) => json(`${FIREBASE.db}/back/qbank/_t/${node}.json?auth=${encodeURIComponent(auth.idToken)}`);
  const [Core, ix, meta, roster, ev, names, crit, scan] = await Promise.all([core(),
    json('/qbank/index.json', { cache: 'no-cache' }), json('/qbank/meta.json', { cache: 'no-cache' }),
    get('roster'), get('ev'), get('names'), get('crit'), get('scan')]);

  const row = (i: string) => { const c = i.indexOf(':'); return meta[i.slice(0, c)]?.[i.slice(c + 1)]; };
  const rules = { ...Core.CRIT, ...ix.crit, ...crit };
  const now = Date.now();
  const out: Bank = { roster: [], names: {}, at: Number(scan) || 0, topics: {} };
  for (const [k, sid] of Object.entries<string>(names ?? {})) out.names[nameKey(Core.fbUnkey(k))] = sid;
  for (const [sid, s] of Object.entries<any>(roster ?? {})) {
    if (s.on === 0) continue;
    out.roster.push({ sid, name: String(s.n) });
    const by: Record<string, any[]> = {};
    for (const e of Object.values<any>(ev?.[sid] ?? {})) { // same as evByTopic() in /qbank/
      let i = e.i, m = row(i);
      if (!m) continue;
      if (m[4] && row(m[4])) { i = m[4]; m = row(i); }
      (by[ix.topicList[m[0]]] ??= []).push({ i, ok: e.ok, t: e.t, at: e.at });
    }
    out.topics[sid] = Object.fromEntries(BANK_TOPICS.map((topic): [string, BankTopic] => {
      const ids = Object.keys(ix.topics).filter((id) => ix.topics[id].s === srcOf(BANK_PACKS[topic]) && !ix.topics[id].mix && ix.topics[id].ok);
      const js = ids.map((id) => Core.judge(by[id] ?? [], rules, (i: string) => row(i)[1], { ok: 0, h2: 0, h3: 0, ...ix.topics[id] }, now));
      // several sub-topics: the topic is only as deep as its weakest part
      return [topic, { lv: js.length ? Math.min(...js.map((j) => j.lv)) : null, review: js.some((j) => j.st === 'review'),
        deep: ids.length > 0 && ids.every((id) => (ix.topics[id].h2 ?? 0) >= rules.deepN) }];
    }));
  }
  return out;
}

/** The bank's student for one spelling in this tab: the teacher's own choice, then the same nickname, then a name matched in /qbank/ */
export function bankSid(b: Bank, key: string, chosen?: string) {
  if (chosen && b.topics[chosen]) return chosen;
  const same = b.roster.filter((s) => nameKey(s.name) === key);
  if (same.length === 1) return same[0].sid;
  return b.topics[b.names[key]] ? b.names[key] : '';
}
