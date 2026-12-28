# Homefrag

**[Play Homefrag](https://homefrag.885870.xyz/)** · [How to play](#how-to-play) · [Run locally](#run-locally) · [Contribute](CONTRIBUTING.md) · [Support](SUPPORT.md)

[![Homefrag checks](https://github.com/hevaibhavmaurya/homefrag/actions/workflows/check.yml/badge.svg?branch=master)](https://github.com/hevaibhavmaurya/homefrag/actions/workflows/check.yml)
[![Code license MIT](https://img.shields.io/badge/code-MIT-ccff41)](LICENSE)

Homefrag is a browser AR shooter for phones. Defend your room against waves of drones or invite up to five friends to a private match. Turn your phone to aim and tap to fire. No app install is required.

[![Homefrag home screen with the M4A1 loadout and Solo and Multiplayer buttons](docs/Menu.webp)](https://homefrag.885870.xyz/)

## How to play

Open [homefrag.885870.xyz](https://homefrag.885870.xyz/) on your phone. Hold it sideways, run **Phone check**, and allow motion and camera access when prompted. Use a clear, level indoor area with consenting adults. Keep away from stairs and bystanders. Stop if tracking drifts. Effects can flash.

- **Solo** — Aim at a textured floor to place the first drone. Tap Aim to toggle the sights or hold it for a quick look. Collect ammunition by centring the magazine marker. A boss arrives every fifth wave.
- **Multiplayer** — Choose a duel, three or four player free-for-all, 2v2 or 3v3. Create a room and share its four-letter code privately. Pick a loadout while player detection downloads. Everyone taps Play.
- **Player scans** — In a duel, centre your friend until the scan completes. In group matches, centre one player at a time and tap their player number. Tap again to unlink a mistaken scan. Distinct clothing helps. The reticle shows head, body or limb when a target is confirmed.

| Create or join a match | Inspect a Scout |
| --- | --- |
| ![Private room creation and join controls](docs/Multiplayer.webp) | ![Scout airframe in the Armoury](docs/Drone.webp) |

| Customise a weapon | Get help or share the game |
| --- | --- |
| ![M4A1 in the Armoury with attachment and fire mode controls](docs/Gun.webp) | ![Support tab with Instagram, GitHub, bug reporting and sharing](docs/Support.webp) |

### Device support and privacy

Room tracking uses WebXR on compatible Android devices and the separately licensed 8th Wall engine on supported iPhones. Stationary solo uses rotation with a camera background. Menus, solo room tracking and camera matches stay in landscape even with Portrait Orientation Lock enabled. Allow motion access for automatic switching between left and right.

Camera frames and clothing samples stay on the device. The server handles room membership, match events, hit claims and temporary position estimates. Detection can confuse players in poor light or similar outfits. Play with people you trust. Optional guest profiles use a browser cookie and server-side scores. Solo progress and preferences stay in the browser.

See [the mobile checklist](docs/mobile-check.md) and [match rules and limitations](docs/playtest.md).

## Run locally

Install Node.js 24, pnpm 10.34.10 and curl. Use a browser with WebGL 2.

```sh
git clone https://github.com/hevaibhavmaurya/homefrag.git
cd homefrag
pnpm install --frozen-lockfile
pnpm vision
pnpm check
pnpm start
```

Open [localhost on port 3000](http://localhost:3000/). The vision step downloads the model files, verifies their checksums and stages the runtime before the build. For phone tests, use a trusted HTTPS origin. A phone’s localhost points to the phone itself.

For live editing, run `pnpm dev`. Use the production build above for end-to-end camera, caching and offline tests. To build a portable stationary solo game, run `pnpm --filter web solo` and open `apps/web/dist/Homefrag-Solo.html`. Camera permissions may require HTTPS.

[Development, tests and self-hosting](docs/development.md) · [Device verification](docs/findings.md) · [Design notes](docs/reference-review.md)

## Project map

| Path | Responsibility |
| --- | --- |
| [apps/web](apps/web) | TypeScript, React, Three.js, browser sensors, AR and local vision workers |
| [apps/game-server](apps/game-server) | Node.js, Socket.IO, room coordination and guest profiles |
| [packages/tracking](packages/tracking) | Body hit regions, clothing samples and short-lived tracking |
| [packages/sim](packages/sim) | Match rules, scoring, drone waves and throwables |
| [packages/protocol](packages/protocol) | Message validation with Zod |
| [packages/roommap](packages/roommap) | Floor, depth and cover geometry |
| [tests](tests) | Python browser integration checks |

## Community

Tap the Instagram icon in the home lobby for help. In **Settings → Support**, you can also report a bug or share the public game link without including your room code.

[Instagram support](https://www.instagram.com/hevaibhavmaurya/) · [GitHub profile](https://github.com/hevaibhavmaurya) · [Report a bug or suggest a feature](https://github.com/hevaibhavmaurya/homefrag/issues/new/choose)

Read the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). Report security concerns [privately](SECURITY.md). Never post camera frames, room codes, cookies or transfer codes.

## License

Homefrag’s original source code and documentation are available under the [MIT License](LICENSE). The Homefrag name and logo are reserved. Third-party software, fonts, model files and media have separate terms. Review [third-party notices](THIRD_PARTY_NOTICES.md) and [asset credits](docs/credits.md) before redistributing a build. The smoke and explosion sheets still need provenance verification.
