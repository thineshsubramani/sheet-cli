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
