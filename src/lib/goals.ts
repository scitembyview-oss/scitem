// "เป้าหมายรายคน" on the teacher page: turns the four entrance-course tests into per-student goals and progress.
// Pure calculations + HTML; no names, scores or goals live in this file. Results come from the teacher-only sheet,
// edited targets and notes from goals-store.ts (this browser only, encrypted with the teacher password).

/** The four measurements, in order. A quiz that has no key yet simply shows "ยังไม่ทำ". */
export const STAGES = [
  { quiz: 'ready-1', short: 'เช็ค 1', when: 'ก่อน 10 ม.ค.', n: 30 },
  { quiz: 'mock-1', short: 'จำลอง 1', when: '30–31 ม.ค.', n: 20 },
  { quiz: 'ready-2', short: 'เช็ค 2', when: 'ก่อน 7 ก.พ.', n: 30 },
  { quiz: 'mock-2', short: 'จำลอง 2', when: '15 ก.พ.', n: 20 },
];

/** Review pack per topic. `spare` is offered until the pack's own page is online (checked when the tab opens). */
export const PACKS: Record<string, { href: string; title: string; block: string; spare?: { href: string; title: string } }> = {
  'ความร้อน': { href: '/class/rvheat/', title: 'ชุดทบทวนความร้อน', block: 'สรุปคาบ 2' },
  'แรงและการเคลื่อนที่': { href: '/class/rvforce/', title: 'ชุดทบทวนแรงและการเคลื่อนที่', block: 'สรุปคาบ 1' },
  'ความดันและแรงพยุง': { href: '/class/rvfluid/', title: 'ชุดทบทวนความดันและแรงพยุง', block: 'สรุปคาบ 2', spare: { href: '/class/cb2h/', title: 'ชีทแรงลอยตัว' } },
  'โมเมนต์และเครื่องกล': { href: '/class/rvmach/', title: 'ชุดทบทวนโมเมนต์และเครื่องกล', block: 'สรุปคาบ 1' },
  'งานและพลังงาน': { href: '/class/rvwork/', title: 'ชุดทบทวนงานและพลังงาน', block: 'สรุปคาบ 1' },
  'ไฟฟ้า': { href: '/class/rvelec/', title: 'ชุดทบทวนไฟฟ้า', block: 'สรุปคาบ 2', spare: { href: '/class/el2/', title: 'การบ้านไฟฟ้า คาบ 2' } },
  'คลื่นและแสง': { href: '/class/rvwave/', title: 'ชุดทบทวนคลื่นและแสง', block: 'สรุปคาบ 2' },
};
export const TOPICS = Object.keys(PACKS);

/** Goal 4: every topic at level 2 of the central bank (/qbank/) by this day, and this many topics at level 3 (editable per student) */
const LEVEL_BY = '14 ก.พ.';
const LEVEL_END = Date.parse('2027-02-15T00:00:00+07:00');
export const DEEP = 4;
export const LEVELS = ['ยังไม่ถึงปูพื้น', 'ปูพื้นแล้ว', 'ทำโจทย์ได้', 'วิเคราะห์ลึกได้'];
/** What bank.ts found for one student. topics null: not matched to a student of the bank */
export type Levels = { state: 'loading' | 'error' | 'ok'; topics: Record<string, { lv: number | null; review: boolean; deep: boolean }> | null; at: number; roster: { sid: string; name: string }[]; sid: string };

const SPEED = 90; // seconds per question
const LIMIT = 30 * 60; // mock 2, whole paper

export type Item = { no: number; topic: string; skill: string; ok: boolean; blank: boolean };
/** One sent test, already graded. `i` = its place in the page's result list (opens the question view). */
export type Result = { quiz: string; name: string; at: number; secs: number; items: Item[]; i: number };
export type Person = { key: string; name: string; by: Record<string, Result>; sent: Record<string, number> };
/** deep = level-3 topics wanted in goal 4; bank = the student's id in the central bank, when the teacher picked one */
export type Saved = { target?: number; note?: string; deep?: number; bank?: string };
export type State = { v: 1; people: Record<string, Saved>; roster: string[]; alias: Record<string, string>; hidden: string[] };
export const emptyState = (): State => ({ v: 1, people: {}, roster: [], alias: {}, hidden: [] });

