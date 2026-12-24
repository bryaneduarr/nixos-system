let
  newRevision = "2222222222222222222222222222222222222222";
  pins = {
    nixpkgs = newRevision;
    first = "2.0.0";
    second = "2.0.0";
    antigravity = "2.0.0";
    engram = "1.1.0";
    zsh-completions = newRevision;
    chrome-devtools-mcp = "2.0.0";
    crawl4ai = "2.0.0";
    agents-library = "2.0.0";
    audit-library = "2.0.0";
  };
  tools = {
    skills = "2.0.0";
    browser = "2.0.0";
    t3 = "1.0.0-nightly.20260202.2";
  };
in
{
  inherit pins tools;
  environment =
    versions:
    toString (builtins.attrValues (builtins.mapAttrs (name: version: "${name}=${version}") versions));
}
