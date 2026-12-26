# Homefrag

Homefrag is a phone-first, open development build of a browser drone shooter. The client uses strict TypeScript, Three.js, Vite and React. The Node server uses Socket.IO and Zod. Rapier handles grenade motion. Local AR support depends on device capabilities.

## Screenshots

![Menu](docs/Menu.webp)

| M4A1 | Striker |
| --- | --- |
| ![M4A1](docs/Gun.webp) | ![Striker](docs/Drone.webp) |

## Run a private test

Use Node 24, pnpm 10.34.10 and a WebGL 2 browser.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm start
```

Open http://localhost:3000. For development, use `pnpm dev` and open the Vite URL. The server defaults to port 3000. Use a trusted HTTPS origin for camera, motion and AR tests on phones. The app expects to be served from the root of the origin. For a private HTTPS setup, set HOMEFRAG_DOMAIN and run Caddy using infra/Caddyfile alongside the Node process. Caddy proxies both HTTP and WebSocket traffic.

For experimental AR duels run `pnpm vision` **before** building. This requires curl and fetches Google's Pose Landmarker Lite task, checks its checksum and stages MediaPipe runtime files locally. These assets are excluded from Git. If you already built without the model, run `pnpm exec turbo run build --force` after staging it. Confirm /vision/pose.task returns a file. The optional Dockerfile includes this step. Use `docker build -t homefrag .` and `docker run --rm -p 127.0.0.1:3000:3000 homefrag`.

To create a self-contained solo game, run `pnpm --filter web solo` and open `apps/web/dist/Homefrag-Solo.html` directly in a WebGL 2 browser. The arena and range work offline. Camera modes request live video on compatible browsers. Local files may be denied camera access. Serve over HTTPS for reliable permission prompts, multiplayer and AR.

## Play

| Mode | Controls and rules |
| --- | --- |
| Solo arena | Stay in one spot and clear drone waves. Break the Overseer's pods before hitting its core. Choose an upgrade every fifth wave. |
| Play in my room | Rotational aiming with a camera background. This mode uses simulated boundaries. The camera image does not supply collision geometry. |
| Camera range | Aim at a training drone over live video. Rotate or tilt your phone with motion access, or drag if unavailable. No incoming damage. |
| Arena range | Stationary targets, no incoming damage, unlimited reloads. |
| Duo / AR | Host, tell your partner the four letters and have them join the same server. Move the cube to check synchronisation. |
| Target duel | Both players select a weapon and tap Target duel. Tap the moving target to damage the rival. The server tracks 500 HP, ammunition, cooldowns, reloads, points and best of three. The centre gives extra damage. |
| AR drone | Mark a textured surface. The first scout stays fixed for distance checks. On WebXR it begins moving after the first kill. |
| AR cube | Both players mark the same two points A and B, in order, at least 40 cm apart. The cube moves toward B in 10 cm increments. |
| AR duel | Experimental. Both players must use WebXR with camera access, CPU depth, vision assets and matching surface marks. A fresh pose, reported phone position, line of sight and matching depth are required to score. |

In solo, drag or use WASD / arrow keys to aim. Space fires, R reloads, E aims, 1 through 6 select weapons, Q cycles grenades and holding G previews a throw. Release G to throw. Tap the grenade name on touch screens to switch type. Shoot striped ammunition boxes to collect them. Pause with Escape to change the firing side, button height, effects and rendering resolution.

Use a clear, private, level space with consenting players. Keep away from stairs. Stop if tracking drifts. Effects can flash. The phone check shows available APIs. Actual permissions and simultaneous camera/depth access are tested only during use. No camera images are sent to the game server. Positions and hit claims for AR duels are transient. Scores and preferences for solo stay on the device.

## Implementation status

- Gameplay, rendering, UI and the server are TypeScript / TSX. Build tooling and Node test entry points use ESM. pnpm locks dependencies and Turbo runs build, checks and tests.
- The game uses original procedural weapons and drones. Open Armoury to rotate and zoom all six weapons and four airframes or equip a weapon. See [art credits](docs/credits.md) for the backdrop and effects. It includes six weapon profiles, recoil, aiming, limited reserves, ammo recovery, boss waves, damage feedback and three grenade effects. Grenades bounce inside the simulated arena. Their preview shows the initial arc. Smoke is visual, flash stuns drones, and frag applies radial damage.
- The WebXR tests are separate from solo. CPU depth gates drone visibility and contributes short-lived surface samples. There is no persistent multi-room reconstruction, stair detection, automatic marker alignment or full furniture physics yet. The touch fallback offers an experimental 8th Wall cube and drone without depth. If tracking fails use stationary play.
- The target duel is playable on two browsers. Physical duels are experimental. Calibration is manual. Camera alignment, cover, pose confidence and bystander rejection need physical-device validation. The server trusts client vision claims within its geometry checks. No competitive matchmaking, durable reconnect, shared grenades or accounts. Disconnect resets the duel.
- See [the test checklist](docs/findings.md) for remaining device checks. No public deployment is assumed.

## Dependencies and notices

8th Wall engine © Niantic Spatial. The server serves the unmodified npm distribution on demand under /xr, including its license and warranty disclaimer at `/xr/LICENSE` at runtime. See the [distributed binary agreement](https://github.com/8thwall/engine/blob/main/LICENSE). It is separately licensed. Do not commit the binary or any private asset pack. Saira font notices are in apps/web/public/fonts/OFL.txt. The Homefrag name and logo are reserved.

Run `python tests/camera.py` with Python Playwright and the server running locally to check simulated video, orientation, denial and camera cleanup. Set CHROMIUM to the executable path if needed.

## Motion aiming

Camera range uses video. Arena range uses the warehouse. Both use phone orientation when the browser provides it, and support drag aiming. Hold the phone at your preferred angle while starting. The first valid sample sets the center, including when readings arrive late. Tap the green gyro button to center again. Tap an amber status to retry, or pause for motion help and touch-only mode. A rate-only sensor can drift and may need periodic recentering.

Open the game directly in a phone browser and allow motion access. Try the hosted HTTPS version if a local file or preview blocks sensors. Run `pnpm --filter web solo` and `python tests/gyro.py` to simulate permission denial, late sensor events and both ranges with Playwright.
