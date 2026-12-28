package main

import (
	"archive/zip"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/thineshsubramani/sheet-cli/internal/catalog"
)

const usage = `sheet <topic> [card ...]      e.g. sheet go for,slc
sheet <topic> help            names, shortcuts and groups
sheet <topic> all             every card once
sheet <command>               shortcut for Linux, e.g. sheet ss
sheet compare go rust struct  compare one shared key or group (alias: cmp)
sheet find <words>            search all topics offline
sheet sync                    install or refresh the full catalog
sheet -backend DIR sync       install a local catalog
sheet -raw rust borrow        plain snippet without headings
sheet -detailed tf loop       include explanations

Common keys where applicable
  l1..l6  fundamentals, structures, practical, patterns, production, systems
  map get / string split / arr sort    commas separate cards: arr,sort
  core  var string char arr slc map for while cond struct func
  loop  all iteration forms, including language-specific alternatives
  adv   error iter sort concurrency cleanup + topic-specific patterns
  ds    arr slc map stack queue     bs  binary search (programming and Bash)
  bash  getopts nameref regex lock expand retry
  rust own borrow lifetime trait interface iter error
  compare go rust struct    cmp go bash map get
  promql logql sql mongo    select filter group p95 l1..l6
  linux triage cpu mem io ss logs dns fd builtin
  linux perf stat / linux bpftrace net / linux packages apt
`

type view struct {
	out                io.Writer
	raw, detail, color bool
}

func (v view) printCard(lang string, c catalog.Card) {
	if !v.raw {
		start, end := "", ""
		if v.color {
			start, end = "\033[1;36m", "\033[0m"
		}
		fmt.Fprintf(v.out, "%s%s / %s%s\n", start, lang, c.Name, end)
		if v.detail && c.Description != "" {
			fmt.Fprintln(v.out, c.Description)
		}
	}
	fmt.Fprintln(v.out, strings.TrimRight(c.Syntax, "\n"))
}

func (v view) show(lang string, t catalog.Topic, keys []string) error {
	if len(keys) == 1 && (keys[0] == "help" || keys[0] == "--help" || keys[0] == "-h") {
		for _, c := range t.Cards {
			line := strings.Join(c.Alias, ", ")
			if len(c.Include) > 0 {
				line += "  → " + strings.Join(c.Include, " + ")
			}
			fmt.Fprintf(v.out, "%-22s %s\n", c.Name, line)
		}
		return nil
	}
	if len(keys) == 0 {
		keys = []string{"all"}
	}
	seen := map[int]bool{}
	var order []int
	add := func(i int) {
		if !seen[i] {
			seen[i] = true
			order = append(order, i)
		}
	}
	for _, k := range keys {
		if k == "all" || k == "full" || k == "everything" {
			for i, c := range t.Cards {
				if len(c.Include) == 0 {
					add(i)
				}
			}
			continue
		}
		i, ok := t.Index[k]
		if !ok {
			return fmt.Errorf("unknown card %q — try sheet %s help or sheet find %s", k, lang, k)
		}
		c := t.Cards[i]
		if len(c.Include) == 0 {
			add(i)
		}
		for _, member := range c.Include {
			add(t.Index[strings.ToLower(member)])
		}
	}
	for j, i := range order {
		if j > 0 {
			fmt.Fprintln(v.out)
		}
		v.printCard(lang, t.Cards[i])
	}
	return nil
}

func (v view) search(z *zip.ReadCloser, m catalog.Manifest, words []string) error {
	if len(words) == 0 {
		return errors.New("usage: sheet find <words>")
	}
	hits := 0
	for _, l := range m.Languages {
		var t catalog.Topic
		if err := catalog.Get(z, l.Name, &t); err != nil {
			return err
		}
		for _, c := range t.Cards {
			hay := strings.ToLower(strings.Join([]string{l.Name, c.Name, strings.Join(c.Alias, " "), c.Description, c.Syntax}, " "))
			if matches(hay, words) {
				fmt.Fprintf(v.out, "%-14s %-22s %s\n", l.Name, c.Name, c.Description)
				hits++
			}
		}
	}
	if hits == 0 {
		return errors.New("no matches")
	}
	return nil
}

func matches(hay string, words []string) bool {
	for _, w := range words {
		if !strings.Contains(hay, w) {
			return false
		}
	}
	return true
}

