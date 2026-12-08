import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepareLocal, prepareRelease } from "./core-sidecar.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!["prepare", "build", "dev"].includes(command)) throw new Error("Usage: desktop.mjs prepare|build|dev [--local] [--target TARGET]");
  const local = args.includes("--local");
  const tauriArgs = args.filter((arg) => arg !== "--local");
  const targets = [];
  for (let i = 0; i < tauriArgs.length; i++) {
    if (tauriArgs[i] === "--target" || tauriArgs[i] === "-t") {
      if (!tauriArgs[i + 1] || tauriArgs[i + 1].startsWith("-")) throw new Error("--target requires a target triple");
      targets.push(tauriArgs[++i]);
    } else if (tauriArgs[i].startsWith("--target=")) targets.push(tauriArgs[i].slice(9));
  }
  if (targets.length > 1) throw new Error("Specify only one desktop target");
  const target = targets[0] || process.env.CARGO_BUILD_TARGET || execFileSync("rustc", ["--print", "host-tuple"], { encoding: "utf8" }).trim();
  if (targets.length === 0 && process.env.CARGO_BUILD_TARGET) tauriArgs.push("--target", target);
  const directory = path.join(root, "src-tauri", "binaries");
  let metadata;
  if (local) {
    metadata = await prepareLocal({ directory, target, backendDirectory: path.resolve(root, process.env.TRAIO_BACKEND_DIR || "../../core") });
  } else {
    const config = JSON.parse(await readFile(path.join(root, "core-release.json"), "utf8"));
    metadata = await prepareRelease({ directory, target,
      repository: config.repository, version: process.env.CORE_VERSION || config.version,
      refresh: process.env.CORE_REFRESH === "1",
    });
  }
  console.log(`Core ${metadata.version} (${metadata.source}${metadata.cached ? ", verified cache" : ""}) ${target}, commit ${metadata.commit}, SHA-256 ${metadata.sha256}`);
  if (command !== "prepare") {
    // Invoke the installed JS entry point directly, including on Windows.
    execFileSync(process.execPath, [path.join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"), command, ...tauriArgs], { cwd: root, stdio: "inherit" });
  }
}

main().catch((error) => {
  console.error(`[desktop] ${error.message}`);
  process.exitCode = 1;
});
