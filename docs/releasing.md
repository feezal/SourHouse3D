# Versions and releases

The version stands in `package.json` and nowhere else; the page (end of the menu at the top right), `sourhouse3d --version` and `/api/status` read it from there.

The first release is `1.0.0-dev.1` (`-dev.0` came no further than npm). Until then `"private": true` in `package.json` stopped `npm publish` and the release workflow; put back, it does so again.

## Counting

| Version | For | npm dist-tag | Image tags | GitHub |
| --- | --- | --- | --- | --- |
| `1.0.0-dev.0`, `-dev.1` … | a state to try, any time | `dev` | the version, `dev` | pre-release |
| `1.1.0-beta.0`, `-rc.0` … | believed to be ready, wants testing | `next` | the version, `next` | pre-release |
| `1.0.0-beta.0` … | everybody: there is no final version yet | `latest` | the version, `latest` | latest release |
| `1.0.0` | everybody | `latest` | the version, `1.0`, `1`, `latest` | latest release |

- Semantic versioning, about what others rely on: the project file, the command and its options, the server's settings and data folder, the export for feezal.
- The number behind `-dev.` goes up with each release of that kind and starts at 0 again for the next version. After a final `1.0.0` comes `1.1.0-dev.0`.
- After `x.24` comes `(x+1).0`, not `x.25`.
- Only the betas of 1.0.0 are ordinary releases. Those of every later version are pre-releases again; `plan()` sees to it.
- A version is never used twice, not even one that failed half way.

`scripts/release.mjs` knows this table; the workflow and npm ask it. A version of another form, a missing section in the changelog, a tag that does not fit
`package.json`, or a trial version on its way to `latest` stops the release.

## A release

1. `CHANGELOG.md`: a section `## <version> (<date>)`, written for those who use the program, not a list of commits. Whoever reported or suggested something is thanked by name.
   It becomes the text of the GitHub release.
2. `npm version <version> --no-git-tag-version` (changes `package.json` and the lock file), then `npm run check`, `npm run build`, and `npm run test:e2e` on a machine with a graphics
   card: GitHub's have none and run only some of the browser tests (`test:e2e:ci`). *Actions → Desktop application → Run workflow* gives installers to try, without publishing.
3. Look at what would go out: `npm pack --dry-run`; and try it: `npm pack && scripts/try-package.sh sourhouse3d-<version>.tgz`. The container image: `scripts/try-image.sh`.
4. Commit, tag, push the tag: `git tag -a v<version> -m v<version> && git push origin v<version>`.

The tag starts `.github/workflows/release.yml`:

1. It checks the tag, runs the tests, and builds and starts the [desktop application](desktop.md) on Windows, macOS and Linux. **If one of them fails, nothing is published at all.**
2. The npm package (with provenance) and the image for amd64 and arm64 go out.
3. The GitHub release is made as a draft, gets the ten files of the desktop application and the page as an archive of plain files, and becomes visible only when all of them have arrived.

A run that fails is red and GitHub writes to whoever pushed the tag. If the reason lies outside, run the failed jobs again: what is on npm already is left out, and a draft is gone on with.
The files' names stand in `scripts/release.mjs` (`desktopFiles`), and a test compares them with the README.

## The first release

How it was done, for whoever sets this up again. In this order; every step is the maintainer's.

0. **What an organisation needs that a personal account does not.** The repository belongs to the organisation `feezal`, so look there once, under *Settings*:
   - *Actions → General*: this repository may use Actions, and not only those of the organisation itself: the workflows use `actions/*` and `docker/*`.
     *Workflow permissions* may stay on "read": each job asks for what it needs.
   - *Packages → Package Creation*: members may create **public** container packages. Otherwise the image cannot be made public in step 8.
   - After moving the repository: `git remote set-url` in every checkout, and no new repository under the old address, or its redirect is gone.
1. The repository is at `github.com/feezal/SourHouse3D`, and *Test* is green there. (The name with this spelling is needed: npm compares it with `repository.url`.) It can still be a
   private one; for a private one GitHub counts the minutes, and those of macOS many times over.
2. *Actions → Desktop application → Run workflow*. Take the installers from the run and try them on a real Windows and a real Mac: the first start as the README describes it, an example house, saving, a double click on the file, the assistant's key.
3. The repository is public: the README leads to its releases, and the attestations and the trusted publishing need it.
4. Take `"private": true` out of `package.json`. That is the only switch. It also brings the look for newer versions into the application's menu. Take the "not released yet" out of the changelog. `README.md` and `docs/examples/compose.yaml` are
   written for the state after this release already.
5. **The name on npm.** Trusted publishing is set up in the settings of a package, so the package has to be there first. And npm gives the very first version of a package the tag `latest`,
   whatever `--tag` says, so the first one must not be a `-dev`. An empty placeholder solves both. In an empty folder:

   ```sh
   echo '{"name": "sourhouse3d", "version": "0.0.0", "description": "A placeholder. Try: npm install -g sourhouse3d@dev", "license": "AGPL-3.0-only", "repository": "github:feezal/SourHouse3D"}' > package.json
   npm login && npm publish --access public
   ```

   Until 1.0.0 is out, `npm install sourhouse3d` then gets the placeholder, and `sourhouse3d@dev` the program.
6. On npmjs.com, settings of the package, *Trusted publisher*: GitHub Actions, `feezal`, `SourHouse3D`, workflow `release.yml`, no environment, `npm publish` allowed. The spelling counts, and npm does not check it before the
   first publish. An entry cannot be changed: one that names another owner is deleted and made anew.
   npm forgets an entry that no release has used within two days, so do this right before the next step.
7. The tag, as above.
8. The image: after the first run open the package `sourhouse3d` under *Packages* of the organisation, *Package settings → Change visibility*, and make it public (this cannot be taken back); until then only members can pull it.
9. Check: every file of the README's table is on the release page; `npm view sourhouse3d dist-tags` (`latest` must not be a `-dev`), `docker pull ghcr.io/feezal/sourhouse3d:dev`, `npm install -g sourhouse3d@dev`.
