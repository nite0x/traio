import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { assetName, prepareRelease, releaseEntry, TARGETS, validateRelease } from "../scripts/core-sidecar.mjs";

const repository = "nite0x/traio";
const version = "v0.1.0-test.1";
const target = "aarch64-apple-darwin";

function fixture(selectedTarget = target) {
  const bytes = Buffer.from("fixture Core executable");
  const filename = assetName(selectedTarget);
  const [goos, goarch] = TARGETS[selectedTarget];
  const entry = { target: selectedTarget, filename, goos, goarch, size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex") };
  const manifest = { schemaVersion: 1, repository, version, commit: "a".repeat(40), sourceDirty: false, binaries: [entry] };
  const checksums = `${entry.sha256}  ${filename}\n`;
  const assets = { "core-manifest.json": Buffer.from(JSON.stringify(manifest)), "SHA256SUMS": Buffer.from(checksums), [filename]: bytes };
  return { bytes, filename, entry, manifest, checksums, assets };
}

async function directory(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "traio-packaging-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("release selection requires an explicit version and rejects moving refs", () => {
  for (const invalid of [null, "", "latest", "main", "v1.2", "v1.2.3\n", "../../v1.2.3"]) {
    assert.throws(() => validateRelease(repository, invalid), /Pin a Core release/);
  }
  validateRelease(repository, version);
  assert.throws(() => validateRelease("https://github.com/owner/repo", version), /owner\/repo/);
  assert.throws(() => assetName("universal-apple-darwin"), /Unsupported/);
});

test("all six platform filenames match manifest and checksum selection", () => {
  assert.equal(Object.keys(TARGETS).length, 6);
  for (const selectedTarget of Object.keys(TARGETS)) {
    const f = fixture(selectedTarget);
    assert.deepEqual(releaseEntry(f.manifest, f.checksums, repository, version, selectedTarget), f.entry);
    assert.equal(f.filename.endsWith(".exe"), selectedTarget.includes("windows"));
  }
});

test("download installs a verified binary and records its packaged source", async (t) => {
  const dir = await directory(t);
  const f = fixture();
  const calls = [];
  await prepareRelease({ directory: dir, repository, version, target, download: async (name) => { calls.push(name); return f.assets[name]; } });
  assert.deepEqual(calls, ["core-manifest.json", "SHA256SUMS", f.filename]);
  assert.deepEqual(await readFile(path.join(dir, f.filename)), f.bytes);
  const metadata = JSON.parse(await readFile(path.join(dir, "core-build.json")));
  assert.equal(metadata.version, version);
  assert.equal(metadata.commit, f.manifest.commit);
  assert.equal(metadata.sha256, f.entry.sha256);
  if (process.platform !== "win32") assert.equal((await stat(path.join(dir, f.filename))).mode & 0o111, 0o111);
  const cached = await prepareRelease({ directory: dir, repository, version, target, download: async () => { throw new Error("must not need network"); } });
  assert.equal(cached.cached, true);
});

test("tampered cache is replaced only after a fresh successful verification", async (t) => {
  const dir = await directory(t);
  const f = fixture();
  const options = { directory: dir, repository, version, target, download: async (name) => f.assets[name] };
  await prepareRelease(options);
  await writeFile(path.join(dir, f.filename), "tampered");
  await assert.rejects(prepareRelease({ ...options, download: async () => { throw new Error("offline"); } }), /offline/);
  await prepareRelease(options);
  assert.deepEqual(await readFile(path.join(dir, f.filename)), f.bytes);
});

test("corrupt download fails without replacing an existing local binary", async (t) => {
  const dir = await directory(t);
  const f = fixture();
  await writeFile(path.join(dir, f.filename), "old local build");
  await writeFile(path.join(dir, "core-build.json"), JSON.stringify({ source: "local" }));
  await assert.rejects(prepareRelease({ directory: dir, repository, version, target,
    download: async (name) => name === f.filename ? Buffer.from("corrupt") : f.assets[name] }), /checksum\/size mismatch/);
  assert.equal(await readFile(path.join(dir, f.filename), "utf8"), "old local build");
});

test("metadata rejects the wrong version, target, commit and checksum", () => {
  const f = fixture();
  for (const changes of [{ version: "v2.0.0" }, { repository: "other/core" }, { commit: "bad" }, { sourceDirty: true }, { binaries: [] }]) {
    assert.throws(() => releaseEntry({ ...f.manifest, ...changes }, f.checksums, repository, version, target), /manifest/);
  }
  for (const changes of [{ filename: "../../server" }, { goarch: "amd64" }, { size: 0 }, { sha256: "0".repeat(64) }]) {
    assert.throws(() => releaseEntry({ ...f.manifest, binaries: [{ ...f.entry, ...changes }] }, f.checksums, repository, version, target), /metadata/);
  }
  assert.throws(() => releaseEntry(f.manifest, f.checksums + f.checksums, repository, version, target), /metadata/);
});

test("a version change or refresh never silently uses a previous binary", async (t) => {
  const dir = await directory(t);
  const f = fixture();
  const options = { directory: dir, repository, version, target, download: async (name) => f.assets[name] };
  await prepareRelease(options);
  const offline = async () => { throw new Error("release unavailable"); };
  await assert.rejects(prepareRelease({ ...options, version: "v1.0.0", download: offline }), /unavailable/);
  await assert.rejects(prepareRelease({ ...options, refresh: true, download: offline }), /unavailable/);
});
