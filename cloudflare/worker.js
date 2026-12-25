function cleanTermsHTML(value){
 const colors={red:['#80162a','rgb(128, 22, 42)'],white:['#ffffff','rgb(255, 255, 255)'],black:['#000000','rgb(0, 0, 0)'],green:['#bce8b5','rgb(188, 232, 181)'],yellow:['#ffe7a0','rgb(255, 231, 160)'],rose:['#f4a6a6','rgb(244, 166, 166)']};
 const colorName=value=>Object.keys(colors).find(key=>colors[key].includes(value.toLowerCase().trim()));
 return String(value||'').replace(/<[^>]*>|[<>]/g,token=>{
  const simple=token.match(/^<(\/?)(strong|b|mark|p|div|br|ul|ol|li)>$/i);
  if(simple)return '<'+simple[1]+simple[2].toLowerCase()+'>';
  if(/^<\/(span|font)>$/i.test(token))return '</span>';
  if(/^<(span|font)\b/i.test(token)){
   const classes=[];
   const attr=token.match(/\bclass=["']([^"']*)["']/i);
   if(attr)for(const name of attr[1].split(/\s+/))if(/^(ink-(red|white|black)|hl-(green|yellow|rose))$/.test(name))classes.push(name);
   const style=token.match(/\bstyle=["']([^"']*)["']/i);
   if(style)for(const rule of style[1].split(';')){
    const colon=rule.indexOf(':'),property=rule.slice(0,colon).trim().toLowerCase(),name=colorName(rule.slice(colon+1));
    if(property==='color'&&['red','white','black'].includes(name)){for(let i=classes.length-1;i>=0;i--)if(classes[i].startsWith('ink-'))classes.splice(i,1);classes.push('ink-'+name);}
    if(property==='background-color'&&(['green','yellow','rose'].includes(name)||['transparent','rgba(0, 0, 0, 0)'].includes(rule.slice(colon+1).trim().toLowerCase()))){for(let i=classes.length-1;i>=0;i--)if(classes[i].startsWith('hl-'))classes.splice(i,1);if(name)classes.push('hl-'+name);}
   }
   const font=token.match(/\bcolor=["']([^"']*)["']/i),name=font&&colorName(font[1]);
   if(['red','white','black'].includes(name))classes.push('ink-'+name);
   return '<span'+(classes.length?' class="'+[...new Set(classes)].join(' ')+'"':'')+'>';
  }
  return token==='<'?'&lt;':token==='>'?'&gt;':'';
 });
}
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const initialGroups=['อาหารกล่อง','อาหารเพื่อสุขภาพ','สลัด','ขนมไทย','เบเกอรี่','แซนวิช','ผลไม้','ชุดเบรก','เค้กผลไม้','ผลไม้อบแห้ง/ขนมทานเล่น'];
function validOptionalText(value,max){return value===undefined||(typeof value==='string'&&value.length<=max)}
function validImage(value){
 return typeof value==='string'&&/^(\/img\/[1-4]\.webp$|data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$)/.test(value);
}
function isPhotoReference(value){return Boolean(value&&typeof value==='object')}
function validPhoto(value){
 if(!isPhotoReference(value))return validImage(value);
 return Number.isSafeInteger(value.storedPosition)&&value.storedPosition>=0&&
  (value.storedGalleryIndex===undefined||[0,1].includes(value.storedGalleryIndex));
}
function stagePhotoRow(item,position){
 // Resolve saved photo references in D1, before modifying the live rows.
 let expression='?';
 const values=[position,JSON.stringify(item)];
 const photos=[['$.image',item.image],...(item.gallery||[]).map((value,index)=>['$.gallery['+index+']',value])];
 for(const [path,photo] of photos){
  if(!isPhotoReference(photo))continue;
  const source=photo.storedGalleryIndex===undefined?'$.image':'$.gallery['+photo.storedGalleryIndex+']';
  expression="json_set("+expression+", ?, COALESCE((SELECT NULLIF(json_extract(data_json, ?),'') FROM catalog_items WHERE position=?),json('{}')))";
  values.push(path,source,photo.storedPosition);
 }
 return {sql:'(?,'+expression+')',values};
}
function validate(data){
 if(!(data?.terms===undefined||(Array.isArray(data.terms)&&data.terms.length===2&&data.terms.every(t=>typeof t==='string'&&t.length<=12000))))return false;
 if(!Number.isSafeInteger(data?.revision)||data.revision<0||!Array.isArray(data.groups)||data.groups.length>100||!data.groups.every(g=>typeof g==='string'&&g.trim()&&g.length<=120)||new Set(data.groups).size!==data.groups.length||!Array.isArray(data.items)||data.items.length>300)return false;
 const products=new Map(),ids=new Set();
 for(const i of data.items){
  if(!i||typeof i.name!=='string'||!i.name.trim()||i.name.length>200||!data.groups.includes(i.category)||JSON.stringify(i).length>=1500000)return false;
  if((i.variantType!==undefined&&!['single','size','weight','packaging','custom'].includes(i.variantType))||!validOptionalText(i.variantLabel,60)||!validOptionalText(i.optionTitle,80)||!validOptionalText(i.optionUnit,30)||!validOptionalText(i.imageFileName,255)||!validOptionalText(i.description,1500)||!validOptionalText(i.size,80)||!validOptionalText(i.fruitOptions,1500)||!validOptionalText(i.fruitNote,500)||(i.recommended!==undefined&&typeof i.recommended!=='boolean')||(i.newMenu!==undefined&&typeof i.newMenu!=='boolean'))return false;
  if(i.fruitCount!==undefined&&i.fruitCount!==''&&!(typeof i.fruitCount==='number'||typeof i.fruitCount==='string'))return false;
  if(i.fruitCount!==undefined&&i.fruitCount!==''&&(!Number.isInteger(Number(i.fruitCount))||Number(i.fruitCount)<1||Number(i.fruitCount)>50))return false;
  if(!(i.image==null||i.image===''||validPhoto(i.image)))return false;
  if(i.gallery!==undefined&&(!Array.isArray(i.gallery)||i.gallery.length>2||!i.gallery.every(validPhoto)))return false;
  if(i.productId!==undefined||i.variantId!==undefined){
   if(typeof i.productId!=='string'||typeof i.variantId!=='string'||!/^[-A-Za-z0-9_]{1,80}$/.test(i.productId)||!/^[-A-Za-z0-9_]{1,80}$/.test(i.variantId)||ids.has(i.variantId))return false;
   ids.add(i.variantId);if(!products.has(i.productId))products.set(i.productId,[]);products.get(i.productId).push(i);
  }
 }
 for(const variants of products.values()){
  if((variants.length>1&&variants.some(v=>v.variantType==='single'))||variants.length>30||variants.some(v=>v.name!==variants[0].name||v.category!==variants[0].category))return false;
  if(variants.length>1){const sizes=variants.map(v=>(v.size||'').trim().toLocaleLowerCase());if(sizes.some(size=>!size)||new Set(sizes).size!==sizes.length)return false}
 }
 return true;
}
const publicPhotoPaths=['$.image','$.gallery[0]','$.gallery[1]'];
const publicCache='public, max-age=60, s-maxage=60';
function photoURL(revision,position,slot){
 return '/api/catalog-photo?r='+revision+'&p='+position+'&s='+slot;
}
async function publicPhoto(request,env,url){
 if(!['GET','HEAD'].includes(request.method))return json({error:'ไม่รองรับวิธีนี้'},405,{Allow:'GET, HEAD'});
 const params=['r','p','s'].map(key=>url.searchParams.get(key));
 if(params.some(value=>!value||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))))return json({error:'ไม่พบรูป'},404);
 const [revision,position,slot]=params.map(Number),path=publicPhotoPaths[slot];
 if(!path)return json({error:'ไม่พบรูป'},404);
 const row=await env.DB.prepare(`SELECT json_extract(items.data_json, ?) AS photo
   FROM catalog_items AS items CROSS JOIN catalog_state AS state
   WHERE items.position=? AND state.id=1 AND state.revision=?
     AND json_type(items.data_json,'$.active') IS NOT 'false'`).bind(path,position,revision).first();
 const photo=row?.photo;
 if(typeof photo!=='string')return json({error:'ไม่พบรูป'},404);
 if(/^\/img\/[1-4]\.webp$/.test(photo))return new Response(null,{status:302,headers:{Location:photo,'Cache-Control':publicCache}});
 const match=/^data:(image\/(?:webp|jpeg|png));base64,/.exec(photo);
 if(!match)return json({error:'ไม่พบรูป'},404);
 let bytes=null;
 if(request.method==='GET'){
  const binary=atob(photo.slice(match[0].length));
  bytes=new Uint8Array(binary.length);
  for(let index=0;index<binary.length;index++)bytes[index]=binary.charCodeAt(index);
 }
 return new Response(bytes,{
  headers:{'Content-Type':match[1],'Cache-Control':publicCache,'X-Content-Type-Options':'nosniff'}
 });
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==='/api/catalog-photo'){
   if(!env.DB)return json({error:'เชื่อมต่อข้อมูลไม่ได้'},503);
   try{return await publicPhoto(request,env,url)}catch{return json({error:'โหลดรูปไม่ได้'},503)}
  }
  if(url.pathname!='/api/catalog')return env.ASSETS.fetch(request);
  const auth=request.headers.get('Authorization');
  const editor=Boolean(env.GRANDS_EDITOR_KEY&&auth==='Bearer '+env.GRANDS_EDITOR_KEY);
  if((auth||request.method==='POST')&&!editor)return json({error:'ไม่มีสิทธิ์แก้ไข'},403);
  if(!['GET','POST','HEAD'].includes(request.method))return json({error:'ไม่รองรับวิธีนี้'},405,{Allow:'GET, HEAD, POST'});
  if(!env.DB)return json({error:'ยังไม่ได้เชื่อมฐานข้อมูล Cloudflare'},503);
  try{
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS catalog_terms (id INTEGER PRIMARY KEY CHECK(id=1), pages_json TEXT NOT NULL)').run();
   if(request.method==='POST'){
    if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return json({error:'ไม่มีสิทธิ์แก้ไข'},403);
    if(Number(request.headers.get('Content-Length')||0)>8000000)return json({error:'รูปมีขนาดรวมใหญ่เกินไป กรุณาลดขนาดรูป'},413);
    const text=await request.text();if(text.length>8000000)return json({error:'ข้อมูลมีขนาดใหญ่เกินไป'},413);
    let data;try{data=JSON.parse(text)}catch{return json({error:'ข้อมูลไม่ถูกต้อง'},400)}
    const current=await env.DB.prepare('SELECT revision FROM catalog_state WHERE id=1').first();
    if(data.revision!==current.revision)return json({error:'มีคนแก้ไขก่อนหน้า กรุณาโหลดหน้าใหม่'},409);
    if(!validate(data))return json({error:'ข้อมูลไม่ครบหรือรูปมีขนาดใหญ่เกินไป'},400);
    const revision=data.revision+1,commands=[
      env.DB.prepare('INSERT INTO catalog_revisions (revision) VALUES (?)').bind(revision),
      env.DB.prepare('UPDATE catalog_state SET revision=?, groups_json=? WHERE id=1').bind(revision,JSON.stringify(data.groups)),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS catalog_save_stage (
        position INTEGER PRIMARY KEY,
        data_json TEXT NOT NULL CHECK (
          length(CAST(data_json AS BLOB))<1500000
          AND json_type(data_json,'$.image') IS NOT 'object'
          AND json_type(data_json,'$.gallery[0]') IS NOT 'object'
          AND json_type(data_json,'$.gallery[1]') IS NOT 'object'
        )
      )`),
      env.DB.prepare('DELETE FROM catalog_save_stage')
    ];
    if(data.terms!==undefined)commands.push(env.DB.prepare('INSERT INTO catalog_terms (id,pages_json) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET pages_json=excluded.pages_json').bind(JSON.stringify(data.terms.map(cleanTermsHTML))));
    // At most eleven bound values per item, below D1's limit of 100 per statement.
    const batchSize=8;
    for(let offset=0;offset<data.items.length;offset+=batchSize){
      const rows=data.items.slice(offset,offset+batchSize).map((item,index)=>stagePhotoRow(item,offset+index));
      commands.push(env.DB.prepare('INSERT INTO catalog_save_stage (position,data_json) VALUES '+rows.map(row=>row.sql).join(',')).bind(...rows.flatMap(row=>row.values)));
    }
    commands.push(
      env.DB.prepare(`INSERT INTO catalog_items (position,data_json)
        SELECT position,data_json FROM catalog_save_stage WHERE 1
        ON CONFLICT(position) DO UPDATE SET data_json=excluded.data_json
        WHERE catalog_items.data_json<>excluded.data_json`),
      env.DB.prepare('DELETE FROM catalog_items WHERE position>=?').bind(data.items.length),
      env.DB.prepare('DELETE FROM catalog_save_stage')
    );
    try{await env.DB.batch(commands)}catch(error){
      if(String(error).includes('CHECK constraint'))return json({error:'รูปที่อ้างอิงไม่พร้อมใช้งาน หรือรูปของเมนูนี้มีขนาดรวมใหญ่เกินไป'},400);
      if(String(error).includes('UNIQUE'))return json({error:'มีคนแก้ไขก่อนหน้า กรุณาโหลดหน้าใหม่'},409);
      throw error;
    }
    return json({revision});
   }
   const compact=!editor&&url.searchParams.get('view')==='menu';
   const publishedRows="FROM catalog_items WHERE json_type(data_json, '$.active') IS NOT 'false' ORDER BY position";
   const results=await env.DB.batch([
    env.DB.prepare('SELECT revision,groups_json FROM catalog_state WHERE id=1'),
    env.DB.prepare(editor
     ? 'SELECT data_json FROM catalog_items ORDER BY position'
     : compact
      ? `SELECT position,json_remove(data_json,'$.image','$.gallery') AS data_json,
          COALESCE(length(json_extract(data_json,'$.image')),0)>0 AS has_image,
          COALESCE(json_array_length(data_json,'$.gallery'),0) AS gallery_count ${publishedRows}`
      : 'SELECT data_json '+publishedRows),
    env.DB.prepare('SELECT pages_json FROM catalog_terms WHERE id=1')
   ]);
   const state=results[0].results[0],rows=results[1].results;
   const terms=results[2].results[0]?JSON.parse(results[2].results[0].pages_json).map(cleanTermsHTML):['',''];
   if(compact){
    const items=rows.map(row=>{
     const item=JSON.parse(row.data_json);
     item.image=row.has_image?photoURL(state.revision,row.position,0):'';
     item.gallery=Array.from({length:Math.min(2,row.gallery_count)},(_,index)=>photoURL(state.revision,row.position,index+1));
     return item;
    });
    return request.method==='HEAD'
     ?new Response(null,{headers:{'Content-Type':'application/json','Cache-Control':publicCache,Vary:'Authorization'}})
     :json({terms,revision:state.revision,groups:JSON.parse(state.groups_json),items},200,{'Cache-Control':publicCache,Vary:'Authorization'});
   }
   const metadata=JSON.stringify({terms,revision:state.revision,groups:JSON.parse(state.groups_json)});
   const headers={'Content-Type':'application/json','Cache-Control':editor?'no-store':'public, max-age=0, s-maxage=60',Vary:'Authorization'};
   if(request.method==='HEAD')return new Response(null,{headers});
   // Item JSON already contains the images. Send each row without reserializing it.
   const encoder=new TextEncoder();
   let index=0;
   const body=new ReadableStream({
    start(controller){controller.enqueue(encoder.encode(metadata.slice(0,-1)+',"items":['))},
    pull(controller){
     if(index===rows.length){
      controller.enqueue(encoder.encode(']}'));
      controller.close();
      return;
     }
     if(index>0)controller.enqueue(encoder.encode(','));
     controller.enqueue(encoder.encode(rows[index++].data_json));
    }
   });
   return new Response(body,{headers});
  }catch(error){console.error('Catalogue database request failed');return json({error:'เชื่อมต่อข้อมูลไม่ได้ กรุณาลองใหม่'},503)}
 }
};
