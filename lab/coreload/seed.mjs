import fs from 'node:fs'
import { C, G, LIVE, HOME, UD, launch, close, sleep, sendTurn, killLab } from './lib.mjs'
const { completedOnboardingProfile, readFleetCensus } = await import(
  `${G}fleet-gate-synthetic-seed.mjs`
)
const { pointClaudeAtStub, createChatBurst } = await import(`${G}fleet-gate-launch-burst.mjs`)
await killLab()
fs.rmSync(LIVE, { recursive: true, force: true })
fs.mkdirSync(UD, { recursive: true })
fs.mkdirSync(HOME, { recursive: true })
fs.writeFileSync(`${UD}/orca-data.json`, JSON.stringify(completedOnboardingProfile()))
fs.writeFileSync(`${HOME}/.bashrc`, "PS1='$ '\n")
fs.writeFileSync(`${HOME}/.gitconfig`, '[user]\nname=Lab\nemail=lab@example.invalid\n')
// 300 finished agent transcripts, 25 KB to 3 MB, about 250 MB
const lorem =
  'The handler reads the pending rows, groups them by owner and writes one batch so a burst of updates costs one flush. '
let n = 0
for (let i = 0; i < 300; i++) {
  const wt = `wt-${String(1 + (i % 300)).padStart(4, '0')}`,
    p = String(1 + Math.floor((i % 300) / 25)).padStart(2, '0'),
    cwd = `${C}/corpus/p${p}/wt/${wt}`,
    dir = `${HOME}/.claude/projects/${cwd.replace(/[^A-Za-z0-9]/g, '-')}`
  fs.mkdirSync(dir, { recursive: true })
  const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    turns = [8, 40, 150, 700][i % 4],
    out = []
  for (let t = 0; t < turns; t++) {
    const ts = new Date(Date.now() - 864e5 * (1 + (i % 30)) + t * 60000).toISOString(),
      b = { sessionId: id, cwd, version: '2.1.0', gitBranch: wt, timestamp: ts, isSidechain: false }
    out.push(
      {
        ...b,
        type: 'user',
        uuid: `${id}-u${t}`,
        message: {
          role: 'user',
          content: `Task ${i} turn ${t}: please update area ${t % 15}. ${lorem}`
        }
      },
      {
        ...b,
        type: 'assistant',
        uuid: `${id}-a${t}`,
        message: {
          id: `m${i}-${t}`,
          model: 'claude-opus-4',
          role: 'assistant',
          usage: { input_tokens: 1200 + t, output_tokens: 400, cache_read_input_tokens: 9000 },
          content: [
            { type: 'text', text: lorem.repeat(8) },
            {
              type: 'tool_use',
              id: `x${t}`,
              name: 'Read',
              input: { file_path: `src/area${t % 15}/f1.ts` }
            }
          ]
        }
      },
      {
        ...b,
        type: 'user',
        uuid: `${id}-r${t}`,
        message: {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: `x${t}`, content: lorem.repeat(12) }]
        }
      }
    )
  }
  fs.writeFileSync(`${dir}/${id}.jsonl`, `${out.map((x) => JSON.stringify(x)).join('\n')}\n`)
  n++
}
const x = await launch('M', `${C}/seed.log`)
const { page } = x
try {
  console.log('ready', x.readyMs)
  console.log(
    await page.evaluate(async (root) => {
      const st = window.__store,
        out = []
      for (let i = 1; i <= 12; i++) {
        const a = await window.api.repos.add({
          path: `${root}/p${String(i).padStart(2, '0')}/repo`,
          kind: 'git'
        })
        if (a.error) {
          out.push(JSON.stringify(a.error))
          continue
        }
        await st.getState().fetchRepos({ runtimeEnvironmentId: null })
        await st.getState().fetchWorktrees(a.repo.id, { requireAuthoritative: true })
        const im = (st.getState().detectedWorktreesByRepo[a.repo.id]?.worktrees ?? [])
          .filter((w) => !w.selectedCheckout)
          .map((w) => w.path)
        await st.getState().updateRepo(a.repo.id, {
          externalWorktreeVisibility: 'show',
          importedExternalWorktreePaths: im,
          externalWorktreeInboxBaselinePaths: im
        })
        await st.getState().fetchWorktrees(a.repo.id, { requireAuthoritative: true })
        out.push(im.length)
      }
      for (let i = 1; i <= 20; i++) {
        await window.api.repos.add({
          path: `${root}/folders/folder-${String(i).padStart(2, '0')}`,
          kind: 'folder'
        })
      }
      return out
    }, `${C}/corpus`)
  )
  await pointClaudeAtStub(page, `${C}/lab/bin/claude`)
  // 300 chats at rest, one per worktree
  const src = fs.readFileSync(`${G}fleet-gate-synthetic-seed.mjs`, 'utf8')
  const seedChats = new Function(
      `return ${src.match(/async function seedChats[\s\S]*?\n}\n/)[0]}`
    )(),
    seedTerminals = new Function(
      `return ${src.match(/async function seedTerminals[\s\S]*?\n}\n/)[0]}`
    )()
  console.log('chats', JSON.stringify(await seedChats(page, 300)))
  // 8 long chats: 40 answers of about 8 KB each, in the last worktrees
  const b = await createChatBurst(page, 8, 290, 'lab long-reply 0')
  console.log('long', b.sessionIds.length, b.refused[0])
  await sleep(6000)
  let bad = 0,
    why
  for (let t = 1; t <= 40; t++) {
    const r = await Promise.all(b.sessionIds.map((s) => sendTurn(page, s, `lab long-reply ${t}`)))
    for (const e of r) {
      if (e) {
        bad++
        why = e
      }
    }
    await sleep(1200)
  }
  console.log('long turns refused', bad, why)
  console.log('terminals', JSON.stringify(await seedTerminals(page, 30)))
  await sleep(5000)
  console.log(JSON.stringify(await readFleetCensus(page)))
  fs.writeFileSync(`${C}/long.json`, JSON.stringify(b.sessions))
  await page.screenshot({ path: `${C}/seed.png` })
} finally {
  await close(x)
}
fs.rmSync(`${C}/seed`, { recursive: true, force: true })
fs.renameSync(LIVE, `${C}/seed`)
console.log('seeded', n)