export const nameKey = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- numbers ----------
export const pct = (items: Item[]) => (items.length ? (100 * items.filter((x) => x.ok).length) / items.length : null);
export const topicPct = (r: Result | undefined, topic: string) => (r ? pct(r.items.filter((x) => x.topic === topic)) : null);
const band = (p: number) => (p >= 75 ? 'good' : p >= 50 ? 'mid' : 'low');
/** Mock 2 target: starting score + 20, to the nearest 5, never under 60 or over 85 */
export const autoTarget = (base: number) => Math.min(85, Math.max(60, Math.round((base + 20) / 5) * 5));
export const topicTarget = (base: number) => Math.min(100, Math.max(50, base + 25));
export const latest = (p: Person) => [...STAGES].reverse().map((s) => p.by[s.quiz]).find(Boolean);

/** The two weakest topics of a test. Ties: lower over all the student's tests, then the topic with more questions. */
export function weakest(p: Person, r: Result, count = 2) {
  const all = Object.values(p.by).flatMap((x) => x.items);
  return TOPICS.map((topic) => ({
    topic,
    now: topicPct(r, topic),
    over: pct(all.filter((x) => x.topic === topic)) ?? 0,
    n: r.items.filter((x) => x.topic === topic).length,
  })).filter((x) => x.now !== null && x.now < 100)
    .sort((a, b) => a.now! - b.now! || a.over - b.over || b.n - a.n)
    .slice(0, count) as { topic: string; now: number }[];
}

/** Skills of a topic still wrong the last time the student met them */
export function missedSkills(p: Person, topic: string) {
  const seen = new Map<string, boolean>();
  for (const s of [...STAGES].reverse())
    for (const x of p.by[s.quiz]?.items ?? []) if (x.topic === topic && !seen.has(x.skill)) seen.set(x.skill, x.ok);
  return [...seen].filter(([, ok]) => !ok).map(([k]) => k);
}

/** Below level 2 in the bank first, then topics due for review, then the rest. Without bank results everything ties. */
const bankRank = (lv: Levels | undefined, topic: string) => {
  const x = lv?.topics && Object.values(lv.topics).some((y) => y.lv) ? lv.topics[topic] : undefined;
  return !x || x.lv === null || x.lv < 2 ? 0 : x.review ? 1 : 2;
};

/** The two topics to repair now, from the newest test. Used on screen, on the printed sheet and in the class of 15 Feb. */
export function repairs(p: Person, lv?: Levels) {
  const last = latest(p);
  return last ? weakest(p, last, TOPICS.length).sort((a, b) => bankRank(lv, a.topic) - bankRank(lv, b.topic)).slice(0, 2) : [];
}

/** One entry per student. The newest send of each test counts, as in the per-topic summary. */
export function people(results: Result[], st: State): Person[] {
  const out = new Map<string, Person>();
  const get = (raw: string) => {
    const k = nameKey(raw), key = st.alias[k] ?? k;
    if (!out.has(key)) out.set(key, { key, name: raw.trim(), by: {}, sent: {} });
    const p = out.get(key)!;
    if (k === key) p.name = raw.trim();
    return p;
  };
  st.roster.forEach(get);
  for (const r of [...results].sort((a, b) => a.at - b.at)) {
    if (!STAGES.some((s) => s.quiz === r.quiz) || !nameKey(r.name)) continue;
    const p = get(r.name);
    p.by[r.quiz] = r;
    p.sent[r.quiz] = (p.sent[r.quiz] ?? 0) + 1;
  }
  return [...out.values()].filter((p) => !st.hidden.includes(p.key)).sort((a, b) => a.name.localeCompare(b.name, 'th'));
}

