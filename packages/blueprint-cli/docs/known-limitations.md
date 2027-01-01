---
description: "Known problems in the generated clients, and how to work around them."
---

# Known Limitations

## Zod schemas drop extra properties on `additionalProperties: true` objects

**Affects:** A schema that has named properties and also `additionalProperties: true`, when you call its Zod schema yourself.

**Generator:** `@hey-api/openapi-ts` (Zod plugin), which [API Clients](api-clients.md) describes.

### The problem

An object with named properties and `additionalProperties: true` takes any other fields too. The generated Zod schema is a plain `z.object({...})`, which drops every field it doesn't name when it parses.

For example, a ticket's `details` names `priority` and allows others, so a deployment can add its own:

```yaml
TicketWritable:
  type: object
  properties:
    details:
      type: object
      additionalProperties: true
      properties:
        priority:
          type: string
```

The generated Zod schema names only `priority`:

```typescript
// zod.gen.ts (generated)
export const zTicketWritable = z.object({
    // …
    details: z.optional(z.object({
        priority: z.optional(z.string())
    }))
});
```

So parsing drops the other fields:

```typescript
import { zTicketWritable } from './api/tickets/zod.gen';

zTicketWritable.parse({ name: 'Printer jam', details: { priority: 'high', site: 'Floor 3' } });
// → { name: 'Printer jam', details: { priority: 'high' } }   site is gone
```

### What works

- **The SDK functions.** They check requests and responses against the Zod schemas, but send and return the data as it was, so extra fields stay.
- **The TypeScript types.** The generated type has an index signature, so extra fields type-check:

  ```typescript
  // types.gen.ts (generated)
  details?: {
      priority?: string;
      [key: string]: unknown | string | undefined;
  };
  ```

- **JSON Schema.** `blueprint-export-schemas` keeps `additionalProperties: true`.
- **An object with no named properties.** It's generated as `z.record(...)`, which keeps every key.

### Workaround

When you parse with one of these schemas yourself, replace the object with a `.loose()` copy, which keeps fields it doesn't name:

```typescript
import { z } from 'zod';
import { zTicketWritable } from './api/tickets/zod.gen';

const zTicketWritableLoose = zTicketWritable.extend({
  details: z.optional(zTicketWritable.shape.details.unwrap().loose()),
});

zTicketWritableLoose.parse({ name: 'Printer jam', details: { priority: 'high', site: 'Floor 3' } });
// → { name: 'Printer jam', details: { priority: 'high', site: 'Floor 3' } }
```

For a schema of its own in `components.schemas`, such as `zDetails`, it's `zDetails.loose()`.

### Upstream

The Zod plugin would need to generate `.loose()` for these objects, as the TypeScript plugin already adds the index signature. It's listed as "object with unknown additional properties" in [hey-api/openapi-ts#1320](https://github.com/hey-api/openapi-ts/issues/1320).
