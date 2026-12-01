import { execSync } from "child_process";
import { existsSync, mkdirSync, readdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "node_modules", "@embedded-postgres");
let BIN = "";
for (const entry of readdirSync(root)) {
  const cand = join(root, entry, "native", "bin");
  if (existsSync(join(cand, "pg_ctl"))) { BIN = cand; break; }
}
if (!BIN) { console.error("pg-service: embedded-postgres binaries not found"); process.exit(1); }
const dataDir = join(here, "data");
const tmpDir = join(here, "tmp");
mkdirSync(tmpDir, { recursive: true });

function isUp(): boolean {
  try {
    execSync(`"${BIN}/pg_isready" -h 127.0.0.1 -p 5432`, { stdio: "ignore" });
    return true;
  } catch { return false; }
}

function startPg() {
  if (!existsSync(join(dataDir, "PG_VERSION"))) {
    console.log("pg-service: initializing data dir");
    execSync(`"${BIN}/initdb" -D "${dataDir}" -U submarket -A trust -E UTF8`, { stdio: "inherit" });
  }
  console.log("pg-service: starting postgres on 127.0.0.1:5432");
  execSync(`"${BIN}/pg_ctl" -D "${dataDir}" -l "${join(here, "pg.log")}" -o "-p 5432 -c listen_addresses=127.0.0.1 -c unix_socket_directories=${tmpDir}" -w start`, { stdio: "inherit" });
}

if (!isUp()) startPg(); else console.log("pg-service: postgres already running on 127.0.0.1:5432");

setInterval(() => {
  if (!isUp()) {
    console.log("pg-service: postgres went down; restarting");
    try { startPg(); } catch (e) { console.error("pg-service: restart failed", e); }
  }
}, 30000);
console.log("pg-service: watching port 5432");
