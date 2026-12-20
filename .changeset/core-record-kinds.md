---
"@codeforamerica/blueprint-core": minor
---

Before, a polymorphic reference's type field got its values and mapping from an overlay, and one left without them failed the build. Now its type field can name a registry, `x-enum-source: { registry }`, whose entries follow `https://contracts.codeforamerica.org/core/schemas/record-kinds-schema.yaml`, each naming a resource or `external: true`, and the build fills in both. A registry may have no entries, so a package can leave one for whoever uses it to fill; a type field nothing gave values accepts none, reported as `polymorphic-type-no-values`, an error when every request must give it and a warning otherwise. Registry entry ids may be snake_case. (#566)
