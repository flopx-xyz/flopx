// What a circuit written in OpenQASM asks of a machine: qubits, one-qubit gates, two-qubit gates.
// One file for the page (the circuit is counted in the browser and sent nowhere) and for the Worker
// (POST /v1/quantum/circuit). No dependencies. Counts the circuit as written: it is not compiled to any machine.

export const QASM_MAX = 200_000; // characters
const GATE_MAX = 1e9;

/** Three-qubit gates with a textbook breakdown: [one-qubit gates, two-qubit gates]. */
export const THREE = {
  ccx: [9, 6], // Toffoli: 6 CX, 2 H, 7 T or T-dagger
  ccz: [7, 6], // the same without the two H
  cswap: [9, 8], // Fredkin: a Toffoli between two CX
};

/** Statements that are not gates. */
const SKIP = new Set(["openqasm", "include", "creg", "bit", "measure", "reset", "barrier", "delay", "gphase", "opaque", "id",
  "int", "uint", "float", "angle", "bool", "const", "input", "output", "let", "pragma", "defcalgrammar", "extern", "return",
  "break", "continue", "end", "stretch", "duration", "complex", "array"]);
const ONCE = { for: "a loop is counted once, not once per pass", while: "a loop is counted once, not once per pass",
  if: "both branches of an if are counted", else: "both branches of an if are counted", switch: "every case of a switch is counted" };
const DROP = { def: "subroutines (def) are not expanded", defcal: null, cal: null };

/** Cut the text into statements. A block in braces stays with the words before it. */
function split(src) {
  const out = [];
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === ";") { const head = src.slice(start, i).trim(); if (head) out.push({ head, body: null }); start = i + 1; }
    else if (c === "{") {
      let depth = 1, j = i + 1;
      for (; j < src.length && depth; j++) { if (src[j] === "{") depth++; else if (src[j] === "}") depth--; }
      if (depth) throw new Error("a { is never closed");
      out.push({ head: src.slice(start, i).trim(), body: src.slice(i + 1, j - 1) });
      i = j - 1; start = j;
    } else if (c === "}") throw new Error("a } has no opening {");
  }
  const tail = src.slice(start).trim();
  if (tail) out.push({ head: tail, body: null });
  return out;
}

/** Split on commas that are not inside brackets. */
function commas(s) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if ("([{".includes(s[i])) depth++; else if (")]}".includes(s[i])) depth--;
    else if (s[i] === "," && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  const last = s.slice(from).trim();
  if (last) out.push(last);
  return out;
}

/**
 * Count a circuit.
 * @param {string} text  OpenQASM 2 or 3
 * @returns {{version:string|null, qubits:number|null, gates1q:number, gates2q:number, expanded:Record<string, number>, unknown:string[], warnings:string[]}}
 * expanded = three-qubit gates broken down by THREE, with how many of each; unknown = gates on three or more qubits
 * that the text does not define and THREE does not know: they are not counted.
 * @throws {Error} if the text is empty, too long or its braces do not match
 */