export type Goal = { title: string; state: 'done' | 'miss' | 'wait'; text: string };
/** Goal 4, measured by the central bank */
function levelGoal(saved: Saved | undefined, lv?: Levels): Goal {
  const deep = saved?.deep ?? DEEP;
  const title = `ระดับในคลังโจทย์กลาง ทุกหัวข้อถึง “ทำโจทย์ได้” ภายใน ${LEVEL_BY} และ “วิเคราะห์ลึกได้” ${deep} หัวข้อ`;
  if (!lv || lv.state === 'loading') return { title, state: 'wait', text: 'กำลังอ่านจากคลังโจทย์กลาง…' };
  if (lv.state === 'error') return { title, state: 'wait', text: 'อ่านคลังโจทย์กลางไม่ได้ ดูระดับในคลังโดยตรงได้' };
  if (!lv.roster.length) return { title, state: 'wait', text: 'ยังไม่มีรายชื่อน้องในคลังโจทย์กลาง เพิ่มชื่อเล่นที่แท็บตั้งค่าของคลังก่อน' };
  if (!lv.topics) return { title, state: 'wait', text: 'ยังไม่รู้ว่าเป็นน้องคนไหนในคลัง เลือกชื่อด้านล่าง' };
  const all = Object.entries(lv.topics), have = all.filter(([, x]) => x.lv !== null), out = all.filter(([, x]) => x.lv === null).map(([t]) => t);
  const two = have.filter(([, x]) => x.lv! >= 2).length, three = have.filter(([, x]) => x.lv! >= 3).length, can = have.filter(([, x]) => x.deep).length;
  return { title, state: two === all.length && three >= deep ? 'done' : Date.now() < LEVEL_END ? 'wait' : 'miss',
    text: [`ทำโจทย์ได้ ${two}/${all.length} หัวข้อ`, `วิเคราะห์ลึกได้ ${three}/${deep}`,
      ...(can < deep ? [`ตอนนี้คลังมีข้อยากพอให้ขึ้นระดับลึกแค่ ${can} หัวข้อ`] : []),
      ...(out.length ? [`ยังไม่อยู่ในคลัง: ${out.join(', ')}`] : [])].join(' · ') };
}

