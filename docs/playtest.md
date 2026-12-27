# Homefrag playtest and remaining work

## Friend matches

Open Squads in landscape over HTTPS. Choose a format, invite friends and pick a weapon. When every seat is filled, each player taps Play and allows camera access. Motion access adds weapon sway. Opposite team seats can swap before anyone starts. Target and depth experiments are only available with `?test=arena`.

Centre your friend to scan their outfit in a duel. In group matches, centre one player and tap their number. Use distinct clothing and keep bystanders out of the play area. Similar clothing, poor lighting and an incorrect initial scan can cause false hits. All pose and outfit processing stays on the phone. The server trusts client detection claims.

- Tap Frag or Smoke to throw at the scanned rival's estimated range. A tap without a lock uses 3 m and cannot assign frag damage to a player. Hold to choose a distance between 1 and 7 m, then release. Each player has one of each per round.
- Flight takes 1.1 seconds. Frags deal up to 225 damage to one confirmed rival and fall off to zero at 2.6 m from the estimated landing. Smoke grows, screens shots and dissipates over 7.5 seconds. Everyone sees a player-number callout, fuse timer, flight and impact, including teammates and players without a target lock. The blast does not damage teammates.
- In group matches, phones send temporary range and horizontal offsets for recognised player numbers. Camera frames and clothing samples stay on each device. The server estimates each viewer’s distance at release from recent observations by the thrower or viewer. Close smoke fills the screen and blocks shots even for teammates. Farther away the plume stays visible. Without a reliable estimate the game shows a light haze that does not block hits. Untracked flights use a representative arc.
- In 2v2, have P3 throw at P4 with P1 beside the landing point and P2 farther away. Check both screens, look away during smoke, verify that no teammate loses health and confirm the haze clears. Repeat with no lock and after reconnecting.
- Camera matches estimate distance from shoulder span at release. There is no shared physical coordinate system, wall collision, or tracking of a target moving away after release. Compare estimates against floor marks on each phone. Check that a missed throw never damages an unrelated player.
- Pause freezes the match for everyone. Each player can call one 20-second pause per round and resume it early. Turning the phone upright suspends local input while the match continues. Return to landscape to play.
- Check weapon tilt in both landscape orientations, automatic fire, smoke overlap, low-health feedback, background music, mute, and reduced effects on physical phones.

A dropped connection reserves the seat and pauses play for up to 25 seconds. Keep the tab open. Leaving deliberately, closing the page, or restarting the server can end a match. After a match, every player must choose Play again for the next countdown.

## Room play

Mark floor segments for cover. Pause to save or restore up to three local layouts. For each reload, place the drone at the same physical point with the phone facing the same direction. Verify alignment and clear outdated marks. Only marked segments persist. The brief depth scan and furniture detections stay on the device. Furniture recognition needs WebXR camera access, CPU depth and the optional model from the vision setup. Drone waves have no grenade controls.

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
