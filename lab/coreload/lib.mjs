import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
export const W = process.env.LAB_W,
  C = `${process.env.HOME}/.cache/coreload`,
  G = `${W}/config/scripts/performance/fleet-gate/`
export const req = createRequire(`${W}/package.json`)
export const { _electron: electron } = req('@stablyai/playwright-test')
export const LIVE = `${C}/live`,
  HOME = `${LIVE}/home`,
  UD = `${LIVE}/ud`,
  RT = `${C}/rt`,
  DISPLAY = ':211'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  med = (a) => {
    a = [...a].sort((x, y) => x - y)
    const k = a.length >> 1
    return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2
  }
export const pct = (a, p) => {
  a = [...a].sort((x, y) => x - y)
  return a.length ? a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)] : Number.NaN
}
const src = fs.readFileSync(`${G}fleet-gate-app-memory-soak.mjs`, 'utf8')
const m = src.match(/async function sendTurn[\s\S]*?\n}\n/)[0]
export const sendTurn = new Function(`return ${m}`)()
export function env(arm, extra = {}) {
  const S = `${C}/ship/orca-runtime`,
    K =
      process.env.CORE_BIN ||
      (arm === 'J' && `${C}/jit/orca-runtime-core`) ||
      `${C}/core/orca-runtime-core`
  for (const d of ['.config', '.cache', '.local/share', '.local/state', '.claude', '.codex']) {
    fs.mkdirSync(path.join(HOME, d), { recursive: true })
  }
  fs.mkdirSync(RT, { recursive: true, mode: 0o700 })
  fs.mkdirSync(`${C}/tmp`, { recursive: true })
  return {
    PATH: `${C}/lab/bin:${path.dirname(process.execPath)}:/usr/bin:/bin`,
    LANG: 'en_US.UTF-8',
    USER: 'lab',
    SHELL: '/bin/bash',
    TERM: 'xterm-256color',
    DISPLAY,
    DBUS_SESSION_BUS_ADDRESS: 'disabled:',
    XDG_RUNTIME_DIR: RT,
    XDG_SESSION_TYPE: 'x11',
    HOME,
    TMPDIR: `${C}/tmp`,
    XDG_CONFIG_HOME: `${HOME}/.config`,
    XDG_CACHE_HOME: `${HOME}/.cache`,
    XDG_DATA_HOME: `${HOME}/.local/share`,
    XDG_STATE_HOME: `${HOME}/.local/state`,
    CLAUDE_CONFIG_DIR: `${HOME}/.claude`,
    CODEX_HOME: `${HOME}/.codex`,
    ORCA_BACKGROUND_LAUNCH: '1',
    ORCA_E2E_HEADFUL: '1',
    ORCA_E2E_USER_DATA_DIR: UD,
    ORCA_E2E_HOME_DIR: HOME,
    ORCA_TELEMETRY_DISABLED: '1',
    DO_NOT_TRACK: '1',
    LAB_CORELOAD: '1',
    ORCA_SIDECAR_BIN: `${W}/native/orca-sidecar/.build/linux-x64/orca-sidecar`,
    ...(arm.startsWith('Z')
      ? {}
      : {
          LAB_NODE_DAEMON_ENTRY: `${W}/out/main/daemon-entry.js`,
          LAB_NODE_DAEMON_EXEC: req('electron')
        }),
    ORCA_DESKTOP_CORE_OWNER: arm === 'M' ? 'main' : 'backend',
    ORCA_DESKTOP_BUN_AOT_RUNTIME: S,
    ...(process.env.LAB_CPU_PROF ? { LAB_CPU_PROF: process.env.LAB_CPU_PROF } : {}),
    ...(/^[YZJ]/.test(arm) ? { ORCA_DESKTOP_BUN_AOT_CORE_RUNTIME: K } : {}),
    ...extra
  }
}
export async function launch(arm, logFile, extra) {
  const log = fs.createWriteStream(logFile),
    t0 = Date.now()
  const app = await electron.launch({
    cwd: W,
    executablePath: req('electron'),
    env: env(arm, extra),
    timeout: 180000,
    args: [
      ...(process.env.LAB_ARGS
        ? process.env.LAB_ARGS.split(' ')
        : process.env.LAB_FIX && arm !== 'M'
          ? ['--disable-features=DeferRendererTasksAfterInput']
          : []),
      '--no-sandbox',
      '--disable-gpu',
      '--disable-gpu-compositing',
      '--disable-dev-shm-usage',
      '--in-process-gpu',
      '--ozone-platform=x11',
      '--password-store=basic',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      W
    ]
  })
  const child = app.process()
  track(child.pid)
  child.stdout.pipe(log)
  child.stderr.pipe(log)
  const { waitForAppWindow } = await import(`${G}fleet-gate-app-ready.mjs`)
  const page = await waitForAppWindow(app, {
    label: arm,
    userDataDir: UD,
    outDir: `${C}/runs`,
    stderrTail: []
  })
  const readyMs = Date.now() - t0
  page.on('pageerror', (e) => log.write(`[pageerror] ${e.message}\n`))
  return { app, page, child, readyMs, t0 }
}
const rd = (f) => {
  try {
    return fs.readFileSync(f, 'utf8')
  } catch {
    return ''
  }
}
const mains = new Map(),
  start = (p) => {
    const s = rd(`/proc/${p}/stat`)
    return s && s.slice(s.lastIndexOf(')') + 2).split(' ')
  }
