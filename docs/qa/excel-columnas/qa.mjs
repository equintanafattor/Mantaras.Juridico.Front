// Recorrido de la modal de columnas de Excel en Chrome, escritorio (1440) y celular emulado (390).
// Requiere el front en QA_FRONT (por defecto http://localhost:3000) apuntando a una API de QA en QA_API
// (por defecto http://localhost:5099) conectada a una base aislada con datos sintéticos «QACOL».
// QA_LOGIN_FILE: JSON {email,password} de un administrador de QA, fuera del repositorio.
// QA_PLAYWRIGHT / QA_EXCELJS: rutas a los paquetes si no están instalados en el proyecto.
// Nunca apuntar a producción ni a una copia de producción.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA_PLAYWRIGHT ?? "playwright");
const ExcelJS = require(process.env.QA_EXCELJS ?? "exceljs");
const FRONT = process.env.QA_FRONT ?? "http://localhost:3000";
const API = process.env.QA_API ?? "http://localhost:5099";
const BUSQUEDA = process.env.QA_BUSQUEDA ?? "QACOL";
const login = JSON.parse((await readFile(process.env.QA_LOGIN_FILE, "utf8")).replace(/^\uFEFF/, ""));
const salida = new URL("./", import.meta.url);
const captura = archivo => fileURLToPath(new URL(archivo, salida));
const descargas = await mkdtemp(join(tmpdir(), "qa-excel-columnas-"));

const LISTADOS = [
  { ruta: "/clientes", api: "clientes", buscar: "Buscar clientes",
    subconjunto: ["cliente", "dni", "domicilio", "estado"],
    valores: { cliente: i => i.nombreCompleto, dni: i => i.dni, domicilio: i => i.domicilio, estado: i => i.activo ? "Activo" : "Inactivo" } },
  { ruta: "/casos", api: "casos", buscar: "Buscar expedientes administrativos",
    subconjunto: ["expedienteAdministrativo", "numeroExpedienteAnses", "tipoTramite", "estado"],
    valores: { expedienteAdministrativo: i => i.titulo, numeroExpedienteAnses: i => i.numeroExpedienteAnses, tipoTramite: i => i.tipoTramite, estado: i => i.activo ? "Activo" : "Inactivo" } },
  { ruta: "/expedientes", api: "expedientes", buscar: "Buscar expedientes judiciales",
    subconjunto: ["caratula", "numeroExpediente", "tipoTramite", "estado"],
    valores: { caratula: i => i.caratula, numeroExpediente: i => i.numeroExpediente, tipoTramite: i => i.tipoTramite, estado: i => i.activo ? "Activo" : "Inactivo" } },
];
const COBRO = ["Clientes", "Cliente principal", "Carátula", "N.º expediente", "Documento", "Fecha de envío",
  "Vencimiento", "Fecha en Agenda (referencia)", "Estado del seguimiento", "Estado del judicial",
  "Retirado de cobro", "Fecha de retiro", "Retirado por"];

const resultados = [];
const ok = (tam, listado, caso, detalle = {}) => {
  resultados.push({ tamaño: tam, listado, caso, ok: true, ...detalle });
  console.log("OK", tam, listado, caso);
};

// ---------- API directa: referencia para comparar celdas ----------
const token = (await (await fetch(API + "/api/auth/login", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login),
})).json()).accessToken;
const apiGet = async ruta => {
  const r = await fetch(API + ruta, { headers: { Authorization: "Bearer " + token } });
  assert.equal(r.status, 200, ruta);
  return r.json();
};
async function listadoCompleto(api, filtros) {
  const items = [];
  for (let page = 1; ; page++) {
    const q = new URLSearchParams(filtros); q.set("page", page); q.set("pageSize", 50);
    const r = await apiGet(`/api/${api}?${q}`);
    items.push(...r.items);
    if (page >= r.totalPages) return items;
  }
}

