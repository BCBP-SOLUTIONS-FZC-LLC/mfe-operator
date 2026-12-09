# Manifest entry for `operator`

`npm run build` writes `dist/remote-manifest-entry.json` (`config/remote-manifest-entry.mjs`):

```json
{ "operator": { "entry": "remoteEntry.js", "version": "<package version>", "ownerDomain": "iam", "integrity": "sha384-…" } }
```

The integrity is that of the `remoteEntry.js` built. It changes with every build, so the entry is published with the image, never typed by hand.

For web-shell's operator deployment (the deployment whose `runtime.json` has `auth.operatorRealm`):

- The manifest lists `operator` only; the tenant deployment's manifest does not list it.
- The file is served from `/remotes/operator/<version>/remoteEntry.js`; its chunks and CSS sit next to it and are pinned by hashes inside `remoteEntry.js`.
- Rollback is the previous entry. `remotes.killSwitch: ["operator"]` turns the console off without a deploy.
- Release order (LLD §15.4): web-shell with the operator deployment, the `mfe-operator` image, then the manifest entry.
