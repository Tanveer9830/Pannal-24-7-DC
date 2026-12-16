import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { activity } from "./db.js";
import { router } from "./routes.js";
import { sessionMiddleware,requireCsrf } from "./middleware.js";
const app=express();
app.disable("x-powered-by");
app.set("trust proxy",1);
app.use(helmet({
 contentSecurityPolicy:{directives:{
  defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'","https://fonts.googleapis.com"],
  imgSrc:["'self'","data:","https://cdn.discordapp.com"],connectSrc:["'self'"],
  fontSrc:["'self'","data:","https://fonts.gstatic.com"],objectSrc:["'none'"],frameAncestors:["'none'"]
 }},
 crossOriginEmbedderPolicy:false
}));
app.use(express.json({limit:"32kb"}));
app.use(express.urlencoded({extended:false,limit:"16kb"}));
app.use(sessionMiddleware);
const authLimit=rateLimit({windowMs:15*60*1000,limit:12,standardHeaders:true,legacyHeaders:false,message:{error:"Too many attempts. Please retry later."}});
app.use("/api/v1/auth",authLimit);
app.use("/api/v1/admin/login",authLimit);
app.use("/api/v1",(req,res,next)=>{
 if(["POST","PUT","PATCH","DELETE"].includes(req.method))return requireCsrf(req,res,next);
 next();
},router);
app.use((error:unknown,req:express.Request,res:express.Response,_next:express.NextFunction)=>{
 console.error(JSON.stringify({event:"http_error",method:req.method,path:req.path}));
 activity(null,"error","Unhandled HTTP error on "+req.method+" "+req.path);
 res.status(500).json({error:"Unexpected server error."});
});
const currentDir=path.dirname(fileURLToPath(import.meta.url));
const frontend=path.resolve(currentDir,"../../frontend/dist");
if(fs.existsSync(frontend)){
 app.use(express.static(frontend,{index:false,maxAge:config.NODE_ENV==="production"?"1h":0}));
 app.get("*",(req,res,next)=>req.path.startsWith("/api/")?next():res.sendFile(path.join(frontend,"index.html")));
}
app.listen(config.PORT,"127.0.0.1",()=>console.info(JSON.stringify({event:"server_started",port:config.PORT,environment:config.NODE_ENV})));
