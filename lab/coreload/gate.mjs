// node gate.mjs <dir>: do identical arms agree on this machine type? limits written before any runner result
import fs from 'node:fs'
const d = process.argv[2],
  med = (a) => {
    a = [...a].sort((x, y) => x - y)
    const k = a.length >> 1
    return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2
  }
const R = (l) => {
    try {
      return JSON.parse(fs.readFileSync(`${d}/${l}.json`))
    } catch {
      return null
    }
  },
  o = { pss: [], pd: [], pssAfter: [], pdAfter: [], cpu: [] }
let sets = 0
const L = (r, k) => med(['load1', 'load2', 'load3'].map((x) => r.mem[x][k]))
for (let j = 1; j <= 9; j++) {
  for (const a of ['M', 'Y']) {
    const x = R(`aa${j}-1-${a}`),
      y = R(`aa${j}-2-${a}`)
    if (!x || !y || x.error || y.error) {
      continue
    }
    sets++
    o.pss.push(L(y, 'pss') - L(x, 'pss'))
    o.pd.push(L(y, 'pd') - L(x, 'pd'))
    o.pssAfter.push(y.mem.after1.pss - x.mem.after1.pss)
    o.pdAfter.push(y.mem.after1.pd - x.mem.after1.pd)
    o.cpu.push(100 * (y.cpu.total / x.cpu.total - 1))
  }
}
for (const [k, v] of Object.entries(o)) {
  console.log(k, 'median', med(v).toFixed(1), 'all', v.map((n) => n.toFixed(1)).join(' '))
}
const ok =
  sets >= 6 &&
  Math.abs(med(o.pss)) <= 50 &&
  Math.abs(med(o.pd)) <= 50 &&
  Math.abs(med(o.pssAfter)) <= 50 &&
  Math.abs(med(o.pdAfter)) <= 50 &&
  Math.abs(med(o.cpu)) <= 5
console.log('identical pairs', sets, ok ? 'AGREE' : 'DO NOT AGREE')
process.exit(ok ? 0 : 1)
