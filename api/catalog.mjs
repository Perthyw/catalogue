import { list, get, put } from '@vercel/blob';
import { readFileSync } from 'node:fs';
const seed=JSON.parse(readFileSync(new URL('../seed.json',import.meta.url),'utf8'));
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const key=req.headers.authorization?.slice(7);
 const editor=Boolean(key && process.env.GRANDS_EDITOR_KEY && key===process.env.GRANDS_EDITOR_KEY);
 if((key||req.method==='POST')&&!editor)return res.status(403).json({error:'ไม่มีสิทธิ์แก้ไข'});
 try{
 let cursor,latest=0;
 do{const page=await list({prefix:'catalogue/v',cursor});for(const b of page.blobs){const m=b.pathname.match(/v(\d+)\.json$/);if(m)latest=Math.max(latest,Number(m[1]))}cursor=page.hasMore?page.cursor:undefined}while(cursor);
 const path=n=>'catalogue/v'+n+'.json';
 if(req.method==='POST'){
 const {revision,items,groups}=req.body;
 if(revision!==latest)return res.status(409).json({error:'มีคนแก้ไขก่อนหน้า กรุณาโหลดหน้าใหม่'});
 if(!Array.isArray(items)||!Array.isArray(groups)||!items.every(i=>groups.includes(i.category)&&typeof i.name==='string'&&(i.image==null||i.image===''||(typeof i.image==='string'&&(/^(\/img\/[1-4]\.webp$|data:image\/(webp|jpeg|png);base64,)/).test(i.image)))))return res.status(400).json({error:'ข้อมูลไม่ครบ'});
 await put(path(latest+1),JSON.stringify({items,groups}),{access:'private',addRandomSuffix:false,allowOverwrite:false});
 return res.json({revision:latest+1});
 }
 let data=seed;if(latest){const file=await get(path(latest),{access:'private'});data=await new Response(file.stream).json()}
 res.json({...data,items:editor?data.items:data.items.filter(i=>i.active!==false),revision:latest});
 }catch{res.status(503).json({error:'เชื่อมต่อข้อมูลไม่ได้ กรุณาลองใหม่'})}
}
