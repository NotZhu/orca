import fs from 'node:fs'
const p = JSON.parse(fs.readFileSync(process.argv[2]))
const N = +process.argv[3] || 45
const by = new Map(p.nodes.map((n) => [n.id, n])),
  par = new Map()
for (const n of p.nodes) {
  for (const c of n.children || []) {
    par.set(c, n.id)
  }
}
const name = (n) =>
  `${n.callFrame.functionName} ${n.callFrame.url.split('/').slice(-2).join('/')}:${n.callFrame.lineNumber}`
const self = new Map(),
  files = new Map()
let tot = 0
for (const s of p.samples) {
  const n = by.get(s)
  if (/^\((idle|program|root)\)/.test(n.callFrame.functionName)) {
    continue
  }
  tot++
  self.set(name(n), (self.get(name(n)) || 0) + 1)
  const seen = new Set()
  for (let q = n.id, i = 0; q && i < 200; q = par.get(q), i++) {
    const k = name(by.get(q))
    if (!seen.has(k)) {
      seen.add(k)
      files.set(k, (files.get(k) || 0) + 1)
    }
  }
}
console.log('busy samples', tot, 'of', p.samples.length)
const show = (m, n) =>
  [...m]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .forEach(([k, v]) => console.log(`${((100 * v) / tot).toFixed(1).padStart(5)}%`, k))
console.log('-- self')
show(self, N)
console.log('-- inclusive')
show(files, N)
