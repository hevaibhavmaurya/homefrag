# Homefrag playtest and remaining work

## Choosing a mode

Open Squads in landscape over HTTPS. Set the format on the host, join on every phone, then choose a weapon. In team rooms, two opposite seats can accept a swap before anyone is ready. Pick the actual solid shirt colour for each participant. Use different colours and keep anyone outside the game out of view.

| Mode | What counts as a hit | Limit |
| --- | --- | --- |
| Camera, 2 to 6 players | One visible pose, a recent matching torso colour in consecutive samples, a body zone and a living rival on the other side | Lighting, occlusion, similar clothing and camera processing can produce misses or mistaken hits. There is no position proof. |
| Depth | A projected phone pose, matching depth, body zone and shirt plus the server's ray and cover checks | Every phone needs WebXR camera access and CPU depth. Mark A and B on the same level floor in the same order. |
| Target duel | The server compares a tap with a moving target | Two players, no camera or tracking. |

In depth matches the first seat can mark walls by aiming at both floor endpoints while others finish calibration. The reset arrow clears shared cover. Hold the reticle over the supply marker to claim a magazine. The server handles the nine-second respawn, frag bounces, cover checks and damage. Camera-only rooms have no shared physical coordinates, so shared pickups, cover and frags are confined to depth mode.

A dropped connection reserves the seat and pauses play for up to 25 seconds. Keep the tab open. Leaving deliberately, closing the page, rotating out of a session or restarting the server can end a match. After a match, every player must choose Play again for the next countdown.

## Room play

Mark floor segments for cover. Pause to save or restore up to three local layouts. For each reload, place the drone at the same physical point with the phone facing the same direction. Verify alignment and clear outdated marks. Only marked segments persist. The brief depth scan and furniture detections stay on the device. Furniture recognition needs WebXR camera access, CPU depth and the optional model from the vision setup. High and Ultra use volumetric smoke. Lower settings use sprites.

## Progress

Solo and match XP earn local coins. The free ten-tier track awards 10 coins per tier. Armoury offers a muzzle brake, unlockable finishes and two coin purchases. These are browser-local rewards without cash value. Career → Online standings supports guest profiles and a single-use five-minute transfer code. Move the profile from a signed-in browser to a browser with no guest cookie. The previous cookie expires logically on transfer. Keep the code private. The top 20 list counts completed depth matches with distinct registered guest IDs. Configure persistent SQLite storage before expecting scores to survive a restart.

## Release checklist

- [x] Reproduce the missing weapon path in source and render equipped models independently of the menu. Check a simulated 2v2 pistol and a two-browser rifle duel.
- [ ] Repeat the weapon check on iPhone Safari and Android Chrome, including Moto G60. Inspect all six guns after a loadout change, ADS, reload, rematch and an interrupted network connection.
- [ ] Measure drift and scale against measured floor marks at startup, after 10 minutes and after tracking recovery. Verify manual layout alignment in different rooms. Automatic relocalization and persistent full-room meshes remain open.
- [ ] Evaluate step and furniture detections against recorded scenes. The step heuristic is experimental. Play only in clear level spaces away from stairs.
- [ ] Measure false hits with consenting testers crossing, wearing similar colours and standing behind cover. Stronger identity binding and tamper resistance remain open. Keep camera matches unranked.
- [ ] Check team recovery on Wi-Fi and cellular with delays and packet loss. Verify simultaneous claims, grenade trajectories, rematch votes and host departure on devices.
- [ ] Tune the extra flanking scout, doorway navigation and ammo drops. Test smoke occlusion and debris on lower-end GPUs.
- [ ] Review glove anatomy, first-person framing, material wear and weapon audio on phones. The models are made in code with skinned fingers and generated surface maps. Artist review and photorealistic asset work remain open.
- [ ] Profile frame times, memory, heat and battery at each quality setting. Test the production deployment, traffic limits and database recovery before launch.
- [ ] Long-term account recovery, synced unlocks, broader modification options, managed seasons and competitive rankings remain open.

## Regression commands

Run pnpm check and pnpm --filter web solo. For browser tests run pnpm --filter web vision before building, start the server on port 3000, then run node apps/web/tests/online.ts, python tests/team.py, python tests/friend.py, python tests/handling.py and python tests/room.py. The Python tests use Playwright and Chromium. The team test uses Pillow to check the weapon region in a screenshot. These tests simulate sensors, participants or both.
