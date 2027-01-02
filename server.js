const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { Pool } = require("pg");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 5000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: false } : undefined });
const scrypt = promisify(crypto.scrypt);
const COLLECTIONS = [
  "team", "items", "suppliers", "templates", "projects", "mreqs", "issues",
  "prs", "grns", "returns", "dlogs", "overruns", "claims", "moves", "costs",
  "spay", "meta", "clients", "audit", "ftasks", "sales", "approvals", "cpay",
];
const PROJECT_STAGES = ["lead", "study", "budget", "budget_review", "quote", "contract_review", "setup", "planning", "execution", "handover_review", "close_review", "closed"];
const DEFAULT_PERMS = {
  gm: ["view.dashboard", "view.pipeline", "view.clients", "projects.all", "projects.create", "view.stock", "view.purchasing", "view.finance", "view.settings", "see.money", "clients.manage", "items.manage", "suppliers.manage", "templates.manage", "tasks.assign", "data.import", "data.export", "admin.users", "admin.roles", "admin.matrix", "admin.org", "admin.audit", "admin.demo", "sales.create", "sales.approve", "fin.reverse"],
  admin: ["view.dashboard", "view.pipeline", "view.clients", "projects.all", "projects.create", "view.stock", "view.purchasing", "view.finance", "view.settings", "see.money", "clients.manage", "items.manage", "suppliers.manage", "templates.manage", "tasks.assign", "data.import", "data.export", "admin.users", "admin.roles", "admin.matrix", "admin.org", "admin.audit", "admin.demo", "sales.create", "sales.approve", "fin.reverse"],
  pgm: ["view.dashboard", "view.pipeline", "view.clients", "projects.all", "projects.create", "view.stock", "view.purchasing", "view.finance", "view.settings", "see.money", "clients.manage", "items.manage", "suppliers.manage", "templates.manage", "tasks.assign", "data.import", "data.export"],
  fin: ["view.dashboard", "view.pipeline", "view.clients", "projects.all", "projects.create", "view.stock", "view.purchasing", "view.finance", "view.settings", "see.money", "clients.manage", "items.manage", "suppliers.manage", "data.import", "data.export", "sales.approve", "fin.reverse"],
  tech: ["view.pipeline", "view.clients", "projects.all", "view.stock", "view.purchasing", "see.money", "data.export"],
  eng: ["view.stock", "data.export"],
  store: ["view.stock", "view.purchasing", "items.manage", "data.import", "data.export", "sales.create"],
};
const ROLE_BASE = { gm: "gm", pgm: "pgm", fin: "fin", eng: "eng", tech: "tech", store: "store", admin: "admin" };
const SECRET_FIELDS = /^(passHash|password|passwordHash|passwordSalt|salt|session|token)$/i;
// ---- AI assistant relay (the browser never sees the API key; every write still goes through /api/data checks) ----
const AI_KEY = process.env.ANTHROPIC_API_KEY || "";
const AI_MODEL = process.env.AI_MODEL || "claude-sonnet-5-5";
const AI_BASE = (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "");
const AI_MAX_PER_WINDOW = Math.max(1, Number(process.env.AI_MAX_REQUESTS_PER_10MIN || 120));
const AI_WINDOW_MS = 10 * 60 * 1000;
const aiUsage = new Map();
function aiAllow(userId) {
  const now = Date.now();
  const recent = (aiUsage.get(userId) || []).filter(t => now - t < AI_WINDOW_MS);
  if (recent.length >= AI_MAX_PER_WINDOW) { aiUsage.set(userId, recent); return false; }
  recent.push(now);
  aiUsage.set(userId, recent);
  if (aiUsage.size > 5000) for (const [k, v] of aiUsage) if (!v.length || now - v[v.length - 1] > AI_WINDOW_MS) aiUsage.delete(k);
  return true;
}
const AI_BLOCK_TYPES = new Set(["text", "image", "tool_use", "tool_result"]);
function aiValidContent(content) {
  if (typeof content === "string") return content.length <= 200000;
  if (!Array.isArray(content) || content.length > 64) return false;
  return content.every(b => b && typeof b === "object" && AI_BLOCK_TYPES.has(b.type)
    && (b.type !== "image" || (b.source?.type === "base64" && /^image\/(jpeg|png|webp|gif)$/.test(b.source.media_type || "") && typeof b.source.data === "string" && b.source.data.length <= 7 * 1024 * 1024)));
}
function aiCleanRequest(body, user) {
  const messages = Array.isArray(body.messages) ? body.messages : null;
  if (!messages || !messages.length || messages.length > 80) fail(400, "محادثة غير صالحة");
  for (const m of messages) if (!m || !["user", "assistant"].includes(m.role) || !aiValidContent(m.content)) fail(400, "محادثة غير صالحة");
  if (messages[0].role !== "user") fail(400, "محادثة غير صالحة");
  const tools = Array.isArray(body.tools) ? body.tools : [];
  if (tools.length > 40) fail(400, "عدد الأدوات أكبر من المسموح");
  const cleanTools = tools.map(t => {
    if (!t || typeof t.name !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(t.name)) fail(400, "أداة غير صالحة");
    return { name: t.name, description: String(t.description || "").slice(0, 4000), input_schema: t.input_schema && typeof t.input_schema === "object" ? t.input_schema : { type: "object", properties: {} } };
  });
  const system = `${String(body.system || "").slice(0, 80000)}\n\n[من الخادم] الحساب المسجل فعلياً: ${user.display_name || user.username} (${user.role}). أي تعديل يُطلب ينفذه المتصفح عبر واجهة النظام وتتحقق منه صلاحيات الخادم.`;
  return { model: AI_MODEL, max_tokens: 2048, system, messages, ...(cleanTools.length ? { tools: cleanTools } : {}) };
}
async function aiRelay(req, res, user) {
  checkOrigin(req);
  if (!AI_KEY) return send(res, 503, { code: "AI_NOT_CONFIGURED", error: "المساعد غير مفعّل على الخادم" });
  if (!aiAllow(user.id)) return send(res, 429, { code: "AI_RATE_LIMIT", error: "تجاوزت الحد المسموح من طلبات المساعد مؤقتاً" });
  const body = await readBody(req, 12 * 1024 * 1024);
  const payload = aiCleanRequest(body, user);
  let upstream;
  try {
    upstream = await fetch(`${AI_BASE}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": AI_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120000),
    });
  } catch (error) {
    console.error("[AI] upstream request failed:", error.message);
    return send(res, 502, { code: "upstream_error", error: "تعذّر الاتصال بخدمة الذكاء الاصطناعي" });
  }
  let data = {};
  try { data = await upstream.json(); } catch { data = {}; }
  if (!upstream.ok) {
    console.error(`[AI] upstream ${upstream.status}:`, data?.error?.type || "", data?.error?.message || "");
    if (upstream.status === 429 || upstream.status === 529) return send(res, 503, { code: "AI_BUSY", error: "خدمة الذكاء الاصطناعي مشغولة الآن، حاول بعد قليل" });
    if (upstream.status === 401 || upstream.status === 403) return send(res, 503, { code: "AI_NOT_CONFIGURED", error: "مفتاح خدمة الذكاء الاصطناعي غير صالح" });
    if (upstream.status === 400 && /prompt is too long|too many tokens/i.test(data?.error?.message || "")) return send(res, 413, { code: "prompt_too_large", error: "المحادثة طويلة جداً" });
    return send(res, 502, { code: "upstream_error", error: "تعذّر الحصول على رد من المساعد" });
  }
  return send(res, 200, { content: Array.isArray(data.content) ? data.content : [], stop_reason: data.stop_reason || "end_turn" });
}
const PERMS_ADDED_V2 = ["projects.create", "sales.create", "sales.approve", "fin.reverse"];
const ALL_PERMS_V1 = [...new Set(Object.values(DEFAULT_PERMS).flat())].filter(p => !PERMS_ADDED_V2.includes(p));
const MONEY_FIELDS = /^(cost|price|amount|total|vat|creditLimit|rate|finNote|payTerms|margin|profit|paid|payment|payments|invoice|financial|sale|expense|retained|advance|contractValue|subtotal|grandTotal)$/i;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
function send(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    ...headers,
  });
  res.end(body);
}
function cookieMap(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").map(v => v.trim().split(/=(.*)/s).slice(0, 2)).filter(x => x[0]));
}
function sessionCookie(req, value, maxAge) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = req.socket.encrypted || forwardedProto === "https" || !!process.env.REPLIT_DOMAINS;
  return `npi_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  try {
    if (new URL(origin).host !== host) fail(403, "مصدر الطلب غير مسموح");
  } catch {
    fail(403, "مصدر الطلب غير مسموح");
  }
}
async function readBody(req, max = 50 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) fail(413, "حجم البيانات أكبر من المسموح");
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail(400, "بيانات الطلب غير صالحة");
  }
}
// ---- Attachments ----
// Files are stored in npi_records under the private collection "_file" (base64 inside the JSON document), so no schema
// change is needed. They are never part of /api/data; a file is fetched by its unguessable id by a signed-in user.
const FILE_MAX = 8 * 1024 * 1024;
const FILE_INLINE = { jpg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", pdf: "application/pdf" };
const FILE_DOWNLOAD_EXT = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "dwg", "dxf", "kml", "kmz", "heic", "heif", "zip"]);
function sniffFile(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 6 && ["GIF87a", "GIF89a"].includes(buf.subarray(0, 6).toString("latin1"))) return "gif";
  if (buf.length > 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  if (buf.length > 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  return "";
}
async function readRaw(req, max) {
  const declared = Number(req.headers["content-length"] || 0);
  if (declared > max) fail(413, "حجم الملف أكبر من 8 ميجابايت");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) fail(413, "حجم الملف أكبر من 8 ميجابايت");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
// At most 60 uploads per user in any 10 minutes (kept in memory; enough to stop a runaway script filling the database).
const uploadLog = new Map();
function uploadAllow(userId) {
  const now = Date.now();
  const recent = (uploadLog.get(userId) || []).filter(t => now - t < 10 * 60 * 1000);
  if (recent.length >= 60) { uploadLog.set(userId, recent); return false; }
  recent.push(now); uploadLog.set(userId, recent);
  return true;
}
async function uploadFile(req, res, user) {
  checkOrigin(req);
  if (!uploadAllow(user.id)) fail(429, "عدد كبير من الملفات في وقت قصير. حاول بعد بضع دقائق");
  const buf = await readRaw(req, FILE_MAX);
  if (!buf.length) fail(400, "الملف فارغ");
  let name = "file";
  try { name = decodeURIComponent(String(req.headers["x-file-name"] || "file")); } catch { name = "file"; }
  name = name.replace(/[\u0000-\u001f\u007f"\\/<>|:*?]/g, "_").trim().slice(0, 120) || "file";
  const ext = (name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] || "").toLowerCase();
  const kind = sniffFile(buf);
  let type;
  if (kind) type = FILE_INLINE[kind];
  else if (FILE_DOWNLOAD_EXT.has(ext)) type = "application/octet-stream";
  else { const error = new Error("نوع الملف غير مدعوم. المسموح: الصور و PDF وملفات Word و Excel و PowerPoint و CSV و DWG"); error.status = 415; error.code = "unsupported_type"; throw error; }
  const id = "f" + crypto.randomBytes(16).toString("hex");
  const doc = { name, type, size: buf.length, by: user.id, at: new Date().toISOString(), b64: buf.toString("base64") };
  await pool.query("INSERT INTO npi_records(collection,id,data) VALUES('_file',$1,$2::jsonb)", [id, JSON.stringify(doc)]);
  return send(res, 200, { id, contentType: type, sizeBytes: buf.length, name, url: `/_blob/${id}` });
}
async function serveFile(req, res, url) {
  const deny = (status, text) => { res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }); res.end(text); };
  const id = decodeURIComponent(url.pathname.slice("/_blob/".length));
  if (!/^f[0-9a-f]{32}$/.test(id)) return deny(404, "Not found");
  const user = await readUserBySession(req);
  if (!user || user.must_change) return deny(401, "يلزم تسجيل الدخول لعرض المرفق");
  const { rows } = await pool.query("SELECT data->>'name' AS name, data->>'type' AS type, data->>'b64' AS b64 FROM npi_records WHERE collection='_file' AND id=$1", [id]);
  if (!rows[0]) return deny(404, "Not found");
  const data = Buffer.from(rows[0].b64 || "", "base64");
  const inline = Object.values(FILE_INLINE).includes(rows[0].type);
  const asciiName = String(rows[0].name || "file").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  res.writeHead(200, {
    "Content-Type": inline ? rows[0].type : "application/octet-stream",
    "Content-Length": data.length,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(rows[0].name || "file")}`,
    "Cache-Control": "private, max-age=86400, immutable",
    "X-Content-Type-Options": "nosniff",
    // Browsers' built-in PDF viewers do not render under a sandboxing policy; PDFs rely on the exact type + nosniff.
    ...(rows[0].type === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" }),
    "Referrer-Policy": "same-origin",
  });
  res.end(req.method === "HEAD" ? undefined : data);
}
const cleanId = id => typeof id === "string" && id.length > 0 && id.length <= 160 && !id.includes("/") && !id.includes("\0");
const usernameOK = u => /^[a-z0-9._-]{3,30}$/.test(String(u || ""));
function validatePassword(p) {
  if (typeof p !== "string" || p.length < 8 || !/[0-9]/.test(p) || !/[A-Za-z؀-ۿ]/.test(p)) fail(400, "كلمة المرور لا تحقق الشروط المطلوبة");
}
function cleanSecrets(value) {
  if (Array.isArray(value)) return value.map(cleanSecrets);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, val] of Object.entries(value)) if (!SECRET_FIELDS.test(key)) out[key] = cleanSecrets(val);
  return out;
}
function redactMoney(value) {
  if (Array.isArray(value)) return value.map(redactMoney);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, val] of Object.entries(value)) if (!MONEY_FIELDS.test(key)) out[key] = redactMoney(val);
  return out;
}
// Users who cannot see prices (store, engineers) create receipts and stock movements without them.
// Fill the values from the purchase order / receipt / item so finance and stock valuation stay correct.
function fillHiddenPrices(col, record, all) {
  const itemCost = itemId => Number(all.items?.[itemId]?.cost) || 0;
  if (col === "grns" && Array.isArray(record.lines)) {
    const po = record.poId ? all.prs?.[record.poId] : null;
    const rate = Number(po?.rate) || 1;
    const lines = record.lines.map(line => {
      if (Number(line.price)) return line;
      const pl = po?.lines?.find(x => x.itemId === line.itemId);
      const price = pl && Number(pl.price) ? Math.round(Number(pl.price) * rate * 100) / 100 : itemCost(line.itemId);
      return { ...line, price };
    });
    return { ...record, lines };
  }
  if (col === "moves" && !Number(record.cost)) {
    if (record.kind === "grn") {
      const grn = Object.values(all.grns || {}).find(g => g.code === record.ref);
      const line = grn?.lines?.find(x => x.itemId === record.itemId);
      const po = grn?.poId ? all.prs?.[grn.poId] : null;
      const pl = po?.lines?.find(x => x.itemId === record.itemId);
      const cost = Number(line?.price) || (pl && Number(pl.price) ? Number(pl.price) * (Number(po.rate) || 1) : 0) || itemCost(record.itemId);
      return { ...record, cost };
    }
    return { ...record, cost: itemCost(record.itemId) };
  }
  return record;
}
function preserveMoney(oldValue, newValue) {
  if (Array.isArray(oldValue) && Array.isArray(newValue)) {
    return newValue.map((next, i) => {
      const old = next?.id ? oldValue.find(x => x?.id === next.id) : oldValue[i];
      return preserveMoney(old, next);
    });
  }
  if (!oldValue || typeof oldValue !== "object" || Array.isArray(oldValue) || !newValue || typeof newValue !== "object" || Array.isArray(newValue)) return newValue;
  const out = { ...newValue };
  for (const [key, val] of Object.entries(oldValue)) {
    if (MONEY_FIELDS.test(key)) out[key] = val;
    else if (Object.hasOwn(out, key)) out[key] = preserveMoney(val, out[key]);
    else out[key] = val;
  }
  return out;
}
async function readUserBySession(req) {
  const token = cookieMap(req).npi_session;
  if (!token) return null;
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const { rows } = await pool.query(
    `SELECT u.id,u.username,u.display_name,u.role,u.active,u.must_change,u.last_login
       FROM npi_sessions s JOIN npi_users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.expires_at>now()`,
    [tokenHash],
  );
  const user = rows[0];
  if (user && !user.active) return null;
  return user || null;
}
async function permissionsFor(user) {
  const { rows } = await pool.query("SELECT data FROM npi_records WHERE collection='meta' AND id='roles'");
  const defs = rows[0]?.data?.defs || {};
  const info = defs[user.role] || {};
  const base = ROLE_BASE[user.role] || (info.base && ROLE_BASE[info.base] ? info.base : "eng");
  const perms = new Set(info.deleted ? [] : (info.perms || DEFAULT_PERMS[base] || []));
  // Permissions introduced after a role was last saved fall back to that role's default.
  if (!info.deleted && info.perms) {
    const known = new Set(Array.isArray(info.known) ? info.known : ALL_PERMS_V1);
    for (const p of DEFAULT_PERMS[base] || []) if (!known.has(p)) perms.add(p);
  }
  if (base === "gm" || base === "admin") {
    perms.add("admin.users");
    perms.add("admin.roles");
  }
  return { base, perms };
}
async function ensureAnotherAdmin(exceptId) {
  const { rows } = await pool.query("SELECT id,role FROM npi_users WHERE active=true AND id<>$1", [exceptId || ""]);
  for (const candidate of rows) {
    if ((await permissionsFor(candidate)).perms.has("admin.users")) return;
  }
  fail(400, "يجب أن يبقى مستخدم نشط واحد على الأقل يملك صلاحية إدارة المستخدمين");
}
async function hasSetup() {
  const { rows } = await pool.query("SELECT EXISTS(SELECT 1 FROM npi_users) AS exists");
  return rows[0].exists;
}
function publicUser(user) {
  return { id: user.id, username: user.username, name: user.display_name, role: user.role, active: user.active, mustChange: user.must_change, lastLogin: user.last_login };
}
async function createPassword(password) {
  validatePassword(password);
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return { algo: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") };
}
async function verifyPassword(user, password) {
  if (user.pw_algo === "legacy-sha256") {
    const digest = crypto.createHash("sha256").update(`${user.pw_salt || ""}:${password}`).digest("hex");
    const a = Buffer.from(digest, "hex"), b = Buffer.from(user.pw_hash || "", "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (user.pw_algo !== "scrypt") return false;
  const actual = await scrypt(password, Buffer.from(user.pw_salt, "hex"), 64);
  const expected = Buffer.from(user.pw_hash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
async function reserveLoginAttempt(user) {
  // Bounded cleanup, with row locks so concurrent reservations cannot be evicted.
  await pool.query(`DELETE FROM npi_login_limits WHERE bucket IN (
    SELECT bucket FROM npi_login_limits WHERE expires_at <= now()
    ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
  )`);
  const bucket = user ? `user:${user.id}` : "unknown";
  const token = crypto.randomUUID();
  // Reserve BEFORE password hashing. Atomic UPSERT admits only five concurrent
  // guesses across all instances; a blocked request never extends the lockout.
  const result = await pool.query(
    `INSERT INTO npi_login_limits(bucket,user_id,attempts,expires_at,attempt_token)
     VALUES($1,$2,1,now()+interval '60 seconds',$3)
     ON CONFLICT (bucket) DO UPDATE SET
       attempts = CASE WHEN npi_login_limits.expires_at <= now() THEN 1
                       ELSE npi_login_limits.attempts+1 END,
       expires_at = CASE WHEN npi_login_limits.expires_at <= now()
                              OR npi_login_limits.attempts=4
                         THEN now()+interval '60 seconds'
                         ELSE npi_login_limits.expires_at END,
       attempt_token = EXCLUDED.attempt_token
     WHERE npi_login_limits.expires_at <= now() OR npi_login_limits.attempts < 5
     RETURNING bucket`,
    [bucket, user?.id || null, token],
  );
  if (!result.rowCount) fail(429, "محاولات كثيرة. حاول بعد دقيقة.");
  return { bucket, token };
}
async function startSession(req, res, userId) {
  const raw = crypto.randomBytes(32).toString("base64url");
  const digest = crypto.createHash("sha256").update(raw).digest("hex");
  await pool.query("INSERT INTO npi_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '14 days')", [digest, userId]);
  send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, raw, 14 * 24 * 60 * 60) });
}
function collectionAllowedRead(col, user, perms) {
  if (col === "audit") return perms.has("admin.audit") && perms.has("see.money");
  if (col === "team") return true;
  if (col === "items") return perms.has("view.stock") || perms.has("view.purchasing") || perms.has("projects.all");
  if (col === "suppliers") return perms.has("view.purchasing");
  if (col === "templates") return perms.has("templates.manage") || perms.has("projects.all");
  if (["claims", "costs", "spay", "cpay"].includes(col)) return perms.has("see.money") && perms.has("view.finance");
  if (["prs", "grns"].includes(col)) return perms.has("view.purchasing") || perms.has("see.money");
  if (col === "clients") return perms.has("view.clients") || perms.has("clients.manage") || perms.has("projects.all");
  if (col === "sales") return canReadSales(perms);
  if (col === "approvals") return canManageApprovals(perms);
  if (col === "meta") return true;
  return true;
}
// Client approval links: the record id is the secret the client receives, so only the roles that negotiate with the client read or create them.
const canManageApprovals = perms => perms.has("projects.all") && perms.has("see.money") && perms.has("view.finance");
function canSeeProject(project, user, perms, base) {
  if (!project) return false;
  if (perms.has("projects.all")) return true;
  if (project.setup?.engineerId === user.id) return true;
  return base === "store" && PROJECT_STAGES.indexOf(project.stage) >= PROJECT_STAGES.indexOf("execution");
}
function recordProjectId(col, record, all) {
  if (record?.project) return record.project;
  if (col === "projects") return record?.id;
  if (col === "moves") {
    for (const value of [record?.from, record?.to]) if (typeof value === "string" && value.startsWith("P:")) return value.slice(2);
  }
  if (col === "issues" && record?.mreq) return all.mreqs?.[record.mreq]?.project;
  if (col === "grns" && record?.prId) return all.prs?.[record.prId]?.project;
  if (col === "prs" && record?.mreq) return all.mreqs?.[record.mreq]?.project;
  return null;
}
function recordProjectIds(col, record, all) {
  const ids = new Set();
  const direct = recordProjectId(col, record, all);
  if (direct) ids.add(direct);
  if (col === "moves") {
    for (const value of [record?.from, record?.to]) if (typeof value === "string" && value.startsWith("P:")) ids.add(value.slice(2));
  }
  return [...ids];
}
function visibleMeta(id, record, perms) {
  if (["company", "contractTpl", "roles", "matrix", "warehouses"].includes(id)) return cleanSecrets(record);
  if (id === "org" && (perms.has("admin.org") || perms.has("projects.all"))) return cleanSecrets(record);
  if (id === "demo" && perms.has("admin.demo")) return cleanSecrets(record);
  if (id === "deletedProjects" && (perms.has("projects.all") || perms.has("view.stock"))) return cleanSecrets(record); // names for the stock history
  return null;
}
async function getVisibleData(user) {
  const { base, perms } = await permissionsFor(user);
  // collections whose name starts with "_" (files, document stamps) are internal and never part of the application data
  const { rows } = await pool.query("SELECT collection,id,data FROM npi_records WHERE left(collection,1)<>'_'");
  const all = Object.fromEntries(COLLECTIONS.map(c => [c, {}]));
  for (const row of rows) if (all[row.collection]) all[row.collection][row.id] = { ...row.data, id: row.id };
  const out = Object.fromEntries(COLLECTIONS.map(c => [c, {}]));
  const projectMap = all.projects || {};
  for (const col of COLLECTIONS) {
    if (!collectionAllowedRead(col, user, perms)) continue;
    for (const [id, record] of Object.entries(all[col])) {
      if (col === "projects" && !canSeeProject(record, user, perms, base)) continue;
      // A stock move belongs to both of its ends: a transfer between two sites is shown to each site's engineer.
      // The site of a deleted project is no project any more: its movements stay in the ledger as plain stock history.
      const projectIds = recordProjectIds(col, record, all).filter(projectId => col !== "moves" || projectMap[projectId]);
      if (col === "moves" ? (projectIds.length > 0 && !projectIds.some(projectId => canSeeProject(projectMap[projectId], user, perms, base)))
        : projectIds.some(projectId => !canSeeProject(projectMap[projectId], user, perms, base))) continue;
      if (col === "meta") {
        const filtered = visibleMeta(id, record, perms);
        if (filtered) out.meta[id] = { id, ...filtered };
        continue;
      }
      let value = cleanSecrets(record);
      if (col === "team" && !perms.has("admin.users")) {
        value = { id: record.id, name: record.name, username: record.username, role: record.role, active: record.active !== false, mustChange: !!record.mustChange };
      }
      if (!perms.has("see.money")) value = redactMoney(value);
      out[col][id] = value;
    }
  }
  return out;
}
function canWriteMeta(id, perms) {
  if (id === "roles") return perms.has("admin.roles");
  if (id === "matrix") return perms.has("admin.matrix");
  if (id === "org" || id === "company" || id === "warehouses") return perms.has("admin.org");
  if (id === "contractTpl") return perms.has("templates.manage") || perms.has("admin.org");
  if (id === "demo") return perms.has("admin.demo");
  return false;
}
function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
function isLogOnlyChange(existing, record) {
  const rest = v => { const { log, id, ...other } = redactMoney(v || {}); return stableJson(other); };
  const before = Array.isArray(existing.log) ? existing.log : [];
  const after = Array.isArray(record.log) ? record.log : [];
  if (after.length < before.length || after.length > before.length + 5) return false;
  const kept = before.every(entry => after.some(x => stableJson(x) === stableJson(entry)));
  return kept && rest(existing) === rest(record);
}
// ---- Material sales to outside buyers (not tied to a project) ----
// The store prepares buyer + quantities; whoever holds sales.approve (finance) prices it, issues the invoice
// and only then is stock deducted. Collections are appended afterwards and nothing else may change.
const SALE_OPEN = ["fin", "rejected"];
const SALE_ISSUED = ["invoiced", "partial", "paid"];
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;
function canReadSales(perms) {
  return perms.has("sales.create") || perms.has("sales.approve") || (perms.has("view.finance") && perms.has("see.money"));
}
function saleLinesOk(lines) {
  return Array.isArray(lines) && lines.length > 0 && lines.length <= 200
    && lines.every(l => l && typeof l.itemId === "string" && l.itemId && Number(l.qty) > 0)
    && new Set(lines.map(l => l.itemId)).size === lines.length;
}
function saleMovedQty(all, sale, itemId) {
  let qty = 0;
  for (const m of Object.values(all.moves || {})) {
    if (m.kind === "sale" && m.saleId === sale.id && m.itemId === itemId) qty += Number(m.qty) || 0;
  }
  return qty;
}
function mainBalance(all, itemId) {
  let balance = 0;
  for (const m of Object.values(all.moves || {})) {
    if (m.itemId !== itemId) continue;
    if (m.to === "MAIN") balance += Number(m.qty) || 0;
    if (m.from === "MAIN") balance -= Number(m.qty) || 0;
  }
  return balance;
}
function canWriteSaleMove(record, existing, perms, all) {
  if (existing || !perms.has("sales.approve") || !perms.has("see.money")) return false;
  const sale = all.sales?.[record.saleId];
  if (!sale || sale.status !== "fin" || record.ref !== sale.code) return false;
  if (record.from !== "MAIN" || record.to !== "SALE") return false;
  const line = (sale.lines || []).find(l => l.itemId === record.itemId);
  const qty = Number(record.qty);
  if (!line || !(qty > 0)) return false;
  if (saleMovedQty(all, sale, record.itemId) + qty > Number(line.qty) + 1e-6) return false;
  return mainBalance(all, record.itemId) + 1e-6 >= qty;
}
function canWriteSale(record, user, perms, existing, all) {
  const canCreate = perms.has("sales.create");
  const canApprove = perms.has("sales.approve") && perms.has("see.money");
  const buyerOk = typeof record.buyer?.name === "string" && record.buyer.name.trim().length > 0;
  if (!existing) {
    return canCreate && record.status === "fin" && record.by === user.id && buyerOk && saleLinesOk(record.lines)
      && !record.invoiceNo && !record.finBy;
  }
  if (SALE_OPEN.includes(existing.status)) {
    if (existing.status === "fin" && canApprove && record.status === "rejected") {
      return typeof record.rejectNote === "string" && record.rejectNote.trim().length > 0 && sameSaleRequest(existing, record);
    }
    if (existing.status === "fin" && canApprove && record.status === "invoiced") {
      const invoiceNo = String(record.invoiceNo || "").trim();
      if (!invoiceNo || !sameSaleRequest(existing, record)) return false;
      if (Object.values(all.sales || {}).some(s => s.id !== existing.id && String(s.invoiceNo || "").trim() === invoiceNo)) return false;
      if (!["SAR", "JOD", "USD"].includes(record.currency) || !(Number(record.rate) > 0)) return false;
      if (record.currency === "SAR" && Number(record.rate) !== 1) return false;
      if (!["local", "export"].includes(record.taxType)) return false;
      if (!record.lines.every(l => Number(l.price) > 0)) return false;
      if (Array.isArray(record.payments) && record.payments.length) return false;
      const sub = Math.round(record.lines.reduce((t, l) => t + Number(l.qty) * Number(l.price), 0) * 100) / 100;
      const vat = record.taxType === "local" ? Math.round(sub * 0.15 * 100) / 100 : 0;
      if (!near(record.amount, sub) || !near(record.vat, vat) || !near(record.total, sub + vat)) return false;
      // Stock must already be deducted, in full, for every line of this sale.
      return existing.lines.every(l => near(saleMovedQty(all, existing, l.itemId), l.qty));
    }
    // The preparer side: edit / resubmit / cancel, never invoice.
    if (!canCreate || !["fin", "cancelled"].includes(record.status)) return false;
    if (record.invoiceNo || record.finBy || record.by !== existing.by || record.code !== existing.code) return false;
    return record.status === "cancelled" || (buyerOk && saleLinesOk(record.lines));
  }
  if (SALE_ISSUED.includes(existing.status)) {
    if (existing.status !== "paid" && canApprove && isSalePaymentOnly(existing, record)) return true;
    // Reversing a receipt and returning sold materials belong to whoever holds "fin.reverse".
    return perms.has("fin.reverse") && perms.has("see.money") && isSaleReversalOnly(existing, record);
  }
  return false;
}
const saleReturned = sale => (Array.isArray(sale?.returns) ? sale.returns : []).reduce((t, r) => t + (Number(r?.total) || 0), 0);
const saleNetTotal = sale => Math.round((Number(sale?.total || 0) - saleReturned(sale)) * 100) / 100;
const salePaidTotal = sale => (Array.isArray(sale?.payments) ? sale.payments : []).reduce((t, p) => t + (Number(p?.amount) || 0), 0);
const saleStatusOf = sale => saleNetTotal(sale) - salePaidTotal(sale) <= 0.01 ? "paid" : salePaidTotal(sale) > 0.005 ? "partial" : "invoiced";
const saleReturnedQty = (sale, itemId) => (Array.isArray(sale?.returns) ? sale.returns : []).reduce((t, r) => t + (r?.lines || []).filter(l => l.itemId === itemId).reduce((a, l) => a + (Number(l.qty) || 0), 0), 0);
// An issued sale may change in two more ways, both adding and never editing: a negative payment that reverses a
// receipt (or hands back what was collected above the invoice after a return), and a return of sold quantities.
function isSaleReversalOnly(existing, record) {
  const rest = v => { const { payments, returns, status, id, ...other } = v || {}; return stableJson(other); };
  if (rest(existing) !== rest(record)) return false;
  const pBefore = Array.isArray(existing.payments) ? existing.payments : [];
  const pAfter = Array.isArray(record.payments) ? record.payments : [];
  const rBefore = Array.isArray(existing.returns) ? existing.returns : [];
  const rAfter = Array.isArray(record.returns) ? record.returns : [];
  if (pAfter.length < pBefore.length || pAfter.length > pBefore.length + 1 || rAfter.length < rBefore.length || rAfter.length > rBefore.length + 1) return false;
  if (pAfter.length === pBefore.length && rAfter.length === rBefore.length) return false;
  if (!pBefore.every((p, i) => stableJson(p) === stableJson(pAfter[i])) || !rBefore.every((r, i) => stableJson(r) === stableJson(rAfter[i]))) return false;
  const reason = v => typeof v?.note === "string" && v.note.trim().length > 0 && typeof v?.code === "string" && v.code.trim().length > 0;
  if (rAfter.length > rBefore.length) {
    const ret = rAfter[rAfter.length - 1];
    if (!ret || !reason(ret) || !validDay(ret.date) || ret.date > dayLimit() || !Array.isArray(ret.lines) || !ret.lines.length) return false;
    let sub = 0;
    for (const l of ret.lines) {
      const sold = (existing.lines || []).find(x => x.itemId === l.itemId);
      if (!sold || !(Number(l.qty) > 0) || !near(l.price, sold.price)) return false;
      sub += Number(l.qty) * Number(l.price);
    }
    if ((existing.lines || []).some(l => saleReturnedQty(record, l.itemId) > Number(l.qty) + 1e-6)) return false;
    sub = Math.round(sub * 100) / 100;
    const vat = existing.taxType === "local" ? Math.round(sub * 0.15 * 100) / 100 : 0;
    if (!near(ret.sub, sub) || !near(ret.total, sub + vat)) return false;
  }
  if (pAfter.length > pBefore.length) {
    const pay = pAfter[pAfter.length - 1];
    if (!(Number(pay?.amount) < 0) || !reason(pay.rev) || !validDay(pay.date) || pay.date > dayLimit()) return false;
    if (pay.rev.ret) {
      // handing back money with a return: never more than what was collected above the invoice after the return
      if (rAfter.length === rBefore.length || salePaidTotal(record) < saleNetTotal(record) - 0.01) return false;
    } else {
      const of = pBefore[pay.rev.of];
      if (!of || of.rev || !(Number(of.amount) > 0)) return false;
      const reversed = pAfter.filter(p => p.rev && !p.rev.ret && p.rev.of === pay.rev.of).reduce((t, p) => t - Number(p.amount), 0);
      if (reversed > Number(of.amount) + 0.01) return false;
    }
  }
  if (salePaidTotal(record) < -0.01) return false;
  return record.status === saleStatusOf(record);
}
// Quantities of a sales return come back to the main warehouse: one movement per returned line, never more than returned.
function canWriteSaleReturnMove(record, existing, perms, all) {
  if (existing || !perms.has("fin.reverse") || !perms.has("see.money")) return false;
  const sale = all.sales?.[record.saleId];
  if (!sale || !SALE_ISSUED.includes(sale.status) || record.ref !== sale.code) return false;
  if (record.from !== "SALE" || record.to !== "MAIN") return false;
  const qty = Number(record.qty);
  if (!(qty > 0)) return false;
  let back = 0;
  for (const m of Object.values(all.moves || {})) if (m.kind === "sale_return" && m.saleId === sale.id && m.itemId === record.itemId) back += Number(m.qty) || 0;
  return back + qty <= saleReturnedQty(sale, record.itemId) + 1e-6;
}
function sameSaleRequest(existing, record) {
  const key = v => stableJson({ code: v.code, by: v.by, buyer: v.buyer || null, lines: (v.lines || []).map(l => [l.itemId, Number(l.qty)]) });
  return key(existing) === key(record);
}
function isSalePaymentOnly(existing, record) {
  const rest = v => { const { payments, status, id, ...other } = v || {}; return stableJson(other); };
  const before = Array.isArray(existing.payments) ? existing.payments : [];
  const after = Array.isArray(record.payments) ? record.payments : [];
  if (after.length !== before.length + 1) return false;
  if (!before.every((p, i) => stableJson(p) === stableJson(after[i]))) return false;
  const added = Number(after[after.length - 1]?.amount);
  const paid = after.reduce((t, p) => t + (Number(p.amount) || 0), 0);
  if (!(added > 0) || after[after.length - 1]?.rev || paid > saleNetTotal(existing) + 0.01) return false;
  const expected = paid >= saleNetTotal(existing) - 0.01 ? "paid" : "partial";
  return record.status === expected && rest(existing) === rest(record);
}
// ---- Stock integrity. Permissions say WHO may write; these rules say whether the quantities still add up.
// They run inside the write lock, so two requests sent at the same instant (a double click, two tabs) cannot
// both pass. Each returns an Arabic message for the user, or null when the write is fine.
const EPS = 1e-6;
const num = v => Number(v) || 0;
function locBalance(all, where, itemId, exceptId) {
  let balance = 0;
  for (const m of Object.values(all.moves || {})) {
    if (m.itemId !== itemId || m.id === exceptId) continue;
    if (m.to === where) balance += num(m.qty);
    if (m.from === where) balance -= num(m.qty);
  }
  return balance;
}
function pendingOut(all, where, itemId, exceptIssueId) {
  let qty = 0;
  for (const i of Object.values(all.issues || {})) {
    if (i.status !== "sent" || i.id === exceptIssueId || (i.from || "MAIN") !== where) continue;
    for (const l of i.lines || []) if (l.itemId === itemId) qty += num(l.qty);
  }
  if (where === "MAIN") {
    for (const s of Object.values(all.sales || {})) {
      if (s.status !== "fin") continue;
      for (const l of s.lines || []) if (l.itemId === itemId) qty += num(l.qty) - saleMovedQty(all, s, itemId);
    }
  } else {
    for (const r of Object.values(all.returns || {})) {
      if (r.status !== "pending" || `P:${r.project}` !== where) continue;
      for (const l of r.lines || []) if (l.itemId === itemId) qty += num(l.qty);
    }
  }
  return qty;
}
const itemLabel = (all, itemId) => all.items?.[itemId]?.name || "الصنف";
// Warehouses: the main one and those listed in meta.warehouses (an intermediate warehouse, for instance); each keeps
// its own balance. A stock place is a warehouse or a project site.
const isWarehouse = v => v === "MAIN" || (typeof v === "string" && v.startsWith("W:"));
const warehouseExists = (all, v) => v === "MAIN" || (all.meta?.warehouses?.list || []).some(w => w && `W:${w.id}` === v);
const isStockPlace = v => isWarehouse(v) || (typeof v === "string" && v.startsWith("P:"));
// Materials a project site has used up, derived from executed work: every budget material is consumed in
// proportion to the progress of the bill-of-quantities lines carrying the same work code.
function boqGroup(project, code) {
  return (project?.budget?.boq || []).filter(b => b.code === code);
}
function executedQty(all, projectId, boqId, exceptLogId) {
  let qty = 0;
  for (const d of Object.values(all.dlogs || {})) {
    if (d.project !== projectId || d.kind !== "work" || d.id === exceptLogId) continue;
    for (const e of d.entries || []) if (e.boqId === boqId) qty += num(e.qty);
  }
  return qty;
}
function materialLines(all, project) {
  return (project?.budget?.res || []).filter(r => r.cat === "material" && r.itemId && !r.excluded && num(r.qty) > 0)
    .map(r => ({ ...r, code: all.items?.[r.itemId]?.boqCode || "" })).filter(r => r.code);
}
function siteNeed(all, project, itemId, extra, exceptLogId) {
  let used = 0;
  for (const r of materialLines(all, project)) {
    if (r.itemId !== itemId) continue;
    const group = boqGroup(project, r.code);
    const total = group.reduce((t, b) => t + num(b.qty), 0);
    if (!total) continue;
    const done = group.reduce((t, b) => t + executedQty(all, project.id, b.id, exceptLogId) + num(extra?.[b.id]), 0);
    used += done / total * num(r.qty);
  }
  return used;
}
// What the progress consumed on a site, never more than what is there: materials are issued by item, so a work item
// can go on with the materials that have arrived, and one that has not arrived yet is consumed when it arrives.
function siteUsed(all, project, itemId, extra, exceptLogId) {
  if (!project) return 0;
  return Math.min(siteNeed(all, project, itemId, extra, exceptLogId), Math.max(0, locBalance(all, `P:${project.id}`, itemId)));
}
function workLogError(record, existing, all) {
  if (record.kind !== "work") return null;
  const project = all.projects?.[record.project];
  if (!project) return null;
  const extra = {};
  for (const e of record.entries || []) {
    if (num(e.qty) < 0) return "لا تُقبل كميات سالبة في الإنجاز";
    extra[e.boqId] = (extra[e.boqId] || 0) + num(e.qty);
  }
  const before = {};
  for (const e of existing?.entries || []) before[e.boqId] = (before[e.boqId] || 0) + num(e.qty);
  const touched = new Set((project.budget?.boq || []).filter(b => num(extra[b.id]) > num(before[b.id]) + EPS).map(b => b.code));
  if (!touched.size) return null;
  // Refused only when not one of the materials tied to the work item covers the progress with what is on the site.
  const late = [], perCode = {};
  for (const r of materialLines(all, project)) {
    if (!touched.has(r.code)) continue;
    (perCode[r.code] = perCode[r.code] || new Set()).add(r.itemId);
    if (late.some(s => s.itemId === r.itemId)) continue;
    const need = siteNeed(all, project, r.itemId, extra, record.id);
    const have = locBalance(all, `P:${project.id}`, r.itemId);
    if (need > have + EPS) late.push({ itemId: r.itemId, code: r.code, need, have });
  }
  const short = late.filter(s => late.filter(z => z.code === s.code).length >= perCode[s.code].size);
  if (!short.length) return null;
  return "مواد الموقع لا تكفي لهذا الإنجاز: " + short.map(s => `${itemLabel(all, s.itemId)} (المستلم بالموقع ${fmtQty(s.have)}، المطلوب ${fmtQty(s.need)})`).join("، ")
    + ". اطلب المواد وأكّد استلامها أولاً.";
}
const fmtQty = v => String(Math.round(num(v) * 100) / 100);
function issueError(record, existing, all) {
  if (existing) return null; // confirming receipt only flips the status
  const lines = record.lines || [];
  if (!lines.length || lines.some(l => !l.itemId || !(num(l.qty) > 0))) return "إذن الصرف يحتاج صنفاً وكمية صحيحة";
  const from = record.from || "MAIN";
  if (record.mreq) {
    const req = all.mreqs?.[record.mreq];
    if (!req || !["approved", "partial"].includes(req.status) || req.project !== record.project) return "طلب المواد غير معتمد أو لم يعد مفتوحاً للصرف";
    if (!isWarehouse(from) || !warehouseExists(all, from)) return "صرف طلب المواد يكون من أحد المستودعات";
    for (const l of lines) {
      const rl = (req.lines || []).find(x => (l.resId && x.resId === l.resId) || (!l.resId && x.itemId === l.itemId));
      if (!rl) return `الصنف ${itemLabel(all, l.itemId)} غير موجود في طلب المواد`;
      let already = 0;
      for (const i of Object.values(all.issues || {})) {
        if (i.mreq !== record.mreq || i.id === record.id) continue;
        for (const x of i.lines || []) if ((l.resId && x.resId === l.resId) || (!l.resId && x.itemId === l.itemId)) already += num(x.qty);
      }
      if (already + num(l.qty) > num(rl.qty) + EPS) {
        return `لا يمكن صرف أكثر من الكمية المطلوبة في طلب المواد: ${itemLabel(all, l.itemId)} (المطلوب ${fmtQty(rl.qty)}، صُرف سابقاً ${fmtQty(already)})`;
      }
    }
  } else if (!from.startsWith("P:") || from === `P:${record.project}`) {
    return "الصرف من المستودع الرئيسي للموقع يتم عبر طلب مواد معتمد فقط";
  }
  for (const l of lines) {
    const free = locBalance(all, from, l.itemId) - pendingOut(all, from, l.itemId, record.id)
      - (from.startsWith("P:") ? siteUsed(all, all.projects?.[from.slice(2)], l.itemId) : 0);
    if (num(l.qty) > free + EPS) return `الرصيد المتاح لا يكفي: ${itemLabel(all, l.itemId)} (المتاح ${fmtQty(Math.max(0, free))})`;
  }
  return null;
}
function moveError(record, existing, all) {
  const qty = num(record.qty);
  if (!(qty > 0)) return "كمية الحركة غير صحيحة";
  const sameRef = m => m.ref === record.ref && m.itemId === record.itemId && m.kind === record.kind && m.id !== record.id;
  const moved = Object.values(all.moves || {}).filter(sameRef).reduce((t, m) => t + num(m.qty), 0);
  if (["issue", "transfer"].includes(record.kind)) {
    // A document number can repeat after records were deleted (an old note of a deleted project keeps its stock
    // moves). The open note addressed to this destination is the one meant, and only its own moves count.
    const sameCode = Object.values(all.issues || {}).filter(i => i.code === record.ref);
    const fits = i => (i.from || "MAIN") === record.from && `P:${i.project}` === record.to;
    const issue = sameCode.find(i => i.status === "sent" && fits(i)) || sameCode.find(i => i.status === "sent") || sameCode[0];
    if (!issue || issue.status !== "sent") return "إذن الصرف غير موجود أو سبق تأكيد استلامه";
    const due = (issue.lines || []).filter(l => l.itemId === record.itemId).reduce((t, l) => t + num(l.qty), 0);
    if (!fits(issue)) return "حركة الصرف لا تطابق إذن الصرف";
    // A movement is dated by its note's date, which may precede the day the note was keyed in: the movements of this
    // note are recognised by the moment the server received them (`rec`), older records by their own time.
    const own = Object.values(all.moves || {}).filter(m => sameRef(m) && m.from === record.from && m.to === record.to
      && String(m.rec || m.at || "") >= String(issue.at || "")).reduce((t, m) => t + num(m.qty), 0);
    if (own + qty > due + EPS) return "سبق تسجيل استلام هذا الإذن؛ لا تُكرر الحركة";
  }
  if (record.kind === "return") {
    const rets = Object.values(all.returns || {}).filter(r => r.code === record.ref);
    const ret = rets.find(r => r.status === "pending" && `P:${r.project}` === record.from) || rets.find(r => r.status === "pending") || rets[0];
    if (ret) {
      const due = (ret.lines || []).filter(l => l.itemId === record.itemId).reduce((t, l) => t + num(l.qty), 0);
      const own = Object.values(all.moves || {}).filter(m => sameRef(m) && m.from === record.from
        && String(m.at || "") >= String(ret.at || "")).reduce((t, m) => t + num(m.qty), 0);
      if (ret.status !== "pending" || own + qty > due + EPS) return "سبق استلام هذا المرتجع؛ لا تُكرر الحركة";
    }
  }
  if (record.kind === "wh") {
    // between two warehouses: what is held for issue notes not received yet (and for approved sales) stays put
    if (!isWarehouse(record.from) || !isWarehouse(record.to) || record.from === record.to
      || !warehouseExists(all, record.from) || !warehouseExists(all, record.to)) return "التحويل يكون بين مستودعين مختلفين";
    if (!existing) {
      const free = locBalance(all, record.from, record.itemId, record.id) - pendingOut(all, record.from, record.itemId);
      if (qty > free + EPS) return `الرصيد المتاح في المستودع لا يكفي للتحويل: ${itemLabel(all, record.itemId)} (المتاح ${fmtQty(Math.max(0, free))})`;
    }
  }
  if (isStockPlace(record.from) && record.kind !== "sale") {
    const have = locBalance(all, record.from, record.itemId, record.id);
    if (qty > have + EPS) {
      return `الرصيد لا يكفي ولا يُسمح برصيد سالب: ${itemLabel(all, record.itemId)} (الرصيد ${fmtQty(have)}، المطلوب ${fmtQty(qty)})`;
    }
  }
  return null;
}
function returnError(record, existing, all) {
  if (existing) return null;
  const where = `P:${record.project}`;
  for (const l of record.lines || []) {
    if (!(num(l.qty) > 0)) return "كمية المرتجع غير صحيحة";
    const free = locBalance(all, where, l.itemId) - pendingOut(all, where, l.itemId) - siteUsed(all, all.projects?.[record.project], l.itemId);
    if (num(l.qty) > free + EPS) return `رصيد الموقع المتاح للإرجاع لا يكفي: ${itemLabel(all, l.itemId)} (المتاح ${fmtQty(Math.max(0, free))})`;
  }
  return null;
}
// A stock balance is never negative. Balances that fell below zero before the quantity rules existed are brought
// back to zero by an explicit adjustment movement (shown in the movement log and the audit trail), once, at start-up
// and after the first-run import. The rules above make sure no new negative balance can appear afterwards.
const HEAL_REF = "تصحيح آلي لرصيد سالب";
async function healNegativeStock() {
  return serialized(async () => {
    const all = await currentRecordMap();
    const totals = new Map();
    const add = (place, itemId, qty) => { if (isStockPlace(place) && itemId) totals.set(`${place}|${itemId}`, (totals.get(`${place}|${itemId}`) || 0) + qty); };
    for (const move of Object.values(all.moves || {})) { add(move.to, move.itemId, num(move.qty)); add(move.from, move.itemId, -num(move.qty)); }
    const negative = [...totals].filter(([, balance]) => balance < -EPS);
    if (!negative.length) return 0;
    const at = new Date().toISOString();
    for (const [key, balance] of negative) {
      const cut = key.indexOf("|"); const place = key.slice(0, cut); const itemId = key.slice(cut + 1);
      const id = `heal-${crypto.randomBytes(8).toString("hex")}`;
      const move = { id, itemId, qty: Math.round(-balance * 100) / 100, from: "ADJ", to: place, kind: "adj", ref: HEAL_REF, auto: true, cost: num(all.items?.[itemId]?.cost), at, by: "system" };
      await pool.query("INSERT INTO npi_records(collection,id,data) VALUES('moves',$1,$2::jsonb)", [id, JSON.stringify(move)]);
      await appendAudit({ id: "system", display_name: "النظام" }, "create", "moves", id, { name: `${HEAL_REF}: ${itemLabel(all, itemId)}` });
    }
    console.log(`[stock] corrected ${negative.length} negative balance(s) to zero`);
    return negative.length;
  });
}
const validDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(v));
const dayLimit = () => new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
function recordRuleError(col, record, existing, all) {
  if (col === "projects" && existing?.setup?.engineerId && record.setup?.engineerId !== existing.setup.engineerId) {
    // The engineer of a project is replaced only while he has not started working on it: no daily report and no
    // material request of his (what came with an import of running projects is not his own work).
    const eng = existing.setup.engineerId;
    const worked = Object.values(all.dlogs || {}).some(d => d.project === record.id && d.by === eng && !d.imp)
      || Object.values(all.mreqs || {}).some(m => m.project === record.id && m.by === eng);
    if (worked) return "بدأ المهندس العمل على المشروع (تقرير تنفيذ أو طلب مواد)؛ لا يُغيَّر مهندس المشروع";
    if (record.setup?.engineerId && !all.team?.[record.setup.engineerId]) return "المهندس المختار غير موجود في الفريق";
  }
  if (col === "issues" && record.date !== undefined && record.date !== existing?.date) {
    if (!validDay(record.date) || record.date > dayLimit()) return "تاريخ الصرف غير صحيح";
    const req = record.mreq ? all.mreqs?.[record.mreq] : null;
    const asked = req ? (req.date || String(req.at || "").slice(0, 10)) : "";
    if (asked && record.date < asked) return "تاريخ الصرف لا يسبق تاريخ طلب المواد";
  }
  const reversal = reversalError(col, record, existing, all);
  if (reversal) return reversal;
  if (col === "cpay") {
    // A payment on account: its amount, client and date never change; what is earmarked for projects and handed
    // back never exceeds it; what is settled on a project's claims never exceeds what is earmarked for that project;
    // settlements and refunds are only added.
    if (!all.clients?.[record.clientId]) return "اختر العميل من العملاء المحفوظين";
    const amount = num(record.amount);
    if (!(amount > 0)) return "مبلغ الدفعة غير صحيح";
    if (!validDay(record.date) || record.date > dayLimit()) return "تاريخ الدفعة غير صحيح";
    if (existing && (num(existing.amount) !== amount || existing.clientId !== record.clientId || existing.code !== record.code || existing.date !== record.date)) return "سند الدفعة على الحساب لا يُعدَّل بعد حفظه";
    const alloc = listOf(record.alloc), applied = listOf(record.applied), refunds = listOf(record.refunds);
    const earmarked = {}, settled = {};
    for (const a of alloc) {
      if (all.projects?.[a.project]?.clientId !== record.clientId) return "توزيع الدفعة على مشروع ليس لهذا العميل";
      if (!(num(a.amount) > 0)) return "مبلغ توزيع غير صحيح";
      earmarked[a.project] = (earmarked[a.project] || 0) + num(a.amount);
    }
    if (refunds.some(r => !(num(r.amount) > 0) || !revReason(r))) return "رد المبلغ يحتاج مبلغاً وسبباً";
    const back = refunds.reduce((t, r) => t + num(r.amount), 0);
    if (Object.values(earmarked).reduce((t, v) => t + v, 0) + back > amount + 0.01) return "الموزّع والمردود يتجاوزان مبلغ الدفعة";
    for (const a of applied) {
      if (!(num(a.amount) > 0) || all.claims?.[a.claim]?.project !== a.project) return "تسوية لا تطابق مستخلصاً لهذا المشروع";
      settled[a.project] = (settled[a.project] || 0) + num(a.amount);
    }
    for (const [projectId, value] of Object.entries(settled)) if (value > (earmarked[projectId] || 0) + 0.01) return "المسوّى على مستخلصات المشروع يتجاوز المخصص له من الدفعة";
    const keep = (before, after) => after.length >= before.length && before.every((x, i) => stableJson(x) === stableJson(after[i]));
    if (!keep(listOf(existing?.applied), applied) || !keep(listOf(existing?.refunds), refunds)) return "التسويات والمردودات المسجلة لا تُعدَّل ولا تُحذف";
    if (!existing && (applied.length || refunds.length)) return "الدفعة الجديدة لا تحمل تسويات";
  }
  if (col === "costs" && !existing && !record.rev) {
    // An expense voucher is always booked on a line of the project budget (labour, equipment or indirect); materials go through the warehouse.
    const line = (all.projects?.[record.project]?.budget?.res || []).find(l => l.id === record.resId);
    if (!line || line.cat === "material" || line.excluded) return "سند المصروف يُسجَّل على بند من بنود موازنة المشروع";
    if (line.cat !== record.cat) return "تصنيف المصروف لا يطابق بند الموازنة";
    if (!(num(record.amount) > 0)) return "مبلغ المصروف غير صحيح";
    if (!validDay(record.date) || record.date > dayLimit()) return "تاريخ المصروف غير صحيح";
  }
  return null;
}
function stockRuleError(col, record, existing, all) {
  const general = recordRuleError(col, record, existing, all);
  if (general) return general;
  if (col === "issues") return issueError(record, existing, all);
  if (col === "moves") return moveError(record, existing, all);
  if (col === "returns") return returnError(record, existing, all);
  if (col === "dlogs") return workLogError(record, existing, all);
  if (col === "mreqs" && record.date !== undefined && record.date !== existing?.date) {
    // the request date is chosen by the user; it may be in the past, never in the future (one day of slack for time zones)
    const limit = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(record.date)) || Number.isNaN(Date.parse(record.date)) || record.date > limit) return "تاريخ طلب المواد غير صحيح";
  }
  if (col === "mreqs" && existing) {
    // Only a new over-issue is refused: a request that was already over-issued before these rules can still be received and closed.
    const before = l => (existing.lines || []).find(x => (l.resId && x.resId === l.resId) || (!l.resId && x.itemId === l.itemId));
    const over = (record.lines || []).find(l => num(l.issued) > num(l.qty) + EPS && num(l.issued) > num(before(l)?.issued) + EPS);
    if (over) return `الكمية المصروفة تتجاوز المطلوب في طلب المواد: ${over.name || itemLabel(all, over.itemId)}`;
  }
  return null;
}
// One write at a time: validation reads the whole data set, so writes must not interleave.
let writeChain = Promise.resolve();
function serialized(task) {
  const run = writeChain.then(task, task);
  writeChain = run.catch(() => {});
  return run;
}
// ---- Reversals and returns (13 December 2026). Nothing is deleted: a reversal is a mirrored entry with its own
// number and a reason. These helpers tell whether a write carries one, so the permission "fin.reverse" is asked for.
const listOf = v => (Array.isArray(v) ? v : []);
function touchesReversal(col, record, existing) {
  if (col === "costs" || col === "spay") return !!record.rev || num(record.amount) < 0 || !!existing?.rev;
  if (col === "claims") {
    const before = listOf(existing?.payments), after = listOf(record.payments);
    return after.some((p, i) => (p?.rev || num(p?.amount) < 0) && stableJson(p) !== stableJson(before[i])) || before.some((p, i) => p?.rev && stableJson(p) !== stableJson(after[i]));
  }
  if (col === "grns") {
    const before = listOf(existing?.invoice?.payments), after = listOf(record.invoice?.payments);
    if (after.some((p, i) => (p?.rev || num(p?.amount) < 0) && stableJson(p) !== stableJson(before[i])) || before.some((p, i) => p?.rev && stableJson(p) !== stableJson(after[i]))) return true;
    return stableJson(listOf(existing?.returns)) !== stableJson(listOf(record.returns));
  }
  return false;
}
const revReason = rev => typeof rev?.note === "string" && rev.note.trim().length > 0;
function reversalError(col, record, existing, all) {
  if (col === "costs" && !existing && (record.rev || num(record.amount) < 0)) {
    const of = all.costs?.[record.rev?.of];
    if (!of || of.rev || !(num(of.amount) > 0)) return "سند المصروف المراد عكسه غير موجود";
    if (of.project !== record.project || (of.resId || "") !== (record.resId || "") || of.cat !== record.cat) return "قيد العكس لا يطابق سند المصروف الأصلي";
    if (!(num(record.amount) < 0)) return "مبلغ العكس غير صحيح";
    if (!revReason(record.rev)) return "اكتب سبب العكس";
    if (!validDay(record.date) || record.date > dayLimit()) return "تاريخ العكس غير صحيح";
    let reversed = -num(record.amount);
    for (const c of Object.values(all.costs || {})) if (c.rev?.of === of.id && c.id !== record.id) reversed -= num(c.amount);
    if (reversed > num(of.amount) + 0.01) return "المبلغ المعكوس يتجاوز مبلغ السند الأصلي";
  }
  if (col === "costs" && existing && (existing.rev || record.rev)) return "قيد العكس لا يُعدَّل";
  if (col === "spay" && (record.rev || num(record.amount) < 0)) {
    if (existing) return stableJson(existing) === stableJson(record) ? null : "قيد العكس لا يُعدَّل";
    const of = all.spay?.[record.rev?.of];
    if (!of || of.rev || of.status !== "paid" || !(num(of.amount) > 0)) return "سند الصرف المراد عكسه غير موجود";
    if (of.supplierId !== record.supplierId || (of.poId || "") !== (record.poId || "") || (of.grnId || "") !== (record.grnId || "")) return "قيد العكس لا يطابق سند الصرف الأصلي";
    if (!(num(record.amount) < 0) || record.status !== "paid") return "مبلغ العكس غير صحيح";
    if (!revReason(record.rev)) return "اكتب سبب العكس";
    let reversed = -num(record.amount);
    for (const x of Object.values(all.spay || {})) if (x.rev?.of === of.id && x.id !== record.id) reversed -= num(x.amount);
    if (reversed > num(of.amount) + 0.01) return "المبلغ المعكوس يتجاوز مبلغ السند الأصلي";
  }
  const payments = (before, after) => {
    // entries are only added; a negative entry reverses one earlier receipt or payment and never more than its amount
    if (after.length < before.length || !before.every((p, i) => stableJson(p) === stableJson(after[i]))) return before.some(p => p?.rev) || after.some(p => p?.rev) ? "قيود العكس لا تُعدَّل ولا تُحذف" : null;
    for (const p of after.slice(before.length)) {
      if (!p?.rev && !(num(p?.amount) < 0)) continue;
      const of = after[p.rev?.of];
      if (!(num(p.amount) < 0) || !of || of.rev || !(num(of.amount) > 0)) return "قيد العكس غير صحيح";
      if (!revReason(p.rev)) return "اكتب سبب العكس";
      const reversed = after.filter(x => x?.rev && x.rev.of === p.rev.of).reduce((t, x) => t - num(x.amount), 0);
      if (reversed > num(of.amount) + 0.01) return "المبلغ المعكوس يتجاوز مبلغ السند الأصلي";
    }
    return null;
  };
  if (col === "claims" && existing) { const e = payments(listOf(existing.payments), listOf(record.payments)); if (e) return e; }
  if (col === "grns" && existing) {
    const e = payments(listOf(existing.invoice?.payments), listOf(record.invoice?.payments)); if (e) return e;
    const before = listOf(existing.returns), after = listOf(record.returns);
    if (stableJson(before) !== stableJson(after)) {
      if (after.length !== before.length + 1 || !before.every((r, i) => stableJson(r) === stableJson(after[i]))) return "المردودات المسجلة لا تُعدَّل ولا تُحذف";
      const ret = after[after.length - 1];
      if (existing.status === "pgm") return "الاستلام لم يُعتمد بعد؛ لا يوجد رصيد لإرجاعه";
      if (!revReason(ret) || !ret.code) return "اكتب سبب المردود";
      if (!validDay(ret.date) || ret.date > dayLimit()) return "تاريخ المردود غير صحيح";
      if (!Array.isArray(ret.lines) || !ret.lines.length) return "أدخل كمية المردود";
      const need = {};
      for (const l of ret.lines) {
        const line = listOf(existing.lines)[l.li];
        if (!line || line.itemId !== l.itemId || !(num(l.qty) > 0)) return "بنود المردود لا تطابق إشعار الاستلام";
        const done = after.reduce((t, r) => t + listOf(r.lines).filter(x => x.li === l.li).reduce((a, x) => a + num(x.qty), 0), 0);
        if (done > num(line.qty) + EPS) return `كمية المردود أكبر من المستلم: ${itemLabel(all, l.itemId)}`;
        need[l.itemId] = (need[l.itemId] || 0) + num(l.qty);
      }
      const place = existing.place || "MAIN";
      for (const [itemId, qty] of Object.entries(need)) {
        const free = locBalance(all, place, itemId) - pendingOut(all, place, itemId) - (place.startsWith("P:") ? siteUsed(all, all.projects?.[place.slice(2)], itemId) : 0);
        if (qty > free + EPS) return `الرصيد المتاح لا يكفي لإرجاع ${itemLabel(all, itemId)} للمورد (المتاح ${fmtQty(Math.max(0, free))})`;
      }
    }
  }
  if (col === "moves" && record.kind === "preturn") {
    const grn = Object.values(all.grns || {}).find(g => g.code === record.ref);
    if (!grn || record.to !== "SUP" || record.from !== (grn.place || "MAIN")) return "حركة المردود لا تطابق إشعار الاستلام";
    const due = listOf(grn.returns).reduce((t, r) => t + listOf(r.lines).filter(l => l.itemId === record.itemId).reduce((a, l) => a + num(l.qty), 0), 0);
    let moved = 0;
    for (const m of Object.values(all.moves || {})) if (m.kind === "preturn" && m.ref === record.ref && m.itemId === record.itemId && m.id !== record.id) moved += num(m.qty);
    if (moved + num(record.qty) > due + EPS) return "سبق تسجيل حركة هذا المردود؛ لا تُكرر الحركة";
  }
  return null;
}
function canWriteCollection(col, record, user, perms, base, existing, all) {
  if (col === "team") return perms.has("admin.users");
  if (col === "meta") return canWriteMeta(record.id, perms);
  if (col === "audit") return false;
  if (col === "projects") {
    // A new project does not exist yet, so it cannot be "visible"; creation is its own permission and
    // may only start the cycle (lead or opportunity), never jump to a later stage.
    // Archived projects (finished projects of earlier years, loaded from the company's sheets) are the one exception:
    // they are created closed, by whoever may import data and see all projects and their money, and stay closed.
    const importer = perms.has("data.import") && perms.has("projects.all") && perms.has("projects.create") && perms.has("see.money");
    const archOK = r => !!r.arch && typeof r.arch === "object" && !Array.isArray(r.arch) && r.stage === "closed" && Array.isArray(r.arch.lines) && r.arch.lines.length <= 200 && !r.contract && !r.setup && !r.plan;
    if (record.arch || existing?.arch) return importer && archOK(record) && (!existing || !!existing.arch);
    if (!existing) return perms.has("projects.create") && ["lead", "study"].includes(record.stage);
    if (!canSeeProject(existing, user, perms, base)) return false;
    if (perms.has("projects.all")) return true;
    if (existing.setup?.engineerId === user.id && record.setup?.engineerId === user.id) return true;
    // Store and other roles may only append to the activity log of a project they can see.
    return isLogOnlyChange(existing, record);
  }
  const projectIds = new Set([...recordProjectIds(col, record, all), ...recordProjectIds(col, existing || {}, all)]);
  const seesProject = projectId => canSeeProject(all.projects?.[projectId], user, perms, base);
  if (col === "moves" ? (projectIds.size > 0 && ![...projectIds].some(seesProject)) : [...projectIds].some(projectId => !seesProject(projectId))) return false;
  if (col === "clients") return perms.has("clients.manage");
  if (col === "items") return perms.has("items.manage");
  if (col === "suppliers") return perms.has("suppliers.manage");
  if (col === "templates") return perms.has("templates.manage");
  if (col === "mreqs") {
    if (base === "eng") {
      if (!existing) return record.status === "pgm" && record.by === user.id;
      return existing.by === user.id && ["partial", "issued", "done"].includes(record.status)
        && (record.lines || []).every(line => Number(line.received || 0) <= Number(line.qty || 0));
    }
    if (base === "store") return !!existing && ["approved", "partial"].includes(existing.status) && ["partial", "issued"].includes(record.status);
    if (base !== "pgm" && base !== "gm") return false;
    // Approving or refusing a waiting request belongs to the approvers of the "mreq" step: the general manager,
    // unless the approvals matrix was saved after 12 December 2026 with other roles for that step.
    const waiting = existing ? existing.status === "pgm" : false;
    if (waiting && record.status !== "pgm" && record.status !== "cancelled") {
      const matrix = all.meta?.matrix || {};
      const steps = matrix.mreqPgm && Array.isArray(matrix.steps?.mreq) && matrix.steps.mreq.length ? matrix.steps.mreq : ["pgm"];
      return steps.includes(base) || steps.includes(user.role);
    }
    if (!existing && record.status !== "pgm") return false; // a new request always waits for approval
    return true;
  }
  if (col === "issues") {
    // The storekeeper issues the note; it takes effect on the stock only when the site confirms the receipt, so he
    // never closes a note himself (28 December 2026).
    if (base === "store") return !existing && record.status === "sent";
    // Receipt on the site is confirmed by the project's engineer, or by the projects manager on his behalf.
    if (base === "eng" || base === "pgm") return !!existing && existing.status === "sent" && record.status === "received" && record.receivedBy === user.id;
    return false;
  }
  if (col === "prs") return perms.has("view.purchasing");
  if (col === "grns") return perms.has("view.purchasing") && (!touchesReversal(col, record, existing) || (perms.has("fin.reverse") && perms.has("see.money")));
  if (col === "returns") {
    if (base === "eng") return !existing && record.status === "pending" && record.by === user.id;
    return base === "store" && !!existing && existing.status === "pending" && record.status === "received";
  }
  if (col === "dlogs") {
    if (base === "eng") return !existing && record.by === user.id;
    return base === "pgm" || base === "gm";
  }
  if (col === "overruns") {
    // A substitute item for a budget line (kind "alt") is requested by the engineer, the storekeeper or the projects
    // manager and decided by the general manager alone; other overruns go through the projects manager first.
    if (record.kind === "alt" || existing?.kind === "alt") {
      if (existing) return base === "gm" && existing.kind === "alt" && record.kind === "alt";
      if (base === "gm") return true;
      return ["eng", "store", "pgm"].includes(base) && record.status === "gm" && record.by === user.id;
    }
    if (base === "eng") return !existing && record.status === "pgm" && record.by === user.id;
    return base === "pgm" || base === "gm";
  }
  if (col === "claims" || col === "costs" || col === "spay") return perms.has("see.money") && perms.has("view.finance") && (!touchesReversal(col, record, existing) || perms.has("fin.reverse"));
  // Payments on account from clients are recorded, distributed and settled by finance only.
  if (col === "cpay") return base === "fin" && perms.has("see.money") && perms.has("view.finance");
  if (col === "sales") return canWriteSale(record, user, perms, existing, all);
  if (col === "moves") {
    if (record.kind === "sale" || existing?.kind === "sale") return canWriteSaleMove(record, existing, perms, all);
    if (record.kind === "sale_return" || existing?.kind === "sale_return") return canWriteSaleReturnMove(record, existing, perms, all);
    if (record.kind === "preturn" || existing?.kind === "preturn") return !existing && perms.has("fin.reverse") && perms.has("see.money") && perms.has("view.stock");
    if (!perms.has("view.stock")) return false;
    if (base === "eng") {
      // The receiving engineer confirms an issue from the main warehouse or a transfer from another site:
      // the move must mirror an open issue addressed to a project of theirs, line for line.
      if (!["issue", "transfer"].includes(record.kind)) return false;
      return Object.values(all.issues || {}).some(issue => issue.status === "sent" && issue.code === record.ref
        && seesProject(issue.project) && all.projects?.[issue.project]?.setup?.engineerId === user.id
        && record.to === `P:${issue.project}` && record.from === (issue.from || "MAIN")
        && (issue.lines || []).some(line => line.itemId === record.itemId && Number(line.qty) === Number(record.qty)));
    }
    if (record.kind === "return" && base === "store") {
      return Object.values(all.returns || {}).some(ret => ret.project && `P:${ret.project}` === record.from
        && ret.code === record.ref && ret.status === "pending"
        && (ret.lines || []).some(line => line.itemId === record.itemId && Number(line.qty) === Number(record.qty)));
    }
    // An issue or a transfer moves the stock on the receipt of the site: besides the project's engineer (above), only
    // the projects manager records it on his behalf. The storekeeper who issued the note does not.
    if (["issue", "transfer"].includes(record.kind)) return base === "pgm";
    if (record.kind === "wh") return ["store", "fin", "gm"].includes(base);
    return ["store", "pgm", "fin", "gm", "admin"].includes(base)
      && ["return", "grn", "site", "adj", "open"].includes(record.kind);
  }
  if (col === "ftasks") return perms.has("tasks.assign") || record.by === user.id || record.assignee === user.id;
  if (col === "approvals") return canManageApprovals(perms) && /^[a-f0-9]{32}$/.test(String(record.id)) && !!record.project && (!existing || existing.project === record.project);
  return false;
}
function canDeleteCollection(col, record, user, perms, base) {
  if (col === "team") return perms.has("admin.users") && record.id !== user.id;
  if (col === "dlogs") {
    const age = record.date ? Date.now() - new Date(`${record.date}T00:00:00Z`).getTime() : Infinity;
    return base === "eng" && record.by === user.id && age >= 0 && age <= 3 * 24 * 60 * 60 * 1000;
  }
  if (col === "ftasks") return perms.has("tasks.assign") || record.by === user.id || record.assignee === user.id;
  if (["items", "templates", "suppliers", "meta", "audit"].includes(col)) return false;
  if (col === "projects" && record.arch) return perms.has("admin.org") && perms.has("projects.all"); // an archived project can be removed and imported again
  return !!record.demo && perms.has("admin.demo");
}
async function appendAudit(user, action, collection, id, record) {
  if (collection === "audit") return;
  const date = new Date().toISOString().slice(0, 10);
  const entry = {
    t: new Date().toISOString(), u: user.id, n: user.display_name,
    a: action, c: collection, id,
    l: record?.code || record?.poNo || record?.invoiceNo || record?.name || record?.title || record?.label || id,
    f: [],
  };
  const auditId = `${date}_${user.id}`;
  await pool.query(
    `INSERT INTO npi_records(collection,id,data) VALUES('audit',$1,$2::jsonb)
     ON CONFLICT(collection,id) DO UPDATE SET
       data=jsonb_set(npi_records.data,'{e}',COALESCE(npi_records.data->'e','[]'::jsonb)||$3::jsonb,true),
       updated_at=now()`,
    [auditId, JSON.stringify({ id: auditId, d: date, u: user.id, e: [entry] }), JSON.stringify([entry])],
  );
}
async function currentRecordMap() {
  // collections whose name starts with "_" (files, document stamps) are internal and never part of the application data
  const { rows } = await pool.query("SELECT collection,id,data FROM npi_records WHERE left(collection,1)<>'_'");
  const all = Object.fromEntries(COLLECTIONS.map(c => [c, {}]));
  for (const row of rows) if (all[row.collection]) all[row.collection][row.id] = { ...row.data, id: row.id };
  return all;
}
async function persistUserRecord(id, input, user, isNew = false, req) {
  const username = String(input.username || "").trim().toLowerCase();
  if (!usernameOK(username)) fail(400, "اسم المستخدم غير صالح");
  if (id === user.id && input.role && input.role !== user.role) fail(403, "لا يمكنك تغيير دور حسابك");
  const password = input.password;
  const data = { ...input, id, username };
  delete data.password;
  delete data.passHash;
  delete data.salt;
  let auth = await pool.query("SELECT id,must_change FROM npi_users WHERE id=$1", [id]);
  if (isNew && !password) fail(400, "كلمة المرور المؤقتة مطلوبة");
  const pass = password ? await createPassword(password) : null;
  if (isNew) {
    if (!pass) fail(400, "كلمة المرور المؤقتة مطلوبة");
    await pool.query(
      "INSERT INTO npi_users(id,username,display_name,role,active,must_change,pw_algo,pw_salt,pw_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [id, username, data.name || "", data.role || "eng", data.active !== false, password ? data.mustChange !== false : true, pass.algo, pass.salt, pass.hash],
    );
  } else if (auth.rows.length) {
    if (data.active === false || !await permissionsFor({ ...user, role: data.role || user.role }).then(x => x.perms.has("admin.users"))) await ensureAnotherAdmin(id);
    if (pass) {
      await pool.query(
        "UPDATE npi_users SET username=$1,display_name=$2,role=$3,active=$4,must_change=$5,pw_algo=$6,pw_salt=$7,pw_hash=$8 WHERE id=$9",
        [username, data.name || "", data.role || "eng", data.active !== false, data.mustChange !== false, pass.algo, pass.salt, pass.hash, id],
      );
    } else {
      await pool.query(
        "UPDATE npi_users SET username=$1,display_name=$2,role=$3,active=$4,must_change=$5 WHERE id=$6",
        [username, data.name || "", data.role || "eng", data.active !== false, data.mustChange === undefined ? auth.rows[0].must_change : data.mustChange === true, id],
      );
    }
  } else {
    fail(400, "لا يوجد حساب مرتبط بهذا المستخدم");
  }
  if (pass) {
    const currentToken = cookieMap(req).npi_session;
    const currentHash = currentToken ? crypto.createHash("sha256").update(currentToken).digest("hex") : "";
    await pool.query("DELETE FROM npi_sessions WHERE user_id=$1 AND ($2='' OR token_hash<>$2)", [id, id === user.id ? currentHash : ""]);
  }
  if (data.active === false) await pool.query("DELETE FROM npi_sessions WHERE user_id=$1", [id]);
  return cleanSecrets(data);
}
function requireSetupOwner(req) {
  // Preserve the previously supported secret name without accepting body tokens.
  const expected = process.env.BOOTSTRAP_OWNER_TOKEN ?? process.env.NPI_SETUP_TOKEN;
  // Fail closed if the owner has not configured a sufficiently long secret.
  if (typeof expected !== "string" || expected.trim().length < 32 || expected.length > 512) {
    fail(503, "تهيئة النظام مقفلة. يجب على مالك النظام ضبط رمز التهيئة السري أولاً.");
  }
  const supplied = req.headers["x-npi-setup-token"];
  if (typeof supplied !== "string" || supplied.length < 32 || supplied.length > 512) {
    fail(403, "رمز تهيئة المالك غير صحيح");
  }
  const digest = value => crypto.createHash("sha256").update(value).digest();
  if (!crypto.timingSafeEqual(digest(supplied), digest(expected))) {
    fail(403, "رمز تهيئة المالك غير صحيح");
  }
}
async function bootstrap(req, res) {
  checkOrigin(req);
  if (await hasSetup()) fail(409, "النظام مهيأ بالفعل");
  requireSetupOwner(req);
  // Authenticate before accepting a potentially large browser snapshot.
  const body = await readBody(req);
  const name = String(body.name || "").trim();
  const username = String(body.username || "").trim().toLowerCase();
  validatePassword(body.password);
  if (!name || !usernameOK(username)) fail(400, "الاسم أو اسم المستخدم غير صالح");
  const imported = body.importData;
  if (imported != null && (typeof imported !== "object" || Array.isArray(imported))) fail(400, "ملف البيانات غير صالح");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(814209731)");
    const usersNow = await client.query("SELECT 1 FROM npi_users LIMIT 1");
    if (usersNow.rowCount) fail(409, "النظام مهيأ بالفعل");
    const data = imported || {};
    const members = Object.entries(data.team || {}).filter(([, m]) => m && typeof m === "object");
    let adminMember = members.find(([, m]) => String(m.username || "").toLowerCase() === username);
    const adminId = adminMember && cleanId(adminMember[1].id) ? adminMember[1].id : crypto.randomUUID();
    const preparedAdminPassword = await createPassword(body.password);
    for (const col of COLLECTIONS) {
      if (col === "team" || col === "audit" || !data[col] || typeof data[col] !== "object" || Array.isArray(data[col])) continue;
      const entries = Object.entries(data[col]);
      if (entries.length > 20000) fail(413, "عدد السجلات أكبر من المسموح");
      for (const [id, value] of entries) {
        if (!cleanId(id) || !value || typeof value !== "object" || Array.isArray(value)) continue;
        await client.query(
          "INSERT INTO npi_records(collection,id,data) VALUES($1,$2,$3::jsonb) ON CONFLICT(collection,id) DO NOTHING",
          [col, id, JSON.stringify(cleanSecrets({ ...value, id }))],
        );
      }
    }
    for (const [id0, member] of members) {
      const id = cleanId(member.id || id0) ? (member.id || id0) : crypto.randomUUID();
      const memberUsername = String(member.username || "").trim().toLowerCase();
      if (!usernameOK(memberUsername)) continue;
      const isAdmin = id === adminId || memberUsername === username;
      const authPassword = isAdmin ? preparedAdminPassword : null;
      const active = member.active !== false || isAdmin;
      if (isAdmin) {
        const profile = { ...cleanSecrets(member), id, name, username, role: "gm", active: true, mustChange: false };
        await client.query(
          "INSERT INTO npi_users(id,username,display_name,role,active,must_change,pw_algo,pw_salt,pw_hash) VALUES($1,$2,$3,'gm',true,false,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET username=EXCLUDED.username,display_name=EXCLUDED.display_name,role='gm',active=true,must_change=false,pw_algo=EXCLUDED.pw_algo,pw_salt=EXCLUDED.pw_salt,pw_hash=EXCLUDED.pw_hash",
          [id, username, name, authPassword.algo, authPassword.salt, authPassword.hash],
        );
        await client.query("INSERT INTO npi_records(collection,id,data) VALUES('team',$1,$2::jsonb)", [id, JSON.stringify(profile)]);
      } else {
        const legacy = member.passHash && member.salt ? { algo: "legacy-sha256", salt: String(member.salt), hash: String(member.passHash) } : { algo: "disabled", salt: "", hash: "" };
        const safe = cleanSecrets({ ...member, id, active: active && legacy.algo !== "disabled" });
        await client.query(
          "INSERT INTO npi_users(id,username,display_name,role,active,must_change,pw_algo,pw_salt,pw_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING",
          [id, memberUsername, member.name || "", member.role || "eng", active && legacy.algo !== "disabled", !!member.mustChange, legacy.algo, legacy.salt, legacy.hash],
        );
        await client.query("INSERT INTO npi_records(collection,id,data) VALUES('team',$1,$2::jsonb) ON CONFLICT(collection,id) DO NOTHING", [id, JSON.stringify(safe)]);
      }
    }
    if (!members.some(([, m]) => String(m.username || "").toLowerCase() === username)) {
      const profile = { id: adminId, name, username, role: "gm", active: true, mustChange: false, createdAt: new Date().toISOString() };
      await client.query(
        "INSERT INTO npi_users(id,username,display_name,role,active,must_change,pw_algo,pw_salt,pw_hash) VALUES($1,$2,$3,'gm',true,false,$4,$5,$6)",
        [adminId, username, name, preparedAdminPassword.algo, preparedAdminPassword.salt, preparedAdminPassword.hash],
      );
      await client.query("INSERT INTO npi_records(collection,id,data) VALUES('team',$1,$2::jsonb)", [adminId, JSON.stringify(profile)]);
    }
    if (data.audit && typeof data.audit === "object") {
      for (const [id, record] of Object.entries(data.audit)) {
        if (cleanId(id) && record && typeof record === "object") {
          await client.query("INSERT INTO npi_records(collection,id,data) VALUES('audit',$1,$2::jsonb) ON CONFLICT DO NOTHING", [id, JSON.stringify(cleanSecrets(record))]);
        }
      }
    }
    await client.query("COMMIT");
    await healNegativeStock().catch(error => console.error("[stock] negative-balance correction failed", error));
    await startSession(req, res, adminId);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
/* ---------- Document stamps (QR) and client approval links: public, read-only pages ---------- */
/* QR code (ISO 18004), byte mode, error-correction levels L and M, versions 1-40. Returns {n, m} where m[y][x] is 1 for a dark module. */
function qrMatrix(text,lvl){
  const ECC={L:[7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],M:[10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28]};
  const BLK={L:[1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],M:[1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49]};
  lvl=lvl==='L'?'L':'M';const data=[...new TextEncoder().encode(String(text))];
  const raw=v=>{let r=(16*v+128)*v+64;if(v>=2){const a=Math.floor(v/7)+2;r-=(25*a-10)*a-55;if(v>=7)r-=36}return r};
  const cap=v=>Math.floor(raw(v)/8)-ECC[lvl][v-1]*BLK[lvl][v-1];
  let v=1;for(;v<=40;v++){if(4+(v<10?8:16)+data.length*8<=cap(v)*8)break}if(v>40)throw new Error('qr: too long');
  const bits=[];const put=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1)};
  put(4,4);put(data.length,v<10?8:16);data.forEach(b=>put(b,8));const total=cap(v)*8;put(0,Math.min(4,total-bits.length));while(bits.length%8)bits.push(0);
  for(let pad=0xEC;bits.length<total;pad^=0xEC^0x11)put(pad,8);
  const cw=[];for(let i=0;i<bits.length;i+=8)cw.push(bits.slice(i,i+8).reduce((a,b)=>a<<1|b,0));
  const mul=(x,y)=>{let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x}return z&255};
  const el=ECC[lvl][v-1],nb=BLK[lvl][v-1],rawCw=Math.floor(raw(v)/8),short=nb-rawCw%nb,sl=Math.floor(rawCw/nb);
  const gen=[];for(let i=0;i<el-1;i++)gen.push(0);gen.push(1);let root=1;for(let i=0;i<el;i++){for(let j=0;j<el;j++){gen[j]=mul(gen[j],root);if(j+1<el)gen[j]^=gen[j+1]}root=mul(root,2)}
  const blocks=[];for(let i=0,k=0;i<nb;i++){const d=cw.slice(k,k+sl-el+(i<short?0:1));k+=d.length;const rem=gen.map(()=>0);d.forEach(b=>{const f=b^rem.shift();rem.push(0);gen.forEach((g,j)=>rem[j]^=mul(g,f))});blocks.push({d,e:rem})}
  const out=[];for(let i=0;i<=sl-el;i++)blocks.forEach((b,j)=>{if(i<b.d.length&&(i!==sl-el||j>=short))out.push(b.d[i])});for(let i=0;i<el;i++)blocks.forEach(b=>out.push(b.e[i]));
  const n=v*4+17;const build=mask=>{const m=[],fn=[];for(let i=0;i<n;i++){m.push(new Array(n).fill(0));fn.push(new Array(n).fill(0))}
    const set=(x,y,d)=>{m[y][x]=d?1:0;fn[y][x]=1};
    for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
    const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;if(x>=0&&x<n&&y>=0&&y<n)set(x,y,d!==2&&d!==4)}};
    finder(3,3);finder(n-4,3);finder(3,n-4);
    const al=[];if(v>1){const na=Math.floor(v/7)+2,step=v===32?26:Math.ceil((v*4+4)/(na*2-2))*2;al.push(6);for(let p=n-7;al.length<na;p-=step)al.splice(1,0,p)}
    al.forEach((ay,i)=>al.forEach((ax,j)=>{if((i===0&&j===0)||(i===0&&j===al.length-1)||(i===al.length-1&&j===0))return;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ax+dx,ay+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}));
    const fd=(lvl==='L'?1:0)<<3|mask;let rem=fd;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);const fb=(fd<<10|rem)^0x5412;const bit=i=>(fb>>>i)&1;
    for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
    for(let i=0;i<8;i++)set(n-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,n-15+i,bit(i));set(8,n-8,1);
    if(v>=7){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1F25);const vb=v<<12|r;for(let i=0;i<18;i++){const b=(vb>>>i)&1,a=n-11+i%3,c=Math.floor(i/3);set(a,c,b);set(c,a,b)}}
    let k=0;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<n;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?n-1-vert:vert;if(!fn[y][x]&&k<out.length*8){m[y][x]=(out[k>>>3]>>>(7-(k&7)))&1;k++}}}
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){if(fn[y][x])continue;const inv=[(x+y)%2===0,y%2===0,x%3===0,(x+y)%3===0,(Math.floor(x/3)+Math.floor(y/2))%2===0,x*y%2+x*y%3===0,(x*y%2+x*y%3)%2===0,((x+y)%2+x*y%3)%2===0][mask];if(inv)m[y][x]^=1}
    return m};
  const penalty=m=>{let p=0,dark=0;const line=get=>{let run=0,col=-1,hist=0;for(let i=0;i<n;i++){const c=get(i);if(c===col){run++;if(run===5)p+=3;else if(run>5)p++}else{col=c;run=1}hist=((hist<<1)|c)&0x7FF;if(i>=10&&(hist===0x05D||hist===0x5D0))p+=40}};
    for(let y=0;y<n;y++){line(x=>m[y][x]);line(x=>m[x][y]);for(let x=0;x<n;x++){dark+=m[y][x];if(x<n-1&&y<n-1&&m[y][x]===m[y][x+1]&&m[y][x]===m[y+1][x]&&m[y][x]===m[y+1][x+1])p+=3}}
    return p+Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10};
  let best=null,bp=Infinity;for(let mask=0;mask<8;mask++){const m=build(mask),p=penalty(m);if(p<bp){bp=p;best=m}}
  return{n,m:best,v};
}
function qrSvg(text, size = 132) {
  const q = qrMatrix(text, "M");
  let d = "";
  for (let r = 0; r < q.n; r++) for (let c = 0; c < q.n; c++) if (q.m[r][c]) d += `M${c + 2} ${r + 2}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${q.n + 4} ${q.n + 4}" width="${size}" height="${size}" role="img" aria-label="QR"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0E1A2A"/></svg>`;
}
const h = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cut = (v, n = 200) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, n);
const pubTime = iso => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return String(iso).replace(/-/g, "/");
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}`;
};
// What a page may show is a snapshot composed by the application when the document was issued; it is cleaned and size-limited here.
function cleanView(v) {
  const src = v && typeof v === "object" ? v : {};
  const pairs = (list, n) => (Array.isArray(list) ? list : []).slice(0, n).filter(r => Array.isArray(r)).map(r => [cut(r[0], 80), cut(r[1], 300)]);
  const marks = s => (["ok", "wait", "no", "review"].includes(s) ? s : "wait");
  const out = {
    title: cut(src.title, 160), kind: cut(src.kind, 40), ref: cut(src.ref, 200), project: cut(src.project, 160), ask: cut(src.ask, 200),
    rows: pairs(src.rows, 24), totals: pairs(src.totals, 12), next: cut(src.next, 240),
    signers: (Array.isArray(src.signers) ? src.signers : []).slice(0, 20).map(s => ({ t: cut(s?.t, 80), n: cut(s?.n, 120), at: cut(s?.at, 40), s: marks(s?.s) })),
    trail: (Array.isArray(src.trail) ? src.trail : []).slice(0, 80).map(s => ({ w: cut(s?.w, 160), n: cut(s?.n, 120), at: cut(s?.at, 40), s: marks(s?.s) })),
    sections: (Array.isArray(src.sections) ? src.sections : []).slice(0, 60).map(s => ({ h: cut(s?.h, 160), t: cut(s?.t, 6000) })),
  };
  if (src.lines && Array.isArray(src.lines.cols) && Array.isArray(src.lines.rows)) {
    const cols = src.lines.cols.slice(0, 8).map(c => cut(c, 60));
    out.lines = { cols, rows: src.lines.rows.slice(0, 200).filter(Array.isArray).map(r => cols.map((_, i) => cut(r[i], 200))) };
  }
  if (JSON.stringify(out).length > 220000) fail(413, "بيانات المستند أكبر من المسموح");
  if (!out.title) fail(400, "عنوان المستند مطلوب");
  return out;
}
async function companyName() {
  const { rows } = await pool.query("SELECT data->>'nameAr' AS n FROM npi_records WHERE collection='meta' AND id='company'");
  return rows[0]?.n || "NPI";
}
const MARK = { ok: ["✓", "ok"], wait: ["…", "wait"], no: ["✗", "no"], review: ["↺", "wait"] };
function viewHtml(v) {
  const table = (cols, rows) => `<div class="tw"><table><thead><tr>${cols.map(c => `<th>${h(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${h(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const steps = (list, key) => `<ol class="steps">${list.map(s => `<li class="${MARK[s.s][1]}"><span class="mk">${MARK[s.s][0]}</span><div><b>${h(s[key])}</b>${s.n && key !== "n" ? `<span>${h(s.n)}</span>` : ""}${s.at ? `<time>${h(pubTime(s.at))}</time>` : s.s === "wait" ? "<time>بانتظار الإجراء</time>" : ""}</div></li>`).join("")}</ol>`;
  return `${v.rows.length ? `<dl>${v.rows.map(r => `<dt>${h(r[0])}</dt><dd>${h(r[1])}</dd>`).join("")}</dl>` : ""}
${v.lines?.rows?.length ? table(v.lines.cols, v.lines.rows) : ""}
${v.totals.length ? `<dl class="tot">${v.totals.map(r => `<dt>${h(r[0])}</dt><dd>${h(r[1])}</dd>`).join("")}</dl>` : ""}
${v.sections.length ? `<details><summary>نص المستند كاملاً (${v.sections.length} بند)</summary>${v.sections.map(s => `<h3>${h(s.h)}</h3><p class="pre">${h(s.t)}</p>`).join("")}</details>` : ""}
${v.signers.length ? `<h2>اعتمادات هذا المستند</h2>${steps(v.signers, "t")}` : ""}
${v.trail.length ? `<h2>تسلسل اعتمادات المشروع</h2>${steps(v.trail, "w")}` : ""}
${v.next ? `<p class="next">${h(v.next)}</p>` : ""}`;
}
function sendPage(res, status, title, body) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${h(title)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#F3F5F8;color:#152235;font:15px/1.7 "Segoe UI",Tahoma,Arial,sans-serif}
main{max-width:760px;margin:0 auto;padding:18px 14px 40px}header{display:flex;align-items:center;gap:10px;margin-bottom:14px}header b{font-size:17px}header span{color:#6B7686;font-size:13px}
.card{background:#fff;border:1px solid #D7DDE5;border-radius:12px;padding:18px;margin-bottom:14px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px}h3{font-size:14px;margin:14px 0 2px}
.badge{display:inline-block;padding:3px 12px;border-radius:99px;font-size:13px;font-weight:600}.badge.ok{background:#E3F4EA;color:#17603A}.badge.no{background:#FBE6E4;color:#9B2C22}.badge.wait{background:#FFF1D6;color:#8A5A00}
dl{display:grid;grid-template-columns:minmax(110px,34%) 1fr;gap:0;margin:12px 0;border:1px solid #D7DDE5;border-radius:8px;overflow:hidden}dt,dd{margin:0;padding:7px 10px;border-bottom:1px solid #E6EAF0}dt{background:#F6F8FA;color:#5D6B7E;font-size:13.5px}dl>:nth-last-child(-n+2){border-bottom:0}dl.tot dd{font-weight:600;text-align:left;direction:ltr}
.tw{overflow-x:auto;margin:12px 0}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #D7DDE5;padding:6px 8px;text-align:right;vertical-align:top}th{background:#EEF1F5}
.steps{list-style:none;margin:0;padding:0}.steps li{display:flex;gap:10px;padding:8px 0;border-bottom:1px dashed #D7DDE5}.steps li:last-child{border-bottom:0}.steps .mk{flex:none;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:700;background:#FFF1D6;color:#8A5A00}.steps li.ok .mk{background:#E3F4EA;color:#17603A}.steps li.no .mk{background:#FBE6E4;color:#9B2C22}.steps b{display:block;font-weight:600}.steps span{display:block;color:#3A4658;font-size:13.5px}.steps time{display:block;color:#6B7686;font-size:12.5px;direction:ltr;text-align:right}
.next{background:#EAF2FB;border-radius:8px;padding:9px 12px;font-weight:600}.pre{white-space:pre-wrap;margin:0}.muted{color:#6B7686;font-size:13px}.warn{background:#FFF1D6;border-radius:8px;padding:9px 12px}
details{margin:12px 0;border:1px solid #D7DDE5;border-radius:8px;padding:8px 12px}summary{cursor:pointer;font-weight:600}
label{display:block;font-weight:600;margin:12px 0 4px}input[type=text],textarea{width:100%;font:inherit;padding:9px 10px;border:1px solid #9AA5B4;border-radius:8px;background:#fff}textarea{min-height:84px}
.btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}button{font:inherit;font-weight:700;border:0;border-radius:9px;padding:11px 18px;cursor:pointer;color:#fff;flex:1;min-width:150px}button.ok{background:#1E7B4A}button.no{background:#B3261E}button.rev{background:#3A5F8A}
.qr{display:flex;gap:14px;align-items:center;flex-wrap:wrap}.qr svg{border:1px solid #D7DDE5;border-radius:8px}
@media print{body{background:#fff}.card{border:0;padding:0}.btns,form{display:none}}
</style></head><body><main>${body}</main></body></html>`;
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(html), "Cache-Control": "no-store",
    // same-origin: the link (which holds the client's code) is never sent to another site, and the browser still sends Origin with the form
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Robots-Tag": "noindex, nofollow", "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  res.end(html);
}
const pubHits = new Map();
function pubAllow(req, max) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim() || "?";
  const now = Date.now();
  const list = (pubHits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (list.length >= max) return false;
  list.push(now); pubHits.set(ip, list);
  if (pubHits.size > 5000) for (const [k, v] of pubHits) if (!v.some(t => now - t < 10 * 60 * 1000)) pubHits.delete(k);
  return true;
}
const publicBase = req => {
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() || (req.socket.encrypted ? "https" : "http");
  return `${proto}://${req.headers["x-forwarded-host"] || req.headers.host}`;
};
const pageHead = name => `<header><b>${h(name)}</b><span>نظام إدارة المشاريع</span></header>`;
const notFoundPage = (res, name, text) => sendPage(res, 404, "غير موجود", `${pageHead(name)}<div class="card"><h1>${h(text)}</h1><p class="muted">تأكد من الرابط أو امسح الرمز من المستند الأصلي مرة أخرى.</p></div>`);

async function saveStamp(req, res, user) {
  checkOrigin(req);
  const body = await readBody(req, 512 * 1024);
  const view = cleanView(body);
  const { perms, base } = await permissionsFor(user);
  if (view.project) {
    const { rows } = await pool.query("SELECT data FROM npi_records WHERE collection='projects' AND id=$1", [view.project]);
    if (!rows[0] || !canSeeProject({ ...rows[0].data, id: view.project }, user, perms, base)) fail(403, "لا تملك صلاحية هذا المشروع");
  }
  const hash = crypto.createHash("sha256").update(stableJson({ kind: view.kind, ref: view.ref, title: view.title, rows: view.rows, signers: view.signers })).digest("hex");
  const now = new Date().toISOString();
  return serialized(async () => {
    const found = await pool.query("SELECT id,data FROM npi_records WHERE collection='_stamp' AND data->>'hash'=$1 LIMIT 1", [hash]);
    if (found.rows[0]) {
      const d = found.rows[0].data;
      const next = { ...d, view: { ...d.view, trail: view.trail, next: view.next }, prints: (Number(d.prints) || 1) + 1, lastAt: now, lastBy: user.display_name };
      await pool.query("UPDATE npi_records SET data=$2::jsonb,updated_at=now() WHERE collection='_stamp' AND id=$1", [found.rows[0].id, JSON.stringify(next)]);
      return send(res, 200, { id: found.rows[0].id });
    }
    const id = BigInt("0x" + crypto.randomBytes(8).toString("hex")).toString(36).padStart(13, "0").slice(-10);
    const doc = { hash, kind: view.kind, ref: view.ref, project: view.project, view, by: user.id, byName: user.display_name, at: now, prints: 1, lastAt: now, lastBy: user.display_name };
    await pool.query("INSERT INTO npi_records(collection,id,data) VALUES('_stamp',$1,$2::jsonb)", [id, JSON.stringify(doc)]);
    return send(res, 200, { id });
  });
}
async function stampPage(req, res, url) {
  const name = await companyName();
  let id = "";
  try { id = decodeURIComponent(url.pathname.slice(3)); } catch { id = ""; }
  if (!/^[a-z0-9]{10}$/.test(id) || !pubAllow(req, 240)) return notFoundPage(res, name, "المستند غير موجود في النظام");
  const { rows } = await pool.query("SELECT data FROM npi_records WHERE collection='_stamp' AND id=$1", [id]);
  if (!rows[0]) return notFoundPage(res, name, "المستند غير موجود في النظام");
  const d = rows[0].data;
  const newer = await pool.query("SELECT id, data->>'at' AS at FROM npi_records WHERE collection='_stamp' AND data->>'ref'=$1 AND data->>'kind'=$2 AND data->>'at'>$3 ORDER BY data->>'at' DESC LIMIT 1", [d.ref || "", d.kind || "", d.at || ""]);
  const serial = "NPI-" + id.toUpperCase().replace(/(.{5})(?=.)/g, "$1-");
  sendPage(res, 200, d.view.title, `${pageHead(name)}<div class="card"><span class="badge ok">✓ مستند صادر من النظام</span><h1 style="margin-top:10px">${h(d.view.title)}</h1><p class="muted">الرقم التسلسلي ${h(serial)} • صدر في ${h(pubTime(d.at))} بواسطة ${h(d.byName || "")}${Number(d.prints) > 1 ? ` • أُعيد إصداره ${Number(d.prints) - 1} مرة، آخرها ${h(pubTime(d.lastAt))}` : ""}</p>
${newer.rows[0] ? `<p class="warn">صدرت نسخة أحدث من هذا المستند في ${h(pubTime(newer.rows[0].at))}، وقد تكون الاعتمادات تغيّرت بعد هذه النسخة. <a href="/v/${h(newer.rows[0].id)}">عرض الأحدث</a></p>` : ""}
${viewHtml(d.view)}</div><p class="muted">تعرض هذه الصفحة بيانات المستند كما كانت وقت إصداره. طابق الرقم التسلسلي مع المطبوع على المستند.</p>`);
}
const DECISION = { accept: ["accepted", "قبول", "ok"], reject: ["rejected", "عدم قبول", "no"], review: ["review", "طلب مراجعة", "wait"] };
const decisionOf = status => Object.values(DECISION).find(x => x[0] === status);
async function clientPage(req, res, url) {
  const name = await companyName();
  let id = "";
  try { id = decodeURIComponent(url.pathname.slice(3)); } catch { id = ""; }
  if (!/^[a-f0-9]{32}$/.test(id) || !pubAllow(req, req.method === "POST" ? 30 : 240)) return notFoundPage(res, name, "الرابط غير صالح");
  let note = "";
  if (req.method === "POST") {
    checkOrigin(req);
    const raw = (await readRaw(req, 16 * 1024)).toString("utf8");
    const form = new URLSearchParams(raw);
    const choice = DECISION[form.get("decision")];
    const who = cut(form.get("name"), 120).trim();
    const text = cut(form.get("note"), 1000).trim();
    if (!choice) note = "اختر أحد الخيارات الثلاثة.";
    else if (who.length < 3) note = "اكتب اسمك الكامل قبل الإرسال.";
    else if (choice[0] !== "accepted" && text.length < 3) note = "اكتب سبب عدم القبول أو المطلوب مراجعته.";
    else {
      await serialized(async () => {
        const cur = await pool.query("SELECT data FROM npi_records WHERE collection='approvals' AND id=$1", [id]);
        const d = cur.rows[0]?.data;
        if (!d || d.status !== "pending") { note = d ? "سبق تسجيل الرد على هذا الطلب." : ""; return; }
        const next = { ...d, status: choice[0], decision: { status: choice[0], name: who, note: text, at: new Date().toISOString() } };
        await pool.query("UPDATE npi_records SET data=$2::jsonb,updated_at=now() WHERE collection='approvals' AND id=$1", [id, JSON.stringify(next)]);
        await appendAudit({ id: "client", display_name: `العميل: ${who}` }, "update", "approvals", id, { title: `${choice[1]} — ${d.view?.title || ""}` });
        mailClientAnswer(req, next, id, choice[1]).catch(error => console.error("[mail] client answer:", error.message));
      });
    }
  }
  const { rows } = await pool.query("SELECT data FROM npi_records WHERE collection='approvals' AND id=$1", [id]);
  const d = rows[0]?.data;
  if (!d || !d.view || d.status === "cancelled") return notFoundPage(res, name, d ? "أُلغي هذا الطلب" : "الرابط غير صالح");
  const dec = d.decision && decisionOf(d.decision.status);
  const view = { ...d.view, trail: [...(d.view.trail || []), ...(dec ? [{ w: `رد العميل: ${dec[1]}`, n: d.decision.name, at: d.decision.at, s: dec[2] === "wait" ? "review" : dec[2] }] : [{ w: "رد العميل", n: "", at: "", s: "wait" }])] };
  const link = `${publicBase(req)}/c/${id}`;
  sendPage(res, 200, d.view.title, `${pageHead(name)}<div class="card">${dec ? `<span class="badge ${dec[2]}">رد العميل: ${h(dec[1])}</span>` : `<span class="badge wait">بانتظار ردّكم</span>`}<h1 style="margin-top:10px">${h(d.view.title)}</h1>${d.view.ask ? `<p>${h(d.view.ask)}</p>` : ""}
${note ? `<p class="warn">${h(note)}</p>` : ""}
${viewHtml(cleanView(view))}
${dec ? `<h2>الرد المسجل</h2><dl><dt>القرار</dt><dd>${h(dec[1])}</dd><dt>الاسم</dt><dd>${h(d.decision.name)}</dd><dt>التاريخ والوقت</dt><dd>${h(pubTime(d.decision.at))}</dd>${d.decision.note ? `<dt>الملاحظات</dt><dd>${h(d.decision.note)}</dd>` : ""}</dl><div class="qr">${qrSvg(link)}<p class="muted">امسح الرمز للرجوع إلى هذه الصفحة والتحقق من الرد وتسلسل الاعتمادات في أي وقت.</p></div>`
    : `<form method="post" action="/c/${h(id)}"><label for="n">الاسم الكامل لصاحب الرد</label><input id="n" type="text" name="name" maxlength="120" required><label for="t">ملاحظات (مطلوبة عند عدم القبول أو طلب المراجعة)</label><textarea id="t" name="note" maxlength="1000"></textarea><div class="btns"><button class="ok" name="decision" value="accept">قبول</button><button class="rev" name="decision" value="review">طلب مراجعة</button><button class="no" name="decision" value="reject">عدم قبول</button></div></form>`}</div>
<p class="muted">هذا الرابط خاص بكم؛ من يملكه يستطيع تسجيل الرد باسمكم، فلا تشاركوه مع غير المعنيين.</p>`);
}
/* ---- e-mail sending, receiving & notifications through Resend (https://resend.com).
   Off until RESEND_API_KEY is set as a secret.
   RESEND_WEBHOOK_SECRET  signing secret (whsec_...) from Resend Webhooks to verify inbound email.received events
   MAIL_FROM              sender, e.g. "NPI <notifications@your-verified-domain>" (default: Resend's test sender)
   MAIL_REPLY_TO          optional default Reply-To address (e.g. your Resend receiving address)
   MAIL_TEST_TO           optional: every message is delivered to this address instead of the real recipient
   APP_URL                optional: address used in the links of the messages */
const MAIL_KEY = process.env.RESEND_API_KEY || "";
const MAIL_WEBHOOK_SECRET = (process.env.RESEND_WEBHOOK_SECRET || "").trim();
const MAIL_URL = process.env.RESEND_API_URL || "https://api.resend.com/emails";
const MAIL_RECEIVING_URL = (process.env.RESEND_RECEIVING_URL || "https://api.resend.com/emails/receiving").replace(/\/+$/, "");
const MAIL_FROM = (process.env.MAIL_FROM || "NPI <onboarding@resend.dev>").trim();
const MAIL_REPLY_TO = (process.env.MAIL_REPLY_TO || "").trim();
const MAIL_TEST_TO = (process.env.MAIL_TEST_TO || "").trim();
const MAIL_APP_URL = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
const MAIL_DEDUPE_MS = 10 * 60 * 1000; // two browsers reporting the same new task send one message
const mailState = { sent: 0, failed: 0, received: 0, lastError: "", lastErrorAt: "", lastOkAt: "" };
const emailOK = v => typeof v === "string" && v.length <= 200 && /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[a-z]{2,}$/i.test(v);
function extractEmail(v) {
  const s = String(v || "").trim();
  const m = s.match(/<([^<>]+)>/);
  const addr = (m ? m[1] : s).trim().toLowerCase();
  return emailOK(addr) ? addr : "";
}
function fromHeaderOK(v) {
  const s = String(v || "").trim();
  if (!s || s.length > 240 || /[\r\n]/.test(s)) return false;
  if (emailOK(s)) return true;
  const m = s.match(/^([^<>"]{1,120})<([^<>]+)>$/);
  return !!(m && m[1].trim() && emailOK(m[2].trim()));
}
function stripHtmlText(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
async function mailSettings() {
  try {
    const { rows } = await pool.query("SELECT data FROM npi_records WHERE collection='meta' AND id='mail'");
    const d = rows[0]?.data || {};
    const from = fromHeaderOK(d.from) ? String(d.from).trim() : MAIL_FROM;
    const replyTo = emailOK(String(d.replyTo || "").trim()) ? String(d.replyTo).trim() : (emailOK(MAIL_REPLY_TO) ? MAIL_REPLY_TO : "");
    return { from, replyTo };
  } catch {
    return { from: MAIL_FROM, replyTo: emailOK(MAIL_REPLY_TO) ? MAIL_REPLY_TO : "" };
  }
}
async function recordMailMsg(id, doc) {
  try {
    await pool.query(
      "INSERT INTO npi_records(collection,id,data) VALUES('_mailmsg',$1,$2::jsonb) ON CONFLICT (collection,id) DO UPDATE SET data=EXCLUDED.data,updated_at=now()",
      [id, JSON.stringify(doc)],
    );
    if (Math.random() < 0.05) {
      await pool.query(`DELETE FROM npi_records WHERE collection='_mailmsg' AND id NOT IN (
        SELECT id FROM npi_records WHERE collection='_mailmsg' ORDER BY updated_at DESC LIMIT 500
      )`);
    }
  } catch (error) {
    console.error("[mail] failed to store message:", error.message);
  }
}
const mailHits = new Map();
function mailAllow(key, max, windowMs) {
  const now = Date.now();
  const list = (mailHits.get(key) || []).filter(t => now - t < windowMs);
  if (list.length >= max) { mailHits.set(key, list); return false; }
  list.push(now); mailHits.set(key, list);
  if (mailHits.size > 5000) for (const [k, v] of mailHits) if (!v.some(t => now - t < 24 * 3600 * 1000)) mailHits.delete(k);
  return true;
}
async function sendMail({ to, cc, subject, html, text, idem, replyTo, meta }) {
  if (!MAIL_KEY) return { ok: false, error: "البريد غير مفعّل على الخادم" };
  const toList = (Array.isArray(to) ? to : [to]).map(x => String(x || "").trim()).filter(Boolean);
  if (!toList.length || !toList.every(emailOK)) return { ok: false, error: "عنوان البريد غير صالح" };
  const ccList = (Array.isArray(cc) ? cc : (cc ? [cc] : [])).map(x => String(x || "").trim()).filter(Boolean);
  if (ccList.length && !ccList.every(emailOK)) return { ok: false, error: "عنوان النسخة (CC) غير صالح" };
  const cfg = await mailSettings();
  const actualFrom = cfg.from;
  const actualReplyTo = emailOK(String(replyTo || "").trim()) ? String(replyTo).trim() : cfg.replyTo;
  const origTo = [...toList];
  let sendTo = [...toList];
  let sendCc = [...ccList];
  let cleanSubject = cut(subject, 200).replace(/\s+/g, " ").trim();
  if (MAIL_TEST_TO && emailOK(MAIL_TEST_TO)) {
    sendTo = [MAIL_TEST_TO];
    sendCc = [];
    cleanSubject = cut(`[إلى: ${origTo.join(", ")}] ${cleanSubject}`, 200);
  }
  for (const addr of sendTo) {
    // at most 40 messages an hour to one mailbox: a fault in a browser must not flood anyone
    if (!mailAllow("to:" + addr.toLowerCase(), 40, 3600 * 1000)) return { ok: false, error: "تجاوز حد الرسائل لهذا البريد مؤقتاً" };
  }
  const msgId = `out_${Date.now().toString(36)}_${crypto.randomBytes(6).toString("hex")}`;
  const nowIso = new Date().toISOString();
  const payload = {
    from: actualFrom,
    to: sendTo,
    ...(sendCc.length ? { cc: sendCc } : {}),
    ...(actualReplyTo ? { reply_to: actualReplyTo } : {}),
    subject: cleanSubject,
    html,
    text,
  };
  try {
    const r = await fetch(MAIL_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${MAIL_KEY}`, ...(idem ? { "idempotency-key": idem } : {}) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    let data = {};
    try { data = await r.json(); } catch { data = {}; }
    if (!r.ok) {
      const msg = cut(data?.message || data?.error?.message || data?.name || `HTTP ${r.status}`, 300);
      Object.assign(mailState, { failed: mailState.failed + 1, lastError: msg, lastErrorAt: nowIso });
      console.error(`[mail] Resend ${r.status}: ${msg}`);
      await recordMailMsg(msgId, {
        id: msgId, dir: "out", kind: meta?.kind || "system", status: "failed", error: msg,
        from: actualFrom, to: origTo, cc: ccList, subject: cleanSubject, text: cut(text, 20000),
        by: meta?.by || "", byName: meta?.byName || "", toUserId: meta?.toUserId || "", at: nowIso,
      });
      return { ok: false, status: r.status, error: msg };
    }
    mailState.sent++; mailState.lastOkAt = nowIso;
    const saved = {
      id: msgId, dir: "out", kind: meta?.kind || "system", status: "sent", resendId: data?.id || "",
      from: actualFrom, to: origTo, cc: ccList, subject: cleanSubject, text: cut(text, 20000),
      by: meta?.by || "", byName: meta?.byName || "", toUserId: meta?.toUserId || "",
      replyToId: meta?.replyToId || "", at: nowIso,
    };
    await recordMailMsg(msgId, saved);
    return { ok: true, id: data?.id || "", message: saved };
  } catch (error) {
    Object.assign(mailState, { failed: mailState.failed + 1, lastError: cut(error.message, 300), lastErrorAt: nowIso });
    console.error("[mail] request failed:", error.message);
    await recordMailMsg(msgId, {
      id: msgId, dir: "out", kind: meta?.kind || "system", status: "failed", error: cut(error.message, 300),
      from: actualFrom, to: origTo, cc: ccList, subject: cleanSubject, text: cut(text, 20000),
      by: meta?.by || "", byName: meta?.byName || "", toUserId: meta?.toUserId || "", at: nowIso,
    });
    return { ok: false, error: "تعذّر الاتصال بخدمة البريد" };
  }
}
function manualMailHtml({ company, subject, text, byName, base }) {
  const bodyHtml = h(text).replace(/\r\n/g, "\n").replace(/\n/g, "<br>");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f5f9;font-family:Tahoma,Arial,sans-serif;direction:rtl;text-align:right">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f9"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e6eaf0;border-radius:12px;overflow:hidden;direction:rtl;text-align:right">
<tr><td style="background:#0e1726;color:#ffffff;padding:16px;font-size:15px;font-weight:700">${h(company)}<span style="font-weight:400;color:#aeb9c9;font-size:12px"> — البريد الإلكتروني</span></td></tr>
<tr><td style="padding:18px 18px 8px;font-size:16px;font-weight:700;color:#0e1726">${h(subject)}</td></tr>
<tr><td style="padding:8px 18px 20px;font-size:14px;line-height:1.75;color:#1f2a3c">${bodyHtml}</td></tr>
<tr><td style="padding:12px 18px;border-top:1px solid #e6eaf0;font-size:12px;color:#7a8799">${byName ? `أُرسلت بواسطة: ${h(byName)} • ` : ""}${h(pubTime(new Date().toISOString()))} • <a href="${h(base)}/#mail" style="color:#257de0">فتح النظام</a></td></tr>
</table></td></tr></table></body></html>`;
}
function verifySvixSignature(rawBuf, headers, secret) {
  const id = String(headers["svix-id"] || "").trim();
  const ts = String(headers["svix-timestamp"] || "").trim();
  const sigHeader = String(headers["svix-signature"] || "").trim();
  if (!id || !ts || !sigHeader || !secret) return false;
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) return false;
  const keyPart = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  let keyBuf;
  try { keyBuf = Buffer.from(keyPart, "base64"); } catch { return false; }
  if (!keyBuf.length) return false;
  const signed = `${id}.${ts}.${rawBuf.toString("utf8")}`;
  const expected = crypto.createHmac("sha256", keyBuf).update(signed).digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");
  for (const part of sigHeader.split(/\s+/)) {
    const [ver, val] = part.split(",", 2);
    if (ver !== "v1" || !val) continue;
    const actualBuf = Buffer.from(val, "utf8");
    if (actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)) return true;
  }
  return false;
}
async function resendWebhook(req, res) {
  if (!MAIL_WEBHOOK_SECRET) fail(503, "يلزم ضبط RESEND_WEBHOOK_SECRET لاستقبال البريد");
  const raw = await readRaw(req, 2 * 1024 * 1024);
  if (!verifySvixSignature(raw, req.headers, MAIL_WEBHOOK_SECRET)) fail(401, "توقيع Webhook غير صالح");
  let event = {};
  try { event = JSON.parse(raw.toString("utf8")); } catch { fail(400, "بيانات Webhook غير صالحة"); }
  if (event?.type !== "email.received") return send(res, 200, { ok: true, ignored: true });
  const d = event.data && typeof event.data === "object" ? event.data : {};
  const emailId = String(d.email_id || d.id || "").trim();
  const safeId = emailId && /^[a-zA-Z0-9_-]{4,80}$/.test(emailId)
    ? `in_${emailId}`
    : `in_${crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32)}`;
  let text = typeof d.text === "string" ? d.text : "";
  let html = typeof d.html === "string" ? d.html : "";
  let attachments = Array.isArray(d.attachments) ? d.attachments : [];
  if (emailId && MAIL_KEY && (!text && !html)) {
    try {
      const r = await fetch(`${MAIL_RECEIVING_URL}/${encodeURIComponent(emailId)}`, {
        headers: { authorization: `Bearer ${MAIL_KEY}` },
        signal: AbortSignal.timeout(15000),
      });
      if (r.ok) {
        const full = await r.json();
        if (typeof full?.text === "string") text = full.text;
        if (typeof full?.html === "string") html = full.html;
        if (Array.isArray(full?.attachments)) attachments = full.attachments;
      } else {
        console.error(`[mail] Resend receiving fetch ${r.status} for ${emailId}`);
      }
    } catch (error) {
      console.error("[mail] Resend receiving fetch failed:", error.message);
    }
  }
  const cleanText = cut(text || stripHtmlText(html), 40000);
  const toArr = (Array.isArray(d.to) ? d.to : (d.to ? [d.to] : [])).map(x => cut(String(x || ""), 200)).filter(Boolean);
  const ccArr = (Array.isArray(d.cc) ? d.cc : (d.cc ? [d.cc] : [])).map(x => cut(String(x || ""), 200)).filter(Boolean);
  const doc = {
    id: safeId,
    dir: "in",
    resendId: emailId,
    from: cut(String(d.from || ""), 240),
    fromEmail: extractEmail(d.from),
    to: toArr,
    cc: ccArr,
    subject: cut(String(d.subject || "(بدون عنوان)"), 240),
    text: cleanText,
    hasHtml: !!html,
    attachments: attachments.slice(0, 20).map(a => ({
      filename: cut(String(a?.filename || a?.name || "مرفق"), 160),
      contentType: cut(String(a?.content_type || a?.contentType || ""), 100),
    })),
    at: d.created_at || new Date().toISOString(),
    readBy: [],
  };
  await recordMailMsg(safeId, doc);
  mailState.received++;
  return send(res, 200, { ok: true, id: safeId });
}
const mailBase = req => MAIL_APP_URL || publicBase(req);
const mailLink = (base, go) => `${base}/#${/^[a-zA-Z0-9_-]{1,80}$/.test(String(go || "")) ? go : "home"}`;
function mailHtml({ company, name, intro, items, by, base }) {
  const rows = items.map(it => `<tr><td style="padding:14px 16px;border-bottom:1px solid #e6eaf0">
${it.pj ? `<div style="font-size:12px;color:#5d6b7e;margin-bottom:3px">${h(it.pj)}</div>` : ""}<div style="font-size:15px;font-weight:700;color:#0e1726">${h(it.title)}</div>
${it.sub ? `<div style="font-size:13px;color:#42526b;margin-top:3px">${h(it.sub)}</div>` : ""}
<div style="margin-top:10px"><a href="${h(it.link)}" style="display:inline-block;background:#f47230;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:8px 16px;border-radius:8px">فتح في النظام</a></div></td></tr>`).join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f5f9;font-family:Tahoma,Arial,sans-serif;direction:rtl;text-align:right">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f9"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6eaf0;border-radius:12px;overflow:hidden;direction:rtl;text-align:right">
<tr><td style="background:#0e1726;color:#ffffff;padding:16px;font-size:15px;font-weight:700">${h(company)}<span style="font-weight:400;color:#aeb9c9;font-size:12px"> — نظام إدارة المشاريع</span></td></tr>
<tr><td style="padding:18px 16px 6px;font-size:14px;color:#0e1726">${name ? `مرحباً ${h(name)}،<br>` : ""}${h(intro)}</td></tr>
${rows}
<tr><td style="padding:14px 16px;font-size:12px;color:#7a8799">${by ? `الإجراء من: ${h(by)} • ` : ""}${h(pubTime(new Date().toISOString()))}<br>رسالة آلية من النظام، لا يُرد عليها. <a href="${h(base)}/#home" style="color:#257de0">فتح قائمة مهامي</a></td></tr>
</table></td></tr></table></body></html>`;
}
const mailText = ({ name, intro, items, by, base }) => `${name ? `مرحباً ${name}،\n` : ""}${intro}\n\n${items.map(it => `• ${it.pj ? it.pj + " — " : ""}${it.title}${it.sub ? "\n  " + it.sub : ""}\n  ${it.link}`).join("\n\n")}\n\n${by ? `الإجراء من: ${by}\n` : ""}${base}/#home`;
async function teamMailbox(ids) {
  const list = [...new Set(ids)].filter(cleanId).slice(0, 200);
  if (!list.length) return new Map();
  const { rows } = await pool.query("SELECT r.id,r.data FROM npi_records r JOIN npi_users u ON u.id=r.id WHERE r.collection='team' AND r.id=ANY($1) AND u.active", [list]);
  return new Map(rows.filter(r => r.data?.active !== false && emailOK(String(r.data?.email || "").trim())).map(r => [r.id, { email: String(r.data.email).trim(), name: cut(r.data.name, 80) }]));
}
/* The browser of whoever acted reports the tasks that appeared for other users because of the action (the same
   list each of them sees under «مهام بانتظارك»). The server decides who is written to: only active users of this
   system, at the address stored in their account, never the sender, once per task. */
async function notify(req, res, user) {
  checkOrigin(req);
  const body = await readBody(req, 256 * 1024);
  if (!MAIL_KEY) return send(res, 200, { enabled: false, sent: 0 });
  if (!mailAllow("by:" + user.id, 120, 10 * 60 * 1000)) return send(res, 429, { error: "تجاوزت حد الإشعارات مؤقتاً" });
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 80)
    .map(x => ({ to: String(x?.to || ""), key: cut(x?.key, 400), pj: cut(x?.pj, 160).trim(), title: cut(x?.title, 240).trim(), sub: cut(x?.sub, 300).trim(), go: String(x?.go || "") }))
    .filter(x => cleanId(x.to) && x.to !== user.id && x.key && x.title);
  const boxes = await teamMailbox(items.map(x => x.to));
  const base = mailBase(req);
  const company = await companyName();
  const fresh = new Map();
  await serialized(async () => {
    const now = Date.now();
    for (const it of items) {
      if (!boxes.has(it.to)) continue;
      const id = crypto.createHash("sha256").update(`${it.to}\n${it.key}`).digest("hex").slice(0, 40);
      const found = await pool.query("SELECT data FROM npi_records WHERE collection='_mail' AND id=$1", [id]);
      if (found.rows[0] && now - Date.parse(found.rows[0].data?.at || 0) < MAIL_DEDUPE_MS) continue;
      await pool.query("INSERT INTO npi_records(collection,id,data) VALUES('_mail',$1,$2::jsonb) ON CONFLICT (collection,id) DO UPDATE SET data=EXCLUDED.data,updated_at=now()", [id, JSON.stringify({ to: it.to, title: it.title, by: user.id, at: new Date(now).toISOString() })]);
      if (!fresh.has(it.to)) fresh.set(it.to, []);
      if (fresh.get(it.to).length < 15) fresh.get(it.to).push({ ...it, link: mailLink(base, it.go), id });
    }
    if (Math.random() < 0.02) await pool.query("DELETE FROM npi_records WHERE collection='_mail' AND updated_at < now() - interval '30 days'");
  });
  let sent = 0;
  await Promise.all([...fresh].map(async ([to, list]) => {
    const box = boxes.get(to);
    const subject = list.length === 1 ? `${list[0].title}${list[0].pj ? " — " + list[0].pj : ""}` : `${list.length} مهام جديدة بانتظارك`;
    const ctx = { company, name: box.name, intro: list.length === 1 ? "مهمة جديدة بانتظارك:" : "مهام جديدة بانتظارك:", items: list, by: user.display_name || user.username, base };
    const r = await sendMail({
      to: box.email, subject: `${company}: ${subject}`, html: mailHtml(ctx), text: mailText(ctx),
      idem: `task-${list[0].id}-${Math.floor(Date.now() / MAIL_DEDUPE_MS)}`,
      meta: { kind: "notify", by: user.id, byName: user.display_name || user.username, toUserId: to },
    });
    if (r.ok) sent++;
  }));
  return send(res, 200, { enabled: true, sent });
}
async function mailStatus(req, res, user) {
  const { perms } = await permissionsFor(user);
  const cfg = await mailSettings();
  const { rows } = await pool.query("SELECT data FROM npi_records WHERE collection='_mailmsg' AND data->>'dir'='in'");
  const unread = rows.filter(r => !Array.isArray(r.data?.readBy) || !r.data.readBy.includes(user.id)).length;
  const out = {
    enabled: !!MAIL_KEY,
    webhookConfigured: !!MAIL_WEBHOOK_SECRET,
    from: cfg.from,
    replyTo: cfg.replyTo,
    unread,
  };
  if (perms.has("admin.users")) {
    Object.assign(out, {
      testTo: MAIL_TEST_TO,
      trial: /@resend\.dev>?$/i.test(cfg.from),
      webhookUrl: `${mailBase(req)}/api/webhooks/resend`,
      sent: mailState.sent,
      failed: mailState.failed,
      received: mailState.received,
      lastError: mailState.lastError,
      lastErrorAt: mailState.lastErrorAt,
      lastOkAt: mailState.lastOkAt,
    });
  }
  return send(res, 200, out);
}
async function mailMessages(res, user) {
  const { perms } = await permissionsFor(user);
  const isAdminUser = perms.has("admin.users");
  const { rows } = await pool.query("SELECT id,data FROM npi_records WHERE collection='_mailmsg' ORDER BY updated_at DESC LIMIT 300");
  const inbound = [];
  const outbound = [];
  for (const row of rows) {
    const d = row.data || {};
    if (d.dir === "in") {
      inbound.push({
        id: row.id,
        from: d.from || "",
        fromEmail: d.fromEmail || extractEmail(d.from),
        to: Array.isArray(d.to) ? d.to : [],
        cc: Array.isArray(d.cc) ? d.cc : [],
        subject: d.subject || "(بدون عنوان)",
        text: d.text || "",
        attachments: Array.isArray(d.attachments) ? d.attachments : [],
        at: d.at || "",
        read: Array.isArray(d.readBy) && d.readBy.includes(user.id),
      });
    } else if (d.dir === "out") {
      const canSee = isAdminUser || d.kind === "manual" || d.by === user.id || d.toUserId === user.id;
      if (!canSee) continue;
      outbound.push({
        id: row.id,
        kind: d.kind || "system",
        status: d.status || "sent",
        error: d.error || "",
        from: d.from || "",
        to: Array.isArray(d.to) ? d.to : (d.to ? [d.to] : []),
        cc: Array.isArray(d.cc) ? d.cc : [],
        subject: d.subject || "",
        text: d.text || "",
        byName: d.byName || "",
        at: d.at || "",
      });
    }
  }
  return send(res, 200, { inbound, outbound, unread: inbound.filter(m => !m.read).length });
}
async function mailSend(req, res, user) {
  checkOrigin(req);
  if (!MAIL_KEY) return send(res, 200, { ok: false, error: "البريد غير مفعّل: أضف RESEND_API_KEY في أسرار الخادم" });
  if (!mailAllow("manual:" + user.id, 30, 3600 * 1000)) return send(res, 429, { error: "تجاوزت الحد المسموح للإرسال اليدوي مؤقتاً" });
  const body = await readBody(req, 256 * 1024);
  const parseList = v => (Array.isArray(v) ? v : String(v || "").split(/[,،;\n]+/)).map(s => s.trim()).filter(Boolean).slice(0, 10);
  const to = parseList(body.to);
  const cc = parseList(body.cc);
  const subject = cut(String(body.subject || "").trim(), 200);
  const text = cut(String(body.text || "").trim(), 20000);
  if (!to.length || !to.every(emailOK)) fail(400, "أدخل بريداً إلكترونياً صالحاً للمستلم");
  if (cc.length && !cc.every(emailOK)) fail(400, "أدخل بريداً إلكترونياً صالحاً في حقل النسخة (CC)");
  if (!subject) fail(400, "أدخل عنوان الرسالة");
  if (!text) fail(400, "أدخل نص الرسالة");
  const company = await companyName();
  const base = mailBase(req);
  const byName = user.display_name || user.username;
  const html = manualMailHtml({ company, subject, text, byName, base });
  const cfg = await mailSettings();
  const box = (await teamMailbox([user.id])).get(user.id);
  const replyTo = cfg.replyTo || box?.email || "";
  const r = await sendMail({
    to, cc, subject, html, text, replyTo,
    meta: { kind: "manual", by: user.id, byName, replyToId: cleanId(String(body.replyToId || "")) ? String(body.replyToId) : "" },
  });
  return send(res, 200, { ok: r.ok, id: r.id || "", message: r.message || null, error: r.ok ? "" : r.error });
}
async function mailMarkRead(req, res, user) {
  checkOrigin(req);
  const body = await readBody(req, 16 * 1024);
  const id = String(body.id || "").trim();
  if (!id || id.length > 100 || !/^in_[a-zA-Z0-9_-]+$/.test(id)) fail(400, "معرّف الرسالة غير صالح");
  await serialized(async () => {
    const { rows } = await pool.query("SELECT data FROM npi_records WHERE collection='_mailmsg' AND id=$1", [id]);
    if (!rows[0]) return;
    const d = rows[0].data || {};
    const readBy = Array.isArray(d.readBy) ? [...new Set([...d.readBy, user.id])] : [user.id];
    await pool.query("UPDATE npi_records SET data=$2::jsonb WHERE collection='_mailmsg' AND id=$1", [id, JSON.stringify({ ...d, readBy })]);
  });
  return send(res, 200, { ok: true });
}
async function mailConfig(req, res, user) {
  checkOrigin(req);
  const { perms } = await permissionsFor(user);
  if (!perms.has("admin.users")) fail(403, "لا تملك صلاحية إعدادات البريد");
  const body = await readBody(req, 16 * 1024);
  const from = String(body.from || "").trim();
  const replyTo = String(body.replyTo || "").trim();
  if (from && !fromHeaderOK(from)) fail(400, "صيغة عنوان المرسل غير صالحة (مثال: NPI <info@domain.com>)");
  if (replyTo && !emailOK(replyTo)) fail(400, "صيغة بريد الاستقبال / الرد غير صالحة");
  await pool.query(
    "INSERT INTO npi_records(collection,id,data) VALUES('meta','mail',$1::jsonb) ON CONFLICT (collection,id) DO UPDATE SET data=EXCLUDED.data,updated_at=now()",
    [JSON.stringify({ from, replyTo, updatedBy: user.id, updatedAt: new Date().toISOString() })],
  );
  await appendAudit(user, "update", "meta", "mail", { from: from || MAIL_FROM, replyTo });
  return send(res, 200, { ok: true, from: from || MAIL_FROM, replyTo });
}
async function mailTest(req, res, user) {
  checkOrigin(req);
  const { perms } = await permissionsFor(user);
  if (!perms.has("admin.users")) fail(403, "لا تملك صلاحية إعدادات البريد");
  if (!MAIL_KEY) return send(res, 200, { ok: false, error: "البريد غير مفعّل: أضف RESEND_API_KEY في أسرار الخادم ثم أعد النشر" });
  if (!mailAllow("test:" + user.id, 10, 10 * 60 * 1000)) return send(res, 429, { error: "انتظر قليلاً قبل إعادة التجربة" });
  const box = (await teamMailbox([user.id])).get(user.id);
  if (!box) return send(res, 200, { ok: false, error: "أضف بريدك الإلكتروني في حسابك أولاً" });
  const base = mailBase(req);
  const ctx = { company: await companyName(), name: box.name, intro: "رسالة تجريبية للتأكد من وصول إشعارات النظام إلى بريدك.", items: [{ pj: "", title: "إشعارات البريد تعمل", sub: "ستصلك رسالة عند كل مهمة جديدة بانتظارك في النظام.", link: `${base}/#home` }], by: "", base };
  const r = await sendMail({
    to: box.email, subject: `${ctx.company}: رسالة تجريبية`, html: mailHtml(ctx), text: mailText(ctx),
    meta: { kind: "test", by: user.id, byName: user.display_name || user.username, toUserId: user.id },
  });
  return send(res, 200, { ok: r.ok, to: MAIL_TEST_TO || box.email, error: r.ok ? "" : r.error });
}
// the client answered an approval link: whoever sent the link is told (there is no browser of ours in that step)
async function mailClientAnswer(req, approval, id, choiceLabel) {
  if (!MAIL_KEY || !approval?.by) return;
  const box = (await teamMailbox([approval.by])).get(approval.by);
  if (!box) return;
  const base = mailBase(req);
  const dec = approval.decision || {};
  const ctx = { company: await companyName(), name: box.name, intro: "وصل رد العميل على طلب الموافقة:", by: "", base,
    items: [{ pj: "", title: `رد العميل: ${choiceLabel} — ${cut(approval.view?.title || approval.title, 200)}`, sub: `${dec.name || ""}${dec.note ? " • " + cut(dec.note, 200) : ""}`, link: mailLink(base, approval.project ? `project-${approval.project}` : "home") }] };
  await sendMail({
    to: box.email, subject: `${ctx.company}: رد العميل (${choiceLabel}) — ${cut(approval.view?.title || approval.title, 120)}`, html: mailHtml(ctx), text: mailText(ctx), idem: `client-${id}`,
    meta: { kind: "client", toUserId: approval.by },
  });
}
/* ---- deleting a project with everything tied to it (administrators). One transaction:
   - what is on the project's site goes back to the main warehouse (or is written off, if the administrator says the
     materials were really used) by a closing stock movement, so the stock ledger keeps its history;
   - client invoices with their receipts, expense vouchers, material requests, issue and return notes, daily logs,
     overruns, client approval links, follow-up tasks and QR stamps of the project are deleted;
   - purchase requests not yet ordered are deleted; purchase orders and their receipts stay (the company still deals
     with the supplier and holds the materials) and are detached from the project;
   - a short record of the deleted project is kept in meta/deletedProjects for the stock history and the audit log.
   Archived projects are not handled here: they carry nothing and are removed with the ordinary delete. */
const PURGE_LINKED = ["claims", "costs", "mreqs", "issues", "returns", "dlogs", "overruns", "ftasks", "approvals"];
async function purgeProject(req, res, user) {
  checkOrigin(req);
  const body = await readBody(req, 16 * 1024);
  const { perms } = await permissionsFor(user);
  if (!perms.has("admin.org") || !perms.has("projects.all")) fail(403, "حذف المشاريع لمسؤول النظام فقط");
  const id = String(body.id || "");
  if (!cleanId(id)) fail(400, "رقم المشروع غير صالح");
  const toMain = body.returnMaterials !== false;
  const result = await serialized(async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const found = await client.query("SELECT data FROM npi_records WHERE collection='projects' AND id=$1 FOR UPDATE", [id]);
      const p = found.rows[0]?.data;
      if (!p) fail(404, "المشروع غير موجود");
      if (p.arch) fail(400, "المشروع مؤرشف: يُحذف من صفحة الأرشيف");
      if (String(body.code || "").trim() !== String(p.code || "")) fail(400, "رقم المشروع المكتوب للتأكيد غير مطابق");
      const place = `P:${id}`;
      const now = new Date().toISOString();
      const ref = `حذف المشروع ${p.code || ""}`.trim();
      // closing movements for what the site still holds
      const mv = await client.query("SELECT data FROM npi_records WHERE collection='moves' AND (data->>'to'=$1 OR data->>'from'=$1)", [place]);
      const bal = new Map();
      for (const { data: m } of mv.rows) {
        const b = bal.get(m.itemId) || { qty: 0, inQty: 0, inVal: 0 };
        const q = Number(m.qty) || 0;
        if (m.to === place) { b.qty += q; b.inQty += q; b.inVal += q * (Number(m.cost) || 0); }
        if (m.from === place) b.qty -= q;
        bal.set(m.itemId, b);
      }
      let stockItems = 0, stockValue = 0;
      for (const [itemId, b] of bal) {
        const qty = Math.round(b.qty * 100) / 100;
        if (!(qty > 0)) continue;
        const cost = b.inQty > 0 ? Math.round((b.inVal / b.inQty) * 100) / 100 : 0;
        const move = { itemId, qty, from: place, to: toMain ? "MAIN" : "ADJ", kind: toMain ? "return" : "adj", ref, cost, at: now, by: user.id, purge: id };
        await client.query("INSERT INTO npi_records(collection,id,data) VALUES('moves',$1,$2::jsonb)", [`purge-${crypto.randomBytes(8).toString("hex")}`, JSON.stringify(move)]);
        stockItems++; stockValue += qty * cost;
      }
      const counts = {};
      const del = await client.query("DELETE FROM npi_records WHERE collection = ANY($1) AND data->>'project'=$2 RETURNING collection", [PURGE_LINKED, id]);
      for (const r of del.rows) counts[r.collection] = (counts[r.collection] || 0) + 1;
      // payments on account: what was earmarked for this project or settled on its claims returns to the client's balance
      const onAccount = await client.query("SELECT id,data FROM npi_records WHERE collection='cpay'");
      for (const r of onAccount.rows) {
        const touches = [...(r.data.alloc || []), ...(r.data.applied || [])].some(a => a.project === id);
        if (!touches) continue;
        const next = { ...r.data, alloc: (r.data.alloc || []).filter(a => a.project !== id), applied: (r.data.applied || []).filter(a => a.project !== id) };
        await client.query("UPDATE npi_records SET data=$2::jsonb,updated_at=now() WHERE collection='cpay' AND id=$1", [r.id, JSON.stringify(next)]);
        counts.onAccount = (counts.onAccount || 0) + 1;
      }
      const ex = { id, code: p.code || "", name: cut(p.name, 160) };
      const prs = await client.query("SELECT id,data FROM npi_records WHERE collection='prs' AND data->>'project'=$1", [id]);
      counts.prsDeleted = 0; counts.poKept = 0;
      for (const r of prs.rows) {
        if (!r.data.poNo) { await client.query("DELETE FROM npi_records WHERE collection='prs' AND id=$1", [r.id]); counts.prsDeleted++; continue; }
        const next = { ...r.data, project: "", exProject: ex };
        if (next.place === place) next.place = "MAIN";
        await client.query("UPDATE npi_records SET data=$2::jsonb,updated_at=now() WHERE collection='prs' AND id=$1", [r.id, JSON.stringify(next)]);
        counts.poKept++;
      }
      const grns = await client.query("SELECT id,data FROM npi_records WHERE collection='grns' AND data->>'project'=$1", [id]);
      for (const r of grns.rows) await client.query("UPDATE npi_records SET data=$2::jsonb,updated_at=now() WHERE collection='grns' AND id=$1", [r.id, JSON.stringify({ ...r.data, project: "", exProject: ex })]);
      // transfers still on their way from this site to another project follow the materials
      const out = await client.query("SELECT id,data FROM npi_records WHERE collection='issues' AND data->>'from'=$1 AND data->>'status'='sent'", [place]);
      for (const r of out.rows) {
        if (toMain) await client.query("UPDATE npi_records SET data=$2::jsonb,updated_at=now() WHERE collection='issues' AND id=$1", [r.id, JSON.stringify({ ...r.data, from: "MAIN" })]);
        else await client.query("DELETE FROM npi_records WHERE collection='issues' AND id=$1", [r.id]);
      }
      await client.query("DELETE FROM npi_records WHERE collection='_stamp' AND data->>'project'=$1", [id]);
      const tomb = await client.query("SELECT data FROM npi_records WHERE collection='meta' AND id='deletedProjects' FOR UPDATE");
      const list = { ...(tomb.rows[0]?.data || {}) };
      list[id] = { code: p.code || "", name: cut(p.name, 160), client: cut(p.client?.name, 120), stage: p.stage || "", at: now, by: user.id, byName: user.display_name, materials: toMain ? "returned" : "written-off" };
      await client.query("INSERT INTO npi_records(collection,id,data) VALUES('meta','deletedProjects',$1::jsonb) ON CONFLICT (collection,id) DO UPDATE SET data=EXCLUDED.data,updated_at=now()", [JSON.stringify(list)]);
      await client.query("DELETE FROM npi_records WHERE collection='projects' AND id=$1", [id]);
      await client.query("COMMIT");
      return { project: p, counts, stockItems, stockValue: Math.round(stockValue * 100) / 100 };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
  await appendAudit(user, "delete", "projects", id, { code: result.project.code, name: `${result.project.name} — حذف المشروع وكل ما يرتبط به` });
  return send(res, 200, { ok: true, counts: result.counts, stockItems: result.stockItems, stockValue: result.stockValue, materials: toMain ? "returned" : "written-off" });
}
/* ------ bulk import of running projects with their history (administrators) ------
   The company's running projects come from its own workbook: projects already in execution, their budgets, expense
   vouchers, executed quantities and stock movements of past months. Entered one by one they would break the rules of
   the daily cycle (a new project starts as a lead, work follows the materials on site, stock never goes negative), so
   they arrive as one tagged bundle, written in one transaction, without notifications. Every record carries the tag
   of its import: the same bundle can be loaded again without duplicating anything, a record that was not imported is
   never overwritten, and an import can be withdrawn (POST /api/import/undo) as long as its records still carry the tag. */
const IMPORT_COLS = ["clients", "items", "projects", "costs", "dlogs", "moves"];
const IMPORT_UNDO_COLS = ["projects", "costs", "dlogs", "moves"];
const IMPORT_MAX = 30000;
async function importPerms(user) {
  const { perms } = await permissionsFor(user);
  if (!["admin.org", "projects.all", "projects.create", "data.import", "see.money"].every(k => perms.has(k))) fail(403, "استيراد المشاريع لمسؤول النظام فقط");
}
const importTag = v => (typeof v === "string" && /^[a-z0-9-]{3,40}$/.test(v) ? v : null);
function importRecordError(col, id, r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return "سجل غير صالح";
  const num = v => typeof v === "number" && Number.isFinite(v);
  const day = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v);
  if (col === "clients" || col === "items") return typeof r.name === "string" && r.name.trim() ? null : "الاسم مطلوب";
  if (col === "projects") {
    if (typeof r.name !== "string" || !r.name.trim() || typeof r.code !== "string" || !r.code) return "اسم المشروع ورقمه مطلوبان";
    if (r.arch) return "المشاريع المؤرشفة تُستورد من صفحة الأرشيف";
    if (!["study", "execution", "handover", "closed"].includes(r.stage)) return "مرحلة المشروع غير مقبولة في الاستيراد";
    if (!r.budget || !Array.isArray(r.budget.res) || !Array.isArray(r.budget.boq)) return "موازنة المشروع مطلوبة";
    return null;
  }
  if (col === "costs") return typeof r.project === "string" && num(r.amount) && day(r.date) ? null : "سند مصروف ناقص";
  if (col === "dlogs") return typeof r.project === "string" && r.kind === "work" && day(r.date) && Array.isArray(r.entries) && r.entries.every(e => e && typeof e.boqId === "string" && num(e.qty) && e.qty > 0) ? null : "يومية ناقصة";
  if (col === "moves") return typeof r.itemId === "string" && num(r.qty) && r.qty > 0 && typeof r.from === "string" && typeof r.to === "string" && ["open", "grn", "issue"].includes(r.kind) && day(r.at) ? null : "حركة مخزون ناقصة";
  return "مجموعة غير مقبولة";
}
async function importBundle(req, res, user) {
  checkOrigin(req);
  await importPerms(user);
  const body = await readBody(req, 30 * 1024 * 1024);
  const tag = importTag(body.tag);
  if (!tag) fail(400, "رمز الاستيراد غير صالح");
  const input = body.records && typeof body.records === "object" ? body.records : null;
  if (!input) fail(400, "لا توجد سجلات");
  const rows = [];
  for (const col of Object.keys(input)) {
    if (!IMPORT_COLS.includes(col)) fail(400, `مجموعة غير مقبولة في الاستيراد: ${cut(col, 40)}`);
    for (const [id, r] of Object.entries(input[col] || {})) {
      if (!cleanId(id)) fail(400, "رقم سجل غير صالح");
      const err = importRecordError(col, id, r);
      if (err) fail(400, `${col}/${cut(id, 60)}: ${err}`);
      rows.push([col, id, r]);
    }
  }
  if (!rows.length) fail(400, "لا توجد سجلات");
  if (rows.length > IMPORT_MAX) fail(413, "عدد السجلات أكبر من المسموح في استيراد واحد");
  const now = new Date().toISOString();
  const counts = await serialized(async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const have = await client.query("SELECT collection,id,data->>'imp' AS imp FROM npi_records WHERE collection = ANY($1)", [IMPORT_COLS]);
      const tagOf = new Map(have.rows.map(r => [r.collection + "/" + r.id, r.imp || ""]));
      const known = col => new Set([...tagOf.keys()].filter(k => k.startsWith(col + "/")).map(k => k.slice(col.length + 1)));
      const projects = known("projects"), items = known("items"), clients = known("clients");
      for (const [col, id] of rows) { if (col === "projects") projects.add(id); if (col === "items") items.add(id); if (col === "clients") clients.add(id); }
      const out = {}, ready = {};
      for (const [col, id, r] of rows) {
        const cur = tagOf.get(col + "/" + id);
        if (cur !== undefined && cur !== tag) {
          if (col === "clients" || col === "items") continue; // an existing client or item is used as it is
          fail(409, `السجل ${col}/${cut(id, 60)} موجود في النظام وليس من هذا الاستيراد`);
        }
        const site = v => (typeof v === "string" && v.startsWith("P:") ? v.slice(2) : null);
        if (col === "projects" && r.clientId && !clients.has(r.clientId)) fail(400, `عميل غير معروف في المشروع ${cut(r.name, 80)}`);
        if ((col === "costs" || col === "dlogs") && !projects.has(r.project)) fail(400, `${col}/${cut(id, 60)}: مشروع غير معروف`);
        if (col === "moves") {
          if (!items.has(r.itemId)) fail(400, `حركة ${cut(id, 60)}: صنف غير معروف`);
          for (const end of [r.from, r.to]) { const pid = site(end); if (pid ? !projects.has(pid) : !["MAIN", "SUP"].includes(end)) fail(400, `حركة ${cut(id, 60)}: موقع غير معروف`); }
        }
        const data = { ...r, imp: tag, impAt: now };
        delete data.id;
        (ready[col] = ready[col] || []).push({ id, data });
        out[col] = (out[col] || 0) + 1;
      }
      // thousands of rows: written in a few statements, not one round trip to the database per record
      for (const [col, list] of Object.entries(ready)) {
        for (let i = 0; i < list.length; i += 400) {
          await client.query(`INSERT INTO npi_records(collection,id,data)
            SELECT $1, x.id, x.data FROM jsonb_to_recordset($2::jsonb) AS x(id text, data jsonb)
            ON CONFLICT (collection,id) DO UPDATE SET data=EXCLUDED.data,updated_at=now()`, [col, JSON.stringify(list.slice(i, i + 400))]);
        }
      }
      await client.query("COMMIT");
      return out;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
  await appendAudit(user, "import", "projects", tag, { name: `استيراد مشاريع جارية (${tag}): ${counts.projects || 0} مشروع، ${counts.costs || 0} سند مصروف، ${counts.dlogs || 0} يومية، ${counts.moves || 0} حركة مخزون` });
  return send(res, 200, { ok: true, tag, counts });
}
/* Clearing the running work to start over: every project that is not archived goes, with all that hangs on it
   (material requests, issue notes, returns, daily reports, overruns, invoices, expense vouchers, follow-up tasks,
   client approvals), and so do purchases (purchase orders, receipt notes, supplier payments), material sales, client
   payments on account and every stock movement — except the opening balances of the main warehouse. Archived projects
   and what is linked to them, clients, items, suppliers, users and settings stay. A dry run returns the counts; the
   real run needs the confirmation word and is written to the audit trail. */
const WIPE_COLS = ["mreqs", "issues", "returns", "dlogs", "overruns", "claims", "costs", "ftasks", "approvals", "sales", "prs", "grns", "spay", "cpay"];
const WIPE_WORD = "WIPE-OPEN";
async function importWipeOpen(req, res, user) {
  checkOrigin(req);
  await importPerms(user);
  const body = await readBody(req, 16 * 1024);
  if (!body.dry && body.confirm !== WIPE_WORD) fail(400, "كلمة التأكيد غير صحيحة");
  const result = await serialized(async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const projects = (await client.query("SELECT id,data FROM npi_records WHERE collection='projects'")).rows;
      const kept = new Set(projects.filter(r => r.data && r.data.arch).map(r => r.id));
      const gone = projects.filter(r => !kept.has(r.id)).map(r => r.id);
      const rows = (await client.query("SELECT collection,id,data FROM npi_records WHERE collection = ANY($1)", [[...WIPE_COLS, "moves"]])).rows;
      const claimProject = new Map(rows.filter(r => r.collection === "claims").map(r => [r.id, r.data && r.data.project]));
      const site = v => (typeof v === "string" && v.startsWith("P:") ? v.slice(2) : null);
      const counts = { projects: gone.length }, stay = { projects: kept.size }, doomed = [];
      const keep = col => { stay[col] = (stay[col] || 0) + 1; };
      for (const r of rows) {
        const d = r.data || {};
        let safe;
        if (r.collection === "moves") safe = [site(d.from), site(d.to)].some(id => id && kept.has(id)) || (d.kind === "open" && d.to === "MAIN");
        else if (r.collection === "cpay") safe = (Array.isArray(d.applied) ? d.applied : []).some(a => kept.has(claimProject.get(a && a.claim)));
        else if (r.collection === "ftasks") safe = !d.project || kept.has(d.project);
        else safe = !!d.project && kept.has(d.project);
        if (safe) { keep(r.collection); continue; }
        doomed.push([r.collection, r.id]);
        counts[r.collection] = (counts[r.collection] || 0) + 1;
      }
      if (!body.dry) {
        await client.query("DELETE FROM npi_records WHERE collection='projects' AND id = ANY($1)", [gone]);
        for (const col of Object.keys(counts)) {
          if (col === "projects") continue;
          await client.query("DELETE FROM npi_records WHERE collection=$1 AND id = ANY($2)", [col, doomed.filter(x => x[0] === col).map(x => x[1])]);
        }
      }
      await client.query("COMMIT");
      return { counts, kept: stay, total: doomed.length + gone.length, dry: !!body.dry };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
  if (!body.dry) await appendAudit(user, "delete", "projects", "wipe-open", { name: `حذف المشاريع غير المؤرشفة وكل حركاتها والمشتريات (${result.counts.projects} مشروع، ${result.total} سجل)` });
  return send(res, 200, { ok: true, ...result });
}
async function importUndo(req, res, user) {
  checkOrigin(req);
  await importPerms(user);
  const body = await readBody(req, 16 * 1024);
  const tag = importTag(body.tag);
  if (!tag) fail(400, "رمز الاستيراد غير صالح");
  const counts = await serialized(async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const pr = await client.query("SELECT id FROM npi_records WHERE collection='projects' AND data->>'imp'=$1", [tag]);
      const ids = pr.rows.map(r => r.id);
      // work entered on an imported project after the import is not ours to delete: the import is withdrawn only while nothing else hangs on it
      if (ids.length) {
        const later = await client.query("SELECT collection,count(*)::int AS n FROM npi_records WHERE collection = ANY($1) AND data->>'project' = ANY($2) AND COALESCE(data->>'imp','')<>$3 GROUP BY collection",
          [["mreqs", "issues", "returns", "claims", "costs", "dlogs", "overruns", "approvals", "cpay"], ids, tag]);
        const moved = await client.query("SELECT count(*)::int AS n FROM npi_records WHERE collection='moves' AND COALESCE(data->>'imp','')<>$2 AND (substr(data->>'to',3) = ANY($1) OR substr(data->>'from',3) = ANY($1))", [ids, tag]);
        const n = later.rows.reduce((t, r) => t + r.n, 0) + moved.rows[0].n;
        if (n) fail(409, `سُجلت على المشاريع المستوردة ${n} حركة بعد الاستيراد؛ لا يمكن التراجع عنه. احذف المشاريع المطلوبة من صفحاتها`);
      }
      const out = {};
      for (const col of IMPORT_UNDO_COLS) {
        const r = await client.query("DELETE FROM npi_records WHERE collection=$1 AND data->>'imp'=$2", [col, tag]);
        out[col] = r.rowCount;
      }
      if (ids.length) await client.query("DELETE FROM npi_records WHERE collection='_stamp' AND data->>'project' = ANY($1)", [ids]);
      await client.query("COMMIT");
      return out;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
  await appendAudit(user, "delete", "projects", tag, { name: `التراجع عن استيراد المشاريع (${tag}): ${counts.projects || 0} مشروع` });
  return send(res, 200, { ok: true, tag, counts });
}
/* Trial movements left from before an import: warehouse-level stock, purchases, supplier and client payments that
   were entered while the system was being tried, and the leftovers of trial projects that were deleted since. They
   double the balances once the company's real figures are imported. This removes the operational records that carry
   no import tag, were created before the import, and belong to no project that still exists. A dry run returns the
   counts first; nothing linked to a living project, and nothing entered after the import, is touched. */
const TRIAL_COLS = ["moves", "grns", "prs", "spay", "cpay", "returns", "issues", "mreqs", "sales", "claims", "costs", "dlogs", "overruns", "approvals"];
async function importClearOlder(req, res, user) {
  checkOrigin(req);
  await importPerms(user);
  const body = await readBody(req, 16 * 1024);
  const tag = importTag(body.tag);
  if (!tag) fail(400, "رمز الاستيراد غير صالح");
  const result = await serialized(async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const cut = await client.query("SELECT min(data->>'impAt') AS at FROM npi_records WHERE data->>'imp'=$1", [tag]);
      const cutoff = cut.rows[0] && cut.rows[0].at;
      if (!cutoff) fail(404, "لا يوجد استيراد بهذا الرمز");
      const living = new Set((await client.query("SELECT id FROM npi_records WHERE collection='projects'")).rows.map(r => r.id));
      const rows = (await client.query("SELECT collection,id,data FROM npi_records WHERE collection = ANY($1) AND COALESCE(data->>'imp','')=''", [TRIAL_COLS])).rows;
      const site = v => (typeof v === "string" && v.startsWith("P:") ? v.slice(2) : null);
      const counts = {}, kept = { linked: 0, later: 0, undated: 0 }, doomed = [];
      for (const r of rows) {
        const d = r.data || {};
        const stamp = String(d.at || d.createdAt || d.receivedAt || d.date || "");
        if (!stamp) { kept.undated++; continue; }
        if (stamp >= cutoff) { kept.later++; continue; }
        const links = [d.project, site(d.from), site(d.to), site(d.place)].filter(Boolean);
        if (links.some(id => living.has(id))) { kept.linked++; continue; }
        doomed.push([r.collection, r.id]);
        counts[r.collection] = (counts[r.collection] || 0) + 1;
      }
      if (!body.dry) {
        for (const col of Object.keys(counts)) {
          await client.query("DELETE FROM npi_records WHERE collection=$1 AND id = ANY($2)", [col, doomed.filter(x => x[0] === col).map(x => x[1])]);
        }
      }
      await client.query("COMMIT");
      return { counts, kept, cutoff, total: doomed.length };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
  if (!body.dry && result.total) await appendAudit(user, "delete", "moves", tag, { name: `حذف الحركات التجريبية السابقة للاستيراد (${tag}): ${Object.entries(result.counts).map(([k, v]) => `${k} ${v}`).join("، ")}` });
  return send(res, 200, { ok: true, dry: !!body.dry, ...result });
}
async function handleApi(req, res, url) {
  if (req.method === "POST" && url.pathname === "/api/webhooks/resend") return resendWebhook(req, res);
  if (req.method === "GET" && url.pathname === "/api/session") {
    const user = await readUserBySession(req);
    return send(res, 200, { authenticated: !!user, setupRequired: !(await hasSetup()), user: user ? publicUser(user) : null });
  }
  if (req.method === "GET" && url.pathname === "/api/ai/status") return send(res, 200, { enabled: !!AI_KEY, images: !!AI_KEY });
  if (req.method === "POST" && url.pathname === "/api/auth/setup") return bootstrap(req, res);
  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    checkOrigin(req);
    const body = await readBody(req, 64 * 1024);
    const username = String(body.username || "").trim().toLowerCase();
    const { rows } = await pool.query("SELECT * FROM npi_users WHERE username=$1", [username]);
    const user = rows[0];
    const attempt = await reserveLoginAttempt(user);
    const valid = user && user.active && await verifyPassword(user, String(body.password || ""));
    if (!valid) fail(401, "اسم المستخدم أو كلمة المرور غير صحيحة");
    // Do not let an earlier successful request erase later concurrent attempts.
    await pool.query("DELETE FROM npi_login_limits WHERE bucket=$1 AND attempt_token=$2", [attempt.bucket, attempt.token]);
    if (user.pw_algo === "legacy-sha256") {
      const upgraded = await createPassword(String(body.password));
      await pool.query("UPDATE npi_users SET pw_algo=$1,pw_salt=$2,pw_hash=$3 WHERE id=$4", [upgraded.algo, upgraded.salt, upgraded.hash, user.id]);
    }
    await pool.query("UPDATE npi_users SET last_login=now() WHERE id=$1", [user.id]);
    await pool.query("UPDATE npi_records SET data=jsonb_set(data,'{lastLogin}',to_jsonb(now()::text),true) WHERE collection='team' AND id=$1", [user.id]);
    return startSession(req, res, user.id);
  }
  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    checkOrigin(req);
    const token = cookieMap(req).npi_session;
    if (token) await pool.query("DELETE FROM npi_sessions WHERE token_hash=$1", [crypto.createHash("sha256").update(token).digest("hex")]);
    return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, "", 0) });
  }
  const user = await readUserBySession(req);
  if (!user) fail(401, "يلزم تسجيل الدخول");
  if (user.must_change && !(req.method === "POST" && url.pathname === "/api/auth/password")) fail(403, "يجب تغيير كلمة المرور قبل استخدام النظام");
  if (req.method === "POST" && url.pathname === "/api/auth/password") {
    checkOrigin(req);
    const body = await readBody(req, 64 * 1024);
    const authResult = await pool.query("SELECT * FROM npi_users WHERE id=$1", [user.id]);
    const authUser = authResult.rows[0];
    if (!authUser.must_change && !await verifyPassword(authUser, String(body.currentPassword || ""))) fail(403, "كلمة المرور الحالية غير صحيحة");
    const pass = await createPassword(String(body.newPassword || body.password || ""));
    await pool.query("UPDATE npi_users SET pw_algo=$1,pw_salt=$2,pw_hash=$3,must_change=false WHERE id=$4", [pass.algo, pass.salt, pass.hash, user.id]);
    await pool.query("UPDATE npi_records SET data=data-'mustChange' || jsonb_build_object('mustChange',false) WHERE collection='team' AND id=$1", [user.id]);
    return send(res, 200, { ok: true });
  }
  if (req.method === "POST" && url.pathname === "/api/ai/chat") return aiRelay(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/files") return uploadFile(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/stamps") return saveStamp(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/projects/purge") return purgeProject(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/import/bundle") return importBundle(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/import/undo") return importUndo(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/import/clear-older") return importClearOlder(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/import/wipe-open") return importWipeOpen(req, res, user);
  if (req.method === "GET" && url.pathname === "/api/mail/status") return mailStatus(req, res, user);
  if (req.method === "GET" && url.pathname === "/api/mail/messages") return mailMessages(res, user);
  if (req.method === "POST" && url.pathname === "/api/mail/send") return mailSend(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/mail/read") return mailMarkRead(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/mail/config") return mailConfig(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/mail/test") return mailTest(req, res, user);
  if (req.method === "POST" && url.pathname === "/api/notify") return notify(req, res, user);
  if (req.method === "GET" && url.pathname === "/api/data") return send(res, 200, await getVisibleData(user));
  if (url.pathname.startsWith("/api/data/")) {
    checkOrigin(req);
    const parts = url.pathname.split("/").slice(3).map(decodeURIComponent);
    const [col, id] = parts;
    if (!COLLECTIONS.includes(col) || !cleanId(id) || parts.length !== 2) fail(404, "المسار غير موجود");
    const raw = req.method === "PUT" ? await readBody(req) : null;
    return serialized(async () => {
    const permsInfo = await permissionsFor(user);
    const all = await currentRecordMap();
    if (req.method === "PUT") {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail(400, "السجل غير صالح");
      const existing = all[col][id];
      const record = { ...raw, id };
      if (!canWriteCollection(col, record, user, permsInfo.perms, permsInfo.base, existing, all)) fail(403, "لا تملك صلاحية تعديل هذا السجل");
      // A stock movement carries the date of its document in `at`; `rec` is the moment the server received it.
      if (col === "moves") record.rec = existing?.rec || existing?.at || new Date().toISOString();
      const stockProblem = stockRuleError(col, record, existing, all);
      if (stockProblem) fail(409, stockProblem);
      if (col === "team") {
        if (existing && id === user.id && record.role !== user.role) fail(403, "لا يمكنك تغيير دور حسابك");
        const saved = await persistUserRecord(id, record, user, !existing, req);
        await pool.query(
          "INSERT INTO npi_records(collection,id,data) VALUES($1,$2,$3::jsonb) ON CONFLICT(collection,id) DO UPDATE SET data=EXCLUDED.data,updated_at=now()",
          [col, id, JSON.stringify(saved)],
        );
        await appendAudit(user, existing ? "update" : "create", col, id, saved);
        return send(res, 200, { ok: true, record: saved });
      }
      if (col === "approvals") {
        // The client's answer is written only by the public page. Staff may open a request or cancel it, never record an answer.
        record.view = cleanView(record.view);
        if (existing?.decision) record.decision = existing.decision; else delete record.decision;
        if (!["pending", "cancelled"].includes(record.status) || (existing?.decision && record.status === "pending")) record.status = existing?.status || "pending";
        if (!existing) { record.by = user.id; record.at = new Date().toISOString(); }
      }
      let safe = cleanSecrets(record);
      if (!existing && !permsInfo.perms.has("see.money")) safe = col === "sales" ? redactMoney(safe) : fillHiddenPrices(col, safe, all);
      if (existing && !permsInfo.perms.has("see.money")) {
        if (col === "projects") {
          safe = cleanSecrets(existing);
          for (const key of ["stage", "plan", "log", "handover"]) if (Object.hasOwn(record, key)) safe[key] = cleanSecrets(record[key]);
        }
        safe = preserveMoney(existing, safe);
      }
      safe = cleanSecrets(safe);
      await pool.query(
        "INSERT INTO npi_records(collection,id,data) VALUES($1,$2,$3::jsonb) ON CONFLICT(collection,id) DO UPDATE SET data=EXCLUDED.data,updated_at=now()",
        [col, id, JSON.stringify(safe)],
      );
      await appendAudit(user, existing ? "update" : "create", col, id, safe);
      let response = safe;
      if (!permsInfo.perms.has("see.money")) response = redactMoney(response);
      return send(res, 200, { ok: true, record: response });
    }
    if (req.method === "DELETE") {
      const existing = all[col][id];
      if (!existing) return send(res, 200, { ok: true });
      if (!canDeleteCollection(col, existing, user, permsInfo.perms, permsInfo.base)) fail(403, "لا تملك صلاحية حذف هذا السجل");
      if (col === "team") {
        if (await pool.query("SELECT 1 FROM npi_users WHERE id=$1 AND active=true", [id]).then(r => r.rowCount)) await ensureAnotherAdmin(id);
        await pool.query("DELETE FROM npi_users WHERE id=$1", [id]);
      }
      await pool.query("DELETE FROM npi_records WHERE collection=$1 AND id=$2", [col, id]);
      await appendAudit(user, "delete", col, id, existing);
      return send(res, 200, { ok: true });
    }
    fail(404, "المسار غير موجود");
    });
  }
  fail(404, "المسار غير موجود");
}
function serveStatic(req, res, url) {
  const files = {
    "/": ["index.html", "text/html; charset=utf-8"],
    "/index.html": ["index.html", "text/html; charset=utf-8"],
    "/seed/seed.json": ["seed/seed.json", "application/json; charset=utf-8"],
  };
  if (url.pathname === "/favicon.ico") {
    res.writeHead(204); return res.end();
  }
  const item = files[url.pathname];
  if (!item) {
    res.writeHead(404, { "X-Content-Type-Options": "nosniff" }); return res.end("Not found");
  }
  const file = path.join(ROOT, item[0]);
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, {
      "Content-Type": item[1], "Content-Length": data.length, "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  });
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else if ((req.method === "GET" || req.method === "HEAD") && url.pathname.startsWith("/_blob/")) await serveFile(req, res, url);
    else if (req.method === "GET" && url.pathname.startsWith("/v/")) await stampPage(req, res, url);
    else if ((req.method === "GET" || req.method === "POST") && url.pathname.startsWith("/c/")) await clientPage(req, res, url);
    else if (req.method === "GET" || req.method === "HEAD") serveStatic(req, res, url);
    else send(res, 405, { error: "الطريقة غير مسموحة" });
  } catch (error) {
    if (error.code === "42P01") {
      console.error("[DATABASE_SCHEMA_MISSING] Required database tables are missing. Apply db/schema.sql to development and use the normal publish schema migration for production. Startup/build never create tables.");
      if (!res.headersSent) send(res, 503, { code: "DATABASE_SCHEMA_MISSING", error: "جداول قاعدة البيانات غير مكتملة. يرجى التواصل مع مسؤول النظام لتطبيق مخطط قاعدة البيانات." });
      else res.destroy();
      return;
    }
    if (!res.headersSent) send(res, error.status || 500, { error: error.status ? error.message : "حدث خطأ في الخادم" });
    else res.destroy();
    if (!error.status) console.error(error);
  }
});
server.listen(PORT, "0.0.0.0", () => {
  console.log(`NPI application listening on 0.0.0.0:${PORT}`);
  // 42P01 = tables not created yet (first deployment): nothing to correct
  healNegativeStock().catch(error => { if (error.code !== "42P01") console.error("[stock] negative-balance correction failed", error); });
});
process.on("SIGTERM", () => server.close(() => pool.end().finally(() => process.exit(0))));
process.on("SIGINT", () => server.close(() => pool.end().finally(() => process.exit(0))));
