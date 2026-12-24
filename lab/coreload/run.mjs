// node run.mjs <label> <arm M|D|Y> [afterMinutes...]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import {
  C,
  G,
  LIVE,
  UD,
  launch,
  close,
  sleep,
  med,
  pct,
  killLab,
  census,
  total,
  names,
  dismissCards
} from './lib.mjs'
const [label, arm, ...after] = process.argv.slice(2),
  R = { label, arm, at: new Date().toISOString(), mem: {}, problems: [], load: [] }
const { createChatBurst, pointClaudeAtStub } = await import(`${G}fleet-gate-launch-burst.mjs`)
const {
  showCleanTerminal,
  installTerminalEchoListener,
  typeIntoFocusedTerminal,
  showCleanChatComposer,
  installComposerEchoListener,
  typeIntoFocusedComposer
} = await import(`${G}fleet-gate-combined-load-typing.mjs`)
const { closeStartupDialogs, pinClassicWorktreeCards } = await import(
  `${G}fleet-gate-scenarios.mjs`
)
const { showChat } = await import(`${G}fleet-gate-app-memory-soak.mjs`)
const SCALE = +(process.env.SCALE || 1),
  TERMS = 16,
  CHATS = 8,
  FRAMES = Math.round(1800 * SCALE),
  STEPS = Math.round(3400 * SCALE),
  IDLE = +(process.env.IDLE_S || 60)
const say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0).padStart(5), ...a)
let T0 = Date.now()
await killLab()
fs.rmSync(LIVE, { recursive: true, force: true })
execFileSync('cp', ['-a', '--reflink=auto', `${C}/seed`, LIVE])
fs.rmSync(`${UD}/daemon`, { recursive: true, force: true })
for (const f of fs.readdirSync(UD)) {
  if (f.startsWith('Singleton')) {
    fs.rmSync(path.join(UD, f), { force: true })
  }
}
for (let w = 1; w <= TERMS; w++) {
  const d = `${C}/corpus/p01/wt/wt-${String(w).padStart(4, '0')}`
  execFileSync('git', ['checkout', '-q', '.'], { cwd: d })
}
fs.rmSync(`${LIVE}/launches.jsonl`, { force: true })
execFileSync('sync')
const x = await launch(arm, `${C}/runs/${label}.log`, {
  LAB_FRAMES: String(FRAMES),
  LAB_STEPS: String(STEPS),
  ...JSON.parse(process.env.EXTRA || '{}')
})
const { app, page, child } = x
T0 = x.t0
R.readyMs = x.readyMs
const lt = setInterval(() => {
  R.load.push([Math.round((Date.now() - T0) / 1000), +os.loadavg()[0].toFixed(2)])
  if (os.loadavg()[0] > 12 && !process.env.NOCAP) {
    console.log('LOAD CAP', os.loadavg()[0])
    process.exitCode = 3
    clearInterval(lt)
    killLab().finally(() => process.exit(3))
  }
}, 5000)
const snap = async (key, n = 3) => {
  const s = []
  const nm = await names(app)
  for (let i = 0; i < n; i++) {
    s.push(census(child.pid, nm))
    if (i < n - 1) {
      await sleep(3000)
    }
  }
  const last = s.at(-1)
  R.mem[key] = {
    ...Object.fromEntries(Object.keys(total(last)).map((k) => [k, med(s.map((r) => total(r)[k]))])),
    t: Math.round((Date.now() - T0) / 1000),
    rows: last.map((r) => ({
      ...r,
      ...Object.fromEntries(
        ['pss', 'pd', 'anon', 'rss', 'swap', 'swapPss'].map((k) => [k, +r[k].toFixed(1)])
      )
    }))
  }
  say(
    key,
    'pss',
    R.mem[key].pss,
    'pd',
    R.mem[key].pd,
    'anon',
    R.mem[key].anon,
    'swap',
    R.mem[key].swap,
    'n',
    R.mem[key].n,
    'core',
    last.find((r) => r.role === 'core')?.pd.toFixed(0),
    'main',
    last.find((r) => r.role === 'main')?.pd.toFixed(0)
  )
}
const ipc = (n, big) =>
  page.evaluate(
    async ([n, big]) => {
      const t = async (f, c) => {
        const a = []
        for (let i = 0; i < c; i++) {
          const s = performance.now()
          await f()
          a.push(+(performance.now() - s).toFixed(2))
          await new Promise((r) => setTimeout(r, 20))
        }
        return a
      }
      const r = {
        status: await t(() => window.api.runtime.call({ method: 'status.get', params: {} }), n),
        repos: await t(() => window.api.repos.list(), n)
      }
      if (big) {
        let len = 0
        r.worktrees = await t(async () => {
          len = JSON.stringify(
            await window.api.runtime.call({ method: 'worktree.list', params: { limit: 5000 } })
          ).length
        }, big)
        r.tabs = await t(
          () => window.api.runtime.call({ method: 'session.tabs.listAll', params: {} }),
          big
        )
        r.worktreesBytes = len
      }
      return r
    },
    [n, big]
  )
