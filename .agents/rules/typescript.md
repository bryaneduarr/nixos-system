# TypeScript rules

These apply to the Pi harness and every Bun tool.

## Types

- `tsconfig.json` enables `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noImplicitOverride`. Never weaken it.
- No `any`, no casts except `as const`, no `x!:`, and no hidden type errors (checked). `@ts-expect-error` needs a reason on the same line.
- `unknown` holds only a raw value on its way into a parser, or a caught error.
- Use `satisfies` to check a value against a type. A type guard must verify what it claims.
- Model alternatives as unions with a literal discriminant instead of groups of optional fields. End a `switch` over a union with `satisfies never` (checked).
- Do not invent an empty string or zero for a missing value (checked). Handle the missing case.
- Use `?.` for library values that can be absent, not to work around your own contracts.
- Mark interface members and arrays `readonly` unless they must change.

## Data from outside

- Parse files, environment variables, arguments, process output and network responses with a schema where they enter. Use TypeBox where Pi requires it and Zod elsewhere, not both in one module.
- Derive types from the schema. Handle expected failures without throwing.

## Structure

- Group related functions, types and constants in one file named after what they do. Types live next to the code that owns them.
- Use functions and plain objects. Write a class only when a library requires one. State lives in a factory that returns an object.
- A function takes at most three parameters, then one object (checked).
- Import from the file that owns the code, with a relative path and the `.ts` extension. No files that only re-export.
- Use `node:` for built-in modules, and never a deprecated API.
- Pass small interfaces so tests can use plain objects. A fake that must be cast lives in `<subject>.test-double.ts`.
- Each Pi extension has a `<name>.extension.ts` entry. One with several files has its own folder and a `package.json` that points to the entry. Patches of upstream packages are `<target>.patch.ts`.

## Before finishing

Run `tsc --noEmit`, `biome ci`, `knip` where configured, and `bun test`. Biome keeps `noExplicitAny`, `noNonNullAssertion`, `noDeprecatedImports`, `noExcessiveCognitiveComplexity` and `useConst` as errors.

An exemption goes in [exemptions.ts](../../scripts/rule-audit/exemptions.ts) with a reason, only when a library leaves no other way.
