# sheet

A Go binary for instant, offline syntax and command lookup. The separate [cheatsheet catalog](https://github.com/thineshsubramani/cheatsheet) owns languages, shortcuts and snippets.

## Install

Use Go 1.22.2 or later. Keep the Go bin directory on PATH.

```bash
go install github.com/thineshsubramani/sheet-cli/cmd/sheet@main
export PATH="$(go env GOPATH)/bin:$PATH"
sheet sync
alias s=sheet
```

Add the alias to ~/.bashrc or ~/.zshrc to keep it. Avoid aliasing go, git, terraform or rust tools. Optional Bash tab completion is in [completion.bash](completion.bash). Source it from a local clone.

## Muscle memory

| Command | Result |
| --- | --- |
| s help / s list | Common keys and available topics / just topics |
| s bash core | Shared syntax in a consistent order across ten coding topics |
| s bash adv | Error handling, iterators, sorting, concurrency, cleanup and advanced Bash |
| s rust ds | Arrays, slices, maps, stacks and queues |
| s go bs | Lower bound with duplicate keys on sorted input |
| s go help | All Go cards and aliases |
| s go for | Only for forms, including range |
| s go while | Go's condition-only and indefinite forms |
| s rs loop | for, while, while let, loop and labeled break |
| s tf loop | for expressions, for_each, count and dynamic blocks |
| s ansible loop | Task loops, retries and Jinja iteration |
| s go var,arr slc | Multiple cards in query order, duplicates removed |
| s rust own borrow lifetime | Ownership, references and lifetimes |
| s linux triage | First checks for a slow Linux host |
| s ss / s vmstat / s journalctl | Direct Linux shortcuts |
| s find timeout | Search names, aliases, descriptions and snippet text |
| s -raw go for | Without titles or ANSI escapes |
| s -detailed tf for_each | Include the explanation |

Use **var string char arr slc map for while loop cond struct func** wherever applicable. Some languages use the nearest idiom. Use **g** for Go, **gt** for Git, **rs** for Rust and **tf** for Terraform. Topic names take priority over Linux shortcuts. Use `sheet linux net` for Linux networking and `sheet net` for networking theory. Bare topics and `all` print all individual cards. Pipe large results to `less`. Flags go before the topic. The program displays snippets only. Some examples assume imports or existing variables. Check commands before running them.

## Updates and offline behavior

- Run `sheet sync` after data changes. First lookup also installs the catalog if absent. After installation, ordinary lookups require no network or background process.
- `sheet -backend ../cheatsheet sync` installs a local checkout. A custom backend replaces the active snapshot. Use `sheet sync` to restore the default. Legacy -refresh and -refresh-all rebuild the full snapshot.
- Sync fetches main.yaml and the registered files, checks keys and group references, then renames a temporary file over the cache. A failed download or invalid group leaves the previous snapshot available. On Linux the file is under `$XDG_CACHE_HOME/sheet/catalog-v1.zip` (normally ~/.cache/sheet). The old ~/.sheet_cache is ignored.
- ZIP entries are stored uncompressed, one JSON index per topic. Startup reads the directory and manifest, then decodes the requested topic. Cost is linear in topic count plus selected topic bytes, with average O(1) map lookup per key after decoding. Full-text search scans all topics. Output cost scales with bytes printed.
- Set NO_COLOR to disable terminal colors. Redirected output is plain text.

## Development

Run `make test` for Go tests and vet, `make install` for a local build, or `make` for Linux and Windows amd64 binaries. CI also checks local and remote sync and measures 100 separate CLI invocations.

## Operation vocabulary

Use `sheet go map get`, `sheet rs string split`, `sheet bash arr sort`, and `sheet tf file read`. A registered two-word operation takes priority. Use commas for independent cards such as `sheet go arr,sort`. Use `sheet go map ops` for all map operations.

Select a level with l1 (fundamentals), l2 (collections), l3 (practical), l4 (advanced), l5 (production), or l6 (systems). Refresh the catalog with `sheet sync`. [Standalone Neovim instructions](https://github.com/thineshsubramani/cheatsheet#standalone-neovim-plugin-09) are separate. The CLI never loads the plugin.

## Linux diagnostics

Run `sheet sync` to refresh the local data. Try `sheet linux index` for categories, `sheet linux net` for a network checklist, or `sheet linux net curl` for HTTP timings. Direct shortcuts include `sheet mpstat`, `sheet dmesg`, `sheet iostat`, and `sheet curl`. Use `sheet linux proc` to find a PID and inspect usage. Each group prints in full in the CLI. Neovim pages the same cards independently.
