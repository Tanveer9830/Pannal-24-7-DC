import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import readline from "node:readline";
import { db,now } from "./db.js";

function ask(prompt:string) {
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});
 return new Promise<string>(resolve=>rl.question(prompt,answer=>{rl.close();resolve(answer.trim());}));
}
function hidden(prompt:string):Promise<string> {
 return new Promise((resolve,reject)=>{
  if(!process.stdin.isTTY||!process.stdin.setRawMode){reject(new Error("Run this command in an interactive terminal."));return;}
  process.stdout.write(prompt);
  let value="";
  const onData=(chunk:Buffer)=>{
   for(const ch of chunk.toString("utf8")){
    if(ch==="\r"||ch==="\n"){process.stdin.off("data",onData);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write("\n");resolve(value);return;}
    if(ch==="\u0003")process.exit(130);
    if(ch==="\u007f"||ch==="\b")value=value.slice(0,-1);
    else if(ch>=" ")value+=ch;
   }
  };
  process.stdin.setRawMode(true);process.stdin.resume();process.stdin.on("data",onData);
 });
}
const ensure=process.argv.includes("--ensure");
const existing=(db.prepare("SELECT COUNT(*) n FROM administrators").get() as any).n;
if(existing>0){if(ensure){console.log("Master administrator already exists; keeping it unchanged.");db.close();process.exit(0);}throw new Error("A master administrator already exists. Refusing to overwrite it.");}
const username=await ask("Master administrator username: ");
if(!/^[a-zA-Z0-9_.-]{3,40}$/.test(username))throw new Error("Username must be 3-40 letters, digits, dots, underscores or hyphens.");
const password=await hidden("Strong password (hidden): ");
if(password.length<14||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))throw new Error("Use 14+ characters with uppercase, lowercase and a number.");
if(password!==await hidden("Confirm password (hidden): "))throw new Error("Passwords do not match.");
const digest=await argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
db.prepare("INSERT INTO administrators(id,username,password_hash,role,created_at,updated_at) VALUES(?,?,?,?,?,?)").run(randomUUID(),username,digest,"master",now(),now());
console.log("Master administrator created. Save its password in a password manager.");
db.close();
