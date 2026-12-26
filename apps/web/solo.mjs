import { build } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const bundle = await build({
  configFile: false,
  plugins: [
    {
      name: 'offline-solo',
      enforce: 'pre',
      load(id) {
        if (id.endsWith('/lab.tsx')) return 'export {}'
      },
    },
  ],
  build: {
    write: false,
    copyPublicDir: false,
    rolldownOptions: { input: 'src/main.ts', output: { format: 'iife', inlineDynamicImports: true } },
  },
})
const chunks = bundle.output.filter((f) => f.type === 'chunk')
if (chunks.length !== 1) throw Error('Expected a single offline bundle')
const notices = [
  'public/fonts/OFL.txt',
  'node_modules/three/LICENSE',
  'node_modules/@dimforge/rapier3d-deterministic-compat/LICENSE',
]
  .map((p) => readFileSync(p, 'utf8'))
  .join('\n')
const html = readFileSync('index.html', 'utf8')
  .replace(/<link [^>]*>/g, '')
  .replace(
    /url\(\/(fonts\/[\w.-]+)\)/g,
    (_, file) =>
      'url(data:font/woff2;base64,' + readFileSync('public/' + file).toString('base64') + ')',
  )
  .replace(/<button class="plain" id="lab">.*?<\/button>/, '')
  .replace('Play in my room', 'Solo arena')
  .replace('id="start"', 'id="start" hidden')
  .replace('id="practice" class="plain"', 'id="practice" class="main"')
  .replace(
    '<script type="module" src="src/main.ts"></script>',
    () =>
      '<script>' +
      chunks[0].code.replace(/<\/script/gi, '<\\/script') +
      '</script><pre hidden>' +
      notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</pre>',
  )
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Homefrag-Solo.html', html)
