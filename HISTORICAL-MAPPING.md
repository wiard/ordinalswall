## Historical mapping rules

- A historical object maps to `historical-namespace` only when `body.type === "NAMESPACE"` and a namespace string is present in `body.ns` or `body.name`.
- A historical object maps to `historical-world` only when `body.type === "WORLD"` and both `body.ns` and `body.world` are present.
- A historical object maps to `historical-avatar` only when avatar semantics are explicit: `body.type === "AVATAR"` or an explicit avatar field is present. No current historical object satisfies this.
- A historical object maps to `historical-transition` only when `body.type === "TRANSITION"`. Namespace, world, avatar, and action are taken only from explicit body fields.
- A transition with namespace/world but without avatar is not guessed into an avatar branch. It is shown as an orphan transition inside its world.
- A historical object without enough explicit structure to place safely in the ontology is marked `historical-uncategorized`.

## Current parser-state outcome

- `pact-semantics` maps to one historical namespace.
- `open-field` maps to one historical world under `pact-semantics`.
- `PREAMBLE`, `ARTICLE I` through `ARTICLE X`, `REFERENCES`, and `SEAL` map to historical transitions in `open-field`, but none carry an explicit avatar, so they remain orphan transitions in that world.
- The lowercase flat cycle 16 checkpoint (`op: "checkpoint"`, `cycle: 16`) does not expose namespace/world/avatar fields, so it remains `historical-uncategorized`.
