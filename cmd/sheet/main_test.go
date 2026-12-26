package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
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
	if err := syncCatalog(dir, dest); err != nil {
		t.Fatal(err)
	}
	write("cards.yaml", "- {name: broken, include: [missing]}")
	if syncCatalog(dir, dest) == nil {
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
		if _, err := compile([]byte(s)); err == nil {
			t.Fatal(s)
		}
	}
	srv := httptest.NewServer(http.NotFoundHandler())
	defer srv.Close()
	if _, err := readSource(srv.URL, "main.yaml"); err == nil {
		t.Fatal("accepted 404")
	}
	if _, err := readSource(".", "../test"); err == nil {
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
