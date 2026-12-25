export const RULE_FIXES = {
  "file-length": "split it by responsibility into files of at most 200 lines",
  "folder-size": "keep at most 10 files directly in a folder; merge files or add a named subfolder",
  "blocked-name": "name it for what it does or owns",
  "name-style": "use descriptive kebab-case",
  "feature-module":
    "name it <folder>/<folder>.home.nix or .system.nix directly in its feature folder; the flake loads nothing else",
  "unused-file": "delete it, or use it where it belongs",
  python: "write it in Bash, or in TypeScript run by Bun",
  comment: "delete it; move a fact the code cannot show to docs/",
  character: "use text a US International keyboard types; write icons and lines as escapes such as \\u2500",
  "broken-link": "point the link to an existing file or remove it",
  secret: "remove the secret, revoke it, and keep it outside Git",
  "commit-message": "reword the commit",
  "type-assertion": "correct the type or narrow the value; only `as const` is allowed",
  "explicit-any": "declare the real type, or parse the value with a schema",
  "suppressed-error": "fix the reported problem; an expected error needs @ts-expect-error with a reason",
  "definite-assignment": "initialize the binding",
  "fabricated-default": "handle the missing value instead of inventing an empty string or zero",
  "unchecked-default": "end the switch with `satisfies never`, or use a lookup table",
  "positional-parameters": "take one typed object instead of more than three parameters",
  "duplicate-constant": "import the existing constant",
  "duplicate-function": "keep one function and import it",
  "nix-scope": "name what is used: no top-level `with`, no `rec` sets",
  "nix-loose-type": "use the narrowest option type",
  "nix-impure": "keep evaluation pure; pass the value through an option",
  "unused-exemption": "remove the entry from exemptions.ts",
} as const;

export type Rule = keyof typeof RULE_FIXES;

export interface Finding {
  readonly path: string;
  readonly line: number;
  readonly rule: Rule;
  readonly detail: string;
}

export function describeFinding(finding: Finding): string {
  return `${finding.path}:${finding.line}  [${finding.rule}]  ${finding.detail}: ${RULE_FIXES[finding.rule]}.`;
}
