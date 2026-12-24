// Fake terminal agent: fixed work = FRAMES screen updates at 10/s, a hook event every 1 s, a file edit every 5 s, git status every 10 s.
const fs = require('node:fs'),
  http = require('node:http'),
  cp = require('node:child_process')
const [id, start, , log] = [+process.argv[2], process.argv[3], process.argv[4], process.argv[5]]
const FRAMES = +(process.env.LAB_FRAMES || 1800)
const E = process.env,
  spin = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏',
  tools = ['Read', 'Bash', 'Edit', 'Grep']
let hookOk = 0,
  hookBad = 0,
  gits = 0,
  step = 0
const words =
  'checking module state while streaming build output and updating the plan for the next change in this area'.split(
    ' '
  )
const hook = (payload) => {
  const body = new URLSearchParams({
    paneKey: E.ORCA_PANE_KEY || '',
    tabId: E.ORCA_TAB_ID || '',
    worktreeId: E.ORCA_WORKTREE_ID || '',
    env: E.ORCA_AGENT_HOOK_ENV || '',
    version: E.ORCA_AGENT_HOOK_VERSION || '',
    payload: JSON.stringify({ session_id: `lab-${id}`, cwd: process.cwd(), ...payload })
  }).toString()
  const r = http.request(
    {
      host: '127.0.0.1',
      port: E.ORCA_AGENT_HOOK_PORT,
      path: '/hook/claude',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Orca-Agent-Hook-Token': E.ORCA_AGENT_HOOK_TOKEN || '',
        'Content-Length': Buffer.byteLength(body)
      }
    },
    (s) => {
      s.resume()
      if (s.statusCode < 300) {
        hookOk++
      } else {
        hookBad++
      }
    }
  )
  r.on('error', () => hookBad++)
  r.end(body)
}
const frame = () => {
  if (!fs.existsSync(start)) {
    return
  }
  if (step === 0) {
    t0 = Date.now()
    hook({ hook_event_name: 'UserPromptSubmit', prompt: `lab task ${id}` })
  }
  step++
  let o = `\x1b]0;${spin[(step + id) % 10]} Claude Code - task ${id} step ${step}\x07\x1b[?2026h`
  if (step % 2 === 0) {
    o += `\x1b[32m*\x1b[0m [${id}:${step}] ${words.slice(step % 9).join(' ')} src/area${step % 15}/f${step % 20}.ts\r\n`
  }
  for (let l = 0; l < 9; l++) {
    o += `\x1b[2K\x1b[38;5;${(step + l * 7) % 230}m${'│ '}${words.slice(l, l + 9).join(' ')} ${step * l}\x1b[0m \x1b[1m${(step * 31 + l) % 9973}\x1b[22m tokens\r\n`
  }
  o += '\x1b[9A\x1b[?2026l'
  process.stdout.write(o)
  if (step % 10 === 0) {
    const name = tools[(step / 10) % 4],
      id2 = `t${step}`
    hook({
      hook_event_name: (step / 10) % 2 ? 'PreToolUse' : 'PostToolUse',
      tool_name: name,
      tool_input: { file_path: `src/area${step % 15}/f1.ts`, command: `echo ${step}` },
      tool_use_id: id2
    })
  }
  if (step % 50 === 0) {
    fs.writeFileSync(
      `src/area${1 + ((step / 50) % 15)}/f${1 + (id % 20)}.ts`,
      `export const edited${step} = ${id}\n`
    )
  }
  if (step % 100 === 0) {
    cp.execFile('git', ['status', '--porcelain'], () => gits++)
  }
  if (step >= FRAMES) {
    clearInterval(timer)
    hook({ hook_event_name: 'Stop' })
    setTimeout(() => {
      fs.appendFileSync(
        log,
        `${JSON.stringify({ id, step, hookOk, hookBad, gits, ms: Date.now() - t0 })}\n`
      )
      process.stdout.write('\x1b[9Bdone\r\n')
      setInterval(() => {}, 1e6)
    }, 1500)
  }
}
let t0
setTimeout(() => {
  globalThis.x = 1
  timer = setInterval(frame, 100)
}, id * 6)
let timer
process.on('SIGTERM', () => process.exit(0))
process.on('SIGHUP', () => process.exit(0))
