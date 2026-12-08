.PHONY: deps deps-core deps-web deps-mobile server test check-core check-web check-desktop check-mobile build-core build-web build-desktop build-mobile-web docker-build

deps: deps-core deps-web deps-mobile
deps-core:
	$(MAKE) -C core deps
deps-web:
	npm --prefix apps/web ci
deps-mobile:
	npm --prefix apps/mobile ci
server:
	$(MAKE) -C core server
test: check-core check-web check-mobile
check-core:
	cd core && go test ./... && go vet ./...
check-web:
	npm --prefix apps/web run build:web
	cd apps/web && node --test tests/*.test.mjs
check-desktop:
	$(MAKE) -C apps/web check
check-mobile:
	npm --prefix apps/mobile run check
build-core:
	$(MAKE) -C core build-binaries
build-web:
	npm --prefix apps/web run build:web
build-desktop:
	npm --prefix apps/web run build:desktop
build-mobile-web:
	cd apps/mobile && npx expo export --platform web
docker-build:
	docker build -f deploy/Dockerfile --build-arg SOURCE_COMMIT=$$(git rev-parse HEAD) -t traio-server:local .
