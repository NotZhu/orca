import { tui } from "./tui.ts";
import { Terminal } from "@xterm/headless";

declare const process: { env: Record<string, string | undefined>; resourceUsage(): { maxRSS: number } };
const FP = process.env.FP === "1";
function mix(h: number, s: string): number { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h; }
const plain = "The quick brown fox jumps over the lazy dog 0123456789 abcdefghijkl\r\n";
const color = "\x1b[32m+\x1b[0m \x1b[1;34msrc/main\x1b[0m/\x1b[36mindex.ts\x1b[0m:\x1b[33m42\x1b[0m \x1b[38;5;208mwarn\x1b[0m value is \x1b[38;2;10;200;30mok\x1b[0m\r\n";
const wide = "build 完成 ✓ 測試 passed in 12ms — naïve café 日本語 output here\r\n";
const long = "compiling module src/main/daemon/session output handler resolved warning unused variable in function ".repeat(80) + "\r\n";
const redraw = Array.from({ length: 40 }, (_, i) => `\x1b[${i + 1};1H\x1b[38;2;${i};120;90mcompiling module src/main/daemon/session output handler resolved\x1b[K`).join("");
const work: Record<string, string> = { plain, color, wide, tui, long, redraw };
const SIZE = 4 * 1024 * 1024;
async function run(line: string, keep: boolean): Promise<{ ms: number; hash: string }> {
  const term = new Terminal({ cols: 120, rows: 40, scrollback: 5000, allowProposedApi: true });
  if (FP) (term as unknown as { _core: { _inputHandler: { enableGroundRun(): void } } })._core._inputHandler.enableGroundRun();
  const chunk = line.repeat(Math.ceil(65536 / line.length));
  const n = Math.ceil(SIZE / chunk.length);
  const t = performance.now();
  for (let i = 0; i < n; i++) await new Promise<void>((r) => term.write(chunk, r));
  const ms = performance.now() - t;
  let hash = "";
  if (keep) {
    let h = 2166136261; const b = term.buffer.active;
    for (let y = 0; y < b.length; y++) {
      const l = b.getLine(y)!;
      for (let x = 0; x < 120; x++) { const c = l.getCell(x)!; h = mix(h, `${c.getChars()}|${c.getWidth()}|${c.getFgColor()}|${c.getBgColor()}|${c.isBold()};`); }
    }
    h = mix(h, `${b.cursorX},${b.cursorY}`); hash = (h >>> 0).toString(16);
  }
  term.dispose();
  return { ms, hash };
}
const out: Record<string, unknown> = {};
for (const k of ["plain", "color", "wide", "tui", "long", "redraw"]) {
  const first = await run(work[k]!, true); const ms: number[] = [];
  for (let i = 0; i < 7; i++) ms.push((await run(work[k]!, false)).ms);
  ms.sort((a, b) => a - b);
  out[k] = { first: first.ms, warm: ms[3], hash: first.hash };
}
console.log(JSON.stringify({ ...out, peakMB: Math.round(process.resourceUsage().maxRSS / 1024) }));
