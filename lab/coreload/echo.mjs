// painted window on a private display: key press -> character in the window, -> screen update, -> next paint
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { C, G, LIVE, UD, launch, close, sleep, killLab, pct } from './lib.mjs'
const T = await import(`${G}fleet-gate-combined-load-typing.mjs`)
const [arm, tag, flood] = process.argv.slice(2)
await killLab()
fs.rmSync(LIVE, { recursive: true, force: true })
execFileSync('cp', ['-a', '--reflink=auto', `${C}/seed`, LIVE])
fs.rmSync(`${UD}/daemon`, { recursive: true, force: true })
const x = await launch(arm, `${C}/runs/echo.log`)
const { page, app } = x
try {
  await sleep(12000)
  await app.evaluate(({ BrowserWindow }) => {
    if (process.env.DISPLAY !== ':211') {
      throw new Error('wrong display')
    }
    BrowserWindow.getAllWindows().forEach((q) => q.showInactive())
  })
  await sleep(3000)
  const w = await page.evaluate(async () =>
    (
      await window.api.runtime.call({ method: 'worktree.list', params: { limit: 5000 } })
    ).result.worktrees
      .filter((w) => /wt-002\d$/.test(w.path))
      .map((w) => w.id)
  )
  if (flood === 'flood') {
    for (const id of w.slice(0, 6)) {
      await page.evaluate(
        async (id) =>
          window.api.runtime.call({
            method: 'terminal.create',
            params: {
              worktree: `id:${id}`,
              clientMutationId: crypto.randomUUID(),
              command: 'while :; do date; sleep 0.02; done',
              presentation: 'background'
            }
          }),
        id
      )
    }
  }
  const c = await T.showCleanTerminal(page, w.at(-1))
  await sleep(1000)
  await page.evaluate((id) => {
    const L = (window.__lab = { keys: [], paints: [] })
    let k = null
    addEventListener(
      'keydown',
      (e) => {
        if (e.key.length === 1) {
          k = { t: e.timeStamp, ch: e.key }
        }
      },
      true
    )
    window.api.pty.onData((p) => {
      if (k && !k.data && p.id === id && p.data.includes(k.ch)) {
        k.data = performance.now() - k.t
      }
    })
    new MutationObserver(() => {
      if (k?.data && !k.screen) {
        k.screen = performance.now() - k.t
        L.keys.push(k)
        k = null
      }
    }).observe(document.querySelector('.xterm-screen') ?? document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true
    })
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => {
        if (e.name === 'keydown') {
          L.paints.push(e.duration)
        }
      })
    ).observe({ type: 'event', durationThreshold: 16, buffered: false })
  }, c.ptyId)
  for (let i = 0; i < 150; i++) {
    await page.keyboard.press(String.fromCharCode(97 + (i % 26)))
    await sleep(90 + (i % 7) * 5)
  }
  await sleep(1000)
  const r = await page.evaluate(() => window.__lab),
    q = (a) => ({ p50: +pct(a, 50)?.toFixed(1), p95: +pct(a, 95)?.toFixed(1), n: a.length })
  const o = {
    arm,
    tag,
    flood: flood ?? 'quiet',
    arrive: q(r.keys.map((k) => k.data)),
    screen: q(r.keys.map((k) => k.screen)),
    nextPaintOver16: q(r.paints),
    load: fs.readFileSync('/proc/loadavg', 'utf8').slice(0, 5)
  }
  console.log(JSON.stringify(o))
  fs.appendFileSync(`${C}/runs/echo.jsonl`, `${JSON.stringify(o)}\n`)
} finally {
  await close(x)
}