async function leerLibro(ruta) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(ruta);
  assert.equal(libro.worksheets.length, 1);
  const hoja = libro.worksheets[0];
  const filas = [];
  hoja.eachRow({ includeEmpty: false }, fila => {
    const celdas = [];
    for (let c = 1; c <= hoja.columnCount; c++) {
      const v = fila.getCell(c).value;
      celdas.push(v == null ? "" : typeof v === "object" && "richText" in v ? v.richText.map(t => t.text).join("") : String(v));
    }
    filas.push(celdas);
  });
  return { encabezados: filas[0] ?? [], datos: filas.slice(1), formulas: hoja.getSheetValues().flat().some(v => v && typeof v === "object" && "formula" in v) };
}

// ---------- Navegador ----------
const navegador = await chromium.launch({ channel: process.env.QA_CHANNEL ?? "chrome" });
const TAMAÑOS = [
  { nombre: "escritorio", viewport: { width: 1440, height: 880 } },
  { nombre: "celular", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
];

async function sinDescarga(page, accion, ms = 2500) {
  let hubo = false;
  const marcar = () => { hubo = true; };
  page.on("download", marcar);
  await accion();
  await page.waitForTimeout(ms);
  page.off("download", marcar);
  assert.equal(hubo, false, "no debía descargarse ningún archivo");
}

async function sinDesborde(page) {
  const { ancho, vista } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, vista: window.innerWidth }));
  assert.ok(ancho <= vista, `desborde horizontal: ${ancho} > ${vista}`);
}

