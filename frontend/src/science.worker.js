const indexURL = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'
async function boot(url) {
  importScripts(indexURL + 'pyodide.js')
  const py = await self.loadPyodide({ indexURL })
  await py.loadPackage(['pydantic', 'scikit-learn'])
  const src = await fetch(url)
  if (!src.ok) throw Error('Missing scientific module')
  py.FS.mkdirTree('/home/pyodide')
  py.FS.writeFile('/home/pyodide/crowd.py', await src.text())
  py.runPython('import json, crowd')
  return py
}
let runtime
self.onmessage = async ({data}) => {
  try {
    runtime ??= boot(data.url)
    const py = await runtime
    py.globals.set('payload', JSON.stringify(data.params))
    const expression = data.sim
      ? 'crowd.simulate(crowd.Simulation.model_validate_json(payload))'
      : 'crowd.benchmark_demo(crowd.BenchmarkDemo.model_validate_json(payload))'
    self.postMessage({id:data.id, value:JSON.parse(py.runPython('json.dumps('+expression+', default=str)'))})
  } catch(error) {
    runtime = undefined
    self.postMessage({id:data.id, error:String(error).slice(-350)})
  }
}
