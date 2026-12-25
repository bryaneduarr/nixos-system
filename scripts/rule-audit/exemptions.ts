import type { Rule } from "./rules/finding.ts";

export interface Exemption {
  readonly paths: string;
  readonly rules: readonly Rule[];
  readonly detail?: RegExp;
  readonly reason: string;
}

const EVERYTHING_IN_A_GENERATED_FILE: readonly Rule[] = ["file-length", "comment", "character", "name-style"];

export const EXEMPTIONS: readonly Exemption[] = [
  {
    paths: "**/{flake.lock,bun.lock,package-lock.json,lazy-lock.json,release.json}",
    rules: EVERYTHING_IN_A_GENERATED_FILE,
    reason: "Written by package managers and update commands.",
  },
  {
    paths: "{hosts/desktop/hardware-configuration.nix,packages/zsh/.p10k.zsh}",
    rules: EVERYTHING_IN_A_GENERATED_FILE,
    reason: "Written by nixos-generate-config and the p10k wizard, which overwrite edits.",
  },
  {
    paths: "**/*.patch",
    rules: ["file-length", "character"],
    reason: "A patch repeats the upstream text around each change.",
  },
  {
    paths: "packages/pi/**/*.test-double.ts",
    rules: ["type-assertion"],
    reason: "Pi overloads its API per event and has classes with private members, so a fake needs a cast.",
  },
  {
    paths: "packages/pi/**/*.ts",
    rules: ["positional-parameters"],
    detail: /\btheme\b.*\bdone\b/,
    reason: "Pi calls a custom UI factory with four positional arguments.",
  },
  {
    paths: "packages/pi/**/*.ts",
    rules: ["positional-parameters"],
    detail: /\(result, options, theme, context\)/,
    reason: "Pi calls renderResult with four positional arguments.",
  },
];
