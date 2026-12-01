// QA real de la carga de días inhábiles por período contra una API con base aislada y vacía (:5099) y el front en :3000.
// Uso: QA_EMAIL=... QA_PASSWORD=... node rango.mjs <carpeta-salida>
// Usar sólo con una base descartable: crea y desactiva días inhábiles e importa los feriados 2026 desde la fuente oficial.
// No intercepta respuestas para inventarlas. Donde altera un envío (demora, corte o cuerpo inválido), contesta la API real.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000", API = "http://localhost:5099";
const OUT = path.resolve(process.argv[2] ?? "salida-rango"), CAP = path.join(OUT, "capturas");
fs.mkdirSync(CAP, { recursive: true });
const login = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD }) });
if (!login.ok) throw new Error(`Login falló: ${login.status}`);
const sesion = await login.json();
const H = { Authorization: `Bearer ${sesion.accessToken}`, "Content-Type": "application/json" };
async function api(method, url, body) {
  const r = await fetch(`${API}${url}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
const DIAS = "/api/dias-inhabiles";
async function delAnio(anio) {
  const items = [];
  for (let page = 1, total = 1; page <= total; page++) { const r = await api("GET", `${DIAS}?anio=${anio}&soloActivos=false&page=${page}&pageSize=100`); total = r.totalPages; items.push(...r.items); }
  return items;
}
async function delRango(desde, hasta) {
  const anios = [...new Set([desde, hasta].map((f) => f.slice(0, 4)))];
  return (await Promise.all(anios.map(delAnio))).flat().filter((d) => d.fecha >= desde && d.fecha <= hasta);
}
const ddmm = (iso) => iso.split("-").reverse().join("/");

const resultados = [];
function ok(nombre, cond, detalle = "") {
  resultados.push({ nombre, ok: !!cond, detalle: cond ? "" : String(detalle) });
  console.log(`${cond ? "OK  " : "FAIL"} ${nombre}${cond || !detalle ? "" : ` — ${detalle}`}`);
}
async function bloque(nombre, fn) {
  console.log(`\n== ${nombre}`);
  try { await fn(); } catch (e) { ok(`${nombre}: se completó sin excepciones`, false, e.message.split("\n").slice(0, 3).join(" | ")); }
}

// ---------- Datos: 2026 importado de la fuente oficial ----------
const vista = await api("GET", `${DIAS}/importacion-nacional/2026/vista-previa`);
await api("POST", `${DIAS}/importacion-nacional/2026`, { huella: vista.huella, fechasRevisionIncluidas: [] });

async function probar({ id, vp, movil, mesFeria, inactivoManual, activoManual, cruce, mesImportado, importadoInactivo, libre }) {
  const nav = await chromium.launch({ channel: "chrome" });
  const ctx = await nav.newContext({ viewport: vp, hasTouch: movil, isMobile: movil, deviceScaleFactor: 1, locale: "es-AR" });
  await ctx.addInitScript((s) => { try { sessionStorage.setItem("mantaras.auth.session", s); } catch {} }, JSON.stringify(sesion));
  const page = await ctx.newPage();
  const consola = [], respuestasMalas = [], esperadas = [];
  page.on("pageerror", (e) => consola.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) respuestasMalas.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  const captura = (nombre) => page.screenshot({ path: path.join(CAP, `${id}_${nombre}.png`) });
  const panel = page.locator("section[aria-label='Días inhábiles']");
  const dialogo = page.getByRole("dialog").first();
  const p = (texto) => `${id}: ${texto}`;
  const sinScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  async function config(anio) {
    await page.goto(`${BASE}/agenda/configuracion`); await page.waitForLoadState("networkidle");
    if (anio) await filtrar(anio);
  }
  async function filtrar(anio) {
    await page.locator("#dias-inhabiles-anio").fill(String(anio));
    await page.getByRole("button", { name: "Aplicar año" }).click();
    await panel.getByText(`Consulta: ${anio}.`).waitFor();
    // networkidle puede cumplirse antes de que salga la consulta: se espera a que termine la carga en pantalla.
    await panel.getByText(/Consultando el calendario importado/).waitFor({ state: "detached" });
    await panel.getByLabel("Cargando días inhábiles").waitFor({ state: "detached" });
  }
  async function abrirPeriodo(desde, hasta, descripcion) {
    await panel.getByRole("button", { name: "Nuevo día inhábil" }).click();
    await dialogo.getByText("Un período", { exact: true }).click();
    await dialogo.locator("#dia-inhabil-desde").fill(desde);
    await dialogo.locator("#dia-inhabil-hasta").fill(hasta);
    await dialogo.locator("#dia-inhabil-descripcion").fill(descripcion);
  }
  const cantidad = () => dialogo.locator("#dia-inhabil-cantidad").innerText();
  const guardar = () => dialogo.getByRole("button", { name: "Guardar período" });
  // isVisible() no detecta un texto tapado por el pie fijo: se compara la posición con la del botón.
  async function errorALaVista(nombre) {
    await page.waitForTimeout(400);
    const alerta = await dialogo.getByRole("alert").boundingBox(), boton = await guardar().boundingBox();
    ok(p(`${nombre}: el error queda a la vista, por encima del pie`), alerta && alerta.y >= 0 && alerta.y + alerta.height <= boton.y, JSON.stringify({ alerta, boton }));
  }
  const esPost = (r) => r.url().endsWith("/dias-inhabiles/rango") && r.method() === "POST";
  async function guardarYLeer() {
    const [r] = await Promise.all([page.waitForResponse((x) => esPost(x.request())), guardar().click()]);
    const cuerpo = await r.json();
    await dialogo.getByText("Resultado de la carga").waitFor();
    return cuerpo;
  }
  async function cifras() {
    return Object.fromEntries(await dialogo.locator("dl > div").evaluateAll((els) => els.map((e) => [e.querySelector("dt").textContent, Number(e.querySelector("dd").textContent)])));
  }
  async function coincide(nombre, r) {
    const c = await cifras();
    ok(p(`${nombre}: la pantalla muestra las cantidades del backend`), c["Días del período"] === r.totalDias && c["Agregados"] === r.agregados && c["Omitidos activos"] === r.omitidosActivos && c["Omitidos inactivos"] === r.omitidosInactivos, JSON.stringify({ c, r }));
    ok(p(`${nombre}: agregados + omitidos = total`), r.totalDias === r.agregados + r.omitidosActivos + r.omitidosInactivos);
  }
  const listo = async () => { await dialogo.getByRole("button", { name: "Listo" }).click(); await dialogo.waitFor({ state: "detached" }); };
  // Los días del mes que la pantalla marca como inhábiles (grilla en escritorio, lista en celular).
  const inhabilesEnCalendario = (mes) => page.evaluate((m) => [...document.querySelectorAll("section[aria-label='Calendario mensual'] time[datetime]")]
    .filter((t) => t.offsetParent && t.getAttribute("datetime").startsWith(m) && /Día inhábil/.test((t.closest("li") ?? t.parentElement.parentElement).innerHTML))
    .map((t) => t.getAttribute("datetime")).sort(), mes);
  async function verCalendario(mes) {
    await page.getByRole("group", { name: "Vista de Agenda" }).getByRole("button", { name: "Calendario" }).click();
    await page.locator("#agenda-periodo").fill(mes); await page.waitForLoadState("networkidle"); await page.waitForTimeout(300);
  }

  const anio = mesFeria.desde.slice(0, 4), feria = `Feria judicial ${id}`;
  const previo = await api("POST", DIAS, { fecha: activoManual, descripcion: `Asueto previo ${id}` });
  const apagado = await api("POST", DIAS, { fecha: inactivoManual, descripcion: `Inactivo previo ${id}` });
  await api("DELETE", `${DIAS}/${apagado.diaInhabilId}`);

  await bloque(p("formulario"), async () => {
    await config(anio);
    await panel.getByRole("button", { name: "Nuevo día inhábil" }).click();
    ok(p("abre en «Un día»"), await dialogo.getByRole("radio", { name: "Un día" }).isChecked() && await dialogo.locator("#dia-inhabil-fecha").isVisible());
    await dialogo.locator("#dia-inhabil-descripcion").fill("Texto que se conserva");
    await captura("01-un-dia");
    await dialogo.getByText("Un período", { exact: true }).click();
    ok(p("período: muestra Desde y Hasta y conserva la descripción"), await dialogo.locator("#dia-inhabil-desde").isVisible() && await dialogo.locator("#dia-inhabil-hasta").isVisible() && await dialogo.locator("#dia-inhabil-fecha").count() === 0 && await dialogo.locator("#dia-inhabil-descripcion").inputValue() === "Texto que se conserva");
    ok(p("explica que las dos fechas están incluidas"), await dialogo.getByText("Desde y Hasta están incluidas.").isVisible());
    ok(p("explica que lo existente se conserva y lo inactivo no se reactiva"), await dialogo.getByText(/las inactivas no se reactivan/).count() === 1);
    ok(p("aclara que no reemplaza la importación nacional"), await dialogo.getByText(/no reemplaza la importación de los feriados nacionales/).count() === 1);
    let posts = 0; const contar = (r) => { if (esPost(r)) posts++; }; page.on("request", contar);
    await dialogo.locator("#dia-inhabil-desde").fill(mesFeria.hasta);
    await dialogo.locator("#dia-inhabil-hasta").fill(mesFeria.desde);
    ok(p("fechas invertidas: lo avisa antes de guardar"), /no puede ser anterior/.test(await cantidad()));
    await guardar().click();
    await errorALaVista("fechas invertidas");
    await captura("02-fechas-invertidas");
    await dialogo.getByText("¿Qué querés cargar?").scrollIntoViewIfNeeded(); await guardar().click();
    await errorALaVista("fechas invertidas otra vez");
    await dialogo.locator("#dia-inhabil-desde").fill(`${anio}-01-01`);
    await dialogo.locator("#dia-inhabil-hasta").fill(`${Number(anio) + 1}-06-30`);
    ok(p("período demasiado largo: lo avisa antes de guardar"), /máximo es 366/.test(await cantidad()));
    await guardar().click(); await page.waitForTimeout(300);
    ok(p("con datos inválidos no envía nada"), posts === 0, posts); page.off("request", contar);
    await page.keyboard.press("Escape");
    ok(p("al cerrar con datos, pide confirmar"), await page.getByText("¿Descartar los cambios?").isVisible());
    await page.getByRole("button", { name: "Descartar cambios" }).click();
    await dialogo.waitFor({ state: "detached" });
  });

  await bloque(p("mes completo con fechas ya cargadas"), async () => {
    const antes = [await api("GET", `${DIAS}/${previo.diaInhabilId}`), await api("GET", `${DIAS}/${apagado.diaInhabilId}`)];
    await config(anio);
    ok(p("cobertura antes: el año no está importado"), await panel.getByText(`${anio} no tiene feriados nacionales importados.`).isVisible());
    await abrirPeriodo(mesFeria.desde, mesFeria.hasta, feria);
    ok(p("mes completo: muestra 31 días antes de guardar"), /tiene 31 días/.test(await cantidad()), await cantidad());
    ok(p("formulario sin desplazamiento horizontal"), await sinScroll());
    const boton = await guardar().boundingBox();
    ok(p("«Guardar período» a la vista sin desplazarse"), boton && boton.y + boton.height <= vp.height, JSON.stringify(boton));
    if (movil) {
      const altos = await dialogo.locator("label:has(input[type=radio]), [data-slot=button]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height).filter((h) => h > 0));
      ok(p("opciones y botones táctiles de 40 px o más"), Math.min(...altos) >= 40, altos.join(","));
    }
    await captura("03-mes-completo");
    if (movil) { await dialogo.getByText(/no reemplaza la importación/).scrollIntoViewIfNeeded(); await captura("04-mes-completo-explicacion"); }

    // Guardado demorado con tres clics en el mismo instante.
    const enviados = []; const anotar = (r) => { if (esPost(r)) enviados.push(r.postDataJSON()); }; page.on("request", anotar);
    await page.route("**/dias-inhabiles/rango", async (r) => { await new Promise((s) => setTimeout(s, 1500)); await r.continue(); });
    const espera = page.waitForResponse((x) => esPost(x.request()));
    await guardar().evaluate((b) => { b.click(); b.click(); b.click(); });
    const guardando = dialogo.getByRole("button", { name: "Guardando…" }); await guardando.waitFor();
    ok(p("guardando: botón, cancelar y campos bloqueados"), await guardando.isDisabled() && await dialogo.getByRole("button", { name: "Cancelar" }).isDisabled() && await dialogo.locator("#dia-inhabil-desde").isDisabled() && await dialogo.getByRole("radio", { name: "Un día" }).isDisabled());
    await page.keyboard.press("Escape");
    ok(p("guardando: Escape no cierra"), await guardando.isVisible());
    await captura("05-guardando");
    const r = await (await espera).json();
    await dialogo.getByText("Resultado de la carga").waitFor();
    await page.unroute("**/dias-inhabiles/rango"); page.off("request", anotar);
    ok(p("tres clics: un solo envío"), enviados.length === 1, enviados.length);
    ok(p("envía el contrato acordado"), JSON.stringify(enviados[0]) === JSON.stringify({ fechaDesde: mesFeria.desde, fechaHasta: mesFeria.hasta, descripcion: feria }), JSON.stringify(enviados[0]));
    ok(p("mes completo: 29 agregados, 1 activo y 1 inactivo omitidos"), r.agregados === 29 && r.omitidosActivos === 1 && r.omitidosInactivos === 1, JSON.stringify(r));
    await coincide("mes completo", r);
    const aviso = dialogo.getByRole("region", { name: "Fechas inactivas que no se reactivaron" });
    ok(p("explica qué fecha inactiva no se reactivó"), (await aviso.innerText()).includes(ddmm(inactivoManual)) && /no se reactivó/.test(await aviso.innerText()) && !(await aviso.innerText()).includes(ddmm(activoManual)));
    ok(p("resultado sin desplazamiento horizontal"), await sinScroll());
    ok(p("resultado aclara que no importa feriados"), await dialogo.getByText(`no importa los feriados nacionales de ${anio}`).isVisible());
    await captura("06-resultado-mes");

    const guardados = await delRango(mesFeria.desde, mesFeria.hasta), nuevos = guardados.filter((d) => d.descripcion === feria);
    ok(p("base: 31 registros, uno por fecha, con las dos puntas"), guardados.length === 31 && new Set(guardados.map((d) => d.fecha)).size === 31 && nuevos.some((d) => d.fecha === mesFeria.desde) && nuevos.some((d) => d.fecha === mesFeria.hasta), guardados.length);
    ok(p("base: los 29 nuevos son activos y manuales"), nuevos.length === 29 && nuevos.every((d) => d.activo && d.origen === "Manual"));
    const despues = [await api("GET", `${DIAS}/${previo.diaInhabilId}`), await api("GET", `${DIAS}/${apagado.diaInhabilId}`)];
    ok(p("base: los dos existentes quedaron idénticos"), JSON.stringify(antes) === JSON.stringify(despues));

    await listo();
    ok(p("panel: resumen con lo agregado y lo omitido"), await panel.getByText(/29 días agregados y 2 omitidos \(1 inactivo que no se reactivó\)/).isVisible());
    const totalAnio = (await delAnio(anio)).length;
    ok(p("listado actualizado sin recargar"), await panel.getByText(new RegExp(`^${totalAnio} días · Página 1`)).isVisible(), totalAnio);
    const estado = await api("GET", `${DIAS}/importacion-nacional/estado?anio=${anio}`);
    ok(p("cobertura: el año sigue sin importar y la advertencia continúa"), estado.calendarioCargado === false && await panel.getByText(`${anio} no tiene feriados nacionales importados.`).isVisible());
    ok(p("cobertura: cuenta las fechas manuales nuevas"), estado.diasManualesActivos >= 30 && await panel.getByText(new RegExp(`${estado.diasManualesActivos} fechas cargadas a mano`)).isVisible(), JSON.stringify(estado));
    await panel.evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 90)); await page.waitForTimeout(300);
    await captura("07-panel-actualizado");
  });

  await bloque(p("repetición"), async () => {
    await config(anio);
    const antes = JSON.stringify(await delRango(mesFeria.desde, mesFeria.hasta));
    await abrirPeriodo(mesFeria.desde, mesFeria.hasta, `${feria} repetida`);
    const r = await guardarYLeer();
    ok(p("todo cargado: 0 agregados, sin error"), r.agregados === 0 && r.totalDias === 31 && await dialogo.getByText("todas las fechas ya estaban cargadas").isVisible());
    await coincide("repetición", r);
    ok(p("repetición: la base no cambió"), antes === JSON.stringify(await delRango(mesFeria.desde, mesFeria.hasta)));
    await dialogo.getByText("fechas ya estaban activas y no cambiaron").click();
    await captura("08-repeticion");
    await listo();
  });

  await bloque(p("cruce de año"), async () => {
    const [a1, a2] = [cruce.desde, cruce.hasta].map((f) => f.slice(0, 4));
    await config(a1);
    await abrirPeriodo(cruce.desde, cruce.hasta, `Receso ${id}`);
    ok(p(`cruce de año: muestra ${cruce.dias} días`), new RegExp(`tiene ${cruce.dias} días`).test(await cantidad()), await cantidad());
    const r = await guardarYLeer();
    await coincide("cruce de año", r);
    const g = await delRango(cruce.desde, cruce.hasta);
    ok(p("cruce de año: todos los días en los dos años"), r.agregados === cruce.dias && g.length === cruce.dias && g[0] && new Set(g.map((d) => d.fecha.slice(0, 4))).size === 2, JSON.stringify({ r: r.agregados, g: g.length }));
    ok(p("cruce de año: nombra los dos años"), await dialogo.getByText(`de ${a1} ni de ${a2}`).isVisible());
    await captura("09-cruce-de-anio");
    await listo();
    ok(p("cruce de año: avisa que el listado muestra un solo año"), await panel.getByText(new RegExp(`muestra sólo ${a1}: cambiá el año`)).isVisible());
    await filtrar(a2);
    const aparece = (l) => l.first().waitFor({ timeout: 5000 }).then(() => true, () => false);
    const listadoA2 = await aparece(panel.getByText(ddmm(cruce.hasta), { exact: true })), coberturaA2 = await aparece(panel.getByText(`${a2} no tiene feriados nacionales importados.`));
    ok(p("cruce de año: el otro año muestra sus días y su advertencia"), listadoA2 && coberturaA2, JSON.stringify({ listadoA2, coberturaA2 }));
  });

  await bloque(p("feriados importados y calendario"), async () => {
    const importado = (await delAnio(2026)).find((d) => d.fecha === importadoInactivo && d.origen === "FeriadoNacional");
    if (!importado) throw new Error(`No se importó ${importadoInactivo}`);
    await api("DELETE", `${DIAS}/${importado.diaInhabilId}`);
    const previos = await delRango(mesImportado.desde, mesImportado.hasta), activosPrevios = previos.filter((d) => d.activo);
    const mes = mesImportado.desde.slice(0, 7);
    // Se visita antes: el calendario queda en caché 30 s, así que si se actualiza es por la invalidación.
    await page.goto(`${BASE}/agenda`); await page.waitForLoadState("networkidle"); await verCalendario(mes);
    ok(p("calendario antes: sólo los feriados activos"), JSON.stringify(await inhabilesEnCalendario(mes)) === JSON.stringify(activosPrevios.map((d) => d.fecha).sort()), JSON.stringify(await inhabilesEnCalendario(mes)));
    const t0 = Date.now();
    await page.locator("a[href='/agenda/configuracion']").first().click(); await panel.waitFor(); await page.waitForLoadState("networkidle");
    await abrirPeriodo(mesImportado.desde, mesImportado.hasta, `Cierre ${id}`);
    const r = await guardarYLeer();
    await coincide("mes con importados", r);
    ok(p("importado inactivo: se informa con su origen y no se reactiva"), r.omitidosInactivos === 1 && r.omitidos.find((o) => o.fecha === importadoInactivo)?.motivo === "Inactivo" && await dialogo.getByText("(feriado nacional)").first().isVisible());
    await captura("10-importado-inactivo");
    const despues = await delRango(mesImportado.desde, mesImportado.hasta);
    ok(p("importados: quedaron idénticos"), previos.every((a) => JSON.stringify(a) === JSON.stringify(despues.find((d) => d.diaInhabilId === a.diaInhabilId))));
    await listo();
    ok(p("cobertura: 2026 sigue importado y suma los manuales"), await panel.getByText("Feriados 2026 importados").isVisible());
    await page.locator("a[href='/agenda']").last().click(); await page.getByRole("group", { name: "Vista de Agenda" }).waitFor(); await verCalendario(mes);
    const marcados = await inhabilesEnCalendario(mes), segundos = Math.round((Date.now() - t0) / 1000);
    ok(p("calendario actualizado sin recargar: todo el mes menos la fecha inactiva"), marcados.length === 30 && !marcados.includes(importadoInactivo), `${marcados.length} a los ${segundos} s`);
    ok(p("la comprobación del calendario entró en los 30 s de caché"), segundos < 30, segundos);
    await captura("11-calendario");
  });

  await bloque(p("respuesta perdida y error real de la API"), async () => {
    const [desde, hasta] = libre;
    await config(desde.slice(0, 4));
    await abrirPeriodo(desde, hasta, `Corte ${id}`);
    const bien = async (nombre, r) => ok(p(nombre), r);
    // La API recibe un cuerpo con las fechas invertidas y responde su 400 real.
    await page.route("**/dias-inhabiles/rango", (r) => r.continue({ postData: JSON.stringify({ fechaDesde: hasta, fechaHasta: desde, descripcion: "x" }) }), { times: 1 });
    esperadas.push("400 POST /api/dias-inhabiles/rango");
    await guardar().click();
    await dialogo.getByRole("alert").getByText("La fecha desde no puede ser posterior a la fecha hasta.").waitFor();
    await bien("400 real: muestra el mensaje de la API y conserva lo cargado", await dialogo.locator("#dia-inhabil-desde").inputValue() === desde && !/no se duplican/.test(await dialogo.getByRole("alert").innerText()));
    await errorALaVista("400 real");
    // La API guarda, pero la respuesta no llega al navegador.
    await page.route("**/dias-inhabiles/rango", async (r) => { await r.fetch(); await r.abort("connectionreset"); }, { times: 1 });
    await guardar().click();
    await dialogo.getByText(/No pudimos confirmar si el período se guardó/).waitFor();
    await errorALaVista("respuesta perdida");
    await captura("12-respuesta-perdida");
    const g = await delRango(desde, hasta);
    await bien("respuesta perdida: la API había guardado los 3 días", g.length === 3);
    await bien("respuesta perdida: el botón vuelve a habilitarse", await guardar().isEnabled());
    const r = await guardarYLeer();
    await bien("respuesta perdida: el reintento no duplica", r.agregados === 0 && r.omitidosActivos === 3 && (await delRango(desde, hasta)).length === 3);
    await listo();
  });

  await bloque(p("edición individual"), async () => {
    const antes = await delRango(mesFeria.desde, mesFeria.hasta);
    await config(anio);
    const fila = panel.getByRole("listitem").filter({ hasText: ddmm(mesFeria.desde) });
    await fila.getByRole("button", { name: "Editar" }).click();
    await dialogo.locator("#dia-inhabil-descripcion").waitFor();
    ok(p("editar: un solo día, sin opción de período"), await dialogo.getByRole("radio").count() === 0 && await dialogo.locator("#dia-inhabil-fecha").inputValue() === mesFeria.desde);
    await captura("13-edicion");
    await dialogo.locator("#dia-inhabil-descripcion").fill("Año Nuevo editado");
    await dialogo.getByRole("button", { name: "Guardar día inhábil" }).click(); await dialogo.waitFor({ state: "detached" });
    const despues = await delRango(mesFeria.desde, mesFeria.hasta);
    ok(p("editar: cambia ese día y ningún otro"), despues.find((d) => d.fecha === mesFeria.desde).descripcion === "Año Nuevo editado" && antes.filter((d) => d.fecha !== mesFeria.desde).every((a) => JSON.stringify(a) === JSON.stringify(despues.find((d) => d.diaInhabilId === a.diaInhabilId))));
    await fila.getByRole("button", { name: "Desactivar" }).click();
    await dialogo.getByRole("button", { name: "Desactivar día inhábil" }).click(); await dialogo.waitFor({ state: "detached" });
    const final = await delRango(mesFeria.desde, mesFeria.hasta);
    ok(p("desactivar: afecta sólo ese día"), final.filter((d) => !d.activo).map((d) => d.fecha).sort().join() === [mesFeria.desde, inactivoManual].sort().join());
    // Alta de un solo día, como siempre, y su 409.
    await panel.getByRole("button", { name: "Nuevo día inhábil" }).click();
    await dialogo.locator("#dia-inhabil-fecha").fill(activoManual);
    await dialogo.locator("#dia-inhabil-descripcion").fill("Duplicado");
    esperadas.push("409 POST /api/dias-inhabiles");
    await dialogo.getByRole("button", { name: "Guardar día inhábil" }).click();
    await dialogo.getByText(/Ya existe un día inhábil para esa fecha/).waitFor();
    ok(p("un día: una fecha repetida sigue dando su error"), true);
    const suelto = `${anio}-11-15`;
    await dialogo.locator("#dia-inhabil-fecha").fill(suelto);
    await dialogo.getByRole("button", { name: "Guardar día inhábil" }).click(); await dialogo.waitFor({ state: "detached" });
    ok(p("un día: se guarda como antes"), (await delRango(suelto, suelto)).length === 1);
  });

  ok(p("sin errores de JavaScript"), consola.length === 0, consola.join(" | "));
  ok(p("sólo los 4xx provocados"), [...respuestasMalas].sort().join() === [...esperadas].sort().join(), respuestasMalas.join(" | "));
  await nav.close();
}

await probar({ id: "1440", vp: { width: 1440, height: 900 }, movil: false, mesFeria: { desde: "2027-01-01", hasta: "2027-01-31" }, activoManual: "2027-01-05", inactivoManual: "2027-01-06", cruce: { desde: "2027-12-20", hasta: "2028-01-10", dias: 22 }, mesImportado: { desde: "2026-12-01", hasta: "2026-12-31" }, importadoInactivo: "2026-12-08", libre: ["2027-03-01", "2027-03-03"] });
await probar({ id: "390", vp: { width: 390, height: 844 }, movil: true, mesFeria: { desde: "2030-01-01", hasta: "2030-01-31" }, activoManual: "2030-01-08", inactivoManual: "2030-01-09", cruce: { desde: "2030-12-20", hasta: "2031-01-10", dias: 22 }, mesImportado: { desde: "2026-07-01", hasta: "2026-07-31" }, importadoInactivo: "2026-07-09", libre: ["2030-03-01", "2030-03-03"] });

fs.writeFileSync(path.join(OUT, "resultados.json"), JSON.stringify(resultados, null, 2));
const fallas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - fallas} de ${resultados.length} OK`);
process.exit(fallas ? 1 : 0);
