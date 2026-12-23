import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import puppeteer from "puppeteer-core";
const dir = process.argv[2];
const types = {".html":"text/html",".js":"text/javascript",".json":"application/json",".glb":"model/gltf-binary",".png":"image/png",".wasm":"application/wasm",".css":"text/css",".bin":"application/octet-stream"};
const server = http.createServer((req,res)=>{ let p = decodeURIComponent(req.url.split("?")[0]); if(p==="/")p="/index.html"; const f=path.join(dir,p); if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end();} res.writeHead(200,{"content-type":types[path.extname(f)]||"application/octet-stream"}); fs.createReadStream(f).pipe(res); });
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser = await puppeteer.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"]});
const page = await browser.newPage();
await page.setViewport({width:64,height:96,deviceScaleFactor:1,isMobile:true,hasTouch:true});
const errs=[]; page.on("pageerror",e=>errs.push(e.message)); page.on("console",m=>{ if(m.type()==="error"||m.type()==="warning") errs.push("console:"+m.text().slice(0,200)); });
await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:"domcontentloaded",timeout:40000});
let ready=false;
for(let i=0;i<100;i++){ ready = await page.evaluate(()=>Boolean(window.__nightfall?.app?.__shellReady)).catch(()=>false); if(ready) break; await new Promise(r=>setTimeout(r,1000)); }
console.log("ready:",ready);
console.log("errors:",JSON.stringify(errs.slice(0,8),null,1));
await browser.close(); server.close();