/** Goals 1-3 are measured by check 2 and mock 2, goal 4 by the central bank */
export function goals(p: Person, saved: Saved | undefined, lv?: Levels): { base: number | null; auto: number | null; target: number | null; list: Goal[] } {
  const r1 = p.by['ready-1'], r2 = p.by['ready-2'], m2 = p.by['mock-2'];
  const base = r1 ? pct(r1.items) : null;
  const auto = base === null ? null : autoTarget(base);
  const target = saved?.target ?? auto;
  const R = Math.round;
  const list: Goal[] = [];

  const last = latest(p);
  if (target === null) list.push({ title: 'คะแนนรวม', state: 'wait', text: 'ตั้งเป้าให้อัตโนมัติเมื่อส่งเช็ค 1' });
  else if (m2) {
    const s = pct(m2.items)!;
    list.push({ title: `คะแนนรวม จำลอง 2 ได้ ${target}% ขึ้นไป`, state: s >= target ? 'done' : 'miss', text: `ได้ ${R(s)}%` });
  } else {
    const s = last ? pct(last.items)! : null;
    list.push({ title: `คะแนนรวม จำลอง 2 ได้ ${target}% ขึ้นไป`, state: 'wait',
      text: s === null ? 'ยังไม่มีผล' : s >= target ? `ล่าสุด ${R(s)}% ถึงระดับเป้าแล้ว` : `ล่าสุด ${R(s)}% ขาดอีก ${Math.ceil(target - s)} จุด` });
  }

  if (!r1) list.push({ title: 'จุดอ่อน', state: 'wait', text: 'เลือกสองหัวข้อที่อ่อนสุดเมื่อส่งเช็ค 1' });
  else {
    const weak = weakest({ ...p, by: { 'ready-1': r1 } }, r1).map((w) => ({ ...w, to: topicTarget(w.now), got: topicPct(r2, w.topic) }));
    const under = r2 ? TOPICS.filter((t) => (topicPct(r2, t) ?? 100) < 50) : [];
    const ok = weak.every((w) => w.got !== null && w.got >= w.to - 1e-9) && !under.length;
    list.push({
      title: 'จุดอ่อน เช็ค 2 ทุกหัวข้อได้ 50% ขึ้นไป และสองหัวข้อนี้ถึงเป้า',
      state: !r2 ? 'wait' : ok ? 'done' : 'miss',
      text: [...weak.map((w) => `${w.topic} ${R(w.now)}% → เป้า ${R(w.to)}%${w.got === null ? '' : ` ได้ ${R(w.got)}%`}`),
        ...(under.length ? [`ยังต่ำกว่า 50%: ${under.join(', ')}`] : [])].join(' · ') || 'เช็ค 1 ได้เต็มทุกหัวข้อ',
    });
  }

  const pace = (r: Result) => `${R(r.secs / r.items.length)} วิ/ข้อ`;
  const skipped = m2 ? m2.items.filter((x) => x.blank).length : 0;
  list.push({
    title: 'ความเร็ว จำลอง 2 ทำครบ 20 ข้อใน 30 นาที',
    state: !m2 ? 'wait' : m2.secs <= LIMIT && !skipped ? 'done' : 'miss',
    text: m2 ? `ใช้ ${Math.ceil(m2.secs / 60)} นาที · ${pace(m2)}${skipped ? ` · ข้าม ${skipped} ข้อ` : ''}` : last ? `ล่าสุด ${pace(last)} (เป้าไม่เกิน ${SPEED})` : 'ยังไม่มีผล',
  });
  list.push(levelGoal(saved, lv));
  return { base, auto, target, list };
}

/** Skills missed by more than half of the students who met them in their own newest test (at least 2 students) */
export function groupMissed(ps: Person[]) {
  const m = new Map<string, { topic: string; skill: string; n: number; who: string[]; at: string[] }>();
  for (const p of ps) {
    const mine = new Map<string, { topic: string; skill: string; ok: boolean; at: string }>();
    const r = latest(p);
    for (const x of r?.items ?? []) {
      const k = `${x.topic}|${x.skill}`;
      mine.set(k, { ...x, ok: x.ok && (mine.get(k)?.ok ?? true), at: `${stageOf(r!).short} ข้อ ${x.no}` });
    }
    for (const [k, x] of mine) {
      const e = m.get(k) ?? { topic: x.topic, skill: x.skill, n: 0, who: [], at: [] };
      e.n++;
      if (!e.at.includes(x.at)) e.at.push(x.at);
      if (!x.ok) e.who.push(p.name);
      m.set(k, e);
    }
  }
  return [...m.values()].filter((e) => e.n >= 2 && e.who.length * 2 > e.n).sort((a, b) => b.who.length / b.n - a.who.length / a.n || b.who.length - a.who.length);
}

// ---------- screens ----------
const cell = (p: number | null, sub = '') => (p === null ? '<td class="none">–</td>' : `<td class="${band(p)}"><b>${Math.round(p)}%</b>${sub ? `<small>${sub}</small>` : ''}</td>`);
const LEGEND = '<p class="hint legend"><span class="good">75% ขึ้นไป</span> <span class="mid">50–74%</span> <span class="low">ต่ำกว่า 50%</span></p>';
const stageOf = (r: Result) => STAGES.find((s) => s.quiz === r.quiz)!;

/** Link to the topic's pack, or to the stand-in while the pack is not online */
export function packLink(topic: string, online: Record<string, boolean>) {
  const k = PACKS[topic];
  if (online[k.href] !== false || !k.spare) return { ...k, late: false };
  return { href: k.spare.href, title: k.spare.title, late: true };
}
const packHtml = (topic: string, online: Record<string, boolean>) => {
  const k = packLink(topic, online);
  return `<a href="${k.href}" target="_blank" rel="noopener">${k.title}</a>${k.late ? ` <small>(ใช้แทนไปก่อน ${PACKS[topic].title}ยังไม่ขึ้นเว็บ)</small>` : ''}`;
};

