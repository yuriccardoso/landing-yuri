// Lista de espera da Athletica Academy, no servidor do Yuri (sem Supabase, sem dependências).
// POST /academy/api/inscricao  -> grava uma inscrição (JSON)
// GET  /academy/api/lista.csv  -> baixa a lista (usuário "yuri" e a senha de LISTA_SENHA)
// GET  /academy/api/saude      -> "ok"
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const DATA = process.env.DATA_DIR || "/data", FILE = path.join(DATA, "lista_espera.jsonl");
const SENHA = process.env.LISTA_SENHA || "", PORT = Number(process.env.PORT || 8080);
const PROF = ["Fisioterapeuta","Profissional de Educação Física","Nutricionista","Psicólogo(a)","Estudante","Outra"];
const AREAS = ["Fisioterapia","Educação Física","Nutrição","Psicologia do Esporte","Gestão e Empreendedorismo"];
fs.mkdirSync(DATA, { recursive: true });
const emails = new Set();
if (fs.existsSync(FILE)) for (const l of fs.readFileSync(FILE, "utf8").split("\n")) { try { emails.add(JSON.parse(l).email); } catch {} }
const hits = new Map(); // limite simples: 20 envios por IP por hora
function limited(ip) { const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 3600e3); a.push(now); hits.set(ip, a); return a.length > 20; }
function valid(b) {
  const s = v => (typeof v === "string" ? v.trim() : "");
  const r = { nome: s(b.nome), whatsapp: s(b.whatsapp).replace(/\D/g, ""), email: s(b.email).toLowerCase(), profissao: s(b.profissao),
    cidade: s(b.cidade) || null, areas: Array.isArray(b.areas) ? b.areas.filter(a => AREAS.includes(a)) : [], autorizacao: b.autorizacao === true,
    origem: s(b.origem).slice(0, 200) || null };
  if (r.nome.length < 2 || r.nome.length > 120) return null;
  if (!/^[0-9]{10,13}$/.test(r.whatsapp)) return null;
  if (r.email.length > 160 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) return null;
  if (!PROF.includes(r.profissao) || !r.autorizacao) return null;
  if (r.cidade && r.cidade.length > 80) return null;
  return r;
}
const csvCell = v => { let t = Array.isArray(v) ? v.join("; ") : v == null ? "" : String(v); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
function send(res, code, body, type = "application/json; charset=utf-8", extra = {}) { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", ...extra }); res.end(body); }
http.createServer((req, res) => {
  const url = req.url.split("?")[0], ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  if (req.method === "GET" && url === "/academy/api/saude") return send(res, 200, "ok", "text/plain");
  if (req.method === "GET" && url === "/academy/api/lista.csv") {
    const [u, p] = Buffer.from((req.headers.authorization || "").replace(/^Basic /, ""), "base64").toString().split(":");
    const ok = SENHA && u === "yuri" && p && p.length === SENHA.length && crypto.timingSafeEqual(Buffer.from(p), Buffer.from(SENHA));
    if (!ok) return send(res, 401, "Senha necessária", "text/plain", { "WWW-Authenticate": 'Basic realm="Lista de espera"' });
    const cols = ["criado_em","nome","whatsapp","email","profissao","cidade","areas","origem"];
    const rows = fs.existsSync(FILE) ? fs.readFileSync(FILE, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
    const csv = "\ufeff" + [cols.join(","), ...rows.map(r => cols.map(c => csvCell(r[c])).join(","))].join("\r\n");
    return send(res, 200, csv, "text/csv; charset=utf-8", { "Content-Disposition": 'attachment; filename="lista-espera-academy.csv"' });
  }
  if (req.method === "POST" && url === "/academy/api/inscricao") {
    if (limited(ip)) return send(res, 429, '{"erro":"muitas tentativas"}');
    let raw = ""; req.setEncoding("utf8");
    req.on("data", c => { raw += c; if (raw.length > 10000) req.destroy(); });
    req.on("end", () => {
      let b; try { b = JSON.parse(raw); } catch { return send(res, 400, '{"erro":"formato"}'); }
      const r = valid(b || {}); if (!r) return send(res, 400, '{"erro":"dados"}');
      if (emails.has(r.email)) return send(res, 409, '{"erro":"já inscrito"}');
      r.criado_em = new Date().toISOString();
      fs.appendFileSync(FILE, JSON.stringify(r) + "\n"); emails.add(r.email);
      return send(res, 201, '{"ok":true}');
    });
    return;
  }
  send(res, 404, '{"erro":"não encontrado"}');
}).listen(PORT, () => console.log("lista de espera ouvindo na porta " + PORT));