func (v view) query(dest string, args []string) error {
	z, err := zip.OpenReader(dest)
	if err != nil {
		return fmt.Errorf("run sheet sync to rebuild catalog: %w", err)
	}
	defer z.Close()
	var m catalog.Manifest
	if err = catalog.Get(z, "manifest", &m); err != nil {
		return err
	}
	if len(args) == 0 || args[0] == "help" || args[0] == "list" {
		if len(args) == 0 || args[0] != "list" {
			fmt.Fprint(v.out, usage)
		}
		for _, l := range m.Languages {
			if l.Parent != "" {
				continue
			}
			var aliases []string
			for _, alias := range l.Alias {
				if alias != l.Name {
					aliases = append(aliases, alias)
				}
			}
			fmt.Fprintf(v.out, "%-14s %s\n", l.Name, strings.Join(aliases, ", "))
		}
		return nil
	}
	if args[0] == "compare" || args[0] == "cmp" {
		return v.compare(z, m, args[1:])
	}
	if args[0] == "find" || args[0] == "search" {
		return v.search(z, m, args[1:])
	}
	lang, keys := "linux", args
	for _, l := range m.Languages {
		if strings.EqualFold(args[0], l.Name) || matchesAlias(l.Alias, args[0]) {
			lang, keys = l.Name, args[1:]
			// Keep bare parent cards (linux perf) and route qualified tool queries.
			if len(keys) >= 2 {
				for _, child := range m.Languages {
					if child.Parent == lang && child.Name == keys[0] {
						lang, keys = child.Name, keys[1:]
						break
					}
				}
			}
			break
		}
	}
	var t catalog.Topic
	if err = catalog.Get(z, lang, &t); err != nil {
		return err
	}
	if len(keys) == 1 && keys[0] == "for loop" {
		keys[0] = "loop"
	}
	exact := false
	if len(keys) == 1 {
		_, exact = t.Index[keys[0]]
	}
	if !exact {
		keys = operations(t.Index, strings.Join(keys, " "))
		if len(args) > 1 && len(keys) == 0 {
			return errors.New("empty card selection")
		}
	}
	return v.show(lang, t, keys)
}

// Resolve registered two-word keys within, but never across, comma boundaries.
func operations(index map[string]int, input string) []string {
	var keys []string
	for _, part := range strings.Split(input, ",") {
		words := strings.Fields(part)
		for i := 0; i < len(words); i++ {
			key := words[i]
			if i+1 < len(words) {
				pair := key + " " + words[i+1]
				if _, ok := index[pair]; ok {
					key = pair
					i++
				}
			}
			keys = append(keys, key)
		}
	}
	return keys
}

func matchesAlias(aliases []string, s string) bool {
	for _, a := range aliases {
		if strings.EqualFold(a, s) {
			return true
		}
	}
	return false
}

func run() error {
	base := flag.String("backend", catalog.Origin, "catalog directory or URL")
	raw := flag.Bool("raw", false, "omit headings")
	detail := flag.Bool("detailed", false, "include descriptions")
	refresh := flag.Bool("refresh", false, "refresh catalog before lookup")
	all := flag.Bool("refresh-all", false, "refresh catalog and exit")
	flag.Usage = func() { fmt.Print(usage); flag.PrintDefaults() }
	flag.Parse()
	args := flag.Args()
	for i, s := range args {
		args[i] = strings.ToLower(s)
	}
	dest, err := catalog.Path()
	if err != nil {
		return err
	}
	_, stat := os.Stat(dest)
	syncOnly := *all || len(args) > 0 && args[0] == "sync"
	if !syncOnly && !*refresh && *base == catalog.Origin && errors.Is(stat, os.ErrNotExist) && (len(args) == 0 || args[0] == "help") {
		fmt.Print(usage)
		fmt.Println("Run sheet sync to install all topics.")
		return nil
	}
	if syncOnly || *refresh || *base != catalog.Origin || errors.Is(stat, os.ErrNotExist) {
		if err = catalog.Sync(*base, dest); err != nil {
			return fmt.Errorf("sync failed: %w", err)
		}
		if syncOnly {
			fmt.Println("Catalog ready:", dest)
			return nil
		}
	}
	info, err := os.Stdout.Stat()
	_, plain := os.LookupEnv("NO_COLOR")
	color := err == nil && info.Mode()&os.ModeCharDevice != 0 && !plain && os.Getenv("TERM") != "dumb"
	return (view{os.Stdout, *raw, *detail, color}).query(dest, args)
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "sheet:", err)
		os.Exit(1)
	}
}
