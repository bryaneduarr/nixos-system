import { describe, expect, test } from "bun:test";
import { isToolComment, scanFile } from "./scan-file.ts";

const BACKTICK = "`";

function commentsIn(path: string, text: string): readonly string[] {
  return scanFile(path, text).comments.map((comment) => comment.text);
}

describe("shell comments", () => {
  test("are found at the start of a word", () => {
    expect(commentsIn("a.sh", "# one\nls # two\nls; # three\n")).toEqual(["# one", "# two", "# three"]);
    expect(commentsIn("a.sh", 'x="$(\n  # nested\n  ls\n)"\n')).toEqual(["# nested"]);
    expect(commentsIn("a.sh", "case $x in\n  a) ls ;; # after\nesac\n")).toEqual(["# after"]);
    expect(commentsIn("a.sh", 'y=$(case $x in a) echo "1" ;; esac) # after\n')).toEqual(["# after"]);
  });

  test("are not expansions, quotes, words, arithmetic, or heredocs", () => {
    const lines = [
      `echo "$#" "\${#list[@]}" "\${x#y}" "\${x##*/ # }" "a # b" 'c # d' e#f`,
      "echo $# $'it\\'s # fine' https://example.com/#part",
      "((2#101 + $#)); echo $((16#ff))",
      "cat <<EOF\n# heading\nEOF",
      "cat <<-'END' | sort\n\t# heading\n\tEND",
      'grep x <<<"# text"',
    ];
    expect(commentsIn("a.sh", lines.join("\n"))).toEqual([]);
  });

  test("resume after a heredoc", () => {
    expect(commentsIn("a.sh", "cat <<EOF\n# body\nEOF\n# real\n")).toEqual(["# real"]);
  });

  test("are found after quotes and words that look like syntax", () => {
    expect(commentsIn("a.sh", `echo "\${name:-user's}" "\${list[0]:+it's}" # one\nls # two\n`)).toEqual([
      "# one",
      "# two",
    ]);
    expect(commentsIn("a.sh", `echo "\${x#'}'}" # one\n`)).toEqual(["# one"]);
    expect(commentsIn("a.sh", 'x="$(grep case file)"\n# one\n')).toEqual(["# one"]);
    expect(commentsIn("a.sh", 'x="$(if case $y in a) true ;; esac; then ls; fi)" # one\n')).toEqual(["# one"]);
  });

  test("are found by shebang when a file has no extension", () => {
    expect(commentsIn("bin/tool", "#!/usr/bin/env bash\n# note\n")).toEqual(["#!/usr/bin/env bash", "# note"]);
    expect(commentsIn("words.txt", "# note\n")).toEqual([]);
  });
});

describe("Nix comments", () => {
  test("are found around strings and interpolations", () => {
    const text = `{ # one\n  a = "x # y \${b /* two */} # z"; /* three */\n}`;
    expect(commentsIn("a.nix", text)).toEqual(["# one", "/* two */", "/* three */"]);
    expect(commentsIn("a.nix", "foldl' f [ ] list # after\n")).toEqual(["# after"]);
  });

  test("include shell comments inside indented strings", () => {
    const text = `buildPhase = ''\n  # note\n  echo "$#" ''\${x#y} \${pkgs.a}/b#c '''# text'''\n'';\n`;
    expect(commentsIn("a.nix", text)).toEqual(["# note"]);
  });

  test("leave the shebang of an embedded script alone", () => {
    expect(commentsIn("a.nix", "text = ''\n  #!/bin/sh\n  #!note\n'';")).toEqual(["#!note"]);
  });

  test("do not read lua inside another word as the language", () => {
    expect(commentsIn("a.nix", "evaluateTargets = ''\n  # note\n  ls --all\n'';")).toEqual(["# note"]);
    expect(commentsIn("a.nix", "extraLuaConfig = ''\n  -- note\n'';")).toEqual(["-- note"]);
  });

  test("follow the language of the embedded text", () => {
    expect(commentsIn("a.nix", "initLua = ''\n  -- note\n  local n = #list\n'';")).toEqual(["-- note"]);
    expect(commentsIn("a.nix", "style = ''\n  #clock { color: #fff; /* note */ }\n'';")).toEqual(["/* note */"]);
    expect(commentsIn("a.nix", "''\n  #clock,\n  #cpu {\n    color: red;\n  }\n''")).toEqual([]);
    expect(commentsIn("a.nix", "extraConfig = ''\n  foreground #ffffff\n  # note\n  #[fg=red]\n'';")).toEqual([
      "# note",
    ]);
    expect(commentsIn("a.nix", "description = ''\n  Uses issue # 4.\n'';")).toEqual([]);
    const file = `xdg.configFile."a/colors.lua" = {\n  text = ''\n    -- note\n  '';\n};`;
    expect(commentsIn("a.nix", file)).toEqual(["-- note"]);
  });
});

