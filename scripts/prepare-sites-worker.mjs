import { cp, mkdir, writeFile } from 'node:fs/promises'

await mkdir('dist/server', { recursive: true })

await writeFile(
  'dist/server/index.js',
  `const worker = {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request)
    const acceptsHtml = request.headers.get('accept')?.includes('text/html')
    if (response.status !== 404 || request.method !== 'GET' || !acceptsHtml) {
      return response
    }

    return env.ASSETS.fetch(
      new Request(new URL('/index.html', request.url), {
        method: 'GET',
        headers: request.headers,
      }),
    )
  },
}

export default worker
`,
)

// Sites mounts the static asset root separately from the Worker entrypoint.
// Keep a conventional static directory alongside Vite's output so both the
// Worker and asset binding resolve the same browser files.
await mkdir('dist/static', { recursive: true })
for (const file of ['index.html', 'manifest.webmanifest', 'favicon.svg', 'sw.js']) {
  await cp(`dist/${file}`, `dist/static/${file}`)
}
await cp('dist/assets', 'dist/static/assets', { recursive: true })
