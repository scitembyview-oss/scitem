/* Pass rules of the P5 mastery system. Plain functions so the page and the test use the same code.
   row = {at, ok (right on the FIRST try), lv 1-3, kind: "pre" | "twin" | "re" | "hw" | ""}   tick = {ex, re: times, hw: {A1: {ok, at}}} */
(function (root) {
  var DAY = 864e5, BKK = 7 * 36e5;
  function day(t) { return Math.floor((t + BKK) / DAY); }
  function judge0(rows, tick) {
    tick = tick || {}; rows = rows.slice().sort(function (a, b) { return a.at - b.at; });
    var pre = rows.filter(function (r) { return r.kind === "pre"; }), last10 = rows.slice(-10), hard = rows.filter(function (r) { return r.lv === 3; }), hard5 = hard.slice(-5);
    var ok = function (l) { return l.filter(function (r) { return r.ok; }).length; };
    var res = { n: rows.length, last: last10, ok10: ok(last10), hard: ok(hard5), hardN: hard5.length, pre: pre.length, fast: false, st: "none", need: "" };
    if (!rows.length) { res.need = "ทำเช็คก่อนสอน 3 ข้อ"; return res; }
    var re = rows.filter(function (r) { return r.kind === "re"; }), miss = null; re.forEach(function (r) { if (!r.ok) miss = r; });
    var later = miss ? rows.filter(function (r) { return r.at > miss.at; }) : [], best = 0, run = 0;
    later.forEach(function (r) { run = r.ok ? run + 1 : 0; best = Math.max(best, run); });
    var afterPre = pre.length ? rows.filter(function (r) { return r.kind !== "pre" && r.at > pre[pre.length - 1].at; }) : [];
    res.fast = pre.length === 3 && ok(pre) === 3 && afterPre.length - ok(afterPre) < 2 && !miss;
    var pass = (last10.length === 10 && res.ok10 >= 8 && ok(last10.filter(function (r) { return r.lv === 3; })) >= 1) || (res.fast && res.hard >= 4);
    if (miss && best < 3) pass = false;
    res.ex = !!tick.ex;
    var goodRe = re.filter(function (r) { return r.ok && day(r.at) > day(rows[0].at); });
    res.re = miss ? !!(tick.re && tick.re > miss.at) : !!(tick.re || goodRe.length);
    if (pass) {
      res.st = res.ex && res.re ? "done" : "pass";
      res.need = res.st === "done" ? "ทบทวนเดือนละครั้ง" : [res.ex ? "" : "ให้น้องอธิบายด้วยคำตัวเอง", res.re ? "" : "เช็คซ้ำต้นคาบถัดไป"].filter(Boolean).join(" + ");
    } else if (miss && best < 3) { res.st = "fix"; res.need = "เช็คซ้ำแล้วพลาด: ถูกติดกันให้ครบ 3 ข้อ (ตอนนี้ " + run + ")"; }
    else if (res.fast) { res.st = "fast"; res.need = "ข้อยากถูกอีก " + (4 - res.hard) + " ข้อ"; }
    else if (ok(rows) < rows.length) { res.st = "fix"; res.need = last10.length < 10 ? "ทำข้อใหม่อีก " + (10 - last10.length) + " ข้อให้ครบ 10 (ถูกแล้ว " + res.ok10 + ")" : res.ok10 < 8 ? "10 ข้อล่าสุดต้องถูก 8 (ตอนนี้ " + res.ok10 + ")" : "ต้องถูกข้อยากอย่างน้อย 1 ข้อ"; }
    else { res.st = "some"; res.need = pre.length < 3 ? "ทำเช็คก่อนสอนให้ครบ 3 ข้อ" : "ทำข้อใหม่ต่อ"; }
    return res;
  }
  /* homework rows to circle: about 12 questions = 9 for this class's skills, 2 spaced review, 1 explain */
  var ORDER = { weak: ["A1", "A2", "B1", "A3", "B2", "B3"], strong: ["B1", "B2", "B3", "A3", "A2"], done: ["B1", "B2", "B3"] };
  function homework(skills, earlier, st, ticks) {
    var used = function (s, q) { return !!(ticks[s] && ticks[s].hw && ticks[s].hw[q]); }, strong = function (s) { return /fast|pass|done/.test(st[s].st); }, out = [], put = function (s, q, review) { out.push({ s: s, q: q, review: review }); };
    var kind = function (s) { return /pass|done/.test(st[s].st) ? "done" : strong(s) ? "strong" : "weak"; };
    var lists = skills.map(function (s) { return ORDER[kind(s)].filter(function (q) { return !used(s, q); }); }), n = 0, round = 0;
    while (n < 9 && round < 6) { lists.forEach(function (l, i) { if (n < 9 && l[round]) { put(skills[i], l[round]); n++; } }); round++; }
    var old = earlier.filter(function (s) { return skills.indexOf(s) < 0; }).sort(function (a, b) { return strong(a) - strong(b); }), k = 0;
    old.forEach(function (s) { if (k >= 2) return; var q = ORDER[kind(s)].filter(function (x) { return !used(s, x); })[0]; if (q) { put(s, q, true); k++; } });
    var ex = skills.filter(function (s) { return !(ticks[s] && ticks[s].ex); }).sort(function (a, b) { return strong(a) - strong(b); })[0]; if (ex) put(ex, "C");
    return out;
  }
  /* depth 0-4 for the gate and the parent view: 0 not started, 1 building the basics, 2 basics solid (the gate to the next topic),
     3 passed round 1 (hard questions too), 4 mastered (explains it + right again on a later day) */
  function judge(rows, tick) {
    var r = judge0(rows, tick), b = rows.filter(function (x) { return x.lv < 3; }).sort(function (x, y) { return x.at - y.at; }).slice(-5), ok = b.filter(function (x) { return x.ok; }).length;
    r.basic = ok + "/" + b.length;
    r.depth = !r.n ? 0 : r.st === "done" ? 4 : r.st === "pass" ? 3 : /^เช็คซ้ำแล้วพลาด/.test(r.need) ? 1 : r.fast || (b.length >= 3 && ok * 5 >= b.length * 4) ? 2 : 1;
    return r;
  }
  root.RULES = { judge: judge, homework: homework, day: day };
})(typeof window === "undefined" ? globalThis : window);
