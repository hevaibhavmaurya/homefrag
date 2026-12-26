# Verification

Run `pnpm check` with Node 24. For a browser smoke test, install the Python Playwright package, start the production server and run `CHROMIUM=/path/to/chromium python tests/smoke.py`. The smoke test advances range physics manually to avoid depending on software rendering speed.

The simulator covers range damage, grenade release, controls, two clients, pairing, cube offset, target duel, disconnect and offline launch. A synthetic blank frame processed by the local pose worker produced no landmarks in Chromium. That test establishes model loading only.

## Physical-device checks still pending

Record the phone model, browser, graphics level and observations for each test. Do not include camera frames or other people's identifying details.

1. Deny sensors. Verify manual aim and solo. Reopen in HTTPS and test camera and orientation separately.
2. Place a drone. Compare the displayed distance with 1, 2 and 4 metres. Target less than 10% error. Walk 3 metres and back on a clear level floor. Target under 10 cm drift. Check a loop through three clear rooms separately against 30 cm.
3. With two phones mark A then B. Check the shared cube against a ruler at 3 metres. Target under 15 cm separation. Reset if misaligned. Check resurfacing after a tracking interruption.
4. Check each session reports both camera and depth before testing AR duels. Test visible chest shots, cover and bystanders with consent. Target at least 90% clear chest hits and zero hits in 50 blocked shots and 50 attempts in each bystander arrangement. Stop testing matches if any wrong person registers.
5. Play for 15 and 30 minutes. Compare average and recent FPS in Pause. Record thermal throttling, crashes, frame stalls and battery change. The browser monitor measures frame times only.
6. Verify iPhone AR startup and recovery. Validate the fallback on a device without WebXR. Desktop emulation does not count as a pass.
