import { spawnSync } from 'node:child_process'
const exe = process.platform === 'win32' ? '.exe' : ''
const arms = { node: [process.execPath, ['scratch-aot/bench-node.mjs'], '0'], 'aot before': [`scratch-aot/bench-old${exe}`, [], '0'], 'aot new': [`scratch-aot/bench-new${exe}`, [], '1'] }
const all = {}; const hashes = {}
for (let round = 0; round < 6; round++) {
  const names = Object.keys(arms); if (round % 2) names.reverse()
  for (const name of names) {
    const [cmd, args, FP] = arms[name]
    const r = spawnSync(cmd, args, { env: { ...process.env, FP }, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`${name}: ${r.stderr} ${r.error}`)
    const o = JSON.parse(r.stdout.trim().split('\n').at(-1))
    for (const [k, v] of Object.entries(o)) { ((all[name] ??= {})[k] ??= []).push(v.warm ?? v); if (v.hash) (hashes[k] ??= new Set()).add(v.hash) }
  }
}
const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]
console.log('RESULT', process.platform, process.arch, 'same screens', Object.values(hashes).every((h) => h.size === 1))
for (const [name, o] of Object.entries(all)) console.log('RESULT', name.padEnd(11), Object.entries(o).map(([k, v]) => `${k} ${Math.round(med(v))}`).join('  '))
