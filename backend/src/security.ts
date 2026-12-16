import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "./config.js";
const key = Buffer.from(config.ENCRYPTION_KEY, "hex");
export const randomToken = (size=32) => randomBytes(size).toString("hex");
export const hashToken = (value: string) => createHmac("sha256", config.SESSION_SECRET).update(value).digest("hex");
export function safeEqual(a:string,b:string) {
 const x=Buffer.from(a), y=Buffer.from(b);
 return x.length===y.length && timingSafeEqual(x,y);
}
export function encryptSecret(value:string) {
 const iv=randomBytes(12), cipher=createCipheriv("aes-256-gcm",key,iv);
 const data=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);
 return [iv.toString("base64"),cipher.getAuthTag().toString("base64"),data.toString("base64")].join(".");
}
export function decryptSecret(value:string) {
 const p=value.split(".");
 if(p.length!==3) throw new Error("Invalid encrypted token.");
 const decipher=createDecipheriv("aes-256-gcm",key,Buffer.from(p[0],"base64"));
 decipher.setAuthTag(Buffer.from(p[1],"base64"));
 return Buffer.concat([decipher.update(Buffer.from(p[2],"base64")),decipher.final()]).toString("utf8");
}
