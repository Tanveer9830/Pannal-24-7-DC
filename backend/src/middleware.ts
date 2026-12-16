import type { Request,Response,NextFunction } from "express";
import { parse,serialize } from "cookie";
import { db,now } from "./db.js";
import { config } from "./config.js";
import { hashToken,randomToken,safeEqual } from "./security.js";
export const SESSION_COOKIE="atyro.sid";
export const CSRF_COOKIE="atyro.csrf";
declare global { namespace Express { interface Request { auth?:{userId:string|null;administratorId:string|null;username?:string;csrfToken:string}; } } }
const cookieSettings=(httpOnly:boolean,maxAge?:number)=>({
 httpOnly,secure:config.NODE_ENV==="production"&&!["localhost","127.0.0.1"].includes(new URL(config.APP_URL).hostname),
 sameSite:"lax" as const,path:"/",maxAge
});
export function setCookie(res:Response,name:string,value:string,httpOnly:boolean,maxAge?:number) {
 res.append("Set-Cookie",serialize(name,value,cookieSettings(httpOnly,maxAge)));
}
export function removeCookie(res:Response,name:string,httpOnly:boolean) {
 res.append("Set-Cookie",serialize(name,"",{...cookieSettings(httpOnly),maxAge:0}));
}
export function sessionMiddleware(req:Request,res:Response,next:NextFunction) {
 const cookies=parse(req.headers.cookie||"");
 if(!cookies[CSRF_COOKIE]) setCookie(res,CSRF_COOKIE,randomToken(24),false,2592000);
 const raw=cookies[SESSION_COOKIE];
 if(raw) {
  const row=db.prepare("SELECT user_id,administrator_id,csrf_token FROM sessions WHERE id=? AND expires_at>?").get(hashToken(raw),now()) as any;
  if(row) {
   const admin=row.administrator_id?db.prepare("SELECT username FROM administrators WHERE id=?").get(row.administrator_id) as any:undefined;
   req.auth={userId:row.user_id,administratorId:row.administrator_id,username:admin?.username,csrfToken:row.csrf_token};
  }
 }
 next();
}
export function createSession(res:Response,userId:string|null,adminId:string|null) {
 const raw=randomToken(32),csrf=randomToken(24),expiry=new Date(Date.now()+14*86400000).toISOString();
 db.prepare("INSERT INTO sessions(id,user_id,administrator_id,csrf_token,created_at,expires_at) VALUES(?,?,?,?,?,?)")
  .run(hashToken(raw),userId,adminId,csrf,now(),expiry);
 setCookie(res,SESSION_COOKIE,raw,true,14*86400);
 setCookie(res,CSRF_COOKIE,csrf,false,30*86400);
}
export function destroySession(req:Request,res:Response) {
 const raw=parse(req.headers.cookie||"")[SESSION_COOKIE];
 if(raw) db.prepare("DELETE FROM sessions WHERE id=?").run(hashToken(raw));
 removeCookie(res,SESSION_COOKIE,true);
 removeCookie(res,CSRF_COOKIE,false);
}
export function requireCsrf(req:Request,res:Response,next:NextFunction) {
 const origin=req.get("origin"),cookieValue=parse(req.headers.cookie||"")[CSRF_COOKIE]||"",headerValue=req.get("x-csrf-token")||"";
 if((origin&&origin!==config.appOrigin)||!cookieValue||!headerValue||!safeEqual(decodeURIComponent(cookieValue),headerValue)||(req.auth&&!safeEqual(headerValue,req.auth.csrfToken))) {
  res.status(403).json({error:"CSRF validation failed. Refresh and retry."});return;
 }
 next();
}
export function requireUser(req:Request,res:Response,next:NextFunction) {
 if(!req.auth?.userId){res.status(401).json({error:"Discord login required."});return;}next();
}
export function requireAdmin(req:Request,res:Response,next:NextFunction) {
 if(!req.auth?.administratorId){res.status(401).json({error:"Administrator login required."});return;}next();
}