export function groupHtml(ps: Person[]) {
  const have = ps.filter(latest);
  if (!have.length) return '<p class="hint">ยังไม่มีน้องส่งเช็คความพร้อมหรือข้อสอบจำลอง ตารางจะขึ้นเองเมื่อมีผลแรก</p>';
  const rows = TOPICS.map((topic) => {
    const per = have.map((p) => topicPct(latest(p), topic));
    const real = per.filter((x): x is number => x !== null);
    return { topic, per, avg: real.length ? real.reduce((a, b) => a + b, 0) / real.length : null };
  });
  const missed = groupMissed(have);
  return `<h3>ผลล่าสุดของทุกคน</h3>
    <div class="tablewrap"><table class="topics"><thead><tr><th>หัวข้อ</th><th>เฉลี่ย</th>${have.map((p) => `<th><button type="button" data-p="${esc(p.key)}">${esc(p.name)}</button><small>${stageOf(latest(p)!).short}</small></th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr><th>${r.topic}</th>${cell(r.avg)}${r.per.map((x) => cell(x)).join('')}</tr>`).join('')}</tbody></table></div>${LEGEND}
    <h3>ทักษะที่พลาดเกินครึ่งกลุ่ม</h3>
    ${missed.length ? `<ul class="missed">${missed.map((x) => `<li><b>${esc(x.skill)}</b><span>${x.at.join(', ')} · ${esc(x.topic)} · ทวนใน${PACKS[x.topic]?.block ?? 'คาบสรุป'} · พลาด ${x.who.length}/${x.n} คน: ${x.who.map(esc).join(', ')}</span></li>`).join('')}</ul>`
      : `<p class="hint">${have.length < 2 ? 'ต้องมีผลอย่างน้อย 2 คนก่อน' : 'ไม่มีทักษะที่พลาดเกินครึ่งกลุ่ม'}</p>`}`;
}

const MARK = { done: 'ถึงเป้า', miss: 'ยังไม่ถึง', wait: 'รอวัด' };

