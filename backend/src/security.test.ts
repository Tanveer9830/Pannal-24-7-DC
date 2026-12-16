import {afterEach,describe,expect,it} from "vitest";
import {decryptSecret,encryptSecret,hashToken,randomToken,safeEqual} from "./security.js";

describe("security primitives",()=>{
 it("creates unpredictable tokens",()=>{
  const a=randomToken(32),b=randomToken(32);
  expect(a).toHaveLength(64);
  expect(a).not.toBe(b);
 });
 it("uses keyed hashes for session identifiers",()=>{
  expect(hashToken("same-session")).toBe(hashToken("same-session"));
  expect(hashToken("same-session")).not.toBe(hashToken("different-session"));
 });
 it("encrypts and authenticates OAuth secrets",()=>{
  const secret="discord-oauth-refresh-secret";
  const encrypted=encryptSecret(secret);
  expect(encrypted).not.toContain(secret);
  expect(decryptSecret(encrypted)).toBe(secret);
  const parts=encrypted.split(".");
  parts[2]=Buffer.from("tampered").toString("base64");
  expect(()=>decryptSecret(parts.join("."))).toThrow();
 });
 it("compares values without accepting different lengths",()=>{
  expect(safeEqual("token","token")).toBe(true);
  expect(safeEqual("token","other")).toBe(false);
  expect(safeEqual("short","longer")).toBe(false);
 });
});
