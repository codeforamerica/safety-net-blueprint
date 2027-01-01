# Safety Net Explorer

The Safety Net Blueprint's [Explorer](../blueprint-explorer/README.md) site, published with GitHub Pages at <https://codeforamerica.github.io/safety-net-blueprint/packages/safety-net-explorer/>.

- **`source/`** is the site's [contract set](../blueprint-core/docs/guides/contract-sets.md): a `blueprint.yaml` with the Explorer's settings, the site's own pages in `authored/`, and the portal settings for each environment in `environments/`. It has no contracts of its own; it uses the [safety net contracts](../safety-net-contracts/README.md).
- **Everything else** in this folder is generated. `npm run explorer:build`, from the repo root, builds the set, releases it for each environment and puts the site here, replacing what was here before except `source/` and this README. Edit `source/`, never the generated pages.
