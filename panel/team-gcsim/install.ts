import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gcsimAsset, gcsimBinaryPath, gcsimEngineLock, verifyGcsimBinary } from "./runtime.ts";
import { gcsimFailure, gcsimText } from "./text.ts";
import { GcsimError } from "./model.ts";

export async function installGcsim(destination = gcsimBinaryPath()) {
  const asset = gcsimAsset();
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  try { await verifyGcsimBinary(destination); }
  catch {
    const curl = Bun.which("curl");
    if (!curl) throw new GcsimError("failed");
    const temporary = `${destination}.${process.pid}.tmp`;
    try {
      const download = Bun.spawn([curl, "--fail", "--location", "--silent", "--show-error", "--proto", "=https", "--proto-redir", "=https",
        "--max-redirs", "3", "--max-time", "60", "--max-filesize", "134217728", "--output", temporary, asset.url],
      { stdin: "ignore", stdout: "ignore", stderr: "ignore", signal: AbortSignal.timeout(65_000) });
      if (await download.exited !== 0) throw new GcsimError("failed");
      if (createHash("sha256").update(await readFile(temporary)).digest("hex") !== asset.sha256) throw new GcsimError("integrity");
      await chmod(temporary, 0o700);
      await rename(temporary, destination);
    } finally { await rm(temporary, { force: true }); }
    await verifyGcsimBinary(destination);
  }
  await chmod(destination, 0o700);
  const licenses = fileURLToPath(new URL("./licenses/", import.meta.url));
  for (const name of ["LICENSE", "LICENSE-MIT"]) await copyFile(join(licenses, name), join(dirname(destination), name));
  await Bun.write(join(dirname(destination), "engine.lock.json"), `${JSON.stringify(gcsimEngineLock, null, 2)}\n`);
  return destination;
}

if (import.meta.main) {
  try { console.log(gcsimText("ready", { version: gcsimEngineLock.version, path: await installGcsim() })); }
  catch (error) { console.error(gcsimFailure(error)); process.exitCode = 1; }
}
