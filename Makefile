.PHONY: all linux windows test install clean
all: linux windows
linux:
	GOOS=linux GOARCH=amd64 go build -o bin/sheet-linux-amd64 ./cmd/sheet
windows:
	GOOS=windows GOARCH=amd64 go build -o bin/sheet-windows-amd64.exe ./cmd/sheet
test:
	go test ./...
	go vet ./...
install:
	go install ./cmd/sheet
clean:
	rm -rf bin/

.PHONY: overlay install-overlay test-overlay
overlay:
	go build -o bin/sheet-overlay ./cmd/sheet-overlay
install-overlay:
	go install ./cmd/sheet-overlay
	"$$(go env GOBIN | grep . || echo "$$(go env GOPATH)/bin")/sheet-overlay" install
test-overlay:
	glib-compile-schemas --dry-run --strict cmd/sheet-overlay/gnome/schemas
	node --check cmd/sheet-overlay/gnome/extension.js
	go run ./cmd/sheet-overlay snapshot | node tests/overlay.mjs