export function countQasm(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("no circuit: send OpenQASM text");
  if (text.length > QASM_MAX) throw new Error(`circuit too long: ${QASM_MAX} characters at most`);
  const src = text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
  const version = /\bOPENQASM\s+(\d+(?:\.\d+)?)/.exec(src)?.[1] ?? null;
  const regs = new Map(), defs = new Map(), expanded = {}, unknown = new Set(), warnings = new Set();
  let physical = -1;

  /** One statement that may be a gate. regsNow = null inside a gate definition, where every argument is one qubit. */
  const gate = (headIn, regsNow, depth) => {
    let head = headIn.replace(/^if\s*\((?:[^()]|\([^()]*\))*\)\s*/, ""); // OpenQASM 2: if (c == 1) x q[0]
    for (let m; (m = /^(?:inv|pow\s*\((?:[^()]|\([^()]*\))*\)|(?:neg)?ctrl(?:\s*\(\s*\d+\s*\))?)\s*@\s*/.exec(head)); head = head.slice(m[0].length)) {
      if (!m[0].startsWith("inv")) warnings.add("a gate with ctrl @ or pow @ is counted by the qubits it touches, as one gate");
    }
    if (!head || head.includes("=") || head.includes("->")) return [0, 0]; // an assignment or a measurement
    const nm = /^([A-Za-z_]\w*)\s*/.exec(head);
    if (!nm) return [0, 0];
    const name = nm[1], low = name.toLowerCase();
    let rest = head.slice(nm[0].length);
    if (SKIP.has(low) && !defs.has(name)) return [0, 0];
    if (rest[0] === "(") { // the gate's parameters
      let d = 1, j = 1;
      for (; j < rest.length && d; j++) { if (rest[j] === "(") d++; else if (rest[j] === ")") d--; }
      rest = rest.slice(j).trim();
    }
    const args = commas(rest);
    if (!args.length) return [0, 0];
    let times = 1;
    for (const a of args) {
      const m = /^(\$?\w+)\s*(?:\[([^\]]*)\])?$/.exec(a);
      if (!m) continue;
      if (m[1][0] === "$") physical = Math.max(physical, Number(m[1].slice(1)) || 0);
      if (m[2] == null) { const size = regsNow?.get(m[1]); if (size > 1) times = Math.max(times, size); } // a whole register: the gate is applied to each qubit
      else if (m[2].includes(":")) { const [a0, b0] = m[2].split(":").map((x) => parseInt(x, 10)); if (b0 >= a0) times = Math.max(times, b0 - a0 + 1); }
    }
    const def = defs.get(name);
    let one = 0, two = 0;
    if (def) [one, two] = defCount(def, depth + 1);
    else if (args.length === 1) one = 1;
    else if (args.length === 2) two = 1;
    else if (THREE[low]) { [one, two] = THREE[low]; expanded[low] = (expanded[low] ?? 0) + times; }
    else { unknown.add(name); return [0, 0]; }
    return [one * times, two * times];
  };

  const block = (items, regsNow, depth) => {
    let one = 0, two = 0;
    for (const it of items) {
      const word = /^[A-Za-z_]\w*/.exec(it.head)?.[0] ?? "";
      let a = 0, b = 0;
      if (it.body != null) {
        if (word === "gate") continue; // read before anything is counted
        if (word in DROP) { if (DROP[word]) warnings.add(DROP[word]); continue; }
        if (ONCE[word]) warnings.add(ONCE[word]);
        [a, b] = block(split(it.body), regsNow, depth);
      } else [a, b] = gate(it.head, regsNow, depth);
      one += a; two += b;
      if (one + two > GATE_MAX) throw new Error("more than a billion gates: too many to count");
    }
    return [one, two];
  };

  const defCount = (def, depth) => {
    if (def.count) return def.count;
    if (depth > 60) throw new Error("gate definitions nest too deep or call themselves");
    return (def.count = block(split(def.body), null, depth));
  };

  const items = split(src);
  for (const it of items) { // registers and gate definitions first: a gate may be used above the line that defines it
    if (it.body != null) {
      const m = /^gate\s+([A-Za-z_]\w*)/.exec(it.head);
      if (m) defs.set(m[1], { body: it.body, count: null });
      continue;
    }
    const q2 = /^qreg\s+(\w+)\s*\[\s*(\w+)\s*\]$/.exec(it.head), q3 = /^qubit\s*(?:\[\s*(\w+)\s*\])?\s+(\w+)$/.exec(it.head);
    if (!q2 && !q3) continue;
    const name = q2 ? q2[1] : q3[2], raw = q2 ? q2[2] : q3[1] ?? "1", size = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!(size >= 1)) { warnings.add(`the size of register ${name} is not a plain number: read as 1 qubit`); regs.set(name, 1); }
    else regs.set(name, size);
  }
  const [gates1q, gates2q] = block(items.filter((it) => !/^(?:qreg|qubit)\b/.test(it.head)), regs, 0);
  let qubits = 0;
  for (const v of regs.values()) qubits += v;
  if (!qubits && physical >= 0) qubits = physical + 1;
  return { version, qubits: qubits || null, gates1q, gates2q, expanded, unknown: [...unknown], warnings: [...warnings] };
}
