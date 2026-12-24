# Contributing

## Working in this repository

You need Node.js 22.11.0 or later; `.nvmrc` names 22, so `nvm use` picks it up. From the repository root:

```bash
npm install                 # every package, as npm workspaces; also installs the git hook below
npm run build               # build the safety-net contracts
npm run release:local       # release the build for this machine
npm run clients:typescript  # the TypeScript clients the integration tests read
npm test                    # every test
```

`npm install` installs a git hook, `.husky/pre-push`, that runs before every push. It checks that the committed generated files, such as the Safety Net Explorer and the test harness's outputs, are up to date, and stops the push if they aren't. It doesn't run tests. Use `git push --no-verify` to skip it for a work-in-progress push.

Before opening a PR, run `npm run preflight`. It regenerates the committed files and checks them against what's committed, then runs every test suite, validation and the package and changeset checks. CI runs it on every PR. When it reports that the generated files are out of date, commit your source change, run `bash scripts/generate-artifacts.sh --commit`, and run preflight again.

- [Commands](docs/commands.md): the repository's npm scripts, what each test suite covers, and how to add tests
- [Project Structure](docs/project-structure.md): where things are

## Adding a Changeset

Every PR that changes something worth releasing should include a changeset. Run the interactive CLI from the repo root:

```bash
npm run changeset
```

Use `npm run changeset` rather than `npx changeset` directly — the wrapper prints authoring guidance before opening the CLI.

It will ask which packages changed and whether it's a major, minor, or patch bump, then prompt for a description. The description becomes the CHANGELOG entry — write it for the person reading the changelog, not the person who wrote the code.

**Start by naming what a consumer would see.** A different return value, a flag that now works, an error they used to get, a dependency that is no longer installed. If you cannot name one, there is no changeset to write — which is the same test as the skip list further down, applied before you start rather than after. Two ways this goes wrong:

- **Internals dressed as news.** "Walks the contract directory once rather than twice" and "no longer uses `$RefParser` to load specs" describe the diff, not the consumer. Underneath that particular change was something real — a contract set with a bad `$ref` used to stop the server from starting and now starts unvalidated — and that is the entry.
- **Claims nobody checked.** "`cors` and `multer` are no longer installed" is worth saying, and is only worth saying if `package.json` agrees. Verify before you write it.

**Write descriptions as complete sentences from the consumer's perspective.** Ask yourself: what does this change mean for someone using the package?

| Instead of... | Write... |
|---|---|
| `Fix bug in overlay resolver` | `Overlay resolution now handles circular $ref chains without throwing.` |
| `Add --states flag to scaffold domain` | `blueprint-scaffold domain now accepts --states to give the domain's first resource a state machine.` |
| `Update state machine validator` | `State machine validator now reports the field name when a set: step references a field that doesn't exist on the schema.` |

**Reach for before/after first.** Say what someone had to do before, then what they can do now — or, for a fix, what would have happened before and what happens now. It is the most relatable shape, and it forces the consumer's point of view, because the "before" has to be something they could actually have done:

| Shape | Example |
|---|---|
| A new capability | `Before, booting the mock server meant pointing it at a contracts directory. Now blueprint-bundle-contracts writes the set to one JSON file that blueprint-mock --spec=contracts.json can boot from.` |
| A fix | `Before, a metric counting anything other than tasks or events got a 500 from the metrics endpoint. Now the collections come from the metric definitions.` |
| A breaking change | `Where you called generate(docs, 'examples'), call extract(docs, 'examples'). The output is unchanged.` |

**Keep it to one or two sentences, and cut anything that is not actionable.** Two habits to avoid:

- **No "rather than X" clauses.** In *"a name no document belongs to is an error listing the domains the set does have, rather than an artifact that is quietly almost empty"*, the second half argues for the first. Delete it.
- **No measurements.** Sizes, document counts and timings belong in the README or the PR, where someone is deciding whether to care.

The rationale — why two functions are separate, what moved where, incidental fixes found along the way — goes in the commit message, which can be as long as it needs to be.

**Judge the entry against `main`, not against your branch.** A changelog reader has never seen your intermediate steps. If one changeset documents an option on a feature that another *unreleased* changeset introduces, fold it into that one: `--states` is not news on its own when the command it belongs to is also new.

**Name only the packages the text is about.** A changeset's text goes into the release notes of every package it lists, at that package's bump, so a breaking change to state machines listed against the CLI as well shows up under the CLI's patch changes. When a change touches several packages, write a changeset for each whose consumers see something different, each saying what that package's consumers see. Preflight lists changesets that name more than one package so you can check.

