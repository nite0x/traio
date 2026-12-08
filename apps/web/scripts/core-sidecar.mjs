import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export const TARGETS = {
  "aarch64-apple-darwin": ["darwin", "arm64"],
  "x86_64-apple-darwin": ["darwin", "amd64"],
  "aarch64-unknown-linux-gnu": ["linux", "arm64"],
  "x86_64-unknown-linux-gnu": ["linux", "amd64"],
  "aarch64-pc-windows-msvc": ["windows", "arm64"],
  "x86_64-pc-windows-msvc": ["windows", "amd64"],
};
const VERSION = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function assetName(target) {
  if (!Object.hasOwn(TARGETS, target)) throw new Error(`Unsupported Core target: ${target}`);
  return `traio-server-${target}${TARGETS[target][0] === "windows" ? ".exe" : ""}`;
}

export function validateRelease(repository, version) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error("Core repository must be owner/repo");
  }
  if (typeof version !== "string" || /[\r\n]/.test(version) || !VERSION.test(version)) {
    throw new Error("Pin a Core release in core-release.json or set CORE_VERSION=vX.Y.Z. For local source builds, use npm run build:desktop:local.");
  }
}

export function releaseEntry(manifest, checksums, repository, version, target) {
  const filename = assetName(target);
  const entries = manifest.binaries?.filter((entry) => entry.target === target);
  if (manifest.schemaVersion !== 1 || manifest.repository !== repository || manifest.version !== version ||
      manifest.sourceDirty !== false || !/^[a-f0-9]{40}$/.test(manifest.commit) || entries?.length !== 1) {
    throw new Error("Core release manifest does not match the requested repository, version or target");
  }
  const entry = entries[0];
  const [goos, goarch] = TARGETS[target];
  const sums = checksums.trim().split(/\r?\n/).map((line) => line.match(/^([a-f0-9]{64})  (\S+)$/));
  const matches = sums.filter((sum) => sum?.[2] === filename);
  if (entry.filename !== filename || entry.goos !== goos || entry.goarch !== goarch ||
      !Number.isSafeInteger(entry.size) || entry.size <= 0 || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      sums.some((sum) => !sum) || matches.length !== 1 || matches[0][1] !== entry.sha256) {
    throw new Error("Core release asset metadata or SHA256SUMS is invalid");
  }
  return entry;
}

function verifyBinary(bytes, entry) {
  if (bytes.length !== entry.size || sha256(bytes) !== entry.sha256) {
    throw new Error(`Core checksum/size mismatch for ${entry.filename}; packaging stopped`);
  }
}

export function githubDownloader(repository, version, env = process.env) {
  return async (filename) => {
    if (env.CORE_USE_GH === "1") {
      const directory = await mkdtemp(path.join(env.TMPDIR || env.TEMP || (await import("node:os")).tmpdir(), "traio-core-"));
      try {
        execFileSync("gh", ["release", "download", version, "--repo", repository, "--pattern", filename, "--dir", directory], { env, stdio: ["ignore", "ignore", "inherit"] });
        return await readFile(path.join(directory, filename));
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }
    const url = `https://github.com/${repository}/releases/download/${encodeURIComponent(version)}/${filename}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`Core download failed (${response.status}): ${filename} in ${repository}@${version}`);
    const limit = filename.startsWith("traio-server-") ? 256 * 1024 * 1024 : 2 * 1024 * 1024;
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw new Error(`Core release asset exceeds size limit: ${filename}`);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  };
}

async function install(directory, filename, bytes, metadata) {
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(path.join(directory, ".core-"));
  try {
    const binary = path.join(staging, filename);
    await writeFile(binary, bytes);
    await chmod(binary, 0o755);
    await writeFile(path.join(staging, "core-build.json"), `${JSON.stringify(metadata, null, 2)}\n`);
    await rename(binary, path.join(directory, filename));
    await rename(path.join(staging, "core-build.json"), path.join(directory, "core-build.json"));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function prepareRelease({ directory, repository, version, target, refresh = false, download = githubDownloader(repository, version) }) {
  validateRelease(repository, version);
  const filename = assetName(target);
  if (!refresh) {
    try {
      const cached = JSON.parse(await readFile(path.join(directory, "core-build.json"), "utf8"));
      if (cached.source === "release" && cached.repository === repository && cached.version === version && cached.target === target) {
        const entry = releaseEntry(cached.releaseManifest, cached.checksums, repository, version, target);
        verifyBinary(await readFile(path.join(directory, filename)), entry);
        await chmod(path.join(directory, filename), 0o755);
        return { ...cached, cached: true };
      }
    } catch {
      // A missing or corrupt cache must be replaced by a verified download.
    }
  }
  const manifest = JSON.parse((await download("core-manifest.json")).toString("utf8"));
  const checksums = (await download("SHA256SUMS")).toString("utf8");
  const entry = releaseEntry(manifest, checksums, repository, version, target);
  const bytes = await download(filename);
  verifyBinary(bytes, entry);
  const metadata = {
    schemaVersion: 1, source: "release", repository, version, target,
    commit: manifest.commit, sha256: entry.sha256, size: entry.size,
    releaseManifest: manifest, checksums,
  };
  await install(directory, filename, bytes, metadata);
  return metadata;
}

export async function prepareLocal({ directory, backendDirectory, target }) {
  const filename = assetName(target);
  const [goos, goarch] = TARGETS[target];
  await readFile(path.join(backendDirectory, "go.mod"));
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(path.join(directory, ".local-core-"));
  try {
    const binary = path.join(staging, filename);
    execFileSync("go", ["build", "-trimpath", "-buildvcs=true", "-o", binary, "./cmd/server"], {
      cwd: backendDirectory, stdio: "inherit",
      env: { ...process.env, CGO_ENABLED: "0", GOOS: goos, GOARCH: goarch },
    });
    const bytes = await readFile(binary);
    const metadata = {
      schemaVersion: 1, source: "local", version: "local", target,
      commit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: backendDirectory, encoding: "utf8" }).trim(),
      sourceDirty: Boolean(execFileSync("git", ["status", "--porcelain", "--", ":/"], { cwd: backendDirectory, encoding: "utf8" }).trim()),
      sha256: sha256(bytes), size: bytes.length,
    };
    await install(directory, filename, bytes, metadata);
    return metadata;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
