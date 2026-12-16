export async function api<T=any>(path:string,options:RequestInit={}):Promise<T>{
 const csrf=document.cookie.split("; ").find(v=>v.startsWith("atyro.csrf="))?.slice("atyro.csrf=".length)||"";
 const headers=new Headers(options.headers||{});
 if(options.body&&!headers.has("Content-Type"))headers.set("Content-Type","application/json");
 if(["POST","PUT","PATCH","DELETE"].includes((options.method||"GET").toUpperCase()))headers.set("X-CSRF-Token",decodeURIComponent(csrf));
 const response=await fetch("/api/v1"+path,{...options,headers,credentials:"same-origin"});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Request failed.");
 return data as T;
}