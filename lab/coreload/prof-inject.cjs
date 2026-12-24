// LAB ONLY. appended to the core's entry in out/main; samples the core while the load runs
if (process.env.LAB_CPU_PROF) {
  const fs = require('node:fs'),
    { Session } = require('node:inspector'),
    start = `${process.env.HOME}/../start`
  const t = setInterval(() => {
    if (!fs.existsSync(start)) {
      return
    }
    clearInterval(t)
    const s = new Session()
    s.connect()
    s.post('Profiler.enable')
    s.post('Profiler.setSamplingInterval', { interval: 1000 })
    s.post('Profiler.start')
    setTimeout(
      () =>
        s.post('Profiler.stop', (e, r) =>
          fs.writeFileSync(process.env.LAB_CPU_PROF, JSON.stringify(r?.profile ?? String(e)))
        ),
      80000
    )
  }, 500)
}
