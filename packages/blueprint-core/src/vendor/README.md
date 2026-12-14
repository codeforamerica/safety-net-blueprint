# Vendored files

Files copied byte for byte from their publishers, so core checks against exactly what was published. Don't edit them; replace a file with a newer release instead, and update its line here.

| File | Source | `$id` | Published | SHA-256 |
|---|---|---|---|---|
| `openapi-3.1-schema.json` | [OpenAPI Initiative](https://spec.openapis.org/oas/3.1/schema/2026-11-05), the JSON Schema for OpenAPI 3.1 documents, without Schema Object validation | `https://spec.openapis.org/oas/3.1/schema/2026-11-05` | 2026-11-05 | `4751a7777357b26b09a9a61b9addd08081de2e65cf80d3ae0df2b4cd931b2d7b` |

`validate` checks every OpenAPI document against `openapi-3.1-schema.json` (`src/validate.js`, `openApiConformance`). Ajv 8 resolves `$dynamicRef` wrongly, so core swaps the schema's four `$dynamicRef: "#meta"` for `$ref: "#/$defs/schema"` when it compiles it. That means the same thing in this schema, since nothing in it extends the `meta` anchor. The file itself stays as published.
