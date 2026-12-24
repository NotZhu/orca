// status.get straight to the core's own socket at 20/s, same path in every arm
const net = require('node:net'),
  fs = require('node:fs')
const [meta, out, untilMs] = [process.argv[2], process.argv[3], +process.argv[4]]
const m = JSON.parse(fs.readFileSync(meta))
const t = (m.transports || [m.transport]).find((x) => x?.kind === 'unix')
const res = [],
  end = Date.now() + untilMs
let n = 0
const one = () => {
  const t0 = performance.now()
  let b = ''
  const s = net.createConnection(t.endpoint)
  s.setEncoding('utf8')
  const fin = (ok) => {
    if (s.done) {
      return
    }
    s.done = 1
    res.push(ok ? +(performance.now() - t0).toFixed(2) : -1)
    s.destroy()
  }
  s.on('connect', () =>
    s.write(`${JSON.stringify({ id: `p${n++}`, authToken: m.authToken, method: 'status.get' })}\n`)
  )
  s.on('data', (d) => {
    b += d
    for (const l of b.split('\n').slice(0, -1)) {
      if (l.includes('"ok"')) {
        return fin(l.includes('"ok":true'))
      }
    }
  })
  s.on('error', () => fin(false))
  setTimeout(() => fin(false), 15000)
}
const i = setInterval(() => {
  if (Date.now() > end) {
    clearInterval(i)
    setTimeout(() => {
      fs.writeFileSync(out, JSON.stringify(res))
      process.exit()
    }, 3000)
  } else {
    one()
  }
}, 50)
