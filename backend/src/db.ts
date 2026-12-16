import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";
fs.mkdirSync(path.dirname(config.databasePath), { recursive: true, mode: 0o700 });
export const db = new Database(config.databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
db.exec("CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
if (!db.prepare("SELECT version FROM schema_migrations WHERE version=1").get()) {
 const sql = fs.readFileSync(path.resolve(process.cwd(), "migrations/001_initial.sql"), "utf8");
 db.transaction(() => {
  db.exec(sql);
  db.prepare("INSERT INTO schema_migrations(version,applied_at) VALUES(1,?)").run(new Date().toISOString());
 })();
}
export const now = () => new Date().toISOString();
export function activity(userId: string | null, eventType: string, description: string) {
 db.prepare("INSERT INTO application_logs(id,user_id,event_type,description,created_at) VALUES(?,?,?,?,?)")
  .run(randomUUID(),userId,eventType,description.slice(0,500),now());
}
export function audit(adminId: string | null, action: string, description: string) {
 db.prepare("INSERT INTO admin_audit_logs(id,administrator_id,action,description,created_at) VALUES(?,?,?,?,?)")
  .run(randomUUID(),adminId,action,description.slice(0,500),now());
}
