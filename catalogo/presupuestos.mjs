const headers = {'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*','Cache-Control':'no-store'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const number=id=>'P-'+String(id).padStart(6,'0');
const summary=row=>({id:row.id,numero:number(row.id),cliente:row.cliente,asesor:row.asesor,cantidad:row.items_count,revision:row.revision,fecha:row.created_at,actualizado:row.updated_at});
const full=row=>({...summary(row),document:JSON.parse(row.document)});
function validDocument(d){
  if(!d || typeof d!=='object' || Array.isArray(d) || !Array.isArray(d.items) || !d.items.length || d.items.length>500) return false;
  if(typeof d.cliente!=='string'||d.cliente.length>300||typeof d.asesor!=='string'||d.asesor.length>60) return false;
  if(!['USD','ARS','PYG'].includes(d.moneda)) return false;
  if(!Number.isFinite(Number(d.ars))||Number(d.ars)<0||!Number.isFinite(Number(d.pyg))||Number(d.pyg)<0) return false;
  if(typeof d.envio!=='string'||d.envio.length>12000||typeof d.observacion!=='string'||d.observacion.length>4000) return false;
  return d.items.every(i=>i&&typeof i.nombre==='string'&&i.nombre.length>0&&i.nombre.length<=1000&&Number.isFinite(Number(i.cantidad))&&Number(i.cantidad)>0&&Number(i.cantidad)<=100000&&Number.isFinite(Number(i.precioVentaUsd??i.precio))&&Number(i.precioVentaUsd??i.precio)>=0);
}
export async function presupuestosRoute(request,env,authorized){
  if(!authorized) return reply({error:'No autorizado'},401);
  const url=new URL(request.url),path=url.pathname,db=env.DB;
  const match=path.match(/^\/api\/presupuestos\/(\d+)$/);
  if(path!=='/api/presupuestos'&&!match) return reply({error:'Presupuesto no encontrado'},404);
  if(request.method==='GET'){
    if(match){const row=await db.prepare('SELECT * FROM presupuestos WHERE id = ?').bind(Number(match[1])).first();return row?reply({presupuesto:full(row)}):reply({error:'Presupuesto no encontrado'},404);}
    const q=(url.searchParams.get('q')||'').trim().slice(0,200),cursor=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER;
    const numeric=Number(q.replace(/^P-/i,''))||0;
    const rows=await db.prepare("SELECT id, cliente, asesor, items_count, revision, created_at, updated_at FROM presupuestos WHERE id < ? AND (? = '' OR cliente LIKE ? ESCAPE '\\' OR id = ?) ORDER BY id DESC LIMIT 101").bind(cursor,q,'%'+q.replace(/[\\%_]/g,'\\$&')+'%',numeric).all();
    const more=rows.results.length>100,list=rows.results.slice(0,100);
    return reply({presupuestos:list.map(summary),nextCursor:more?list.at(-1).id:null});
  }
  if(!['POST','PATCH'].includes(request.method)||(request.method==='POST'&&match)||(request.method==='PATCH'&&!match))return reply({error:'Método no permitido'},405);
  const raw=await request.text();if(raw.length>1000000)return reply({error:'El presupuesto es demasiado grande'},413);
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'JSON inválido'},400)}
  if(!body || typeof body!=='object' || Array.isArray(body))return reply({error:'JSON inválido'},400);
  if(!validDocument(body.document))return reply({error:'Revisá los productos, importes y datos del presupuesto'},400);
  const d=body.document,serialized=JSON.stringify(d),now=new Date().toISOString(),count=d.items.reduce((sum,i)=>sum+Number(i.cantidad),0);
  if(request.method==='POST'){
    if(typeof body.draftKey!=='string'||!/^[-a-zA-Z0-9]{16,100}$/.test(body.draftKey))return reply({error:'Falta identificar el borrador'},400);
    // Una respuesta perdida se puede reintentar sin generar otro número.
    await db.prepare('INSERT INTO presupuestos (draft_key, cliente, asesor, items_count, document, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(draft_key) DO NOTHING').bind(body.draftKey,d.cliente,d.asesor,count,serialized,now,now).run();
    const row=await db.prepare('SELECT * FROM presupuestos WHERE draft_key = ?').bind(body.draftKey).first();
    return reply({presupuesto:full(row)},201);
  }
  if(!Number.isInteger(body.revision)||body.revision<1)return reply({error:'Falta la versión del presupuesto'},400);
  const result=await db.prepare('UPDATE presupuestos SET cliente = ?, asesor = ?, items_count = ?, document = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?').bind(d.cliente,d.asesor,count,serialized,now,Number(match[1]),body.revision).run();
  if(!result.meta.changes){const exists=await db.prepare('SELECT id FROM presupuestos WHERE id = ?').bind(Number(match[1])).first();return reply({error:exists?'Este presupuesto cambió en otra pestaña. Abrilo nuevamente desde el historial antes de editarlo.':'Presupuesto no encontrado'},exists?409:404);}
  const row=await db.prepare('SELECT * FROM presupuestos WHERE id = ?').bind(Number(match[1])).first();
  return reply({presupuesto:full(row)});
}
