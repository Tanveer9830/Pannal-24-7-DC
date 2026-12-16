import { Router } from "express";
import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import { z } from "zod";
import { parse } from "cookie";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "./config.js";
import { db,now,activity,audit } from "./db.js";
import { createSession,destroySession,removeCookie,setCookie,requireAdmin,requireUser } from "./middleware.js";
import { decryptSecret,encryptSecret,hashToken,randomToken } from "./security.js";
import { defaultScheduler,buildPreview,type SchedulerSettings } from "./scheduler.js";
export const router=Router();

const preferenceSchema=z.object({
 presencePreference:z.enum(["online","idle","dnd","invisible"]),
 selectedTheme:z.enum(["dark","amoled"]),
 notificationPreferences:z.object({productUpdates:z.boolean()})
});
const schedulerSchema=z.object({
 enabled:z.boolean(),startTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
 endTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),timezone:z.string().min(1).max(80),
 initialDuration:z.number().int().min(1).max(1440),incrementDuration:z.number().int().min(1).max(240),
 maximumDuration:z.number().int().min(1).max(1440),resetDuration:z.number().int().min(1).max(1440),
 currentCyclePosition:z.number().int().min(0).max(1000)
}).refine(v=>v.initialDuration<=v.maximumDuration);

function profile(id:string) {
 return db.prepare("SELECT u.id,u.discord_id,u.username,u.global_name,u.avatar,u.created_at,p.presence_preference,p.selected_theme,p.notification_preferences FROM users u LEFT JOIN user_preferences p ON p.user_id=u.id WHERE u.id=?").get(id);
}
function schedulerFor(id:string):SchedulerSettings {
 const r=db.prepare("SELECT * FROM scheduler_settings WHERE user_id=?").get(id) as any;
 return r?{enabled:Boolean(r.enabled),startTime:r.start_time,endTime:r.end_time,timezone:r.timezone,initialDuration:r.initial_duration,incrementDuration:r.increment_duration,maximumDuration:r.maximum_duration,resetDuration:r.reset_duration,currentCyclePosition:r.current_cycle_position}:{...defaultScheduler};
}
function saveScheduler(id:string,s:SchedulerSettings) {
 new Intl.DateTimeFormat("en",{timeZone:s.timezone});
 db.prepare("INSERT INTO scheduler_settings(id,user_id,enabled,start_time,end_time,timezone,initial_duration,increment_duration,maximum_duration,reset_duration,current_cycle_position,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,start_time=excluded.start_time,end_time=excluded.end_time,timezone=excluded.timezone,initial_duration=excluded.initial_duration,increment_duration=excluded.increment_duration,maximum_duration=excluded.maximum_duration,reset_duration=excluded.reset_duration,current_cycle_position=excluded.current_cycle_position,updated_at=excluded.updated_at")
 .run(randomUUID(),id,s.enabled?1:0,s.startTime,s.endTime,s.timezone,s.initialDuration,s.incrementDuration,s.maximumDuration,s.resetDuration,s.currentCyclePosition,now());
}
function claimDiscordOwner(discordId:string) {
 if(config.DISCORD_OWNER_ID) return config.DISCORD_OWNER_ID===discordId;
 const claim=db.transaction(()=>{
  const existing=db.prepare("SELECT value FROM app_settings WHERE key='discord_owner_id'").get() as {value:string}|undefined;
  if(existing) return existing.value===discordId;
  db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES('discord_owner_id',?,?)").run(discordId,now());
  return true;
 });
 return claim();
}
function storeDiscordUser(user:any,access:string,refresh:string|undefined,expiresIn:number) {
 const created=now(),candidate=(db.prepare("SELECT id FROM users WHERE discord_id=?").get(user.id) as any)?.id||randomUUID();
 const avatar=user.avatar?"https://cdn.discordapp.com/avatars/"+user.id+"/"+user.avatar+".png?size=128":null;
 const transaction=db.transaction(()=>{
  db.prepare("INSERT INTO users(id,discord_id,username,global_name,avatar,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(discord_id) DO UPDATE SET username=excluded.username,global_name=excluded.global_name,avatar=excluded.avatar,updated_at=excluded.updated_at")
   .run(candidate,user.id,user.username,user.global_name||null,avatar,created,created);
  const id=(db.prepare("SELECT id FROM users WHERE discord_id=?").get(user.id) as any).id;
  db.prepare("INSERT INTO oauth_connections(id,user_id,encrypted_access_token,encrypted_refresh_token,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET encrypted_access_token=excluded.encrypted_access_token,encrypted_refresh_token=excluded.encrypted_refresh_token,expires_at=excluded.expires_at,updated_at=excluded.updated_at")
   .run(randomUUID(),id,encryptSecret(access),refresh?encryptSecret(refresh):null,new Date(Date.now()+expiresIn*1000).toISOString(),created,created);
  db.prepare("INSERT OR IGNORE INTO user_preferences(id,user_id,updated_at) VALUES(?,?,?)").run(randomUUID(),id,created);
  db.prepare("INSERT OR IGNORE INTO scheduler_settings(id,user_id,updated_at) VALUES(?,?,?)").run(randomUUID(),id,created);
  return id as string;
 });
 return transaction();
}

