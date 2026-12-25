// Understanding gates on the teacher page: who passed which level, who needs the teacher. No names or answers in this file.
import { nameKey, type State } from './goals';

/** Stored with each gate set in the encrypted keys. `unlock` opens level 2 for a student who has not passed level 1. */
export type GateInfo = { id: string; title: string; level: number; name: string; set: string; pass: number; unlock: string };
export type GateTry = { i: number; name: string; at: number; gate: GateInfo; ok: boolean[] };

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A set counts once: the first send. Passed = any set reached the mark. Two or more fails in a row, not passed = "repair with the teacher". */
export function levelOf(tries: GateTry[]) {
  const first = new Map<string, GateTry>();
  for (const t of [...tries].sort((a, b) => a.at - b.at)) if (!first.has(t.gate.set)) first.set(t.gate.set, t);
  const list = [...first.values()], good = (t: GateTry) => t.ok.filter(Boolean).length >= t.gate.pass;
  const passed = list.find(good);
  return { list, passed, call: !passed && list.length >= 2 };
}

export function gateHtml(all: GateTry[], state?: State) {
  const alias = (raw: string) => { const k = nameKey(raw); return state?.alias[k] ?? k; };
  return [...new Set(all.map((t) => t.gate.id))].map((id) => {
    const mine = all.filter((t) => t.gate.id === id && !state?.hidden.includes(alias(t.name)));
    if (!mine.length) return '';
    const g = mine[0].gate, who = new Map<string, GateTry[]>();
    for (const t of mine) who.set(alias(t.name), [...(who.get(alias(t.name)) ?? []), t]);
    const people = [...who.entries()].map(([k, ts]) => ({
      name: ts.find((t) => nameKey(t.name) === k)?.name ?? ts[0].name,
      lv: [1, 2].map((n) => levelOf(ts.filter((t) => t.gate.level === n))),
    })).sort((a, b) => a.name.localeCompare(b.name, 'th'));
    const cell = ({ list, passed, call }: ReturnType<typeof levelOf>) => {
      if (!list.length) return '<td class="none">ยังไม่ทำ</td>';
      return `<td class="${passed ? 'good' : call ? 'low' : 'mid'}">${passed ? `ผ่าน<small>ครั้งที่ ${list.indexOf(passed) + 1}</small>` : call ? 'ซ่อมกับครู' : 'ยังไม่ผ่าน'}
        <div>${list.map((t) => `<button type="button" class="try" data-i="${t.i}">ชุด ${t.gate.set} ${t.ok.filter(Boolean).length}/${t.ok.length}</button>`).join('')}</div></td>`;
    };
    const call = people.flatMap((p) => p.lv.map((l, k) => ({ p, l, k })).filter((x) => x.l.call));
    const missed = ({ list }: ReturnType<typeof levelOf>) => list.at(-1)!.ok.map((ok, k) => (ok ? 0 : k + 1)).filter(Boolean).join(', ');
    return `<section class="gate"><h3>ด่าน ${esc(g.title)} <span class="cnt">${people.length} คน</span></h3>
      ${call.length ? `<p class="call">ต้องซ่อมกับครู: ${call.map(({ p, l, k }) => `${esc(p.name)} (ระดับ ${k + 1} พลาดข้อ ${missed(l)})`).join(', ')}</p>` : ''}
      <div class="tablewrap"><table class="topics"><thead><tr><th>ชื่อ</th><th>ระดับ 1 พื้นฐาน</th><th>ระดับ 2 ทำโจทย์ได้</th></tr></thead>
      <tbody>${people.map((p) => `<tr><th>${esc(p.name)}</th>${p.lv.map(cell).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="hint">ผ่านเมื่อถูก ${g.pass} จาก 4 · แตะชุดเพื่อดูคำตอบและเฉลย · ถ้าส่งชุดเดิมซ้ำ นับครั้งแรก</p>
      <button type="button" class="sumbtn" data-unlock="https://scitem.net/gate/${esc(id)}/#open-${esc(g.unlock)}">คัดลอกลิงก์ปลดล็อกระดับ 2</button>
      <p class="hint">ใช้กับน้องที่ยังไม่ผ่านระดับ 1 แต่ครูอยากให้ทำระดับ 2 ก่อน สถานะระดับ 1 จะยังไม่ผ่านเหมือนเดิม</p></section>`;
  }).join('');
}
