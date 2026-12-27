# Contributing to Homefrag

Start with the [setup guide](README.md#run-locally) and [code of conduct](CODE_OF_CONDUCT.md). Bug reports, device checks, documentation and code are welcome.

1. Search [existing issues](https://github.com/hevaibhavmaurya/homefrag/issues). For a substantial change, describe the player problem and proposed behaviour before implementing it.
2. Fork the repository, create a focused branch from `master` and install with the locked pnpm version. Production access and deployment secrets are unnecessary.
3. Follow the surrounding TypeScript style. Keep browser processing local and validate multiplayer messages on the server. For a bug, add a regression check and show it failing before the fix.
4. Run `pnpm check` and `pnpm --filter web solo`. Follow [the browser suite instructions](docs/development.md#browser-suite) for gameplay changes. Test both landscape directions and separate physical device results from simulation.
5. Open a pull request targeting `master`. Describe the impact and how you verified it. For UI changes, use a synthetic scene or menu screenshot without personal data.

Keep changes scoped. Do not include secrets, local databases, downloaded models, generated bundles, private packs, `docs/pending.md`, `.agents/` or `skills-lock.json`. Record the source, author, license and modifications of any new assets in [credits](docs/credits.md). Submit only work you can contribute under the [project license](LICENSE) or clearly documented compatible third-party terms.

For help, see [Support](SUPPORT.md). For sensitive issues, use [private reporting](SECURITY.md).