router.get("/health",(_q,r)=>{
 const check=(db.prepare("PRAGMA quick_check").get() as any).quick_check;
 r.json({status:check==="ok"?"ok":"degraded",database:check,uptimeSeconds:Math.floor(process.uptime()),version:"1.0.0"});
});
router.get("/auth/me",(q,r)=>{
 if(q.auth?.administratorId)return r.json({authenticated:true,isAdmin:true,administrator:{username:q.auth.username,role:"master"}});
 if(!q.auth?.userId)return r.json({authenticated:false,isAdmin:false});
 return r.json({authenticated:true,isAdmin:false,user:profile(q.auth.userId)});
});
router.get("/auth/discord",(_q,r)=>{
 if(!config.DISCORD_CLIENT_ID||!config.DISCORD_CLIENT_SECRET)return r.status(503).json({error:"Discord OAuth2 is not configured. Add the server-side client ID and secret."});
 const state=randomToken(32);
 db.prepare("DELETE FROM oauth_states WHERE expires_at<=?").run(now());
 db.prepare("INSERT INTO oauth_states(state_hash,created_at,expires_at) VALUES(?,?,?)").run(hashToken(state),now(),new Date(Date.now()+600000).toISOString());
 setCookie(r,"atyro.oauth-state",state,true,600);
 const query=new URLSearchParams({client_id:config.DISCORD_CLIENT_ID,redirect_uri:config.DISCORD_REDIRECT_URI,response_type:"code",scope:"identify",state});
 r.redirect("https://discord.com/oauth2/authorize?"+query.toString());
});
router.get("/auth/discord/callback",async(q,r)=>{
 const state=typeof q.query.state==="string"?q.query.state:"";
 const code=typeof q.query.code==="string"?q.query.code:"";
 const cookieState=parse(q.headers.cookie||"")["atyro.oauth-state"]||"";
 removeCookie(r,"atyro.oauth-state",true);
 const stored=state?db.prepare("SELECT 1 FROM oauth_states WHERE state_hash=? AND expires_at>?").get(hashToken(state),now()):undefined;
 if(!state||!cookieState||state!==cookieState||!stored||!code||q.query.error){
  if(state)db.prepare("DELETE FROM oauth_states WHERE state_hash=?").run(hashToken(state));
  return r.status(400).send("Discord authorization was cancelled, expired or failed validation. Return to ATYRO PRESENCE and retry.");
 }
 db.prepare("DELETE FROM oauth_states WHERE state_hash=?").run(hashToken(state));
 try{
  const tokenResponse=await fetch("https://discord.com/api/oauth2/token",{
   method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({client_id:config.DISCORD_CLIENT_ID,client_secret:config.DISCORD_CLIENT_SECRET,grant_type:"authorization_code",code,redirect_uri:config.DISCORD_REDIRECT_URI}),
   signal:AbortSignal.timeout(12000)
  });
  if(!tokenResponse.ok)throw new Error("Discord OAuth token exchange failed.");
  const tokens=await tokenResponse.json() as any;
  const userResponse=await fetch("https://discord.com/api/users/@me",{headers:{Authorization:"Bearer "+tokens.access_token},signal:AbortSignal.timeout(12000)});
  if(!userResponse.ok)throw new Error("Discord identity request failed.");
  const discordProfile=await userResponse.json();
  if(!claimDiscordOwner(String(discordProfile.id))) return res.status(403).send("This ATYRO PRESENCE instance is locked to its owner Discord account.");
  const userId=storeDiscordUser(discordProfile,tokens.access_token,tokens.refresh_token,tokens.expires_in);
  createSession(r,userId,null);
  activity(userId,"login","Discord OAuth2 login completed.");
  return r.redirect(config.appOrigin);
 }catch(error){
  console.error(JSON.stringify({event:"discord_oauth_error",message:error instanceof Error?error.message:"unknown"}));
  return r.status(502).send("Discord sign-in failed. Verify the public callback URL and OAuth credentials.");
 }
});
router.post("/auth/logout",(q,r)=>{
 if(q.auth?.userId)activity(q.auth.userId,"logout","Website session ended.");
 if(q.auth?.administratorId)audit(q.auth.administratorId,"logout","Administrator session ended.");
 destroySession(q,r);
 r.json({success:true});
});
router.post("/auth/refresh",requireUser,async(q,r)=>{
 const row=db.prepare("SELECT encrypted_refresh_token FROM oauth_connections WHERE user_id=?").get(q.auth!.userId) as any;
 if(!row?.encrypted_refresh_token)return r.status(409).json({error:"Reconnect with Discord to renew this authorization."});
 try{
  const response=await fetch("https://discord.com/api/oauth2/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:config.DISCORD_CLIENT_ID,client_secret:config.DISCORD_CLIENT_SECRET,grant_type:"refresh_token",refresh_token:decryptSecret(row.encrypted_refresh_token)}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)return r.status(409).json({error:"Discord refresh was rejected. Reconnect your account."});
  const data=await response.json() as any;
  db.prepare("UPDATE oauth_connections SET encrypted_access_token=?,encrypted_refresh_token=?,expires_at=?,updated_at=? WHERE user_id=?")
   .run(encryptSecret(data.access_token),data.refresh_token?encryptSecret(data.refresh_token):row.encrypted_refresh_token,new Date(Date.now()+data.expires_in*1000).toISOString(),now(),q.auth!.userId);
  r.json({success:true});
 }catch{return r.status(502).json({error:"Could not refresh the Discord connection."});}
});
router.post("/auth/disconnect",requireUser,async(q,r)=>{
 const row=db.prepare("SELECT encrypted_access_token FROM oauth_connections WHERE user_id=?").get(q.auth!.userId) as any;
 if(!row)return r.status(404).json({error:"No Discord OAuth connection is stored."});
 try{
  const response=await fetch("https://discord.com/api/oauth2/token/revoke",{
   method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({client_id:config.DISCORD_CLIENT_ID,client_secret:config.DISCORD_CLIENT_SECRET,token:decryptSecret(row.encrypted_access_token),token_type_hint:"access_token"}),
   signal:AbortSignal.timeout(12000)
  });
  if(!response.ok)return r.status(502).json({error:"Discord did not confirm token revocation. The local connection was retained."});
  db.prepare("DELETE FROM oauth_connections WHERE user_id=?").run(q.auth!.userId);
  db.prepare("DELETE FROM sessions WHERE user_id=?").run(q.auth!.userId);
  activity(q.auth!.userId!,"discord_disconnect","Discord OAuth authorization revoked.");
  destroySession(q,r);
  return r.json({success:true});
 }catch{
  return r.status(502).json({error:"Discord token revocation could not be completed. The local connection was retained."});
 }
});
router.get("/user/profile",requireUser,(q,r)=>r.json({user:profile(q.auth!.userId!)}));
router.get("/user/preferences",requireUser,(q,r)=>{
 const u=profile(q.auth!.userId!) as any;
 r.json({preferences:{presencePreference:u?.presence_preference||"online",selectedTheme:u?.selected_theme||"dark",notificationPreferences:JSON.parse(u?.notification_preferences||'{"productUpdates":false}')}});
});
router.put("/user/preferences",requireUser,(q,r)=>{
 const p=preferenceSchema.safeParse(q.body);
 if(!p.success)return r.status(400).json({error:"Invalid preferences."});
 db.prepare("UPDATE user_preferences SET presence_preference=?,selected_theme=?,notification_preferences=?,updated_at=? WHERE user_id=?")
 .run(p.data.presencePreference,p.data.selectedTheme,JSON.stringify(p.data.notificationPreferences),now(),q.auth!.userId);
 activity(q.auth!.userId!,"preference_update","Dashboard preferences updated.");
 r.json({success:true,preferences:p.data,note:"Saved preference only; no Discord presence operation was performed."});
});
router.get("/scheduler",requireUser,(q,r)=>r.json({settings:schedulerFor(q.auth!.userId!)}));
router.put("/scheduler",requireUser,(q,r)=>{
 const p=schedulerSchema.safeParse(q.body);
 if(!p.success)return r.status(400).json({error:"Invalid scheduler settings.",details:p.error.flatten()});
 try{
  saveScheduler(q.auth!.userId!,p.data);
  activity(q.auth!.userId!,"scheduler_update","Night schedule preferences updated.");
  return r.json({success:true,settings:p.data});
 }catch{return r.status(400).json({error:"Choose a valid IANA timezone."});}
});
router.get("/scheduler/preview",requireUser,(q,r)=>{
 try{const s=schedulerFor(q.auth!.userId!);return r.json({enabled:s.enabled,preview:buildPreview(s),note:"Preview only. Nothing is sent to Discord."});}
 catch{return r.status(400).json({error:"Unable to create preview. Check schedule and timezone."});}
});
router.get("/user/activity",requireUser,(q,r)=>r.json({items:db.prepare("SELECT event_type,description,created_at FROM application_logs WHERE user_id=? ORDER BY created_at DESC LIMIT 100").all(q.auth!.userId)}));

router.post("/admin/login",async(q,r)=>{
 const p=z.object({username:z.string().min(1).max(80),password:z.string().min(1).max(200)}).safeParse(q.body);
 if(!p.success)return r.status(400).json({error:"Username and password are required."});
 const admin=db.prepare("SELECT id,username,password_hash,role FROM administrators WHERE username=? COLLATE NOCASE").get(p.data.username) as any;
 const valid=admin?await argon2.verify(admin.password_hash,p.data.password).catch(()=>false):false;
 if(!admin||!valid)return r.status(401).json({error:"Invalid administrator credentials."});
 destroySession(q,r);createSession(r,null,admin.id);audit(admin.id,"login","Master administrator signed in.");
 r.json({success:true});
});
router.post("/admin/change-password",requireAdmin,async(q,r)=>{
 const p=z.object({currentPassword:z.string(),newPassword:z.string().min(14).max(200)}).safeParse(q.body);
 if(!p.success)return r.status(400).json({error:"Enter your current password and a new password."});
 if(!/[A-Z]/.test(p.data.newPassword)||!/[a-z]/.test(p.data.newPassword)||!/[0-9]/.test(p.data.newPassword))return r.status(400).json({error:"New password must be 14+ characters with uppercase, lowercase and a number."});
 const row=db.prepare("SELECT password_hash FROM administrators WHERE id=?").get(q.auth!.administratorId) as any;
 if(!row||!await argon2.verify(row.password_hash,p.data.currentPassword).catch(()=>false))return r.status(401).json({error:"Current password is incorrect."});
 const next=await argon2.hash(p.data.newPassword,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
 db.prepare("UPDATE administrators SET password_hash=?,updated_at=? WHERE id=?").run(next,now(),q.auth!.administratorId);
 db.prepare("DELETE FROM sessions WHERE administrator_id=?").run(q.auth!.administratorId);
 audit(q.auth!.administratorId!,"password_change","Administrator password changed; all admin sessions revoked.");
 destroySession(q,r);
 r.json({success:true,reauthenticate:true});
});
router.get("/admin/dashboard",requireAdmin,(_q,r)=>{
 const totalUsers=(db.prepare("SELECT COUNT(*) n FROM users").get() as any).n;
 const activeSessions=(db.prepare("SELECT COUNT(*) n FROM sessions WHERE expires_at>?").get(now()) as any).n;
 const databaseHealth=(db.prepare("PRAGMA quick_check").get() as any).quick_check;
 const errorsLast24Hours=(db.prepare("SELECT COUNT(*) n FROM application_logs WHERE event_type='error' AND created_at>=?").get(new Date(Date.now()-86400000).toISOString()) as any).n;
 r.json({stats:{totalUsers,activeSessions,databaseHealth,errorsLast24Hours,uptimeSeconds:Math.floor(process.uptime())},version:"1.0.0"});
});
router.get("/admin/users",requireAdmin,(_q,r)=>r.json({users:db.prepare("SELECT id,discord_id,username,global_name,created_at FROM users ORDER BY created_at DESC LIMIT 500").all()}));
router.get("/admin/logs",requireAdmin,(_q,r)=>r.json({
 logs:db.prepare("SELECT id,event_type,description,created_at FROM application_logs ORDER BY created_at DESC LIMIT 200").all(),
 audit:db.prepare("SELECT id,action,description,created_at FROM admin_audit_logs ORDER BY created_at DESC LIMIT 200").all()
}));
router.get("/admin/sessions",requireAdmin,(_q,r)=>r.json({sessions:db.prepare("SELECT created_at,expires_at,user_id,administrator_id FROM sessions WHERE expires_at>? ORDER BY created_at DESC LIMIT 200").all(now())}));
router.post("/admin/revoke-sessions",requireAdmin,(q,r)=>{
 const p=z.object({scope:z.enum(["all","users"])}).safeParse(q.body);
 if(!p.success)return r.status(400).json({error:"Invalid session scope."});
 db.prepare(p.data.scope==="all"?"DELETE FROM sessions":"DELETE FROM sessions WHERE user_id IS NOT NULL").run();
 audit(q.auth!.administratorId!,"session_revoke","Revoked "+p.data.scope+" website sessions.");
 r.json({success:true});
});
router.get("/admin/backups",requireAdmin,(_q,r)=>{
 fs.mkdirSync(config.backupPath,{recursive:true,mode:0o700});
 const backups=fs.readdirSync(config.backupPath).filter(n=>/^atyro-presence-\d{8}T\d{6}Z\.db$/.test(n))
 .map(name=>({name,sizeBytes:fs.statSync(path.join(config.backupPath,name)).size}));
 r.json({backups:backups.sort((a,b)=>b.name.localeCompare(a.name))});
});
router.post("/admin/backup",requireAdmin,async(q,r)=>{
 try{
  fs.mkdirSync(config.backupPath,{recursive:true,mode:0o700});
  const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
  const name="atyro-presence-"+stamp+".db";
  await db.backup(path.join(config.backupPath,name));
  audit(q.auth!.administratorId!,"backup_created","Created database backup "+name);
  r.json({success:true,name});
 }catch{r.status(500).json({error:"Backup creation failed."});}
});
router.post("/admin/restore",requireAdmin,(q,r)=>{
 const p=z.object({name:z.string().regex(/^atyro-presence-\\d{8}T\\d{6}Z\\.db$/),confirmation:z.literal("RESTORE")}).safeParse(q.body);
 if(!p.success)return r.status(400).json({error:"Select a valid backup and type RESTORE."});
 const source=path.join(config.backupPath,p.data.name);
 const staged=config.databasePath+".restore";
 if(!fs.existsSync(source))return r.status(404).json({error:"Backup not found."});
 let check:Database.Database|undefined;
 try{
  try{fs.unlinkSync(staged);}catch{/* no stale staging file */}
  fs.copyFileSync(source,staged);
  check=new Database(staged,{readonly:true,fileMustExist:true});
  const integrity=(check.prepare("PRAGMA quick_check").get() as any).quick_check;
  check.close();check=undefined;
  if(integrity!=="ok")throw new Error("Backup integrity check failed.");
  audit(q.auth!.administratorId!,"database_restore","Validated restore from "+p.data.name);
  r.json({success:true,message:"Restore validated; application is restarting."});
  setTimeout(()=>{
   try{
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.close();
    fs.renameSync(staged,config.databasePath);
    process.exit(0);
   }catch(error){
    console.error(JSON.stringify({event:"restore_apply_failed",message:error instanceof Error?error.message:"unknown"}));
    process.exit(1);
   }
  },300);
 }catch{
  try{check?.close();}catch{/* already closed */}
  try{fs.unlinkSync(staged);}catch{/* staging file absent */}
  r.status(500).json({error:"Backup validation failed. The active database was not intentionally replaced."});
 }
});
