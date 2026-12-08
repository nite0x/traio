# Development and release

This is an early preview. A release must distinguish local tests, container tests,
and real-account acceptance; a healthy Manager is not proof of an IBKR session.

## Build and validate

Use Go 1.26.8 or a newer supported patch release, Python 3, Node.js, and Docker.
The Go module path matches `github.com/nite0x/ibkr-gateway-manager`.

```sh
go test -race ./...
go vet ./...
go build ./cmd/ibkr-gateway-manager
go run golang.org/x/vuln/cmd/govulncheck@v1.8.0 ./...
go run github.com/zricethezav/gitleaks/v8@v8.30.1 git --redact=100 --no-banner --log-opts=--all .
go run github.com/zricethezav/gitleaks/v8@v8.30.1 dir --redact=100 --no-banner .
python3 scripts/check-doc-links.py
node --check internal/service/web/manager.js
node --check internal/service/web/gateway-cookie-scope.js
git diff --check
docker build --pull -t ibkr-gateway-manager:local .
python3 scripts/smoke-image.py ibkr-gateway-manager:local
```

The smoke test uses temporary, isolated containers with memory-backed data and
loopback ports. It checks HTTP and local HTTPS startup, authentication, configuration,
and logout; it removes its own containers on exit. It does not log in to IBKR.

For an optional live download and Java startup check, run:

```sh
python3 scripts/smoke-image.py ibkr-gateway-manager:local --install-gateway
```

This contacts IBKR's official download endpoint, validates the archive, and starts
an unauthenticated Gateway in an isolated container. A passing result still does
not establish real-account SSO, two-factor authentication, or brokerage readiness.

## Publishing source

Use `main` as the default branch. Before making a repository public, inspect every
branch and tag and scan all reachable history, including deleted files. Remove
private deployment records and use reserved example domains in tests and docs.
Review commit messages and author metadata as well as file contents.

If history must be rewritten, prepare and scan an isolated copy first, retain a
private backup, and review the exact reference changes before replacing remote
branches. A local history rewrite does not remove server caches, pull-request refs,
forks, or previous clones; investigate those separately before switching visibility.
Enable private vulnerability reporting when the hosting platform supports it.

## Publishing an image

The default image contains Manager and Java; Gateway is downloaded separately at
runtime. Preserve [third-party notices](https://github.com/nite0x/ibkr-gateway-manager/blob/main/THIRD_PARTY_NOTICES.md) in distributions.
Do not include private configuration, certificates, or data volumes in a build.

Use explicit version tags for releases and verify the architecture required by the
deployment platform. The repository does not automatically push images or deploy.
For a hosted amd64 platform, build and test that platform explicitly before pushing:

```sh
docker build --pull --platform linux/amd64 -t ibkr-gateway-manager:local .
python3 scripts/smoke-image.py ibkr-gateway-manager:local
```

Before claiming production readiness, record real-account acceptance for login,
2FA, SSO-to-brokerage initialization, competing sessions, restart, expiration, and
recovery through the actual browser-facing domain. Keep account details and session
material out of release notes and public issue attachments.
