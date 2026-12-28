package main

import (
	"archive/zip"
	"fmt"
	"strings"

	"github.com/thineshsubramani/sheet-cli/internal/catalog"
)

// Resolve both topics from one snapshot and validate both sides before printing.
func (v view) compare(z *zip.ReadCloser, m catalog.Manifest, args []string) error {
	if len(args) < 3 {
		return fmt.Errorf("usage: sheet compare go rust struct")
	}
	key := strings.ToLower(strings.Join(args[2:], " "))
	var names [2]string
	var topics [2]catalog.Topic
	for i, token := range args[:2] {
		for _, l := range m.Languages {
			if strings.EqualFold(token, l.Name) || matchesAlias(l.Alias, token) {
				names[i] = l.Name
				break
			}
		}
		if names[i] == "" {
			return fmt.Errorf("unknown topic %q", token)
		}
		if i == 1 && names[0] == names[1] {
			return fmt.Errorf("choose two different topics")
		}
		if err := catalog.Get(z, names[i], &topics[i]); err != nil {
			return err
		}
		if _, ok := topics[i].Index[key]; !ok {
			return fmt.Errorf("%s has no %q card; try sheet %s help", names[i], key, names[i])
		}
	}
	for i, t := range topics {
		if i > 0 {
			fmt.Fprintln(v.out)
		}
		if err := v.show(names[i], t, []string{key}); err != nil {
			return err
		}
	}
	return nil
}
