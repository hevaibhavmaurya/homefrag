# Development and self-hosting

Start with the [local setup](../README.md#run-locally). The server serves the production build at the origin root. Use a fresh browser profile when testing cache changes.

## Build and test

| Command | What it checks |
| --- | --- |
| `pnpm vision` | Stage MediaPipe runtime and model files before building |
| `pnpm check` | TypeScript checks, Node tests and Vite build |
| `pnpm --filter web solo` | Generate the standalone HTML artifact after the main build |
| `pnpm start` | Serve the built game and Socket.IO |
| `node apps/web/tests/online.ts` | Exercise all five room formats against a running local server |

The build precompresses vision and XR files. When changing those files, bump their versioned paths in the client, server and tests together. A browser may retain immutable responses for a year. If a previous build lacks staged files, rerun `pnpm exec turbo run build --force`.

### Browser suite

Keep the production server running locally on port 3000. For another port, set HOMEFRAG_URL to the matching origin. In another terminal, from the repository root, use a Python environment with Playwright and a Chromium installation. The pose tests need a public-use photo containing one person, such as the [MediaPipe test fixture](https://storage.googleapis.com/mediapipe-assets/pose.jpg). Keep the fixture outside Git.

```sh
python3 -m venv /tmp/homefrag-tests
. /tmp/homefrag-tests/bin/activate
python -m pip install playwright Pillow
python -m playwright install chromium
export CHROMIUM="$(python -c 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); print(p.chromium.executable_path); p.stop()')"
export HOMEFRAG_URL=http://localhost:3000
export POSE_FIXTURE=/absolute/path/to/pose.jpg
(
  set -e
  for test in tests/*.py; do
    case "$test" in
      tests/vision.py) python "$test" "$POSE_FIXTURE" ;;
      *) python "$test" ;;
    esac
  done
)
```

Use a clean browser context and synthetic camera feeds. Some scripts save diagnostics to temporary directories. Keep them private. Browser simulation checks behaviour and layout. Use [real phones](mobile-check.md) to verify sensor axes, permission handling, thermal performance and alignment.

### Diagnostics

Open [the local test arena](http://localhost:3000/?test=arena) for stationary scenes, the moving-target duel and the experimental depth match. Depth mode requires WebXR raw camera access and CPU depth on every phone. Mark the same two floor points in the same order. Similar baseline lengths alone cannot prove alignment.

In stationary waves, Space fires, R reloads, E aims, 1 through 6 select weapons and Escape pauses. Motion controls the view. In the Armoury, rotate and zoom six weapons and four drone models.

## Self-hosting

Review [distribution notices](../THIRD_PARTY_NOTICES.md) first. The [Dockerfile](../Dockerfile) stages vision assets and builds the game.

```sh
docker build -t homefrag .
docker run --rm -v homefrag-data:/app/data -p 127.0.0.1:3000:3000 homefrag
```

| Variable | Use |
| --- | --- |
| `PORT` | HTTP and WebSocket port, default 3000 |
| `HOMEFRAG_DB` | Writable SQLite path for persistent guest scores. Outside Docker the default is in memory. |
| `HOMEFRAG_DOMAIN` | Hostname used by the [Caddy configuration](../infra/Caddyfile) |
| `HOMEFRAG_COMMIT` | Revision returned by `/version`, default `local` |

Use a trusted HTTPS domain with WebSocket forwarding. For Caddy, set `HOMEFRAG_DOMAIN` and run `caddy run --config infra/Caddyfile --adapter caddyfile` alongside Node. Back up the database before maintenance. The Docker volume holds player data and must survive container replacement.

The [upstream workflow](../.github/workflows/check.yml) verifies pull requests and master pushes. Only verified pushes to the upstream master branch deploy. Forks need no production secrets. The [deployment script](../infra/deploy.sh) is specific to the upstream host. Check [the live revision](https://homefrag.885870.xyz/version) after deployment.
