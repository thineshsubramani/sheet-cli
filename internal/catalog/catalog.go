package catalog

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode"

	"gopkg.in/yaml.v3"
)

const Origin = "https://raw.githubusercontent.com/thineshsubramani/cheatsheet/main"
const limit = 4 << 20

type Language struct {
	Name, Database, Parent string
	Alias                  []string
}
type Manifest struct {
	Languages []Language
}
type Card struct {
	Name, Syntax, Description string
	Alias, Include            []string
}
type Topic struct {
	Cards []Card
	Index map[string]int
}

func clean(s string) bool {
	return !strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsControl(r) && r != '\n' && r != '\t'
	})
}

func register(idx map[string]int, i int, name string, aliases []string) error {
	for _, key := range append([]string{name}, aliases...) {
		key = strings.ToLower(key)
		if strings.TrimSpace(key) == "" || !clean(key) || strings.ContainsAny(key, "\n\t,") {
			return fmt.Errorf("invalid key %q", key)
		}
		if old, ok := idx[key]; ok && old != i {
			return fmt.Errorf("duplicate key %q", key)
		}
		idx[key] = i
	}
	return nil
}

func Compile(data []byte) (Topic, error) {
	t := Topic{Index: make(map[string]int)}
	if err := yaml.Unmarshal(data, &t.Cards); err != nil {
		return t, err
	}
	if len(t.Cards) == 0 {
		return t, errors.New("empty topic")
	}
	for i, c := range t.Cards {
		if err := register(t.Index, i, c.Name, c.Alias); err != nil {
			return t, err
		}
		if !clean(c.Syntax+c.Description) || (len(c.Include) > 0) == (strings.TrimSpace(c.Syntax) != "") {
			return t, fmt.Errorf("%q needs safe text and exactly one of syntax or include", c.Name)
		}
	}
	for _, c := range t.Cards {
		for _, key := range c.Include {
			i, ok := t.Index[strings.ToLower(key)]
			if !ok || len(t.Cards[i].Include) > 0 {
				return t, fmt.Errorf("%s: invalid member %q", c.Name, key)
			}
		}
	}
	return t, nil
}

var client = &http.Client{Timeout: 15 * time.Second}

func ReadSource(base, path string) ([]byte, error) {
	if !filepath.IsLocal(path) || strings.ContainsAny(path, "?#%\\") {
		return nil, fmt.Errorf("invalid path %q", path)
	}
	var r io.ReadCloser
	if strings.HasPrefix(base, "https://") || strings.HasPrefix(base, "http://") {
		resp, err := client.Get(strings.TrimRight(base, "/") + "/" + path)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			return nil, fmt.Errorf("%s: %s", path, resp.Status)
		}
		r = resp.Body
	} else {
		f, err := os.Open(filepath.Join(base, path))
		if err != nil {
			return nil, err
		}
		defer f.Close()
		r = f
	}
	b, err := io.ReadAll(io.LimitReader(r, limit+1))
	if len(b) > limit {
		return nil, fmt.Errorf("%s exceeds size limit", path)
	}
	return b, err
}

// Store JSON without compression. A lookup opens only the manifest and selected topic.
func put(z *zip.Writer, name string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if len(b) > limit {
		return fmt.Errorf("%s too large", name)
	}
	w, err := z.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store})
	if err != nil {
		return err
	}
	_, err = w.Write(b)
	return err
}

func Sync(base, dest string) error {
	data, err := ReadSource(base, "main.yaml")
	if err != nil {
		return err
	}
	var m Manifest
	if err = yaml.Unmarshal(data, &m); err != nil {
		return err
	}
	if len(m.Languages) == 0 {
		return errors.New("empty manifest")
	}
	if err = os.MkdirAll(filepath.Dir(dest), 0700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(dest), "sheet-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	z := zip.NewWriter(tmp)
	if err = put(z, "manifest", m); err != nil {
		return err
	}
	idx := map[string]int{}
	for i, l := range m.Languages {
		if err = register(idx, i, l.Name, l.Alias); err != nil {
			return err
		}
		if !filepath.IsLocal(l.Name) || strings.ContainsAny(l.Name, "/\\") || l.Name == "manifest" || l.Name == "." {
			return fmt.Errorf("invalid topic %q", l.Name)
		}
		raw, err := ReadSource(base, l.Database)
		if err != nil {
			return err
		}
		t, err := Compile(raw)
		if err != nil {
			return fmt.Errorf("%s: %w", l.Name, err)
		}
		if err = put(z, l.Name, t); err != nil {
			return err
		}
	}
	if err = z.Close(); err != nil {
		return err
	}
	if err = tmp.Sync(); err != nil {
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), dest)
}

func Get(z *zip.ReadCloser, name string, v any) error {
	f, err := z.Open(name)
	if err != nil {
		return err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return err
	}
	if len(b) > limit {
		return errors.New("oversized cache record")
	}
	return json.Unmarshal(b, v)
}

// Path is shared by all standalone clients, including XDG_CACHE_HOME overrides.
func Path() (string, error) {
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "sheet", "catalog-v1.zip"), nil
}
