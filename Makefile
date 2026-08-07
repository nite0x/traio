.PHONY: deps build-sidecar dev build check

TRAIO_BACKEND_DIR ?= ../traio
BACKEND_DIR := $(abspath $(TRAIO_BACKEND_DIR))
TAURI_BIN_DIR := $(CURDIR)/src-tauri/binaries
RUST_TARGET := $(shell rustc -vV | sed -n 's/^host: //p')
SIDECAR := $(TAURI_BIN_DIR)/traio-server-$(RUST_TARGET)

deps:
	npm ci

# Compile the Go backend from its independent repository using the filename
# convention required by Tauri's externalBin support.
build-sidecar:
	@test -f "$(BACKEND_DIR)/go.mod" || (echo "Traio backend not found at $(BACKEND_DIR). Set TRAIO_BACKEND_DIR=/path/to/traio"; exit 1)
	@mkdir -p "$(TAURI_BIN_DIR)"
	cd "$(BACKEND_DIR)" && CGO_ENABLED=0 go build -o "$(SIDECAR)" ./cmd/server

dev: build-sidecar
	npm run tauri dev

build: build-sidecar
	npm run tauri build

check: build-sidecar
	npm run build
	cargo check --manifest-path src-tauri/Cargo.toml
