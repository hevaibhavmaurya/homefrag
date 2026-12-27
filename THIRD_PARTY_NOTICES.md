# Third-party notices

The [MIT license](LICENSE) covers original Homefrag code and documentation. It does not relicense dependencies, media, model weights, branding or third-party artwork visible in screenshots. Keep the applicable notices when redistributing.

## Runtime components

| Component | Source and terms |
| --- | --- |
| 8th Wall XR Engine | © 2026 Niantic Spatial, Inc. The binary is separately licensed under the [XR Engine License Agreement](https://github.com/8thwall/engine/blob/main/LICENSE). Review the [license shipped with the installed version](https://homefrag.885870.xyz/xr/LICENSE) before distribution. The server serves it from the installed npm package. |
| MediaPipe Tasks Vision | [MediaPipe](https://github.com/google-ai-edge/mediapipe) provides the browser runtime. The [setup script](apps/web/vision.mjs) retrieves Google's Pose Landmarker Lite and optional EfficientDet Lite0 assets. Check the model terms separately from the source license. |
| Three.js and Rapier | See the [Three.js license](https://github.com/mrdoob/three.js/blob/dev/LICENSE) and [Rapier project](https://github.com/dimforge/rapier). The standalone build includes bundled dependency notices. |
| React, Socket.IO, Zustand, Zod and build dependencies | See the [web manifest](apps/web/package.json), [root manifest](package.json) and [lockfile](pnpm-lock.yaml). Consult each installed package’s license for the exact version. |
| Saira fonts | Copyright 2020 The Saira Project Authors. [SIL Open Font License 1.1](apps/web/public/fonts/OFL.txt). |

## Artwork and sound

See [asset credits](docs/credits.md) for sources, authors and edits. The smoke and explosion sprite sheets have unverified origins. Obtain permission or replace them with documented alternatives before redistributing those assets. The Homefrag name and logo are reserved.

For a dependency inventory after installation, run `pnpm licenses list`. That inventory does not cover every model, image or audio file.
