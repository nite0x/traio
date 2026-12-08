.PHONY: deps build-sidecar download-sidecar dev build build-local check

TRAIO_BACKEND_DIR ?= ../../core
export TRAIO_BACKEND_DIR
export CORE_VERSION

deps:
	npm ci

# Compile the Go backend from the monorepo Core directory using the filename
# convention required by Tauri's externalBin support.
build-sidecar:
	node scripts/desktop.mjs prepare --local

download-sidecar:
	npm run prepare:core

dev:
	npm run dev:desktop

build:
	npm run build:desktop

build-local:
	npm run build:desktop:local

check: build-sidecar
	npm run build
	cargo check --manifest-path src-tauri/Cargo.toml
