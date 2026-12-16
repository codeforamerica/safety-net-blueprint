---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-release` wrote one release into `--out`. Now it writes each environment's release in `--out/NAME/`, from an environment folder (`--environment`, repeatable) or its files (`--env-variables`, `--env-overlay`, and new `--routing` and `--config`), and carries the environment's config in the release's `config/`: its routing, each adapter it names bundled with its own imports, and its other files, without `.env` files.
