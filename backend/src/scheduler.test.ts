import {describe,expect,it} from "vitest";
import {defaultScheduler,durationSequence,buildPreview} from "./scheduler.js";
describe("adaptive duration preferences",()=>{
 it("returns the configured 30-to-60 cycle and reset value",()=>{
  expect(durationSequence(defaultScheduler)).toEqual([30,35,40,45,50,55,60,30]);
 });
 it("creates timezone-aware preview entries",()=>{
  const result=buildPreview(defaultScheduler,new Date("2026-12-16T15:00:00.000Z"),3);
  expect(result).toHaveLength(3);
  expect(result[0].durationMinutes).toBe(30);
  expect(new Date(result[0].endUtc!).getTime()-new Date(result[0].startUtc!).getTime()).toBe(1800000);
 });
 it("rejects invalid timezones",()=>{
  expect(()=>buildPreview({...defaultScheduler,timezone:"Not/A_Zone"})).toThrow();
 });
});
