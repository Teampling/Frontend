// Run with Node 22 from the repository root; CHROME_BIN can override the executable.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { build } from 'esbuild'

const suite = process.argv[2] ?? 'project-identity'
assert.match(suite, /^[a-z-]+$/)
const chrome = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const profiles = await mkdtemp(join(tmpdir(), 'tp-workspace-'))
const widths = [320, 390, 1440]
const captures = process.env.WORKSPACE_CAPTURE_DIR
const { outputFiles } = await build({
  entryPoints: [`tests/browser/${suite}.jsx`], bundle: true, write: false, outfile: 'fixture.js', jsx: 'automatic',
  loader: { '.woff2': 'dataurl' }, external: ['/banners/*'], define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'fixture-auth', setup(build) {
    // The auth suite exercises the real AuthProvider against cookie-based session mocks.
    if (suite === 'auth') return
    build.onResolve({ filter: /AuthProvider$/ }, () => ({ path: 'auth', namespace: 'fixture' }))
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const useAuth = () => window.fixtureMember' }))
  } }],
})
const mark = await readFile('public/mark.svg')
const walkMap = await readFile('public/walk-map.svg')
const server = createServer(({ url }, res) => {
  if (url === '/walk-map.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(walkMap); return }
  if (url === '/mark.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(mark); return }
  if (url === '/fixture.js' || url === '/fixture.css') {
    res.setHeader('Content-Type', url.endsWith('.js') ? 'application/javascript' : 'text/css')
    res.end(outputFiles.find(file => file.path.endsWith(url)).contents)
  } else {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    const params = new URL(url, 'http://localhost').searchParams
    if (!params.has('inner')) {
      const width = Number(params.get('width'))
      if (!widths.includes(width)) { res.writeHead(404).end(); return }
      res.end(`<!doctype html><meta charset="utf-8"><title>BOOT</title><style>body{margin:0}iframe{border:0}</style>
        <script>window.report=(status,result)=>{document.title=status; const p=document.createElement('pre'); p.id='result'; p.textContent=result; document.body.replaceChildren(p)}</script>
        <iframe width="${width}" height="800" src="/?inner=1&amp;width=${width}${params.has('capture') ? '&amp;capture=1' : ''}"></iframe>`)
      return
    }
    res.end('<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width, initial-scale=1"><title>BOOT</title><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')
  }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
try {
  const results = await Promise.all(widths.map(async width => {
    const origin = `http://127.0.0.1:${server.address().port}`
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--disable-gpu', '--no-first-run',
      '--disable-background-networking', '--hide-scrollbars', '--dump-dom', '--virtual-time-budget=14000',
      `--user-data-dir=${join(profiles, String(width))}`, `--window-size=${width},844`, `${origin}/?width=${width}`], { timeout: 38000 })
    assert.match(stdout, /<title>PASS<\/title>/, stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1] ?? stdout.slice(-1500))
    return JSON.parse(stdout.match(/<pre id="result">([^<]*)<\/pre>/)[1])
  }))
  assert.deepEqual(results.map(row => row.width), widths)
  for (const result of results) console.log(JSON.stringify(result))
  if (captures) {
    await mkdir(captures, { recursive: true })
    for (const width of [390, 1440]) {
      const path = join(captures, `${suite}-${width}.png`)
      await promisify(execFile)(chrome, ['--headless', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
        '--disable-background-networking', '--virtual-time-budget=7500', `--window-size=${Math.max(width, 500)},800`,
        `--user-data-dir=${join(profiles, 'capture-'+width)}`, `--screenshot=${path}`,
        `http://127.0.0.1:${server.address().port}/?width=${width}&capture=1`], { timeout: 16000 })
      console.log(path, (await stat(path)).size, 'bytes')
    }
  }
} finally {
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(profiles, { force: true, recursive: true, maxRetries: 4 })
}