const q = (a) => ({
  p50: pct(a, 50),
  p95: pct(a, 95),
  p99: pct(a, 99),
  max: Math.max(...a),
  n: a.length
})
const cpuOf = async () => {
  const nm = await names(app)
  return Object.fromEntries(
    census(child.pid, nm)
      .filter((r) => r.own)
      .map((r) => [r.pid, r])
  )
}
const cpuDiff = (a, b) => {
  const o = {}
  let kids = 0
  for (const [p, r] of Object.entries(b)) {
    o[r.role] = +((o[r.role] || 0) + r.cpu - (a[p]?.cpu || 0)).toFixed(2)
    if (r.role === 'main' || r.role === 'core') {
      kids += r.ccpu - (a[p]?.ccpu || 0)
    }
  }
  o.reapedChildren = +kids.toFixed(2)
  o.total = +Object.entries(o)
    .reduce((n, [, v]) => n + v, 0)
    .toFixed(2)
  return o
}
try {
  await page.setViewportSize({ width: 1500, height: 950 }).catch(() => {})
  await closeStartupDialogs(page, R.problems)
  R.cards = await dismissCards(page, 5000)
  await pinClassicWorktreeCards(page)
  await page.evaluate(() => window.__store.getState().setRightSidebarOpen(false))
  say('ready', R.readyMs)
  await sleep(IDLE * 1000 - (Date.now() - T0 - R.readyMs))
  await snap('start')
  R.ipcIdle = Object.fromEntries(
    Object.entries(await ipc(100, 10)).map(([k, v]) => [k, Array.isArray(v) ? q(v) : v])
  )
  await pointClaudeAtStub(page, `${C}/lab/bin/claude`)
  await page.evaluate(() =>
    window.__store.getState().updateSettings({ nativeChatIdleStopMinutes: 0 })
  )
  const wts = await page.evaluate(async () =>
    (
      await window.api.runtime.call({ method: 'worktree.list', params: { limit: 5000 } })
    ).result.worktrees
      .filter((w) => /\/wt\/wt-\d{4}$/.test(w.path))
      .sort((a, b) => (a.path < b.path ? -1 : 1))
      .map((w) => ({ id: w.id, path: w.path }))
  )
  const startF = `${LIVE}/start`,
    logF = `${LIVE}/agents.log`,
    node = process.execPath
  const terms = []
  for (let i = 0; i < TERMS; i++) {
    const r = await page.evaluate(
      async ([id, command]) => {
        const r = await window.api.runtime.call({
          method: 'terminal.create',
          params: {
            worktree: `id:${id}`,
            clientMutationId: crypto.randomUUID(),
            command,
            presentation: 'background'
          }
        })
        return r.ok ? r.result.terminal : { error: JSON.stringify(r).slice(0, 200) }
      },
      [wts[i].id, `exec ${node} ${C}/lab/agent.cjs ${i + 1} ${startF} - ${logF}`]
    )
    if (r.error) {
      R.problems.push(r.error)
    } else {
      terms.push({ wt: wts[i].id, tab: r.tabId })
    }
  }
  const show = (wt, tab) =>
    page.evaluate(
      ([w, t]) => {
        const s = window.__store.getState()
        if (s.activeView !== 'terminal') {
          s.setActiveView('terminal')
        }
        s.setActiveWorktree(w)
        if (t) {
          window.__store.getState().setActiveTab?.(t)
          window.__store.getState().setActiveTabType?.('terminal', w)
        }
      },
      [wt, tab]
    )
  for (const t of terms) {
    await show(t.wt, t.tab)
    await sleep(250)
  }
  const termWt = wts[24].id,
    chatWt = wts[23].id
  let clean = await showCleanTerminal(page, termWt)
  if (!clean) {
    await sleep(3000)
    clean = await showCleanTerminal(page, termWt)
  }
  if (!clean) {
    R.problems.push('typing terminal not shown')
  }
  const c0 = await cpuOf(),
    wall0 = Date.now()
  await app.evaluate(() => {
    const h = process.getBuiltinModule('node:perf_hooks').monitorEventLoopDelay({ resolution: 10 })
    h.enable()
    globalThis.__lab = h
  })
  spawn(
    node,
    [
      `${C}/lab/pinger.cjs`,
      `${UD}/orca-runtime.json`,
      `${LIVE}/ping.json`,
      String(Math.round(170000 * SCALE))
    ],
    { stdio: 'inherit' }
  )
  fs.writeFileSync(startF, '1')
  const chats = await createChatBurst(page, CHATS, 40, 'lab stream-load')
  if (chats.sessionIds.length < CHATS) {
    R.problems.push(`chats ${chats.refused[0]}`)
  }
  say('load started', terms.length, chats.sessionIds.length)
  const mark = async (s) => {
    const w = wall0 + s * 1000 * SCALE - Date.now()
    if (w > 0) {
      await sleep(w)
    }
  }
  if (clean && (await installTerminalEchoListener(page, clean.ptyId))) {
    const t = await typeIntoFocusedTerminal({ page, windowMs: 45000 * SCALE })
    R.typeTerm = { ...q(t.samples), stalled: t.stalled }
  } else {
    R.problems.push('no terminal echo')
  }
  await mark(58)
  await snap('load1', 2)
  const long = JSON.parse(fs.readFileSync(`${C}/long.json`))
  R.switchMs = []
  await mark(68)
  for (let i = 0; i < 18; i++) {
    const s = performance.now()
    if (i % 3 === 2) {
      if (!(await showChat(page, long[((i / 3) | 0) % 8], 8000))) {
        R.problems.push(`long chat not shown ${i}`)
      }
      R.switchMs.push(+(performance.now() - s).toFixed(0))
    } else {
      await show(terms[i % TERMS].wt, terms[i % TERMS].tab)
    }
    await sleep(Math.max(0, 1500 * SCALE - (performance.now() - s)))
  }
  await mark(100)
  if (await showChat(page, chats.sessions[0], 8000)) {
    await sleep(1)
  }
  const comp = await showCleanChatComposer(page, chatWt, [])
  if (comp) {
    const l = await installComposerEchoListener(page)
    const t =
      l === null
        ? null
        : await typeIntoFocusedComposer({ page, initialLen: l, windowMs: 25000 * SCALE })
    if (t) {
      R.typeChat = { ...q(t.samples), stalled: t.stalled }
    } else {
      R.problems.push('no composer echo')
    }
  } else {
    R.problems.push('composer not shown')
  }
  await mark(130)
  await snap('load2', 2)
  await mark(140)
  R.ipcLoad = Object.fromEntries(
    Object.entries(await ipc(100, 10)).map(([k, v]) => [k, Array.isArray(v) ? q(v) : v])
  )
  R.vault = await page.evaluate(async () => {
    const o = {}
    const s = performance.now()
    try {
      const r = await window.api.aiVault.listSessions({ force: true })
      o.n = (r.sessions ?? r).length
    } catch (e) {
      o.err = e.message.slice(0, 200)
    }
    o.ms = Math.round(performance.now() - s)
    return o
  })
  await mark(165)
  await snap('load3', 2)
  const lines = (f) => {
    try {
      return fs
        .readFileSync(f, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
    } catch {
      return []
    }
  }
  const dl = Date.now() + 120000
  while (
    Date.now() < dl &&
    (lines(logF).length < TERMS ||
      lines(`${LIVE}/launches.jsonl`).filter((l) => l.streamDone).length < CHATS)
  ) {
    await sleep(1000)
  }
  const c1 = await cpuOf()
  R.wall = (Date.now() - wall0) / 1000
  R.cpu = cpuDiff(c0, c1)
  R.loop = await app.evaluate(() => {
    const h = globalThis.__lab
    h.disable()
    return { p95: h.percentile(95) / 1e6, p99: h.percentile(99) / 1e6, max: h.max / 1e6 }
  })
  const ag = lines(logF)
  R.work = {
    agents: ag.length,
    frames: ag.reduce((n, a) => n + a.step, 0),
    hooks: ag.reduce((n, a) => n + a.hookOk, 0),
    hookBad: ag.reduce((n, a) => n + a.hookBad, 0),
    gits: ag.reduce((n, a) => n + a.gits, 0),
    agentMs: med(ag.map((a) => a.ms)),
    streams: lines(`${LIVE}/launches.jsonl`).filter((l) => l.streamDone).length,
    streamMs: med(
      lines(`${LIVE}/launches.jsonl`)
        .filter((l) => l.streamDone)
        .map((l) => l.ms)
    )
  }
  R.chatTail = await page.evaluate(async (s) => {
    const r = await window.api.runtime.call({
      method: 'agentSession.history',
      params: { sessionId: s, direction: 'tail', limit: 1 }
    })
    return r.ok
  }, chats.sessionIds[0])
  await page.screenshot({ path: `${C}/runs/${label}.png`, timeout: 10000 }).catch(() => {})
  await sleep(4000)
  const p = JSON.parse(fs.readFileSync(`${LIVE}/ping.json`))
  R.ping = { ...q(p.filter((v) => v >= 0)), bad: p.filter((v) => v < 0).length }
  const tEnd = Date.now()
  R.tail = {}
  for (const m of [1, ...after.map(Number)]) {
    const cA = await cpuOf(),
      tA = Date.now()
    await sleep(Math.max(0, tEnd + m * 60000 - Date.now()))
    await snap(`after${m}`)
    R.tail[`cpu${m}`] = { s: (Date.now() - tA) / 1000, ...cpuDiff(cA, await cpuOf()) }
  }
  if (process.env.HOOK) {
    await (await import(process.env.HOOK)).default({ app, page, R, C, child, say, sleep })
  }
} catch (e) {
  R.error = e.stack
  console.log(e.stack)
}
clearInterval(lt)
R.maxLoad = Math.max(...R.load.map((l) => l[1]))
R.exes = [
  ...new Set((R.mem.load2?.rows ?? []).filter((r) => r.own).map((r) => `${r.role}:${r.base}`))
]
await close(x)
fs.writeFileSync(`${C}/runs/${label}.json`, JSON.stringify(R))
const { mem: _mem, load: _load, ...brief } = R
console.log(JSON.stringify(brief))
process.exit(R.error ? 1 : 0)
