import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs'
import { brotliCompressSync, gzipSync, constants } from 'node:zlib'
import { dirname } from 'node:path'

for (const [group, dir] of Object.entries({
  vision: 'dist/vision',
  xr: 'node_modules/@8thwall/engine-binary/dist',
})) {
  if (!existsSync(dir)) continue
  for (const file of readdirSync(dir, { recursive: true })) {
    if (!/\.(wasm|js|task|tflite)$/.test(file)) continue
    const target = 'dist/encoded/' + group + '/' + file
    mkdirSync(dirname(target), { recursive: true })
    const bytes = readFileSync(dir + '/' + file)
    writeFileSync(
      target + '.br',
      brotliCompressSync(bytes, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 6 },
      }),
    )
    writeFileSync(target + '.gz', gzipSync(bytes, { level: 9 }))
  }
}
