# Homefrag

Homefrag is a phone-first, open development build of a browser drone shooter. The client uses strict TypeScript, Three.js, Vite and React. The Node server uses Socket.IO and Zod. Rapier handles stationary grenade motion. Room throws use a shared fixed-step simulation. Local AR support depends on device capabilities.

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

For experimental AR duels run `pnpm vision` **before** building. This requires curl and fetches Google's Pose Landmarker Lite task, checks its checksum and stages MediaPipe runtime files locally. These assets are excluded from Git. If you already built without the model, run `pnpm exec turbo run build --force` after staging it. Confirm /vision/pose.task returns a file. The optional Dockerfile includes this step. Use `docker build -t homefrag .` and `docker run --rm -v homefrag-data:/app/data -p 127.0.0.1:3000:3000 homefrag`.

To create a self-contained solo game, run `pnpm --filter web solo` and open `apps/web/dist/Homefrag-Solo.html` directly in a WebGL 2 browser. Stationary solo waves use live video and phone rotation. Camera modes request live video on compatible browsers. Local files may be denied camera access. Serve over HTTPS for reliable permission prompts, multiplayer and AR.

## Play

[Mobile tracking, cover and multiplayer checks](docs/mobile-check.md)

| Mode | Controls and rules |
| --- | --- |
| Solo | Use HTTPS. Choose Solo. Tracking starts automatically. Aim toward a textured floor for best alignment. Turn or step sideways to check the first scout. WebXR uses surface hit tests and optional depth. The alternative tracker uses visual features without depth. Tap Aim to keep the sights up while firing, or hold it to use them briefly. Aim at the magazine marker briefly to collect it. |
| Stationary solo | Available in the standalone build and as a fallback if room tracking fails. Rotational aiming with a camera background. This mode uses simulated boundaries. The camera image does not supply collision geometry. |
| Camera range (diagnostics only, `?test=arena`) | Aim at a training drone over live video. Rotate or tilt your phone with motion access. Wait for the motion check before play. No incoming damage. |
| Multiplayer | Create a room and use Invite to share the four letters or a join link. Open the link, select Join on Home, then confirm the prefilled code. |
| Camera matches | Host or join a duel, free-for-all or team room. Choose a weapon to share your loadout immediately. Tap Play on each phone. In a duel, centre the other player until the outfit scan completes. In group matches, centre one player at a time and tap their P number. Tap a linked number again to clear it. Torso and visible trouser colours stay on the phone for the session. Keep bystanders out of view. Clothing and pose checks can make mistakes. |
| Target duel | No camera required. Available only as Target test in `?test=arena`. Tap the moving target to damage the rival. The server tracks 500 HP, ammunition, cooldowns, reloads, points and best of three. The centre gives extra damage. |
| AR drone | Allow tracking to settle. The first scout hovers for four seconds for distance checks, then patrols. On WebXR, fight successive enemies, reload and survive a boss every fifth wave. Pause and choose Room layout → Restart waves. |
| AR cube | Both players mark the same two points A and B, in order, at least 40 cm apart. The cube moves toward B in 10 cm increments. |
| Depth matches | Experimental. Use Depth test in `?test=arena` for calibrated play. For larger groups choose 3 or 4 player free-for-all, 2v2 or 3v3. All players must use WebXR with camera access, CPU depth, vision assets and matching surface marks. A fresh pose, reported phone position, line of sight and matching depth are required to score. |

In stationary waves, turn the phone to aim. Space fires, R reloads, E aims, and 1 through 6 select weapons. Shoot striped ammunition boxes to collect them. Pause with Escape or the pause button to switch firing side, sound or haptics. Open Settings from the lobby for button height, effects and rendering resolution.

Use a clear, private, level space with consenting players. Keep away from stairs. Stop if tracking drifts. Effects can flash. The phone check shows available APIs. Actual permissions and simultaneous camera/depth access are tested only during use. No camera images are sent to the game server. Positions and hit claims for AR duels are transient. Scores and preferences for solo stay on the device.

