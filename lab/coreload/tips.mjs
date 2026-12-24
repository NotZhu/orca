// LAB ONLY. opens the seed until no one-time tip is left in either mode
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { C, LIVE, UD, launch, close, killLab, dismissCards } from './lib.mjs'
let clean = 0
for (let round = 0; round < 10 && clean < 2; round++) {
  await killLab()
  fs.rmSync(LIVE, { recursive: true, force: true })
  execFileSync('cp', ['-a', '--reflink=auto', `${C}/seed`, LIVE])
  fs.rmSync(`${UD}/daemon`, { recursive: true, force: true })
  const x = await launch(round % 2 ? 'D' : 'M', `${C}/runs/tips.log`)
  let seen
  try {
    await x.page.setViewportSize({ width: 1500, height: 950 })
    seen = await dismissCards(x.page, 25000)
    await x.page.screenshot({ path: `${C}/runs/tips-${round}.png`, timeout: 8000 }).catch(() => {})
  } finally {
    await close(x)
  }
  console.log(round, seen)
  clean = seen.length ? 0 : clean + 1
  fs.rmSync(`${C}/seed`, { recursive: true, force: true })
  fs.renameSync(LIVE, `${C}/seed`)
}
