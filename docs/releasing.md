# Versions and releases

The version stands in `package.json` and nowhere else; the page (end of the menu at the top right), `sourhouse3d --version` and `/api/status` read it from there.

**Nothing has been released yet**, and nothing can be by accident: `"private": true` in `package.json` stops `npm publish`, the release workflow, and the
link to the source in the menu. See [The first release](#the-first-release).

## Counting

| Version | For | npm dist-tag | Image tags | GitHub |
| --- | --- | --- | --- | --- |
| `1.0.0-dev.0`, `-dev.1` … | a state to try, any time | `dev` | the version, `dev` | pre-release |
| `1.0.0-beta.0`, `-rc.0` … | believed to be ready, wants testing | `next` | the version, `next` | pre-release |
| `1.0.0` | everybody | `latest` | the version, `1.0`, `1`, `latest` | latest release |

- Semantic versioning, about what others rely on: the project file, the command and its options, the server's settings and data folder, the export for feezal.
- The number behind `-dev.` goes up with each release of that kind and starts at 0 again for the next version. After a final `1.0.0` comes `1.1.0-dev.0`.
- After `x.24` comes `(x+1).0`, not `x.25`.
- A version is never used twice, not even one that failed half way.

`scripts/release.mjs` knows this table; the workflow and npm ask it. A version of another form, a missing section in the changelog, a tag that does not fit
`package.json`, or a trial version on its way to `latest` stops the release.

## A release

1. `CHANGELOG.md`: a section `## <version> (<date>)`, written for those who use the program, not a list of commits. Whoever reported or suggested something is thanked by name.
   It becomes the text of the GitHub release.
2. `npm version <version> --no-git-tag-version` (changes `package.json` and the lock file), then `npm run check`, `npm run build`, and `npm run test:e2e` on a machine with a graphics
   card: GitHub's have none and run only some of the browser tests (`test:e2e:ci`).
3. Look at what would go out: `npm pack --dry-run`; and try it: `npm pack && scripts/try-package.sh sourhouse3d-<version>.tgz`.
4. Commit, tag, push the tag: `git tag -a v<version> -m v<version> && git push origin v<version>`.

The tag starts `.github/workflows/release.yml`: it checks the tag, runs the tests, then publishes the npm package (with provenance) and the image for amd64 and arm64, and at last the
GitHub release with the page as an archive of plain files. If a job fails for a reason outside, run the failed jobs again; what is on npm already is left out.

## The first release

In this order; every step is the maintainer's.

1. The repository is public at `github.com/feezal/SourHouse3D`, and *Test* is green there. (The name with this spelling is needed: npm compares it with `repository.url`.)
2. Take `"private": true` out of `package.json`. That is the only switch. Take the "no released version yet" out of `README.md`, the changelog and `docs/examples/compose.yaml`.
3. **The name on npm.** Trusted publishing is set up in the settings of a package, so the package has to be there first. And npm gives the very first version of a package the tag `latest`,
   whatever `--tag` says, so the first one must not be a `-dev`. An empty placeholder solves both. In an empty folder:

   ```sh
   echo '{"name": "sourhouse3d", "version": "0.0.0", "description": "A placeholder. Try: npm install -g sourhouse3d@dev", "license": "AGPL-3.0-only", "repository": "github:feezal/SourHouse3D"}' > package.json
   npm login && npm publish --access public
   ```

   Until 1.0.0 is out, `npm install sourhouse3d` then gets the placeholder, and `sourhouse3d@dev` the program.
4. On npmjs.com, settings of the package, *Trusted publisher*: GitHub Actions, `feezal`, `SourHouse3D`, workflow `release.yml`, no environment, `npm publish` allowed.
   npm forgets an entry that no release has used within two days, so do this right before the next step.
5. The tag, as above.
6. The image: after the first run open the package `sourhouse3d` in the GitHub profile, *Package settings*, and make it public; until then only the maintainer can pull it.
7. Check: `npm view sourhouse3d dist-tags` (`latest` must not be a `-dev`), `docker pull ghcr.io/feezal/sourhouse3d:dev`, `npm install -g sourhouse3d@dev`.
