# Releases

Versions follow [Conventional Commits](https://www.conventionalcommits.org/), read by
[semantic-release](https://semantic-release.gitbook.io/):

- `fix:` → patch release (0.0.x)
- `feat:` → minor release (0.x.0)
- `feat!:` or `BREAKING CHANGE:` → major release (x.0.0)

`build:`, `ci:`, `docs:`, `chore:` and `style:` do not release.

## How to release

A maintainer releases from their machine, in a checkout of an up-to-date `main`:

1. Bring `develop` into `main` (fast-forward) and push `main`.
2. Version, changelog, tag and GitHub Release:

   ```bash
   GITHUB_TOKEN=$(gh auth token) pnpm release
   ```

   semantic-release picks the version, updates `CHANGELOG.md` and the four `package.json`, commits
   `chore(release): x.y.z`, pushes the `vx.y.z` tag and creates the GitHub Release. It does not publish to npm.

3. Publish the four packages:

   ```bash
   pnpm release:publish
   ```

   pnpm builds and publishes one package at a time, `@layerall/core` first. Each publish asks to confirm the npm
   account's 2FA in the browser. A version already on npm is skipped, so running it again after a failure publishes
   only what is missing.

4. Bring the release commit back to `develop` (fast-forward) and push `develop`.

## Why pnpm publishes

`@layerall/sdk`, `@layerall/cli` and `@layerall/plugin-prometheus` depend on `@layerall/core` through `workspace:*`.
`pnpm publish` writes the released version in its place; `npm publish`, which `@semantic-release/npm` runs, keeps
`workspace:*`, and npm cannot install it. That is how 2.0.1, 2.0.2 and 2.1.0 of those three packages broke; they are
deprecated on npm. The npm account uses a security key for 2FA, and only an interactive terminal can show the browser
confirmation it needs, so publishing stays out of semantic-release and out of the `Release` workflow.

## Local dry-run

```bash
pnpm release:dry
```

## Changesets

For local pre-release iteration you can also use changesets:

```bash
pnpm changeset
pnpm changeset version
```
