import { createHash } from 'node:crypto'
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'

await mkdir('dist/server', { recursive: true })
await prepareServiceWorker()

// Sites' static binding is not available to every non-Vinext build. Embed the
// small Vite output in the Worker so the deployed app remains self-contained.
const assetPaths = [
  'index.html',
  'manifest.webmanifest',
  'favicon.svg',
  'sw.js',
]
const assetEntries = []

for (const file of assetPaths) {
  const path = `/${file}`
  const body = JSON.stringify(await readFile(`dist/${file}`, 'utf8'))
  assetEntries.push(
    `${JSON.stringify(path)}:{body:${body},type:${JSON.stringify(contentType(path))}}`,
  )
}

for (const file of await readdir('dist/assets')) {
  const path = `/assets/${file}`
  const body = JSON.stringify(await readFile(`dist/assets/${file}`, 'utf8'))
  assetEntries.push(
    `${JSON.stringify(path)}:{body:${body},type:${JSON.stringify(contentType(path))}}`,
  )
}

const workerSource = `const assets={${assetEntries.join(',')}}
const index=assets['/index.html']
const worker={
 async fetch(request){
  const url=new URL(request.url)
  const asset=assets[url.pathname]
  if(asset){
   return new Response(request.method==='HEAD'?null:asset.body,{headers:{'content-type':asset.type, 'cache-control':url.pathname.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache'}})
  }
  if(request.method==='GET' && request.headers.get('accept')?.includes('text/html')){
   return new Response(index.body,{headers:{'content-type':index.type,'cache-control':'no-cache'}})
  }
  return new Response('Not found',{status:404})
 }
}
export default worker
`

await writeFile('dist/server/index.js', workerSource)

// Keep a conventional static directory too; Sites can use it for asset
// extraction while the Worker above provides a reliable fallback.
await mkdir('dist/static', { recursive: true })
for (const file of assetPaths) {
  await cp(`dist/${file}`, `dist/static/${file}`)
}
await cp('dist/assets', 'dist/static/assets', { recursive: true })

// Gives the service worker the exact files of this release, so it can cache
// them all on install and drop them when the next release replaces it.
async function prepareServiceWorker() {
  const assets = (await readdir('dist/assets')).sort()
  const files = [
    '/',
    '/manifest.webmanifest',
    '/favicon.svg',
    ...assets.map((file) => `/assets/${file}`),
  ]
  const hash = createHash('sha256').update(JSON.stringify(files))
  for (const file of ['index.html', 'manifest.webmanifest', 'favicon.svg']) {
    hash.update(await readFile(`dist/${file}`))
  }
  let source = await readFile('dist/sw.js', 'utf8')
  for (const [name, value] of [
    ['VERSION', hash.digest('hex').slice(0, 12)],
    ['PRECACHE', files],
  ]) {
    const line = new RegExp(`^const ${name} = .*$`, 'm')
    if (!line.test(source)) throw new Error(`public/sw.js: 找不到 ${name}`)
    source = source.replace(line, () => `const ${name} = ${JSON.stringify(value)}`)
  }
  await writeFile('dist/sw.js', source)
}

function contentType(path) {
  if (path.endsWith('.html')) return 'text/html; charset=utf-8'
  if (path.endsWith('.css')) return 'text/css; charset=utf-8'
  if (path.endsWith('.js')) return 'application/javascript; charset=utf-8'
  if (path.endsWith('.json') || path.endsWith('.webmanifest')) return 'application/json; charset=utf-8'
  if (path.endsWith('.svg')) return 'image/svg+xml'
  return 'application/octet-stream'
}
