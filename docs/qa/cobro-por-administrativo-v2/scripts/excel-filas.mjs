// Verifica qué filas exporta el Excel de Cobro: una por envío y una vacía por administrativo sin envíos visibles.
// Uso: node excel-filas.mjs <api> <archivo-credenciales>
// Lee el escenario ficticio «SINTETICO 50D6» (solo lectura) y crea un administrativo SENTENCIA propio sin judicial.
import fs from "node:fs";
import crypto from "node:crypto";
import zlib from "node:zlib";

const API = process.argv[2];
const credenciales = fs.readFileSync(process.argv[3], "utf8").replace(/^\uFEFF/, "");
const resultados = [];
const control = (nombre, ok, detalle = "") => {
  resultados.push({ nombre, ok: Boolean(ok) });
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}${detalle ? ` — ${detalle}` : ""}`);
};

const token = (await (await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: credenciales })).json()).accessToken;
const h = { Authorization: `Bearer ${token}` };

// Lector mínimo de XLSX (zip + hoja 1, cadenas en línea o compartidas) para no depender de librerías.
function leerZip(buf) {
  const archivos = {};
  let fin = buf.length - 22;
  while (buf.readUInt32LE(fin) !== 0x06054b50) fin--;
  let p = buf.readUInt32LE(fin + 16);
  const total = buf.readUInt16LE(fin + 10);
  for (let i = 0; i < total; i++) {
    const metodo = buf.readUInt16LE(p + 10), comp = buf.readUInt32LE(p + 20);
    const nLen = buf.readUInt16LE(p + 28), xLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.toString("utf8", p + 46, p + 46 + nLen);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const datos = buf.subarray(inicio, inicio + comp);
    archivos[nombre] = metodo === 8 ? zlib.inflateRawSync(datos) : datos;
    p += 46 + nLen + xLen + cLen;
  }
  return archivos;
}
const desescapar = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function filas(buf) {
  const z = leerZip(buf);
  const compartidas = z["xl/sharedStrings.xml"]
    ? [...z["xl/sharedStrings.xml"].toString().matchAll(/<si>(.*?)<\/si>/gs)].map((m) => desescapar(m[1].replace(/<[^>]+>/g, "")))
    : [];
  const hoja = z["xl/worksheets/sheet1.xml"].toString();
  const col = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return [...hoja.matchAll(/<row[^>]*>(.*?)<\/row>/gs)].map((m) => {
    const fila = [];
    for (const c of m[1].matchAll(/<c ([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const ref = /r="([A-Z]+\d+)"/.exec(c[1])[1];
      const tipo = /t="(\w+)"/.exec(c[1])?.[1];
      const cuerpo = c[2] ?? "";
      const v = /<v>(.*?)<\/v>/s.exec(cuerpo)?.[1];
      const t = /<t[^>]*>(.*?)<\/t>/s.exec(cuerpo)?.[1];
      fila[col(ref)] = tipo === "s" ? compartidas[Number(v)] : desescapar(t ?? v ?? "");
    }
    return fila;
  });
}

async function exportar(params) {
  const q = new URLSearchParams({ soloActivos: "true", ...params });
  const r = await fetch(`${API}/api/cobro/exportar?${q}`, { headers: { ...h, Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
  if (!r.ok) throw new Error(`exportar ${r.status}`);
  const [encabezado, ...resto] = filas(Buffer.from(await r.arrayBuffer()));
  return resto.map((f) => Object.fromEntries(encabezado.map((k, i) => [k, f[i] ?? ""])));
}
const celda = (fila, prefijo) => fila[Object.keys(fila).find((k) => k.startsWith(prefijo))] ?? "";

// 1) Escenario ficticio sin históricos: el SENTENCIA (caso 6) solo tiene un retirado → «sin envíos visibles».
const sin = await exportar({ busqueda: "SINTETICO 50D6" });
control("sin históricos: 1 fila (el administrativo SENTENCIA sin envíos visibles)", sin.length === 1, `${sin.length} filas`);
control("esa fila deja vacías las columnas del envío", sin[0] && ["Documento", "Fecha de envío", "Plazo", "Estado del envío"].every((k) => celda(sin[0], k) === ""));
control("esa fila trae la carátula de su judicial", sin[0] && /JUDICIAL 10/.test(celda(sin[0], "Carátula")), celda(sin[0] ?? {}, "Carátula"));

// 2) Con históricos: una fila por envío, retirados con «Plazo no registrado».
const con = await exportar({ busqueda: "SINTETICO 50D6", incluirHistoricos: "true" });
control("con históricos: 3 filas, una por envío retirado", con.length === 3, `${con.length} filas`);
control("los retirados dicen «Plazo no registrado» y «Retirado»", con.every((f) => celda(f, "Plazo") === "Plazo no registrado" && /Retirado/.test(celda(f, "Estado del envío"))), con.map((f) => `${celda(f, "Plazo")}/${celda(f, "Estado del envío")}`).join(", "));
control("el envío del judicial compartido sale una sola vez", con.filter((f) => /JUDICIAL 10/.test(celda(f, "Carátula"))).length === 1);

// 3) Administrativo SENTENCIA propio sin judicial: una fila con las columnas del judicial y del envío vacías.
const marca = `QA FRONT EXCEL ${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
const casos = await (await fetch(`${API}/api/casos?page=1&pageSize=50&soloActivos=true&busqueda=SINTETICO%2050D6`, { headers: h })).json();
const sentencia = casos.items.find((c) => c.esSentenciaJudicial);
const cliente = (await (await fetch(`${API}/api/clientes?page=1&pageSize=1&soloActivos=true`, { headers: h })).json()).items[0];
const alta = await fetch(`${API}/api/casos`, {
  method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({
    numeroExpedienteAnses: null, numeroBeneficio: null, tipoBeneficioId: null,
    tipoExpedienteAdministrativoId: sentencia.tipoExpedienteAdministrativoId,
    titulo: `${marca} sin judicial`, faseInterna: "Judicial", tipoTramite: null,
    clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }],
  }),
});
control("alta de administrativo SENTENCIA propio sin judicial", alta.ok, String(alta.status));
const sinJudicial = await exportar({ busqueda: marca });
control("sin judicial: 1 fila", sinJudicial.length === 1, `${sinJudicial.length} filas`);
control("sin judicial: administrativo y cliente completos; judicial y envío vacíos",
  sinJudicial[0] && celda(sinJudicial[0], "Administrativo") === `${marca} sin judicial` && celda(sinJudicial[0], "Cliente principal") !== "" &&
  ["Carátula", "N.º judicial", "Documento", "Plazo", "Estado del envío"].every((k) => celda(sinJudicial[0], k) === ""));

const fallas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} controles OK`);
process.exit(fallas ? 1 : 0);
