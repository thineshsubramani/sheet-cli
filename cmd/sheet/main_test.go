package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/thineshsubramani/sheet-cli/internal/catalog"
)

func TestCatalog(t *testing.T) {
	dir := t.TempDir()
	dest := filepath.Join(dir, "catalog.zip")
	write := func(name, s string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(s), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("main.yaml", "languages: [{name: linux, alias: [li], database: cards.yaml}]")
	write("cards.yaml", `- {name: for, syntax: first, alias: [range]}
- {name: while, syntax: second}
- {name: loop, alias: [loops], include: [for, while]}`)
	if err := catalog.Sync(dir, dest); err != nil {
		t.Fatal(err)
	}
	write("cards.yaml", "- {name: broken, include: [missing]}")
	if catalog.Sync(dir, dest) == nil {
		t.Fatal("accepted broken group")
	}
	for _, tc := range []struct {
		args []string
		want string
	}{
		{[]string{"li", "range"}, "first\n"},
		{[]string{"for"}, "first\n"},
		{[]string{"linux", "loops,for"}, "first\n\nsecond\n"},
		{[]string{"linux", "all"}, "first\n\nsecond\n"},
	} {
		var b bytes.Buffer
		if err := (view{out: &b, raw: true}).query(dest, tc.args); err != nil || b.String() != tc.want {
			t.Fatalf("%v: %q %v", tc.args, b.String(), err)
		}
	}
}

func TestInvalid(t *testing.T) {
	for _, s := range []string{"[]", "[{name: x, syntax: a}, {name: X, syntax: b}]", "[{name: x, include: [x]}]", "[{name: x, syntax: a, include: [x]}]"} {
		if _, err := catalog.Compile([]byte(s)); err == nil {
			t.Fatal(s)
		}
	}
	srv := httptest.NewServer(http.NotFoundHandler())
	defer srv.Close()
	if _, err := catalog.ReadSource(srv.URL, "main.yaml"); err == nil {
		t.Fatal("accepted 404")
	}
	if _, err := catalog.ReadSource(".", "../test"); err == nil {
		t.Fatal("accepted traversal")
	}
}

func TestOperations(t *testing.T) {
	index := map[string]int{"map get": 0, "arr sort": 1}
	got := operations(index, "map get arr,sort cond struct arr sort")
	want := []string{"map get", "arr", "sort", "cond", "struct", "arr sort"}
	if len(got) != len(want) {
		t.Fatal(got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatal(got)
		}
	}
}

func TestCompare(t *testing.T) {
	dir := t.TempDir()
	dest := filepath.Join(dir, "catalog.zip")
	for name, data := range map[string]string{
		"main.yaml": "languages: [{name: golang, alias: [go], database: go.yaml}, {name: rust, database: rust.yaml}]",
		"go.yaml":   "- {name: interface, syntax: implicit}\n- {name: onlygo, syntax: x}",
		"rust.yaml": "- {name: trait, alias: [interface], syntax: explicit}",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := catalog.Sync(dir, dest); err != nil {
		t.Fatal(err)
	}
	var b bytes.Buffer
	v := view{out: &b}
	if err := v.query(dest, []string{"compare", "go", "rust", "interface"}); err != nil || b.String() != "golang / interface\nimplicit\n\nrust / trait\nexplicit\n" {
		t.Fatal(err, b.String())
	}
	for _, args := range [][]string{{"cmp"}, {"cmp", "go", "rust", "onlygo"}, {"cmp", "go", "golang", "interface"}, {"cmp", "go", "missing", "interface"}} {
		b.Reset()
		if v.query(dest, args) == nil || b.Len() != 0 {
			t.Fatal(args, b.String())
		}
	}
}

func TestNestedTool(t *testing.T) {
	dir := t.TempDir()
	dest := filepath.Join(dir, "catalog.zip")
	for name, data := range map[string]string{
		"main.yaml":  "languages: [{name: linux, alias: [linux, li], database: linux.yaml}, {name: perf, parent: linux, database: perf.yaml}]",
		"linux.yaml": "- {name: performance, alias: [perf], syntax: overview}",
		"perf.yaml":  "- {name: stat, syntax: counters}",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := catalog.Sync(dir, dest); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		args []string
		want string
	}{
		{[]string{"list"}, "linux          li\n"},
		{[]string{"linux", "perf"}, "overview\n"},
		{[]string{"perf", "stat"}, "counters\n"},
		{[]string{"li", "perf", "stat"}, "counters\n"},
	} {
		var b bytes.Buffer
		if err := (view{out: &b, raw: true}).query(dest, tc.args); err != nil || b.String() != tc.want {
			t.Fatalf("%v: %q %v", tc.args, b.String(), err)
		}
	}
}
