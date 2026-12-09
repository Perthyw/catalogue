function cleanTermsHTML(value){
 return String(value||'').replace(/<[^>]*>|[<>]/g,token=>{
  const match=token.match(/^<(\/?)(strong|b|mark|p|div|br|ul|ol|li)>$/i);
  return match?'<'+match[1]+match[2].toLowerCase()+'>':token==='<'?'&lt;':token==='>'?'&gt;':'';
 });
}
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const initialGroups=['อาหารกล่อง','อาหารเพื่อสุขภาพ','สลัด','ขนมไทย','เบเกอรี่','แซนวิช','ผลไม้','ชุดเบรก','เค้กผลไม้','ผลไม้อบแห้ง/ขนมทานเล่น'];
function validate(data){
 return (data?.terms===undefined||(Array.isArray(data.terms)&&data.terms.length===2&&data.terms.every(t=>typeof t==='string'&&t.length<=12000)))&&Number.isSafeInteger(data?.revision)&&data.revision>=0&&Array.isArray(data.groups)&&data.groups.length<=100&&data.groups.every(g=>typeof g==='string'&&g.trim()&&g.length<=120)&&new Set(data.groups).size===data.groups.length&&Array.isArray(data.items)&&data.items.length<=300&&data.items.every(i=>i&&typeof i.name==='string'&&i.name.trim()&&i.name.length<=200&&data.groups.includes(i.category)&&JSON.stringify(i).length<1500000&&(i.image==null||i.image===''||typeof i.image==='string'&&/^(\/img\/[1-4]\.webp$|data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$)/.test(i.image)));
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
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
    if(Array.isArray(data.items)&&data.items.some(item=>item?.image&&typeof item.image==='object')){
      const stored=await env.DB.prepare('SELECT position,data_json FROM catalog_items ORDER BY position').all();
      const images=new Map(stored.results.map(row=>[row.position,JSON.parse(row.data_json).image||'']));
      for(const item of data.items){
        if(item?.image&&typeof item.image==='object'){
          const position=item.image.storedPosition;
          if(!Number.isSafeInteger(position)||!images.has(position))return json({error:'รูปอ้างอิงไม่ถูกต้อง กรุณาโหลดข้อมูลใหม่'},400);
          item.image=images.get(position);
        }
      }
    }
    if(!validate(data))return json({error:'ข้อมูลไม่ครบหรือรูปมีขนาดใหญ่เกินไป'},400);
    const revision=data.revision+1,commands=[
      env.DB.prepare('INSERT INTO catalog_revisions (revision) VALUES (?)').bind(revision),
      env.DB.prepare('UPDATE catalog_state SET revision=?, groups_json=? WHERE id=1').bind(revision,JSON.stringify(data.groups)),
      env.DB.prepare('DELETE FROM catalog_items')
    ];
    if(data.terms!==undefined)commands.push(env.DB.prepare('INSERT INTO catalog_terms (id,pages_json) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET pages_json=excluded.pages_json').bind(JSON.stringify(data.terms.map(cleanTermsHTML))));
    for(let offset=0;offset<data.items.length;offset+=40){
      const rows=data.items.slice(offset,offset+40);
      commands.push(env.DB.prepare('INSERT INTO catalog_items (position,data_json) VALUES '+rows.map(()=>'(?,?)').join(',')).bind(...rows.flatMap((item,index)=>[offset+index,JSON.stringify(item)])));
    }
    try{await env.DB.batch(commands)}catch(error){
      if(String(error).includes('UNIQUE'))return json({error:'มีคนแก้ไขก่อนหน้า กรุณาโหลดหน้าใหม่'},409);
      throw error;
    }
    return json({revision});
   }
   const results=await env.DB.batch([
    env.DB.prepare('SELECT revision,groups_json FROM catalog_state WHERE id=1'),
    env.DB.prepare('SELECT data_json FROM catalog_items ORDER BY position'),
    env.DB.prepare('SELECT pages_json FROM catalog_terms WHERE id=1')
   ]);
   const state=results[0].results[0],items=results[1].results.map(row=>JSON.parse(row.data_json));
   const terms=results[2].results[0]?JSON.parse(results[2].results[0].pages_json).map(cleanTermsHTML):['',''];
   return json({terms,revision:state.revision,groups:JSON.parse(state.groups_json),items:editor?items:items.filter(i=>i.active!==false)},200,editor?{}:{'Cache-Control':'public, max-age=0, s-maxage=60',Vary:'Authorization'});
  }catch(error){console.error('Catalogue database request failed');return json({error:'เชื่อมต่อข้อมูลไม่ได้ กรุณาลองใหม่'},503)}
 }
};
