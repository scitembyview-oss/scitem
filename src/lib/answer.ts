// Reading and comparing typed number answers. Shared by the teacher page and the gate pages, so both always agree.

// Reads what students type: "6 N", "20,000", "2x10^4", "0.5", "3/2", "2√10", "20π²", "√(3)". Returns NaN if it can't.
export function evalAns(raw: string): number {
  let s = raw.replace(/[,\s]/g, '').replace(/[−–]/g, '-').replace(/[×xX]/g, '*').replace(/\^2|²/g, '^2');
  s = (s.match(/^[0-9.+\-*/^()√π]+/)?.[0] ?? '').replace(/[+\-*/^(√]+$/, ''); // drop units like "N" or "m/s"
  let i = 0;
  const peek = () => s[i];
  const num = (): number => {
    const m = s.slice(i).match(/^\d*\.?\d+/);
    if (!m) return NaN;
    i += m[0].length;
    return Number(m[0]);
  };
  const primary = (): number => {
    const c = peek();
    if (c === 'π') { i++; return Math.PI; }
    if (c === '√') { i++; return Math.sqrt(power()); }
    if (c === '(') { i++; const v = expr(); if (peek() === ')') i++; return v; }
    return num();
  };
  const power = (): number => {
    const b = primary();
    if (peek() === '^') { i++; return b ** unary(); }
    return b;
  };
  const unary = (): number => (peek() === '-' ? (i++, -unary()) : power());
  const term = (): number => {
    let v = unary();
    for (;;) {
      const c = peek();
      if (c === '*') { i++; v *= unary(); }
      else if (c === '/') { i++; v /= unary(); }
      else if (c && /[\dπ√(.]/.test(c)) v *= power(); // 2√10, 20π², 2(3)
      else return v;
    }
  };
  const expr = (): number => {
    let v = term();
    while (peek() === '+' || peek() === '-') v = s[i++] === '+' ? v + term() : v - term();
    return v;
  };
  if (!s) return NaN;
  const v = expr();
  return i === s.length ? v : NaN;
}
// Equal within 0.5%, so 2√10 = √40 = 6.32 all count
export const same = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 0.005 * Math.max(Math.abs(b), 1e-9);

/** Gate answers: every box to 2 decimals ("4/5" = "0.80" = "0.8 A"). '' if a box is empty or unreadable. Must match canon() in the gate's gen.mjs. */
export function canon(boxes: string[]): string {
  const v = boxes.map((x) => Math.round(evalAns(x) * 100) / 100);
  return v.every(Number.isFinite) ? v.join('|') : '';
}
