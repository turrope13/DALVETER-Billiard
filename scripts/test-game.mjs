import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const files = readdirSync("src/game")
  .filter(name => name.endsWith(".test.ts"))
  .sort()
  .map(name => "src/game/" + name);
if (files.length === 0) {
  console.error("No game tests discovered");
  process.exit(1);
}
const result = spawnSync(process.execPath, ["--experimental-strip-types", "--test",
  "--test-reporter=tap", ...files], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
process.stdout.write(result.stdout ?? "");
process.stderr.write(result.stderr ?? "");
const count = Number(/^# tests (\d+)$/m.exec(result.stdout ?? "")?.[1] ?? 0);
if (result.error || result.status !== 0 || count === 0) {
  if (result.error) console.error(result.error.message);
  if (!count) console.error("No executed tests reported");
  process.exitCode = 1;
}
