package main

import (
	"bytes"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/thineshsubramani/sheet-cli/internal/catalog"
)

func TestOverlayCache(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XDG_CACHE_HOME", dir)
	path, err := catalog.Path()
	if err != nil || path != filepath.Join(dir, "sheet", "catalog-v1.zip") {
		t.Fatal(path, err)
	}
	var out bytes.Buffer
	if snapshot(path, &out) == nil {
		t.Fatal("missing cache should fail offline")
	}
	write := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("main.yaml", "languages: [{name: golang, alias: [go], database: go.yaml}]")
	write("go.yaml", "- {name: map-get, alias: ['map get'], syntax: 'v := m[k]'}\n- {name: map, include: [map-get]}")
	if err := catalog.Sync(dir, path); err != nil {
		t.Fatal(err)
	}
	if err := snapshot(path, &out); err != nil {
		t.Fatal(err)
	}
	var data []section
	if err := json.Unmarshal(out.Bytes(), &data); err != nil || len(data) != 1 || data[0].Name != "golang" ||
		len(data[0].Cards) != 2 || data[0].Cards[0].Syntax != "v := m[k]" {
		t.Fatal(out.String(), err)
	}
	write("go.yaml", "- {name: map, include: [missing]}")
	if catalog.Sync(dir, path) == nil {
		t.Fatal("broken update succeeded")
	}
	var after bytes.Buffer
	if err := snapshot(path, &after); err != nil || after.String() != out.String() {
		t.Fatal("lost good catalog", err)
	}
}

func TestExtensionInstall(t *testing.T) {
	if _, err := exec.LookPath("glib-compile-schemas"); err != nil {
		t.Skip("GLib unavailable")
	}
	data := t.TempDir()
	t.Setenv("XDG_DATA_HOME", data)
	for i := 0; i < 2; i++ {
		if err := install(); err != nil {
			t.Fatal(err)
		}
	}
	for _, file := range []string{"sheet-overlay", "extension.js", "lookup.js", "themes.js", "format.js", "metadata.json", "schemas/gschemas.compiled"} {
		if _, err := os.Stat(filepath.Join(data, "gnome-shell", "extensions", uuid, file)); err != nil {
			t.Fatal(err)
		}
	}
}
