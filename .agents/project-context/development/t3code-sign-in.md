# T3 Code sign-in callback

Evidence: 2026-12-24 UTC; `50e829f` plus uncommitted [t3code module](../../../packages/t3code/t3code.home.nix); targets evaluate, home generation built, not activated.

- OAuth returns through `t3code://`. The portal ignores the configured default for this scheme and opens "Open With" when several entries register it (reproduced over D-Bus).
- The app rewrites `com.t3tools.T3Code.desktop` at launch; the managed entry must not register the scheme.
- Unknown: full GitHub sign-in after activation.
