# Publishing the client to npm

The client lives in `client/` (npm workspace `lighty-errors-client`). The tarball contains only `dist/`, `README.md`,
`LICENSE` and `package.json`; `prepublishOnly` builds `dist/` first.

One-time:

```bash
npm login                                # your npm account (2FA code if enabled)
npm view lighty-errors-client            # "404 Not Found" = the name is free
```

If the name is taken, rename it in `client/package.json` (e.g. `@<your-npm-user>/lighty-errors`) and in the import
examples (`client/README.md`, the app's "Connect an app" snippet in `web/src/pages/ProjectSettingsPage.svelte`).

Every release (from the repo root):

```bash
npm version patch -w client              # 0.1.0 -> 0.1.1 (minor / major as needed); edits client/package.json
npm pack -w client --dry-run             # check the file list
npm publish -w client                    # builds and publishes (publishConfig.access = public)
git add client/package.json package-lock.json && git commit -m "chore(client): release x.y.z"
```

The first release is already at 0.1.0, so for it just run `npm publish -w client`.