## Implementation status

- Gameplay, rendering, UI and the server are TypeScript / TSX. Build tooling and Node test entry points use ESM. pnpm locks dependencies and Turbo runs build, checks and tests.
- The game uses original procedural weapons and drones. Open Armoury to rotate and zoom all six weapons and four airframes or equip a weapon. See [art credits](docs/credits.md) for the backdrop and effects. It includes six weapon profiles, recoil, aiming, limited reserves, ammo recovery, boss waves, damage feedback and two throwables in friend matches. Tap Frag or Smoke to use estimated range, or hold and release to choose the distance. See [friend match controls](docs/playtest.md) for timing and limitations.
- Room play supports locally saved cover, a flanking scout from wave two, and optional on-device depth and furniture checks. Restore cover at the same origin and orientation. Automatic relocalization remains open.
- Connection loss pauses a match for up to 25 seconds. Depth matches use shared marked cover, ammo and frag simulation. Clients still supply vision claims. See the [playtest guide and pending work](docs/playtest.md) before testing.
- See [the test checklist](docs/findings.md) for remaining device checks. No public deployment is assumed.

## Landscape and guest scores

Turn the phone sideways before playing. Portrait pauses the camera game and exits immersive AR. Re-enter AR and mark the room again after rotating back. The phone controls aim. Tap the on-screen aim button to raise or lower the sights, or hold it to raise them briefly.

Career can create an optional guest profile tied to a browser cookie. A server restart clears scores by default outside Docker. Set HOMEFRAG_DB to a writable SQLite path to retain them. The Docker command above uses a named volume. Use the one-time profile transfer before clearing cookies. Local finishes and solo XP stay on this browser.

With the production server running, use `node apps/web/tests/online.ts` to test all five room formats with simulated poses. Use `python tests/vision.py /path/to/pose.jpg` with Google's [test photo](https://storage.googleapis.com/mediapipe-assets/pose.jpg) for a worker test. These checks do not verify physical tracking.

## Dependencies and notices

8th Wall engine © Niantic Spatial. The server serves the unmodified npm distribution on demand under /xr, including its license and warranty disclaimer at `/xr/LICENSE` at runtime. See the [distributed binary agreement](https://github.com/8thwall/engine/blob/main/LICENSE). It is separately licensed. Do not commit the binary or any private asset pack. Saira font notices are in apps/web/public/fonts/OFL.txt. The Homefrag name and logo are reserved.

Run `python tests/camera.py` with Python Playwright and the server running locally to check simulated video, orientation, denial and camera cleanup. Set CHROMIUM to the executable path if needed.

## Motion aiming

Both solo modes check for rotation before starting the camera. Gently turn the phone during setup, then aim by rotating or tilting. Tap the motion indicator to recenter. Aim opens the sights. Swipes and keyboard movement cannot steer the view. A rate-only sensor can drift. Pause to adjust the center mark, haptics or handedness.

Serve over HTTPS and allow motion and camera access. Run `python tests/peek.py` to lean past a marked wall and fire. Run `python tests/sights.py` to check Aim and Fire with real touches, and `python tests/arexit.py` to leave solo AR safely. Run `python tests/iphone.py` to check the sideways iPhone menus and the full-screen AR camera. Run `pnpm --filter web solo` and `python tests/gyro.py` to exercise the standalone build with simulated permissions, orientation and video. For regression tests only, `?test=arena` exposes stationary scenes without camera inputs. The separate target duel is a network test.

See the [reference review](docs/reference-review.md) for gameplay priorities and coverage.

## Weapon and fallback checks

With the server running, run `python tests/handling.py` to exercise all six weapons and `python tests/fallback.py` to check simulated room placement, thumb controls and rotation. The shotgun loads one shell per cycle and firing interrupts the remaining reload. AR and the camera range share slide, pump, bolt, magazine and support-hand animation. The fallback test injects a simulated tracking engine and cannot validate the actual hardware or camera feed.
