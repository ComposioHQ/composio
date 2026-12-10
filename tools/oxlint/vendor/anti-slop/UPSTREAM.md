# Vendored anti-slop lint rules

The rule implementations come from [ComposioHQ/plugins PR #6](https://github.com/ComposioHQ/plugins/pull/6) at commit `0161993de56b5def48f9accee2e275c092377a9a45d33768f55b818e5c343830`. That PR copied them from [Dillon Mulroy’s anti-slop](https://github.com/dmmulroy/anti-slop/tree/63dbb09f73438e550a6991dc6d778f979ffbf183) at commit `63dbb09f73438e550a6991dc6d778f979ffbf183`. The original [MIT license](LICENSE) accompanies the copy.

This copy includes the twelve general rules and five Effect rules enabled in the SDK’s readability config, along with their shared dependencies. The general registration file omits unused imports and registrations. The individual rules and shared files retain the source PR’s contents.

SDK names can use `shape` to describe actual schema structures. The readability config uses @stylistic/eslint-plugin for statement spacing and keeps the repository’s existing Effect runtime restrictions in its standard Oxlint config.