**Name the file `PREFIX-TOPIC.md`**, with the prefix of the first package it declares, so `.changeset/` stays readable at a glance:

| Package | Prefix |
|---|---|
| `@codeforamerica/blueprint-core` | `core-` |
| `@codeforamerica/blueprint-cli` | `cli-` |
| `@codeforamerica/blueprint-mock-server` | `mock-server-` |
| `@codeforamerica/blueprint-rules-engine` | `rules-engine-` |
| `@codeforamerica/blueprint-explorer` | `explorer-` |
| `@codeforamerica/contracts-transcription` | `transcription-` |
| `@codeforamerica/contracts-decision-support` | `decision-support-` |
| `@codeforamerica/blueprint-safety-net-contracts` | `contracts-` |

If the change fixes a GitHub issue, include the issue number at the end of the description: `Overlay resolution now handles circular $ref chains without throwing. (#123)`

**Flagging breaking changes:** All packages are at `0.x`, where minor versions may include breaking changes. If your change breaks consumers (removes a field, renames a CLI flag, changes a function signature), choose `minor` for the bump and start the description with `**Breaking:**` so it stands out in the CHANGELOG:

```
**Breaking:** `blueprint-scaffold resource` no longer accepts `--api` — use `--domain` instead. (#456)
```

**Removing something:** Before `1.0.0`, remove what's no longer wanted outright rather than deprecating it first. A removal is a breaking change: choose `minor` and start the description with `**Breaking:**`, saying what to use instead.

Not every PR needs a changeset — skip it for documentation changes, CI fixes, test-only changes, new packages, and anything that doesn't affect published package behavior. The changesets bot will comment on PRs missing a changeset; you can dismiss the comment if the PR doesn't warrant one.

**Testing changeset version bumping locally:** To preview how your changeset will affect versions and CHANGELOGs without publishing, run:

```bash
npm run changeset:version
```

This bumps the relevant `package.json` versions and writes the CHANGELOG entries locally. Revert with `git checkout` when done — this is only for verification, not something to commit.

## Release Process

Releases happen automatically when changesets land on `main`. You don't manually run `npm publish`.

**How it works:**

1. PRs merge to `main` with `.changeset/*.md` files included.
2. The Release GitHub Action detects pending changesets and opens (or updates) a "Release: version packages" PR that bumps versions and updates CHANGELOGs.
3. When that PR is merged, the action runs `changeset publish`, which publishes each package whose version isn't on npm yet and creates a git tag for each. The individual `.changeset/*.md` files are deleted as part of the Version PR — their content has been written into the CHANGELOGs.

**What gets published:**

`changeset publish` publishes each public package whose `package.json` version isn't on npm yet. A package's version changes only when a version PR applies a changeset to it, so a package already on npm publishes only in a release that has a changeset for it. A new package needs no changeset: the first push to `main` with no pending changesets publishes the version in its `package.json`. The publishable packages are:

- `@codeforamerica/blueprint-core`
- `@codeforamerica/blueprint-cli`
- `@codeforamerica/blueprint-mock-server`
- `@codeforamerica/blueprint-rules-engine`
- `@codeforamerica/blueprint-explorer`
- `@codeforamerica/contracts-transcription`
- `@codeforamerica/contracts-decision-support`
- `@codeforamerica/blueprint-safety-net-contracts`

`safety-net-explorer` and `blueprint-harness`, and the test harness's packages (`packages/blueprint-harness/packages/`), are private and never published.

**Versioning groups:**

`safety-net-contracts` and `safety-net-explorer` are version-locked — if either has a changeset, both get bumped to the same version (only `safety-net-contracts` is published). You never need to add a changeset for both; one is enough. Every other package, the framework packages (`blueprint-core`, `blueprint-cli`, `blueprint-mock-server`, `blueprint-rules-engine`, `blueprint-explorer`) and the domain packages (`contracts-transcription`, `contracts-decision-support`), versions independently.

**The release workflow:**

`.github/workflows/release.yml` runs on every push to `main`. It installs the latest npm and the repository's dependencies, then runs the Changesets action: with pending changesets it opens or updates the version PR (`npm run version`), and with none, it publishes each package version not yet on npm (`npm run release`). The workflow has the `id-token: write` permission, the permission npm's trusted publishing needs to publish from GitHub Actions without a stored token.
