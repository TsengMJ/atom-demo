import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "relay.db"));
db.exec(`SELECT 1`);
console.log("DB ready at", path.join(dataDir, "relay.db"));
// schema created lazily by getDb() on first request
db.close();
