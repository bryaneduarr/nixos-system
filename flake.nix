{
  description = "Main Flake Configuration";

  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs?ref=nixos-unstable";

    home-manager = {
      url = "github:nix-community/home-manager?ref=master";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    nixos-wsl = {
      url = "github:nix-community/NixOS-WSL";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    yazi-plugins = {
      url = "github:yazi-rs/plugins";
      flake = false;
    };

    tmux-tpm = {
      url = "github:tmux-plugins/tpm";
      flake = false;
    };

    zen-browser = {
      url = "github:0xc000022070/zen-browser-flake";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    awww = {
      url = "git+https://codeberg.org/LGFae/awww.git";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      home-manager,
      yazi-plugins,
      tmux-tpm,
      ...
    }@inputs:
    let
      inherit (nixpkgs) lib;

      herdrOverlay = import ./packages/herdr/overlay.nix;

      discoverModules =
        role:
        lib.concatMap
          (
            category:
            lib.pipe (builtins.readDir ./${category}) [
              (lib.filterAttrs (_: type: type == "directory"))
              builtins.attrNames
              (map (name: ./${category}/${name}/${name}.${role}.nix))
              (builtins.filter builtins.pathExists)
            ]
          )
          [
            "system"
            "services"
            "packages"
            "scripts"
          ];

      nixosTarget =
        {
          system,
          hostModule,
          homeModule,
        }:
        lib.nixosSystem {
          inherit system;
          specialArgs = { inherit inputs; };
          modules = [
            hostModule
            home-manager.nixosModules.home-manager
          ]
          ++ discoverModules "system"
          ++ [
            {
              nixpkgs = {
                config.allowUnfree = true;
                overlays = [ herdrOverlay ];
              };
              home-manager = {
                useGlobalPkgs = true;
                useUserPackages = true;
                extraSpecialArgs = {
                  inherit
                    yazi-plugins
                    tmux-tpm
                    inputs
                    ;
                };
                users.bryaneduarr.imports = [ homeModule ] ++ discoverModules "home";
              };
            }
          ];
        };

      wslTarget =
        system:
        nixosTarget {
          inherit system;
          hostModule = ./hosts/wsl/wsl.nix;
          homeModule = ./hosts/wsl/wsl.home.nix;
        };
    in
    {
      nixosConfigurations = {
        nixos = nixosTarget {
          system = "x86_64-linux";
          hostModule = ./hosts/desktop/desktop.nix;
          homeModule = ./hosts/desktop/desktop.home.nix;
        };
        wsl-x86_64 = wslTarget "x86_64-linux";
        wsl-aarch64 = wslTarget "aarch64-linux";
      };

      checks = lib.genAttrs [ "x86_64-linux" "aarch64-linux" ] (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          target = self.nixosConfigurations.${if system == "x86_64-linux" then "nixos" else "wsl-aarch64"};
          targetPkgs = target.pkgs;
          ruleAuditChecks = pkgs.callPackage ./scripts/rule-audit/rule-audit-checks.nix {
            repository = self;
          };
        in
        {
          agents = pkgs.callPackage ./packages/bun/bun-project-check.nix { } {
            name = "agents";
            projectRoot = ./scripts/agents;
            dependencies = pkgs.callPackage ./scripts/agents/agents-dependencies.nix { };
          };
          pi = pkgs.callPackage ./packages/pi/pi-check/pi-check.nix { };
          pi-live-session = targetPkgs.callPackage ./packages/pi/pi-check/live-session/live-session.nix {
            homeFiles = target.config.home-manager.users.bryaneduarr.home.file;
          };
          inherit (ruleAuditChecks) rule-audit repository-rules;
        }
      );

      packages = lib.genAttrs [ "x86_64-linux" "aarch64-linux" ] (
        system:
        let
          inherit (nixpkgs.legacyPackages.${system}) callPackage;
        in
        {
          check-code = callPackage ./scripts/check-code/check-code-package.nix { };
          pi-tools = callPackage ./packages/pi/pi-tools/pi-tools.nix { };
        }
      );
    };
}
