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