/** Chromium overwrites its environment, so its tree is found by parent links from the launched main process. */
export const labPids = () => {
  const all = fs
      .readdirSync('/proc')
      .filter((x) => /^\d+$/.test(x))
      .map(Number),
    par = new Map(all.map((p) => [p, +(start(p)?.[1] ?? 0)]))
  for (const [p, t] of mains) {
    if (start(p)?.[19] !== t) {
      mains.delete(p)
    }
  }
  const under = (p) => {
    for (let i = 0; p > 1 && i < 30; i++, p = par.get(p)) {
      if (mains.has(p)) {
        return true
      }
    }
    return false
  }
  return all.filter(
    (p) =>
      p !== process.pid &&
      start(p)?.[0] !== 'Z' &&
      (under(p) || rd(`/proc/${p}/environ`).includes('LAB_CORELOAD=1\0'))
  )
}
export const track = (p) => {
  const f = start(p)
  if (f) {
    mains.set(p, f[19])
  }
}
export async function killLab() {
  for (const s of ['SIGTERM', 'SIGKILL', 'SIGKILL']) {
    const l = labPids()
    if (!l.length) {
      return
    }
    for (const p of l) {
      try {
        process.kill(p, s)
      } catch {}
    }
    await sleep(1500)
  }
  if (labPids().length) {
    throw new Error('lab processes left')
  }
}
export async function close({ app, child }) {
  await Promise.race([app.close().catch(() => {}), sleep(30000)])
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL')
  }
  await sleep(500)
  await killLab()
}
/** Orca's own processes only; fake agents, shells and git are the workload and are counted apart. */
export function census(mainPid, names = {}) {
  const rows = []
  for (const pid of labPids()) {
    try {
      const exe = fs.readlinkSync(`/proc/${pid}/exe`),
        cmd = rd(`/proc/${pid}/cmdline`).replaceAll('\0', ' '),
        base = path.basename(exe)
      const own = /electron|orca-|chrome_crashpad/.test(base)
      const st = rd(`/proc/${pid}/stat`),
        f = st.slice(st.lastIndexOf(')') + 2).split(' ')
      const r = rd(`/proc/${pid}/smaps_rollup`),
        g = (k) => +(r.match(new RegExp(`\\n${k}:\\s+(\\d+)`))?.[1] ?? 0) / 1024
      const role =
        pid === mainPid
          ? 'main'
          : /backend-entry/.test(cmd) && base.includes('core')
            ? 'core'
            : names[pid]
              ? names[pid]
              : /daemon-entry/.test(cmd)
                ? 'daemon'
                : (cmd.match(/orca-internal-child (\S+)/)?.[1] ??
                  cmd.match(/--type=(\S+)/)?.[1] ??
                  (cmd.match(/([\w-]+)\.js/)?.[1] || base))
      rows.push({
        pid,
        own,
        base,
        role,
        pss: g('Pss'),
        pd: g('Private_Dirty'),
        anon: g('Anonymous'),
        swap: g('Swap'),
        swapPss: g('SwapPss'),
        rss: g('Rss'),
        cpu: (+f[11] + +f[12]) / 100,
        ccpu: (+f[13] + +f[14]) / 100
      })
    } catch {}
  }
  return rows
}
export const total = (rows) => {
  const o = {}
  for (const k of ['pss', 'pd', 'anon', 'swap', 'swapPss', 'rss', 'cpu', 'ccpu']) {
    o[k] = +rows
      .filter((r) => r.own)
      .reduce((n, r) => n + r[k], 0)
      .toFixed(1)
  }
  o.n = rows.filter((r) => r.own).length
  return o
}
export const names = (app) =>
  app.evaluate(({ app }) =>
    Object.fromEntries(
      app
        .getAppMetrics()
        .filter((m) => m.type !== 'Browser')
        .map((m) => [
          m.pid,
          m.serviceName === 'Orca backend' || m.name === 'Orca backend'
            ? 'core'
            : m.name || m.serviceName || m.type
        ])
    )
  )
/** One-time tips cover the page and take focus; closing them is not part of the measured work. */
export async function dismissCards(page, ms) {
  const seen = []
  for (const end = Date.now() + ms; Date.now() < end; await sleep(700)) {
    const hit = await page.evaluate(() => {
      const shown = [...document.querySelectorAll('button')].filter(
        (b) => b.getBoundingClientRect().width > 0 && !b.closest('[role=tab],[role=tablist]')
      )
      const card = shown.find(
        (b) =>
          /^(not now|no thanks|got it|dismiss|maybe later|skip)$/i.test(b.innerText.trim()) ||
          /setup script|dismiss/i.test(b.getAttribute('aria-label') ?? '')
      )
      if (card) {
        const label = card.innerText.trim() || card.getAttribute('aria-label')
        card.click()
        return label
      }
      const dialog = document.querySelector('[role=dialog]')
      return dialog ? `dialog ${dialog.innerText.slice(0, 40)}` : null
    })
    if (hit?.startsWith('dialog')) {
      await page.keyboard.press('Escape')
    }
    if (hit) {
      seen.push(hit)
    }
  }
  return seen
}
