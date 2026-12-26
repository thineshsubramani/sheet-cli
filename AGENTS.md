# Engine rules

Keep operation names, aliases and language content in [the catalog](https://github.com/thineshsubramani/cheatsheet/blob/main/AGENTS.md). Add languages there without changing Go code. The CLI reads YAML at sync and opens its own offline cache during lookup. Keep the editor plugin independent. Do not require Neovim, an editor cache or a running service.

Preserve exact matches, two-word aliases, comma boundaries, stable group order, duplicate suppression and plain output for pipes. Never run returned snippets. Keep sync validation before atomic replacement. Test invalid inputs, local and live sync, latency and compatibility with old data. Run gofmt, go test ./... and go vet ./... before release.
