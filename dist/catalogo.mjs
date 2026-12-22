// catalogo/presupuestos.mjs
var headers = { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
var reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
var number = (id) => "P-" + String(id).padStart(6, "0");
var summary = (row) => ({ id: row.id, numero: number(row.id), cliente: row.cliente, asesor: row.asesor, cantidad: row.items_count, revision: row.revision, fecha: row.created_at, actualizado: row.updated_at });
var full = (row) => ({ ...summary(row), document: JSON.parse(row.document) });
function validDocument(d) {
  if (!d || typeof d !== "object" || Array.isArray(d) || !Array.isArray(d.items) || !d.items.length || d.items.length > 500) return false;
  if (typeof d.cliente !== "string" || d.cliente.length > 300 || typeof d.asesor !== "string" || d.asesor.length > 60) return false;
  if (!["USD", "ARS", "PYG"].includes(d.moneda)) return false;
  if (!Number.isFinite(Number(d.ars)) || Number(d.ars) < 0 || !Number.isFinite(Number(d.pyg)) || Number(d.pyg) < 0) return false;
  if (typeof d.envio !== "string" || d.envio.length > 12e3 || typeof d.observacion !== "string" || d.observacion.length > 4e3) return false;
  return d.items.every((i) => i && typeof i.nombre === "string" && i.nombre.length > 0 && i.nombre.length <= 1e3 && Number.isFinite(Number(i.cantidad)) && Number(i.cantidad) > 0 && Number(i.cantidad) <= 1e5 && Number.isFinite(Number(i.precioVentaUsd ?? i.precio)) && Number(i.precioVentaUsd ?? i.precio) >= 0);
}
async function presupuestosRoute(request, env, authorized) {
  if (!authorized) return reply({ error: "No autorizado" }, 401);
  const url = new URL(request.url), path = url.pathname, db = env.DB;
  const match = path.match(/^\/api\/presupuestos\/(\d+)$/);
  if (path !== "/api/presupuestos" && !match) return reply({ error: "Presupuesto no encontrado" }, 404);
  if (request.method === "GET") {
    if (match) {
      const row2 = await db.prepare("SELECT * FROM presupuestos WHERE id = ?").bind(Number(match[1])).first();
      return row2 ? reply({ presupuesto: full(row2) }) : reply({ error: "Presupuesto no encontrado" }, 404);
    }
    const q = (url.searchParams.get("q") || "").trim().slice(0, 200), cursor = Number(url.searchParams.get("before")) || Number.MAX_SAFE_INTEGER;
    const numeric = Number(q.replace(/^P-/i, "")) || 0;
    const rows = await db.prepare("SELECT id, cliente, asesor, items_count, revision, created_at, updated_at FROM presupuestos WHERE id < ? AND (? = '' OR cliente LIKE ? ESCAPE '\\' OR id = ?) ORDER BY id DESC LIMIT 101").bind(cursor, q, "%" + q.replace(/[\\%_]/g, "\\$&") + "%", numeric).all();
    const more = rows.results.length > 100, list = rows.results.slice(0, 100);
    return reply({ presupuestos: list.map(summary), nextCursor: more ? list.at(-1).id : null });
  }
  if (!["POST", "PATCH"].includes(request.method) || request.method === "POST" && match || request.method === "PATCH" && !match) return reply({ error: "M\xE9todo no permitido" }, 405);
  const raw = await request.text();
  if (raw.length > 1e6) return reply({ error: "El presupuesto es demasiado grande" }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply({ error: "JSON inv\xE1lido" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "JSON inv\xE1lido" }, 400);
  if (!validDocument(body.document)) return reply({ error: "Revis\xE1 los productos, importes y datos del presupuesto" }, 400);
  const d = body.document, serialized = JSON.stringify(d), now = (/* @__PURE__ */ new Date()).toISOString(), count = d.items.reduce((sum, i) => sum + Number(i.cantidad), 0);
  if (request.method === "POST") {
    if (typeof body.draftKey !== "string" || !/^[-a-zA-Z0-9]{16,100}$/.test(body.draftKey)) return reply({ error: "Falta identificar el borrador" }, 400);
    await db.prepare("INSERT INTO presupuestos (draft_key, cliente, asesor, items_count, document, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(draft_key) DO NOTHING").bind(body.draftKey, d.cliente, d.asesor, count, serialized, now, now).run();
    const row2 = await db.prepare("SELECT * FROM presupuestos WHERE draft_key = ?").bind(body.draftKey).first();
    return reply({ presupuesto: full(row2) }, 201);
  }
  if (!Number.isInteger(body.revision) || body.revision < 1) return reply({ error: "Falta la versi\xF3n del presupuesto" }, 400);
  const result = await db.prepare("UPDATE presupuestos SET cliente = ?, asesor = ?, items_count = ?, document = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?").bind(d.cliente, d.asesor, count, serialized, now, Number(match[1]), body.revision).run();
  if (!result.meta.changes) {
    const exists = await db.prepare("SELECT id FROM presupuestos WHERE id = ?").bind(Number(match[1])).first();
    return reply({ error: exists ? "Este presupuesto cambi\xF3 en otra pesta\xF1a. Abrilo nuevamente desde el historial antes de editarlo." : "Presupuesto no encontrado" }, exists ? 409 : 404);
  }
  const row = await db.prepare("SELECT * FROM presupuestos WHERE id = ?").bind(Number(match[1])).first();
  return reply({ presupuesto: full(row) });
}

// catalogo/worker.mjs
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
var META_PIXEL_ID = "1370562934621507";
var CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS", "Content-Type": "application/json" };
function corsR(request) {
  const origin = request.headers.get("Origin") || "*";
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS", "Content-Type": "application/json", "Vary": "Origin" };
}
__name(corsR, "corsR");
__name2(corsR, "corsR");
function slugify(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}
__name(slugify, "slugify");
__name2(slugify, "slugify");
async function getConfigObj(env) {
  const rows = await env.DB.prepare("SELECT key, value FROM config").all();
  const config = {};
  for (const r of rows.results) config[r.key] = r.value;
  return config;
}
__name(getConfigObj, "getConfigObj");
__name2(getConfigObj, "getConfigObj");
var worker_default = {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsR(request) });
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/presupuestos" || url.pathname.startsWith("/api/presupuestos/")) return await presupuestosRoute(request, env, auth(request, env));
      if (url.pathname === "/api/productos") {
        if (request.method === "GET") return getProductos(env);
        if (request.method === "POST") return postProductos(request, env);
      }
      if (url.pathname.startsWith("/api/productos/") && request.method === "PATCH") {
        const id = decodeURIComponent(url.pathname.slice("/api/productos/".length));
        return patchProductos(request, env, id);
      }
      if (url.pathname === "/api/config" && request.method === "GET") return getConfig(env);
      if (url.pathname === "/api/config" && request.method === "PATCH") return patchConfig(request, env);
      if (url.pathname === "/api/img" && request.method === "GET") return getImg(request, env);
      if (url.pathname === "/api/feed/meta.csv" && request.method === "GET") return getFeedMeta(env);
      if (url.pathname === "/api/feed/meta-gs.csv" && request.method === "GET") return getFeedMetaGs(env);
      if (url.pathname === "/api/track" && request.method === "POST") return track(request, env);
      return new Response(JSON.stringify({ error: "Ruta no encontrada" }), { status: 404, headers: CORS });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: CORS });
    }
  }
};
async function getProductos(env) {
  const db = env.DB;
  const prods = await db.prepare("SELECT id, name, category, price_usd, img, sort, status, fragrantica, gs_sin_desc FROM productos WHERE visible = 1 ORDER BY category ASC, sort ASC, name ASC").all();
  const config = await getConfigObj(env);
  return new Response(JSON.stringify({
    version: 2,
    productos: prods.results.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category || "",
      price_usd: p.price_usd == null ? 0 : Number(p.price_usd),
      has_img: !!p.img,
      sort: p.sort || 0,
      status: p.status === "out_of_stock" ? "out_of_stock" : "active",
      fragrantica: p.fragrantica || "",
      gs_sin_desc: p.gs_sin_desc ? 1 : 0
    })),
    config: {
      rate_gs: Number(config.rate_gs || 0),
      rate_ars: Number(config.rate_ars || 0),
      phone: config.phone || "",
      instagram: config.instagram || "",
      title: config.title || "",
      price_note: config.price_note || "",
      monedas: config.monedas || "US$,Gs.,ARS",
      whatsapp_channel: config.whatsapp_channel || "https://whatsapp.com/channel/0029VbDaI1kIHphK6ZUvMG1T"
    }
  }), { status: 200, headers: CORS });
}
__name(getProductos, "getProductos");
__name2(getProductos, "getProductos");
async function getConfig(env) {
  const config = await getConfigObj(env);
  return new Response(JSON.stringify({
    rate_gs: Number(config.rate_gs || 0),
    rate_ars: Number(config.rate_ars || 0),
    phone: config.phone || "",
    instagram: config.instagram || "",
    title: config.title || "",
    price_note: config.price_note || "",
    monedas: config.monedas || "US$,Gs.,ARS",
    whatsapp_channel: config.whatsapp_channel || "https://whatsapp.com/channel/0029VbDaI1kIHphK6ZUvMG1T"
  }), { status: 200, headers: CORS });
}
__name(getConfig, "getConfig");
__name2(getConfig, "getConfig");
async function patchConfig(request, env) {
  if (!auth(request, env)) {
    return new Response(JSON.stringify({ error: "No autorizado" }), { status: 401, headers: CORS });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return new Response(JSON.stringify({ error: "Body invalido" }), { status: 400, headers: CORS });
  }
  const updates = [];
  if (body.rate_gs != null) updates.push(["rate_gs", String(body.rate_gs)]);
  if (body.rate_ars != null) updates.push(["rate_ars", String(body.rate_ars)]);
  if (!updates.length) {
    return new Response(JSON.stringify({ error: "No hay campos para actualizar" }), { status: 400, headers: CORS });
  }
  updates.push(["updated_at", (/* @__PURE__ */ new Date()).toISOString()]);
  const db = env.DB;
  await db.batch(updates.map(([k, v]) => db.prepare("INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, v)));
  return new Response(JSON.stringify({ success: true, updated: updates.map(([k]) => k) }), { status: 200, headers: CORS });
}
__name(patchConfig, "patchConfig");
__name2(patchConfig, "patchConfig");
function auth(req, env) {
  const token = req.headers.get("Authorization") || "";
  if (!token.startsWith("Bearer ")) return false;
  const supplied = token.slice(7);
  return [env.ADMIN_TOKEN, env.PUBLISH_TOKEN].some(
    (expected) => typeof expected === "string" && expected.length > 0 && supplied === expected
  );
}
__name(auth, "auth");
__name2(auth, "auth");
async function postProductos(request, env) {
  const db = env.DB;
  if (!auth(request, env)) {
    return new Response(JSON.stringify({ error: "No autorizado" }), { status: 401, headers: CORS });
  }
  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.productos)) {
    return new Response(JSON.stringify({ error: "Body invalido: falta productos" }), { status: 400, headers: CORS });
  }
  const cat = String(body.categoria || "").trim();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existing = await db.prepare("SELECT id, name, price_usd, img, sort, visible, status, category, gs_sin_desc FROM productos").all();
  const byKey = /* @__PURE__ */ new Map();
  for (const e of existing.results) byKey.set(slugify(e.name), e);
  const touched = /* @__PURE__ */ new Set();
  const stmts = [];
  let inserts = 0;
  let updates = 0;
  for (let i = 0; i < body.productos.length; i++) {
    const p = body.productos[i];
    const name = String(p.name || "").slice(0, 200).trim();
    if (!name) continue;
    const price = Number(p.price_usd) || 0;
    const sinDesc = p.gs_sin_desc ? 1 : 0;
    const key = slugify(name);
    const ex = byKey.get(key);
    if (ex) {
      touched.add(key);
      const newImg = String(p.img || "");
      const imgChanged = !!newImg && ex.img !== newImg;
      const descChanged = (ex.gs_sin_desc ? 1 : 0) !== sinDesc;
      if (ex.price_usd !== price || (ex.sort || 0) !== i || ex.status !== "active" || (ex.category || "") !== cat || imgChanged || descChanged) {
        stmts.push(db.prepare("UPDATE productos SET price_usd = ?, sort = ?, category = ?, status = 'active', img = COALESCE(?, img), gs_sin_desc = ?, updated_at = ? WHERE id = ?").bind(price, i, cat, newImg || null, sinDesc, now, ex.id));
        updates++;
      }
    } else {
      stmts.push(db.prepare("INSERT INTO productos (id, name, price_usd, img, sort, visible, category, status, gs_sin_desc, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, 'active', ?, ?)").bind(String(p.id || key), name, price, String(p.img || ""), i, cat, sinDesc, now));
      inserts++;
    }
  }
  for (const [key, e] of byKey) {
    const eCat = e.category || "";
    if (!touched.has(key) && (eCat === cat || eCat === "") && (e.status || "active") !== "out_of_stock") {
      stmts.push(db.prepare("UPDATE productos SET status = 'out_of_stock', updated_at = ? WHERE id = ?").bind(now, e.id));
      updates++;
    }
  }
  if (stmts.length) await db.batch(stmts);
  const cfg = body.config || {};
  const configSet = [["rate_gs", cfg.rate_gs != null ? String(cfg.rate_gs) : ""], ["rate_ars", cfg.rate_ars != null ? String(cfg.rate_ars) : ""], ["phone", cfg.phone || ""], ["instagram", cfg.instagram || ""], ["title", cfg.title || ""], ["price_note", cfg.price_note || ""], ["monedas", cfg.monedas || "US$,Gs.,ARS"], ["whatsapp_channel", cfg.whatsapp_channel || "https://whatsapp.com/channel/0029VbDaI1kIHphK6ZUvMG1T"], ["updated_at", now]];
  await db.batch(configSet.map(([k, v]) => db.prepare("INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, v)));
  return new Response(JSON.stringify({ success: true, categoria: cat, insertados: inserts, actualizados: updates, total: body.productos.length }), { status: 200, headers: CORS });
}
__name(postProductos, "postProductos");
__name2(postProductos, "postProductos");
async function patchProductos(request, env, id) {
  const db = env.DB;
  if (!auth(request, env)) {
    return new Response(JSON.stringify({ error: "No autorizado" }), { status: 401, headers: CORS });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !id) {
    return new Response(JSON.stringify({ error: "Body invalido" }), { status: 400, headers: CORS });
  }
  const sets = [];
  const vals = [];
  if (body.name !== void 0) {
    sets.push("name = ?");
    vals.push(String(body.name).slice(0, 200));
  }
  if (body.price_usd !== void 0) {
    sets.push("price_usd = ?");
    vals.push(Number(body.price_usd) || 0);
  }
  if (body.status !== void 0) {
    const st = body.status === "out_of_stock" ? "out_of_stock" : "active";
    sets.push("status = ?");
    vals.push(st);
  }
  if (body.img !== void 0) {
    sets.push("img = ?");
    vals.push(String(body.img || ""));
  }
  if (body.fragrantica !== void 0) {
    sets.push("fragrantica = ?");
    vals.push(String(body.fragrantica || "").slice(0, 400));
  }
  if (body.notes !== void 0) {
    sets.push("notes = ?");
    vals.push(String(body.notes || "").slice(0, 1e3));
  }
  if (body.category !== void 0) {
    sets.push("category = ?");
    vals.push(String(body.category || "").trim());
  }
  if (body.gs_sin_desc !== void 0) {
    sets.push("gs_sin_desc = ?");
    vals.push(body.gs_sin_desc ? 1 : 0);
  }
  if (body.visible !== void 0) {
    sets.push("visible = ?");
    vals.push(body.visible ? 1 : 0);
  }
  if (!sets.length) return new Response(JSON.stringify({ error: "No hay campos para actualizar" }), { status: 400, headers: CORS });
  sets.push("updated_at = ?");
  vals.push((/* @__PURE__ */ new Date()).toISOString());
  const res = await db.prepare("UPDATE productos SET " + sets.join(", ") + " WHERE id = ?").bind(...vals, id).run();
  return new Response(JSON.stringify({ success: res.meta.changes > 0, changed: res.meta.changes }), { status: 200, headers: CORS });
}
__name(patchProductos, "patchProductos");
__name2(patchProductos, "patchProductos");
async function getImg(request, env) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id) return new Response(JSON.stringify({ error: "Falta id" }), { status: 400, headers: CORS });
  const row = await env.DB.prepare("SELECT img FROM productos WHERE id = ?").bind(id).first();
  if (!row || !row.img) return new Response(JSON.stringify({ error: "Imagen no encontrada" }), { status: 404, headers: CORS });
  const img = row.img;
  let mime = "image/jpeg";
  let b64 = img;
  const m = img.match(/^data:([^;,]+);base64,/);
  if (m) {
    mime = m[1];
    b64 = img.slice(m[0].length);
  }
  const raw = atob(b64);
  const bin = new Uint8Array(raw.length);
  for (let i = 0; i < bin.length; i++) bin[i] = raw.charCodeAt(i);
  return new Response(bin, { status: 200, headers: { "Content-Type": mime, "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" } });
}
__name(getImg, "getImg");
__name2(getImg, "getImg");
async function getFeedMeta(env) {
  const db = env.DB;
  const prods = await db.prepare("SELECT id, name, price_usd FROM productos WHERE visible = 1 AND status = 'active' ORDER BY sort ASC, name ASC").all();
  const config = await getConfigObj(env);
  const rate_ars = Number(config.rate_ars || 0);
  const LINK = "https://sublime-perfumeria.pages.dev/tienda";
  const IMG = "https://sublime-api.sobresirian2.workers.dev/api/img?id=";
  const CAT = "Beauty & Health > Fragrance > Perfume & Cologne";
  const esc = __name2((s) => '"' + String(s).replace(/"/g, '""') + '"', "esc");
  const lines = ["id,title,description,availability,condition,price,link,image_link,brand,google_product_category,identifier_exists"];
  for (const p of prods.results) {
    const name = (p.name || "").trim();
    const price = Math.round((Number(p.price_usd) || 0) * rate_ars * 100) / 100;
    const brand = name.split(" ")[0] || "SUBLIME";
    const title = name || "Perfume SUBLIME";
    const desc = "Perfume " + title + " original. Venta mayorista de SUBLIME Perfumer\xEDa.";
    lines.push([p.id, title, desc, "in stock", "new", price.toFixed(2) + " ARS", LINK, IMG + p.id, brand, CAT, "FALSE"].map(esc).join(","));
  }
  return new Response(lines.join("\n"), { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "public, max-age=2700", "Access-Control-Allow-Origin": "*" } });
}
__name(getFeedMeta, "getFeedMeta");
__name2(getFeedMeta, "getFeedMeta");
async function getFeedMetaGs(env) {
  const db = env.DB;
  const prods = await db.prepare("SELECT id, name, price_usd, gs_sin_desc FROM productos WHERE visible = 1 AND status = 'active' ORDER BY sort ASC, name ASC").all();
  const config = await getConfigObj(env);
  const rate_gs = Number(config.rate_gs || 0);
  const DISCOUNT_GS_USD = 2;
  const LINK = "https://sublime-perfumeria.pages.dev/tienda";
  const IMG = "https://sublime-api.sobresirian2.workers.dev/api/img?id=";
  const CAT = "Beauty & Health > Fragrance > Perfume & Cologne";
  const esc = __name2((s) => '"' + String(s).replace(/"/g, '""') + '"', "esc");
  const lines = ["id,title,description,availability,condition,price,link,image_link,brand,google_product_category,identifier_exists"];
  for (const p of prods.results) {
    const name = (p.name || "").trim();
    const usd = Number(p.price_usd) || 0;
    const gs = Math.round((usd - (p.gs_sin_desc ? 0 : DISCOUNT_GS_USD)) * rate_gs);
    const brand = name.split(" ")[0] || "SUBLIME";
    const title = name || "Perfume SUBLIME";
    const desc = "Perfume " + title + " original. Venta mayorista de SUBLIME Perfumer\xEDa.";
    lines.push([p.id, title, desc, "in stock", "new", gs + " PYG", LINK, IMG + p.id, brand, CAT, "FALSE"].map(esc).join(","));
  }
  return new Response(lines.join("\n"), { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "public, max-age=2700", "Access-Control-Allow-Origin": "*" } });
}
__name(getFeedMetaGs, "getFeedMetaGs");
__name2(getFeedMetaGs, "getFeedMetaGs");
var kinds = /* @__PURE__ */ new Set(["PageView", "ViewContent", "AddToCart", "InitiateCheckout", "Lead"]);
var sku = (x) => typeof x === "string" && x.length > 0 && x.length <= 100 && !/[\x00-\x1f\x7f]/.test(x);
var amount = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER;
async function track(request, env) {
  const reply2 = (body, status) => Response.json(body, { status, headers: { ...corsR(request), "Cache-Control": "no-store" } });
  if (request.headers.get("Origin") !== "https://sublime-perfumeria.pages.dev") return reply2({ error: "Origen inv\xE1lido." }, 403);
  if (!request.headers.get("Content-Type")?.startsWith("application/json") || !request.body) return reply2({ error: "Se requiere JSON." }, 415);
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let size = 0, raw = "";
  try {
    for (; ; ) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 8192) {
        await reader.cancel();
        return reply2({ error: "Solicitud demasiado grande." }, 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
    const b = JSON.parse(raw + decoder.decode());
    if (!kinds.has(b?.event_name)) return reply2({ error: "El evento no est\xE1 permitido desde la web." }, 403);
    if (typeof b.event_id !== "string" || !/^[A-Za-z0-9_:-]{8,100}$/.test(b.event_id)) return reply2({ error: "Identificador inv\xE1lido." }, 400);
    const event = { event_name: b.event_name, event_id: b.event_id, event_time: Math.floor(Date.now() / 1e3), action_source: "website", event_source_url: "https://sublime-perfumeria.pages.dev/tienda" };
    if (["InitiateCheckout", "Lead"].includes(b.event_name)) {
      const id = b.event_id.split(":")[0];
      if (!/^cw_[a-f0-9]{64}$/.test(id) || b.event_id !== id + ":" + b.event_name) return reply2({ error: "ID" }, 400);
      const order = await env.DB.prepare("SELECT p.total,p.moneda FROM pedidos p JOIN web_assignments w ON w.id=p.id WHERE p.id=? AND unixepoch(p.fecha)>=unixepoch()-900").bind(id).first();
      if (!order || order.total !== b.value || { "US$": "USD", "Gs.": "PYG", ARS: "ARS" }[order.moneda] !== b.currency) return reply2({ error: "Pedido" }, 403);
      event.custom_data = { value: b.value, currency: b.currency, content_type: "product" };
      if (b.event_name === "Lead") event.custom_data.content_name = "Solicitud pedido WhatsApp";
      event.custom_data.content_ids = (await env.DB.prepare("SELECT producto_id FROM pedido_items WHERE pedido_id=? ORDER BY producto_id").bind(id).all()).results.map((i) => String(i.producto_id));
    } else if (b.event_name !== "PageView") {
      if (!Array.isArray(b.content_ids) || b.content_ids.length !== 1 || !sku(b.content_ids[0]) || !Array.isArray(b.contents) || b.contents.length !== 1 || b.content_type !== "product" || !["USD", "ARS", "PYG"].includes(b.currency) || !amount(b.value)) return reply2({ error: "Contenido inv\xE1lido." }, 400);
      const item = b.contents[0];
      if (!item || item.id !== b.content_ids[0] || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1e5 || !amount(item.item_price)) return reply2({ error: "L\xEDnea inv\xE1lida." }, 400);
      const known = await env.DB.prepare("SELECT id FROM productos WHERE id=? AND visible=1 AND status='active'").bind(item.id).first();
      if (!known) return reply2({ error: "Producto no disponible." }, 400);
      event.custom_data = {
        content_ids: [item.id],
        contents: [{ id: item.id, quantity: item.quantity, item_price: item.item_price }],
        content_type: "product",
        value: b.value,
        currency: b.currency
      };
    }
    const token = env.META_ACCESS_TOKEN;
    if (!token) return reply2({ error: "Transporte inactivo" }, 503);
    event.user_data = {};
    for (const k of ["fbp", "fbc"]) {
      const v = b.user_data?.[k];
      if (typeof v === "string" && /^fb[.][0-9]+[.][0-9]+[.][A-Za-z0-9_-]{1,256}$/.test(v)) event.user_data[k] = v;
    }
    for (const [h, k] of [["CF-Connecting-IP", "client_ip_address"], ["User-Agent", "client_user_agent"]]) {
      const v = request.headers.get(h);
      if (v) event.user_data[k] = v;
    }
    const metaPayload = { data: [event] };
    const url = `https://graph.facebook.com/v20.0/${META_PIXEL_ID}/events?access_token=${token}`;
    const mres = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metaPayload)
    });
    const result = await mres.json();
    const accepted = mres.ok && !result.error && result.events_received === 1;
    return reply2({ meta_status: mres.status, event_id: event.event_id, accepted, ...!accepted && Number.isInteger(result.error?.code) ? { meta_error_code: result.error.code } : {} }, accepted ? 200 : 502);
  } catch (e) {
    return reply2({ error: "Evento no confirmado" }, 502);
  }
}
__name(track, "track");
__name2(track, "track");
export {
  worker_default as default
};
