---
"@codeforamerica/blueprint-mock-server": minor
---

Before, the mock server took its routing only from `--routing`. Now, given one release without `--routing`, it uses the routing the release carries, `config/routing.yaml`, as `blueprint-release` writes it.
