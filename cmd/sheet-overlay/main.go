// sheet-overlay installs the GNOME UI and reads the same atomic cache as sheet.
// It never starts the CLI, an editor, a shell or a background service.
package main

import (
	"archive/zip"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"

	"github.com/thineshsubramani/sheet-cli/internal/catalog"
)

//go:embed gnome
var assets embed.FS

const uuid = "sheet@thineshsubramani"

type section struct {
	catalog.Language
	Cards []catalog.Card
}

// Read one consistent generation. Never send a partial snapshot to GNOME.
func snapshot(path string, out io.Writer) error {
	z, err := zip.OpenReader(path)
	if err != nil {
		return err
	}
	defer z.Close()
	var m catalog.Manifest
	if err := catalog.Get(z, "manifest", &m); err != nil {
		return err
	}
	if len(m.Languages) == 0 {
		return errors.New("empty manifest")
	}
	var topics []section
	budget := uint64(16 << 20)
	for _, lang := range m.Languages {
		info, err := fs.Stat(z, lang.Name)
		if err != nil {
			return err
		}
		if uint64(info.Size()) > budget {
			return errors.New("overlay catalog exceeds 16 MiB")
		}
		budget -= uint64(info.Size())
		var topic catalog.Topic
		if err := catalog.Get(z, lang.Name, &topic); err != nil {
			return err
		}
		if len(topic.Cards) == 0 {
			return fmt.Errorf("empty topic %s", lang.Name)
		}
		topics = append(topics, section{lang, topic.Cards})
	}
	return json.NewEncoder(out).Encode(topics)
}

func install() error {
	data := os.Getenv("XDG_DATA_HOME")
	if !filepath.IsAbs(data) {
		home, err := os.UserHomeDir()
		if err != nil {
			return err
		}
		data = filepath.Join(home, ".local", "share")
	}
	bin, err := os.Executable()
	if err != nil {
		return err
	}
	root := filepath.Join(data, "gnome-shell", "extensions")
	if err := os.MkdirAll(root, 0755); err != nil {
		return err
	}
	stage, err := os.MkdirTemp(root, ".sheet-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	files, err := fs.Sub(assets, "gnome")
	if err != nil {
		return err
	}
	err = fs.WalkDir(files, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		path := filepath.Join(stage, name)
		if d.IsDir() {
			return os.MkdirAll(path, 0755)
		}
		content, err := fs.ReadFile(files, name)
		if err != nil {
			return err
		}
		return os.WriteFile(path, content, 0644)
	})
	if err != nil {
		return err
	}
	if err := os.Symlink(bin, filepath.Join(stage, "sheet-overlay")); err != nil {
		return err
	}
	cmd := exec.Command("glib-compile-schemas", "--strict", filepath.Join(stage, "schemas"))
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return err
	}
	dest := filepath.Join(root, uuid)
	previous := stage + ".previous"
	if _, err := os.Lstat(dest); err == nil {
		if err := os.Rename(dest, previous); err != nil {
			return err
		}
	}
	if err := os.Rename(stage, dest); err != nil {
		if _, exists := os.Lstat(previous); exists == nil {
			return errors.Join(err, os.Rename(previous, dest))
		}
		return err
	}
	fmt.Println("Log out and back in, then run: gnome-extensions enable", uuid)
	return os.RemoveAll(previous)
}

func run() error {
	base := flag.String("backend", catalog.Origin, "catalog directory or URL")
	flag.Usage = func() {
		fmt.Println("sheet-overlay install  Install or update the GNOME extension (Ctrl+Alt+M)")
		fmt.Println("sheet-overlay sync     Refresh the shared offline catalog")
		flag.PrintDefaults()
	}
	flag.Parse()
	if flag.NArg() == 0 {
		flag.Usage()
		return nil
	}
	path, err := catalog.Path()
	if err != nil {
		return err
	}
	switch flag.Arg(0) {
	case "install":
		if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
			if err := catalog.Sync(*base, path); err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		return install()
	case "sync":
		return catalog.Sync(*base, path)
	case "snapshot":
		return snapshot(path, os.Stdout)
	default:
		return fmt.Errorf("unknown action %q, use install or sync", flag.Arg(0))
	}
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "sheet-overlay:", err)
		os.Exit(1)
	}
}
