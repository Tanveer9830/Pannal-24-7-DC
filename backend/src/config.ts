import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";
dotenv.config({ path: process.env.ENV_FILE || path.resolve(process.cwd(), "../.env") });
const env = z.object({
 NODE_ENV: z.enum(["development","test","production"]).default("development"),
 PORT: z.coerce.number().int().min(1).max(65535).default(3000),
 APP_URL: z.string().url().default("http://localhost:3000"),
 DISCORD_CLIENT_ID: z.string().default(""),
 DISCORD_CLIENT_SECRET: z.string().default(""),
 DISCORD_OWNER_ID: z.string().regex(/^$|^\\d{17,22}$/).default(""),
 DISCORD_REDIRECT_URI: z.string().url().default("http://localhost:3000/api/v1/auth/discord/callback"),
 SESSION_SECRET: z.string().min(32).default("development-only-change-this-session-secret"),
 ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/).default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
 DATABASE_URL: z.string().default("file:./data/atyro-presence.db"),
 BACKUP_DIR: z.string().default("./backups")
}).parse(process.env);
const local = ["localhost","127.0.0.1"].includes(new URL(env.APP_URL).hostname);
if (env.NODE_ENV === "production" &&
  (env.SESSION_SECRET.startsWith("development-only") ||
   env.ENCRYPTION_KEY.startsWith("0123456789") ||
   (!env.APP_URL.startsWith("https://") && !local))) {
  throw new Error("Production requires unique secrets and HTTPS (localhost is permitted for initial setup).");
}
const dbValue = env.DATABASE_URL.startsWith("file:") ? env.DATABASE_URL.slice(5) : env.DATABASE_URL;
export const config = {
 ...env,
 appOrigin: new URL(env.APP_URL).origin,
 databasePath: path.resolve(process.cwd(), dbValue),
 backupPath: path.resolve(process.cwd(), env.BACKUP_DIR)
};
export const discordConfigured = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);