for (const tam of TAMAÑOS) {
  const { nombre, ...opciones } = tam;
  const contexto = await navegador.newContext({ ...opciones, acceptDownloads: true, locale: "es-AR" });
  const page = await contexto.newPage();
  const exportaciones = [];
  page.on("request", r => { if (/\/exportar\?/.test(r.url())) exportaciones.push(r.url()); });

  await page.goto(FRONT + "/login");
  await page.locator("#login-email").fill(login.email);
  await page.locator("#login-password").fill(login.password);
  await page.locator("#login-password").press("Enter");
  await page.waitForURL(u => !u.pathname.startsWith("/login"));

  for (const L of LISTADOS) {
    const catalogo = await apiGet(`/api/${L.api}/exportar/columnas`);
    const encabezadoDe = Object.fromEntries(catalogo.map(c => [c.clave, c.encabezado]));
    await page.goto(FRONT + L.ruta);
    const boton = page.getByRole("button", { name: "Exportar Excel" });
    await boton.waitFor();

    // Filtros: inactivos incluidos + búsqueda. Se espera la respuesta del listado con ambos.
    const listado = page.waitForResponse(r => r.url().startsWith(`${API}/api/${L.api}?`) &&
      r.url().includes("busqueda=" + BUSQUEDA) && r.url().includes("soloActivos=false") && r.status() === 200);
    await page.getByLabel("Incluir inactivos").check();
    await page.getByLabel(L.buscar).fill(BUSQUEDA);
    await listado;
    await page.waitForFunction(b => !b.disabled, await boton.elementHandle());

    // 1. Catálogo con error y reintento.
    await page.route(`**/api/${L.api}/exportar/columnas`, r => r.fulfill({ status: 500, body: "{}", contentType: "application/json" }));
    await boton.click();
    const dialogo = page.getByRole("dialog");
    await dialogo.getByText("No se pudieron cargar las columnas disponibles.").waitFor({ timeout: 15000 });
    assert.equal(await dialogo.getByRole("button", { name: "Descargar" }).isDisabled(), true);
    await page.screenshot({ path: captura(`${nombre}-${L.api}-catalogo-error.png`) });
    await page.unroute(`**/api/${L.api}/exportar/columnas`);
    await dialogo.getByRole("button", { name: "Reintentar" }).click();
    const casillas = dialogo.getByRole("checkbox");
    await casillas.first().waitFor();
    ok(nombre, L.api, "catálogo: error 500 y reintento");

    // 2. Todas marcadas al abrir, en el orden y con los encabezados del servidor.
    const etiquetas = await dialogo.locator("label").allInnerTexts();
    assert.deepEqual(etiquetas.map(t => t.trim()), catalogo.map(c => c.encabezado));
    assert.equal(await casillas.count(), catalogo.length);
    for (const c of await casillas.all()) assert.equal(await c.isChecked(), true);
    await dialogo.getByText(`${catalogo.length} de ${catalogo.length} columnas`).waitFor();
    await sinDesborde(page);
    await page.screenshot({ path: captura(`${nombre}-${L.api}-modal.png`) });
    ok(nombre, L.api, "todas marcadas inicialmente con el catálogo del servidor", { columnas: catalogo.length });

    // 3. Quitar todas: cero columnas, Descargar deshabilitado y aviso.
    await dialogo.getByRole("button", { name: "Quitar todas" }).click();
    for (const c of await casillas.all()) assert.equal(await c.isChecked(), false);
    await dialogo.getByText("Elegí al menos una columna para descargar.").waitFor();
    assert.equal(await dialogo.getByRole("button", { name: "Descargar" }).isDisabled(), true);
    await dialogo.getByText(`0 de ${catalogo.length} columnas`).waitFor();
    await page.screenshot({ path: captura(`${nombre}-${L.api}-cero.png`) });
    ok(nombre, L.api, "quitar todas: cero columnas bloquea la descarga");

    // 4. Marcar todas.
    await dialogo.getByRole("button", { name: "Marcar todas" }).click();
    for (const c of await casillas.all()) assert.equal(await c.isChecked(), true);
    assert.equal(await dialogo.getByRole("button", { name: "Descargar" }).isEnabled(), true);
    ok(nombre, L.api, "marcar todas");

    // 5. Error real del servidor: se altera en tránsito una clave → 400 ColumnaDesconocida. Sin archivo.
    await dialogo.getByRole("button", { name: "Quitar todas" }).click();
    for (const clave of L.subconjunto) await dialogo.getByLabel(encabezadoDe[clave], { exact: true }).check();
    await page.route(`**/api/${L.api}/exportar?*`, r => r.continue({ url: r.request().url() + "&columnas=claveInexistenteQA" }));
    await sinDescarga(page, () => dialogo.getByRole("button", { name: "Descargar" }).click());
    await dialogo.getByRole("alert").filter({ hasText: "claveInexistenteQA" }).waitFor();
    await page.screenshot({ path: captura(`${nombre}-${L.api}-error-400.png`) });
    await page.unroute(`**/api/${L.api}/exportar?*`);
    ok(nombre, L.api, "400 real Exportacion.ColumnaDesconocida visible y sin descarga");

    // 6. Respuesta sin X-Exportacion-Columnas (servidor anterior): no se entrega el archivo.
    await page.route(`**/api/${L.api}/exportar?*`, async r => {
      const real = await r.fetch();
      const headers = { ...real.headers() };
      delete headers["x-exportacion-columnas"];
      await r.fulfill({ response: real, headers });
    });
    await sinDescarga(page, () => dialogo.getByRole("button", { name: "Descargar" }).click());
    await dialogo.getByText("El servidor no confirmó las columnas elegidas. No se descargó el archivo.").waitFor();
    await page.unroute(`**/api/${L.api}/exportar?*`);
    ok(nombre, L.api, "sin X-Exportacion-Columnas no hay descarga");

    // 7. Reintento sin recargar, con la misma selección: subconjunto descargado y verificado celda por celda.
    for (const clave of L.subconjunto) assert.equal(await dialogo.getByLabel(encabezadoDe[clave], { exact: true }).isChecked(), true);
    const pedido = exportaciones.length;
    const [descarga, respuesta] = await Promise.all([
      page.waitForEvent("download"),
      page.waitForResponse(r => r.url().startsWith(`${API}/api/${L.api}/exportar?`)),
      dialogo.getByRole("button", { name: "Descargar" }).click(),
    ]);
    const url = new URL(exportaciones.at(-1));
    assert.ok(exportaciones.length > pedido);
    assert.deepEqual(url.searchParams.getAll("columnas"), L.subconjunto);
    assert.equal(url.searchParams.get("busqueda"), BUSQUEDA);
    assert.equal(url.searchParams.get("soloActivos"), "false");
    assert.equal(url.searchParams.has("page"), false);
    assert.equal(respuesta.headers()["x-exportacion-columnas"], L.subconjunto.join(","));
    await dialogo.waitFor({ state: "hidden" });
    const archivo = join(descargas, `${nombre}-${L.api}-subconjunto.xlsx`);
    await descarga.saveAs(archivo);
    const libro = await leerLibro(archivo);
    const referencia = await listadoCompleto(L.api, { busqueda: BUSQUEDA, soloActivos: "false" });
    assert.deepEqual(libro.encabezados, L.subconjunto.map(c => encabezadoDe[c]));
    assert.equal(libro.datos.length, referencia.length);
    assert.ok(referencia.length > 0);
    referencia.forEach((item, f) => L.subconjunto.forEach((clave, c) =>
      assert.equal(libro.datos[f][c], L.valores[clave](item) ?? "", `${L.api} fila ${f + 2} ${clave}`)));
    assert.equal(libro.formulas, false);
    const soloActivos = (await apiGet(`/api/${L.api}?busqueda=${BUSQUEDA}&soloActivos=true&page=1&pageSize=1`)).totalItems;
    ok(nombre, L.api, "reintento: subconjunto, filtros y celdas coinciden", {
      archivo: descarga.suggestedFilename(), encabezado: respuesta.headers()["x-exportacion-columnas"],
      filas: libro.datos.length, filasSoloActivos: soloActivos, celdasComparadas: libro.datos.length * L.subconjunto.length,
    });

    // 8. Todas las columnas: encabezados completos y mismas filas.
    await boton.click();
    await casillas.first().waitFor();
    const [descargaTodas, respuestaTodas] = await Promise.all([
      page.waitForEvent("download"),
      page.waitForResponse(r => r.url().startsWith(`${API}/api/${L.api}/exportar?`)),
      dialogo.getByRole("button", { name: "Descargar" }).click(),
    ]);
    assert.equal(respuestaTodas.headers()["x-exportacion-columnas"], catalogo.map(c => c.clave).join(","));
    const archivoTodas = join(descargas, `${nombre}-${L.api}-todas.xlsx`);
    await descargaTodas.saveAs(archivoTodas);
    const libroTodas = await leerLibro(archivoTodas);
    assert.deepEqual(libroTodas.encabezados, catalogo.map(c => c.encabezado));
    assert.equal(libroTodas.datos.length, referencia.length);
    const primera = catalogo[0].clave;
    referencia.forEach((item, f) => assert.equal(libroTodas.datos[f][0], L.valores[primera](item) ?? ""));
    ok(nombre, L.api, "todas las columnas", { columnas: libroTodas.encabezados.length, filas: libroTodas.datos.length });
  }

  // Cobro: descarga directa, sin modal ni `columnas`, con sus 13 columnas.
  await page.goto(FRONT + "/cobro");
  const botonCobro = page.getByRole("button", { name: "Exportar Excel" });
  await botonCobro.waitFor();
  await page.waitForFunction(b => !b.disabled, await botonCobro.elementHandle(), { timeout: 20000 });
  const [descargaCobro, respuestaCobro] = await Promise.all([
    page.waitForEvent("download"),
    page.waitForResponse(r => r.url().startsWith(`${API}/api/expedientes/cobro/exportar?`)),
    botonCobro.click(),
  ]);
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(new URL(respuestaCobro.url()).searchParams.has("columnas"), false);
  assert.equal(respuestaCobro.headers()["x-exportacion-columnas"], undefined);
  const archivoCobro = join(descargas, `${nombre}-cobro.xlsx`);
  await descargaCobro.saveAs(archivoCobro);
  const libroCobro = await leerLibro(archivoCobro);
  assert.deepEqual(libroCobro.encabezados, COBRO);
  await sinDesborde(page);
  ok(nombre, "cobro", "descarga directa sin modal con 13 columnas", { filas: libroCobro.datos.length });

  await contexto.close();
}

await navegador.close();
await writeFile(new URL("resultados.json", salida), JSON.stringify({
  fecha: new Date().toISOString(), front: FRONT, api: API, busqueda: BUSQUEDA, resultados,
}, null, 2) + "\n");
console.log(`\n${resultados.length} verificaciones OK`);