describe("TypeScript comments", () => {
  test("are found in code and template expressions", () => {
    const template = `${BACKTICK}// no \${call(/* two */ "/* no */")} // no${BACKTICK}`;
    expect(commentsIn("a.ts", `// one\nconst a = ${template}; // three\n`)).toEqual([
      "// one",
      "/* two */",
      "// three",
    ]);
  });

  test("are not URLs, patterns, or divisions", () => {
    expect(commentsIn("a.ts", 'const url = "https://example.com"; const p = /\\/\\/[/*]/g;\n')).toEqual([]);
    expect(commentsIn("a.ts", "const half = total / 2; const rest = (a + b) / 2 / 3;\n")).toEqual([]);
    expect(commentsIn("a.ts", "if (ready) { run(); }\nreturn /[//]/.test(x);\n")).toEqual([]);
  });

  test("are found after a pattern that follows a condition, and after a counter", () => {
    expect(commentsIn("a.ts", "if (x) /'/.test(y); // one\n")).toEqual(["// one"]);
    expect(commentsIn("a.ts", "while (read(x)) /[/'\"]/.exec(y); // one\n")).toEqual(["// one"]);
    expect(commentsIn("a.ts", "count++ / 2; // one\ncount-- / 2; // two\n")).toEqual(["// one", "// two"]);
    expect(commentsIn("a.ts", "a + /'/.source; // one\n")).toEqual(["// one"]);
  });

  test("are found in JSON", () => {
    expect(commentsIn("tsconfig.json", '{ "a": "//b" } // note\n')).toEqual(["// note"]);
  });
});

describe("other formats", () => {
  test("Lua finds line and block comments but not strings or lengths", () => {
    const text = 'local n = #list - 1 --[[ one\ntwo ]] local s = "-- no" .. [[ -- no ]] -- three\n';
    expect(commentsIn("a.lua", text)).toEqual(["--[[ one\ntwo ]]", "-- three"]);
  });

  test("KDL finds line, block, and disabled-node comments but not strings", () => {
    const text = 'a "// no" // one\nb r#"// no "quoted" "# /* two */\n/-c 1\n';
    expect(commentsIn("a.kdl", text)).toEqual(["// one", "/* two */", "/-c 1"]);
  });

  test("CSS skips quoted text, and its dialects have line comments", () => {
    expect(commentsIn("a.css", `a { content: '"'; } /* one */\nb { content: "'"; } /* two */\n`)).toEqual([
      "/* one */",
      "/* two */",
    ]);
    expect(commentsIn("a.css", "a { b: url(https://example.com//c); }\n")).toEqual([]);
    expect(commentsIn("a.scss", "a { b: url(https://example.com/c); } // one\n")).toEqual(["// one"]);
    expect(commentsIn("a.rasi", "// one\n* { a: 1; }\n")).toEqual(["// one"]);
  });

  test("jq finds comments but not strings", () => {
    const text = '# one\n.a | "# no \\(.b | "# no" # two\n) # no" # three\n';
    expect(commentsIn("a.jq", text)).toEqual(["# one", "# two", "# three"]);
  });

  test("INI finds both comment marks at the start of a line", () => {
    expect(commentsIn("a.ini", "; one\n# two\na = b ; c\n")).toEqual(["; one", "# two"]);
  });

  test("hash formats and Markdown", () => {
    expect(commentsIn("a.toml", 'color = "# no" # one\n')).toEqual(["# one"]);
    expect(commentsIn(".gitignore", "# one\n*#\n")).toEqual(["# one"]);
    expect(commentsIn("a.md", "# Title\n<!-- one -->\n`<!-- no -->`\n")).toEqual(["<!-- one -->"]);
  });
});

describe("isToolComment", () => {
  test("keeps lines a tool reads and nothing else", () => {
    const kept = [
      "#!/usr/bin/env bash",
      "# shellcheck disable=SC2154",
      "# syntax=docker/dockerfile:1",
      "// biome-ignore lint/a: why",
      "---@type string",
    ];
    const removed = [
      "# shellcheck complains here",
      "# syntax here is subtle",
      "// see biome-ignore",
      "-- note",
      "/** Reads things. */",
    ];
    expect(kept.filter((text) => isToolComment({ start: 0, text }))).toEqual(kept);
    expect(removed.filter((text) => isToolComment({ start: 0, text }))).toEqual([]);
    expect(isToolComment({ start: 8, text: "#! text" })).toBe(false);
  });
});
