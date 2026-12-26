# Homefrag

A mobile browser game about clearing a room of rogue drones. Built from the Homefrag solo prototype. Early development build.

## Play locally

Use Node 24 and pnpm 10.34.10. Run `pnpm install --frozen-lockfile`, `pnpm check`, then `pnpm start`. Open http://localhost:3000 in a WebGL 2 browser. Use a trusted HTTPS origin for phone sensors and WebXR.

- **Solo arena** works without camera permissions. Drag or use arrow keys to aim. Space fires, R reloads, E toggles aim, 1–3 select weapons and Escape pauses.
- **Play in my room** uses a local camera background and rotational aiming. Stay in one clear spot. This mode does not detect furniture or support positional tracking. Includes flashing effects.
- **Shooting range** provides repeatable targets without incoming fire. Pause for left-handed controls and fire height.
- **Cube lab** is an experimental alignment test separate from combat. No camera frames are sent to the server.

Room tracking, device heat and multiplayer hit accuracy require physical-device testing. This build does not implement competitive 1v1.

The Homefrag name and logo are reserved. Do not commit private model packs, proprietary tracking binaries, recordings or secrets.

## Cube test

Host on one device and enter the four letters on a second device using the same server. Move the cube from either device. A new room starts at 0 cm and cycles back to zero after 40 cm. A third connection is refused. The 2D preview tests networking only.

For the physical test use two WebXR phones supporting hit testing and DOM overlay. Each player starts AR, aims the ring at the same tabletop mark A, taps Mark A and repeats for B at least 40 cm away. Compare both cube bases against a ruler along A to B. The devices share just the offset. Each measures its own local reference points. Walk back three metres in a clear space and return, then record the physical error. Reset and mark again if tracking shifts.

This experiment uses Socket.IO for ephemeral rooms. It does not run a combat server. The camera indicator checks for an XR camera object only. Simultaneous image inference, automatic map alignment, iPhone world tracking and 15–30 minute thermal tests are pending. The solo renderer uses the handoff’s JavaScript gameplay and original procedural models. The cube menu uses React and Zustand. No paid models or tracking binaries are bundled.

## Verification

Run `pnpm check` to build and check the TypeScript and wave rules. For the optional browser smoke test, install Python Playwright, start the server, then run `CHROMIUM=/path/to/chromium python tests/smoke.py`. Use a separate temporary browser profile. The test covers two browser contexts on one machine. Test the camera and alignment separately on real phones before relying on AR.

The server uses port 3000 unless PORT is set. Put it behind HTTPS with WebSocket forwarding for a private device trial. Do not expose the development server as a public matchmaking service.