/** Link to the bank, this student's level per topic, and the two things the teacher can set for goal 4 */
function bankHtml(saved: Saved | undefined, lv?: Levels) {
  const ok = lv?.state === 'ok' && lv.roster.length > 0;
  return `<h3>ระดับในคลังโจทย์กลาง</h3>
    ${ok && lv.topics ? `<ul class="levels">${Object.entries(lv.topics).map(([t, x]) => `<li><b>${t}</b><span class="${x.lv === null ? '' : x.lv >= 2 ? 'good' : x.lv ? 'mid' : 'low'}">${x.lv === null ? 'ยังไม่อยู่ในคลัง' : LEVELS[x.lv]}${x.review ? ' · ถึงรอบทบทวน' : ''}</span></li>`).join('')}</ul>` : ''}
    <p><a href="/qbank/" target="_blank" rel="noopener">เปิดคลังโจทย์กลาง</a> <small>สั่งการบ้านและดูความก้าวหน้ารายข้อ${ok ? (lv.at ? ` · ผลที่อ่านได้ถึง ${new Date(lv.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })} เปิดคลังเพื่อดึงผลใหม่` : ' · ยังไม่เคยดึงผลจากห้องเรียน เปิดคลังหนึ่งครั้งก่อน') : ''}</small></p>
    <div class="set">${ok ? `<label>ชื่อในคลัง <select id="gBank"><option value="">ให้ระบบหาเอง</option>${lv.roster.map((s) => `<option value="${esc(s.sid)}"${(saved?.bank ?? lv.sid) === s.sid ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
      <label>เป้าจำนวนหัวข้อระดับลึก <input id="gDeep" type="number" inputmode="numeric" min="0" max="8" value="${saved?.deep ?? DEEP}"></label></div>`;
}

export function personHtml(p: Person, saved: Saved | undefined, online: Record<string, boolean>, lv?: Levels) {
  const g = goals(p, saved, lv);
  const last = latest(p);
  const fix = repairs(p, lv);
  const col = (f: (r: Result, quiz: string) => string) => STAGES.map((s) => (p.by[s.quiz] ? f(p.by[s.quiz], s.quiz) : '<td class="none">–</td>')).join('');
  const diff = (s: number) => { const d = Math.round(s - g.target!); return d >= 0 ? `+${d}` : `−${-d}`; };
  return `<h2>${esc(p.name)}</h2>
    <div class="target"><label for="gTarget">เป้าข้อสอบจำลองชุด 2</label>
      <span><input id="gTarget" type="number" inputmode="numeric" min="0" max="100" step="5" value="${g.target ?? ''}" placeholder="–"> %</span>
      <small>${g.auto === null ? 'ระบบจะตั้งให้เมื่อส่งเช็ค 1 หรือใส่เองได้เลย' : saved?.target !== undefined && saved.target !== g.auto ? `แก้เองแล้ว ระบบตั้งไว้ ${g.auto}% <button type="button" class="link" id="gAuto">ใช้ค่าของระบบ</button>` : `ตั้งจากเช็ค 1 (${Math.round(g.base!)}%) แก้ได้`}</small></div>
    <ul class="goals">${g.list.map((x) => `<li class="${x.state}"><b>${x.title}</b><em>${MARK[x.state]}</em><span>${x.text}</span></li>`).join('')}</ul>
    <h3>งานซ่อมสัปดาห์นี้</h3>
    ${!last ? '<p class="hint">ยังไม่มีผล ให้เริ่มจาก<a href="/check/ready/" target="_blank" rel="noopener">เช็คความพร้อมชุด 1</a></p>'
      : fix.length ? `<ol class="fix">${fix.map((w) => {
        const sk = missedSkills(p, w.topic);
        return `<li><b>${w.topic}</b> ${Math.round(w.now)}% · ${packHtml(w.topic, online)}${sk.length ? `<span>ยังพลาด: ${sk.map(esc).join(', ')}</span>` : ''}</li>`;
      }).join('')}</ol><button type="button" class="ghost" id="gPrint">พิมพ์ใบซ่อม</button>` : '<p>ได้เต็มทุกหัวข้อแล้ว</p>'}
    ${bankHtml(saved, lv)}
    <h3>ความคืบหน้า</h3>
    <div class="tablewrap"><table class="topics"><thead><tr><th>หัวข้อ</th>${STAGES.map((s) => `<th>${p.by[s.quiz] ? `<button type="button" data-i="${p.by[s.quiz].i}">${s.short}</button>` : s.short}<small>${s.when}</small></th>`).join('')}</tr></thead>
    <tbody>${TOPICS.map((t) => `<tr><th>${t}</th>${col((r) => { const it = r.items.filter((x) => x.topic === t); return cell(pct(it), `${it.filter((x) => x.ok).length}/${it.length}`); })}</tr>`).join('')}</tbody>
    <tfoot><tr><th>รวม</th>${col((r) => cell(pct(r.items), `${r.items.filter((x) => x.ok).length}/${r.items.length}`))}</tr>
      ${g.target === null ? '' : `<tr><th>เทียบเป้า ${g.target}%</th>${col((r) => `<td>${diff(pct(r.items)!)}</td>`)}</tr>`}
      <tr><th>วินาทีต่อข้อ</th>${col((r) => `<td>${Math.round(r.secs / r.items.length)}</td>`)}</tr></tfoot></table></div>${LEGEND}
    <p class="hint">แตะชื่อชุดเพื่อดูรายข้อ${Object.values(p.sent).some((n) => n > 1) ? ` · ส่งซ้ำ นับครั้งล่าสุด: ${STAGES.filter((s) => p.sent[s.quiz] > 1).map((s) => `${s.short} ${p.sent[s.quiz]} ครั้ง`).join(', ')}` : ''}</p>
    <label for="gNote">บันทึกส่วนตัว</label>
    <textarea id="gNote" rows="4">${esc(saved?.note ?? '')}</textarea>
    <p class="hint" id="gSaved" role="status">เป้าที่แก้และบันทึกเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น</p>`;
}

/** Print-only repair sheet: topics, packs and missed skills. Never the private note. */
export function repairHtml(p: Person, online: Record<string, boolean>, lv?: Levels) {
  const last = latest(p)!;
  return `<h1>ใบซ่อม · ${esc(p.name)}</h1><p>จากผล${stageOf(last).short} · ${new Date(last.at).toLocaleDateString('th-TH', { dateStyle: 'long' })}</p>
    ${repairs(p, lv).map((w, i) => {
      const k = packLink(w.topic, online);
      return `<h2>${i + 1}. ${w.topic} (${Math.round(w.now)}%)</h2><p>ทำ: ${k.title} · scitem.net${k.href}</p><ul>${missedSkills(p, w.topic).map((s) => `<li>☐ ${esc(s)}</li>`).join('')}</ul>`;
    }).join('')}`;
}

/** Names: join two spellings of one student, hide test sends, add a student who has not sent anything */
export function namesHtml(results: Result[], st: State) {
  const raw = new Map<string, string>();
  st.roster.forEach((n) => raw.set(nameKey(n), n));
  results.forEach((r) => nameKey(r.name) && raw.set(nameKey(r.name), r.name.trim()));
  const mains = [...raw].filter(([k]) => !st.alias[k] && !st.hidden.includes(k));
  return `<ul class="names">${[...raw].map(([k, n]) => `<li><b>${esc(n)}</b><select data-name="${esc(k)}" aria-label="จัดการชื่อ ${esc(n)}">
      <option value="">แสดง</option>
      ${mains.filter(([m]) => m !== k).map(([m, mn]) => `<option value="=${esc(m)}"${st.alias[k] === m ? ' selected' : ''}>คนเดียวกับ ${esc(mn)}</option>`).join('')}
      <option value="-"${st.hidden.includes(k) ? ' selected' : ''}>ซ่อน</option></select></li>`).join('')}</ul>`;
}

/** Change what one spelling means: '' = its own student, '-' = hidden, '=key' = the same student as key */
export function setName(st: State, k: string, v: string) {
  st.hidden = st.hidden.filter((x) => x !== k);
  delete st.alias[k];
  if (v === '-') st.hidden.push(k);
  if (v.startsWith('=')) {
    const to = v.slice(1);
    for (const a of Object.keys(st.alias)) if (st.alias[a] === k) st.alias[a] = to;
    st.alias[k] = to;
    if (st.people[k]) st.people[to] = joinSaved(st.people[to], st.people[k]);
    delete st.people[k];
  }
}

// Two different notes are both kept; the first target wins
const joinSaved = (a: Saved | undefined, b: Saved): Saved => {
  const note = [...new Set([a?.note, b.note].filter(Boolean))].join('\n');
  const target = a?.target ?? b.target;
  const deep = a?.deep ?? b.deep, bank = a?.bank ?? b.bank;
  return { ...(target === undefined ? {} : { target }), ...(note ? { note } : {}), ...(deep === undefined ? {} : { deep }), ...(bank ? { bank } : {}) };
};

/** Backup file into the current state: the file's targets win, no note is lost */
export function mergeState(cur: State, file: State): State {
  const people = { ...cur.people };
  for (const [k, s] of Object.entries(file.people)) people[k] = joinSaved(s, people[k] ?? {});
  const seen = new Set<string>();
  return { v: 1, people, alias: { ...cur.alias, ...file.alias }, hidden: [...new Set([...cur.hidden, ...file.hidden])],
    roster: [...cur.roster, ...file.roster].filter((n) => !seen.has(nameKey(n)) && !!seen.add(nameKey(n))) };
}
