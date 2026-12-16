import { DateTime } from "luxon";
export interface SchedulerSettings {
 enabled:boolean; startTime:string; endTime:string; timezone:string;
 initialDuration:number; incrementDuration:number; maximumDuration:number;
 resetDuration:number; currentCyclePosition:number;
}
export const defaultScheduler:SchedulerSettings = {
 enabled:false,startTime:"22:00",endTime:"07:00",timezone:"Asia/Kolkata",
 initialDuration:30,incrementDuration:5,maximumDuration:60,resetDuration:30,currentCyclePosition:0
};
export function durationSequence(s:SchedulerSettings) {
 const values:number[]=[];
 for(let n=s.initialDuration;n<=s.maximumDuration&&values.length<500;n+=s.incrementDuration) values.push(n);
 values.push(s.resetDuration);
 return values;
}
function clock(value:string) {
 const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
 if(!m) throw new Error("Time must be HH:mm.");
 return {hour:Number(m[1]),minute:Number(m[2])};
}
export function buildPreview(s:SchedulerSettings,reference=new Date(),count=10) {
 const startClock=clock(s.startTime),endClock=clock(s.endTime);
 const current=DateTime.fromJSDate(reference,{zone:s.timezone});
 if(!current.isValid) throw new Error("Invalid timezone.");
 let start=current.startOf("day").set({...startClock,second:0,millisecond:0});
 let end=current.startOf("day").set({...endClock,second:0,millisecond:0});
 if(end<=start) end=end.plus({days:1});
 let cursor=current.toMillis()<start.toMillis()?start:current;
 if(cursor.toMillis()>=end.toMillis()) {start=start.plus({days:1});end=end.plus({days:1});cursor=start;}
 const sequence=durationSequence(s);
 let position=Math.max(0,s.currentCyclePosition)%sequence.length;
 const result:any[]=[];
 while(result.length<Math.min(Math.max(count,1),24)&&cursor.toMillis()<end.toMillis()) {
  const duration=sequence[position],next=cursor.plus({minutes:duration});
  if(next.toMillis()>end.toMillis()) break;
  result.push({
   index:result.length+1,durationMinutes:duration,
   startUtc:cursor.toUTC().toISO(),endUtc:next.toUTC().toISO(),
   localStart:cursor.toFormat("dd LLL, HH:mm"),localEnd:next.toFormat("dd LLL, HH:mm")
  });
  cursor=next;position=(position+1)%sequence.length;
 }
 return result;
}
