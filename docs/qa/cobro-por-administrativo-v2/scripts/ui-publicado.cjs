// QA de navegador del front PUBLICADO (origin/main) contra el back v2 con las rutas anteriores de Cobro.
// Uso: node ui-publicado.cjs <archivo-credenciales> <dir-salida>
// Variables opcionales: PLAYWRIGHT_MODULE, CHROMIUM_PATH, FRONT_URL (default http://localhost:3000), API_URL (default http://localhost:5098).
// El archivo de credenciales es un JSON { "email", "password" } local: no se versiona.
// Crea datos propios marcados «QA PUBLICADO …». No escribe sobre el escenario «SINTETICO 50D6».
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const cred = JSON.parse(fs.readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""));
const OUT = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.FRONT_URL || "http://localhost:3000";
const API = process.env.API_URL || "http://localhost:5098";
const VIEWPORTS = {
  escritorio: { width: 1440, height: 900, isMobile: false, hasTouch: false },
  celular: { width: 390, height: 844, isMobile: true, hasTouch: true },
};
const resultados = [];
const erroresConsola = [];
const respuestasError = [];

function control(vp, nombre, ok, detalle = "") {
  resultados.push({ vp, nombre, ok: Boolean(ok), detalle });
  console.log(`${ok ? "OK  " : "FALLA"} [${vp}] ${nombre}${detalle && !ok ? ` — ${detalle}` : ""}`);
}
async function intentar(vp, nombre, fn) {
  try { await fn(); } catch (e) { control(vp, nombre, false, String(e.message).split("\n")[0]); }
}
async function quieto(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
}
async function sinDesborde(page, vp, pantalla) {
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  control(vp, `${pantalla}: sin desborde horizontal`, sw <= iw + 1, `${sw} > ${iw}`);
}

async function apiToken() {
  const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cred) });
  return (await r.json()).accessToken;
}
async function api(token, metodo, ruta) {
  const r = await fetch(`${API}${ruta}`, { method: metodo, headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  return { status: r.status, json: await r.json().catch(() => undefined), headers: r.headers };
}
async function crearJudicialPropio(token, marca) {
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const clientes = await (await fetch(`${API}/api/clientes?page=1&pageSize=1&soloActivos=true`, { headers: h })).json();
  const r = await fetch(`${API}/api/casos/con-expediente-principal`, {
    method: "POST", headers: h, body: JSON.stringify({
      caso: { numeroExpedienteAnses: null, numeroBeneficio: null, tipoBeneficioId: null, tipoExpedienteAdministrativoId: null,
        titulo: `${marca} original`, faseInterna: "Judicial", tipoTramite: null,
        clientes: [{ clienteId: clientes.items[0].clienteId, tipoParticipacion: "Titular", esPrincipal: true }] },
      expediente: { numeroExpediente: `${marca}-J`, caratula: `${marca} c/ ANSES s/ cobro`, juzgadoId: null, fechaInicio: null, estadoLegal: null, tipoTramite: null },
    }),
  });
  const json = await r.json();
  return { expedienteId: json.expedienteId, casoId: json.casoId };
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const token = await apiToken();

  for (const [vp, opciones] of Object.entries(VIEWPORTS)) {
    const context = await browser.newContext({ viewport: { width: opciones.width, height: opciones.height }, isMobile: opciones.isMobile, hasTouch: opciones.hasTouch, acceptDownloads: true });
    const page = await context.newPage();
    page.on("console", (m) => { if (m.type() === "error") erroresConsola.push(`[${vp}] ${m.text()}`); });
    page.on("pageerror", (e) => erroresConsola.push(`[${vp}] pageerror ${e.message}`));
    page.on("response", (r) => { if (r.url().startsWith(API) && r.status() >= 400) respuestasError.push(`[${vp}] ${r.status()} ${r.request().method()} ${r.url().replace(API, "")}`); });
    const foto = (n, full = false) => page.screenshot({ path: path.join(OUT, `publicado-${vp}-${n}.png`), fullPage: full });
    // Desktop usa la tabla; celular, las tarjetas. Se toma la que está visible.
    const fila = (expedienteId) => page.locator(`[data-expediente-id="${expedienteId}"]`).filter({ visible: true });

    await page.goto(`${BASE}/login`);
    await page.locator("input[type=email]").fill(cred.email);
    await page.locator("input[type=password]").fill(cred.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });

    const marca = `QA PUBLICADO ${vp.toUpperCase()} ${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const { expedienteId, casoId } = await crearJudicialPropio(token, marca);

    await intentar(vp, "listado de Cobro del front publicado", async () => {
      await page.goto(`${BASE}/cobro`);
      await page.getByRole("heading", { name: "Expedientes de cobro", level: 1 }).waitFor();
      await quieto(page);
      control(vp, "listado carga sin el aviso de «no disponible»", (await page.getByText(/todavía no está disponible/).count()) === 0 && (await page.getByText("No pudimos cargar").count()) === 0);
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/expedientes/cobro?") && r.url().includes("seguimientoVencido=true"), { timeout: 15000 }),
        page.getByLabel("Filtrar por estado del seguimiento").selectOption("vencidos"),
      ]);
      await quieto(page);
      control(vp, "filtro «Plazo vencido» responde", (await page.getByText("No pudimos cargar").count()) === 0);
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/expedientes/cobro?") && r.url().includes("soloActivos=false"), { timeout: 15000 }),
        page.getByLabel("Incluir inactivos").check(),
      ]);
      await quieto(page);
      control(vp, "filtro «Incluir inactivos» responde", (await page.getByText("No pudimos cargar").count()) === 0);
      await page.getByRole("button", { name: "Limpiar" }).first().click();
      await quieto(page);
      await sinDesborde(page, vp, "cobro publicado");
      await foto("01-cobro", true);
    });

    await intentar(vp, "registrar envío desde el judicial (PUT anterior)", async () => {
      await page.goto(`${BASE}/expedientes/${expedienteId}`); await quieto(page);
      const card = page.locator('section[data-seccion="cobro"]');
      await card.getByRole("button", { name: "Registrar envío" }).click();
      const d = page.getByRole("dialog");
      await d.getByRole("heading", { name: "Registrar envío de cobro" }).waitFor();
      await d.getByRole("button", { name: "Oficio", exact: true }).click();
      await foto("02-registrar");
      await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/api/expedientes/${expedienteId}`) && r.request().method() === "PUT", { timeout: 15000 }),
        d.getByRole("button", { name: "Registrar envío" }).click(),
      ]);
      await d.waitFor({ state: "hidden", timeout: 15000 });
      await quieto(page);
      control(vp, "el judicial muestra el envío (Oficio, 120 días hábiles)", await card.getByText("Oficio").isVisible() && await card.getByText(/120 días hábiles/).isVisible());
      control(vp, "ofrece «Quitar de cobro»", await card.getByRole("button", { name: "Quitar de cobro" }).isVisible());
      await card.scrollIntoViewIfNeeded(); await foto("03-judicial-con-envio");
      // Lo que guardó el back v2: envío atribuido al original (no hay SENTENCIA), plazo 120 judiciales.
      const envios = await api(token, "GET", `/api/casos/${casoId}/envios-cobro`);
      control(vp, "back: envío atribuido al administrativo vinculado, 120 días judiciales", envios.status === 200 && envios.json.length === 1 && envios.json[0].plazo?.cantidad === 120 && envios.json[0].plazo?.tipoDias === "Judiciales" && envios.json[0].estado === "Vigente", JSON.stringify(envios.json?.[0]?.plazo));
    });

    await intentar(vp, "editar y guardar el judicial con envío registrado", async () => {
      await page.getByRole("button", { name: "Editar expediente judicial" }).first().click();
      // En el front publicado la edición es un formulario en la página, no un diálogo.
      const form = page.locator("form").filter({ has: page.getByRole("heading", { name: "Editar expediente judicial" }) });
      await form.waitFor();
      const [respuesta] = await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/api/expedientes/${expedienteId}`) && r.request().method() === "PUT", { timeout: 15000 }),
        form.getByRole("button", { name: "Guardar cambios" }).click(),
      ]);
      control(vp, "guardar el judicial sin cambios → 200, sin duplicar el envío", respuesta.status() === 200, String(respuesta.status()));
      await form.waitFor({ state: "hidden", timeout: 15000 }).catch(() => {});
      await quieto(page);
      const envios = await api(token, "GET", `/api/casos/${casoId}/envios-cobro`);
      control(vp, "back: sigue habiendo un solo envío", envios.json.length === 1, String(envios.json.length));
    });

    await intentar(vp, "el envío aparece en el listado publicado", async () => {
      await page.goto(`${BASE}/cobro`); await quieto(page);
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/expedientes/cobro?") && r.url().includes("busqueda=QA"), { timeout: 15000 }),
        page.getByLabel("Buscar expedientes de cobro").fill(marca),
      ]);
      await quieto(page);
      control(vp, "una fila para el judicial, con Oficio", (await fila(expedienteId).count()) === 1 && await fila(expedienteId).getByText("Oficio").isVisible());
      await foto("04-cobro-con-envio", true);
    });

    await intentar(vp, "quitar de cobro (PATCH anterior)", async () => {
      await fila(expedienteId).getByRole("button", { name: "Quitar de cobro" }).click();
      const d = page.getByRole("dialog");
      await d.getByRole("heading", { name: "Quitar de cobro" }).waitFor();
      await foto("05-quitar");
      const [respuesta] = await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/api/expedientes/${expedienteId}/quitar-de-cobro`), { timeout: 15000 }),
        d.getByRole("button", { name: "Quitar de cobro" }).click(),
      ]);
      control(vp, "PATCH quitar-de-cobro → 200 con Link successor-version", respuesta.status() === 200 && /successor-version/.test((await respuesta.allHeaders()).link ?? ""), `${respuesta.status()} ${(await respuesta.allHeaders()).link ?? "sin Link"}`);
      await d.waitFor({ state: "hidden", timeout: 15000 });
      await quieto(page);
      control(vp, "sin «Incluir retirados», el judicial sale del listado", (await fila(expedienteId).count()) === 0);
    });

    await intentar(vp, "incluir retirados", async () => {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/expedientes/cobro?") && r.url().includes("incluirRetirados=true"), { timeout: 15000 }),
        page.getByLabel("Incluir retirados").check(),
      ]);
      await quieto(page);
      control(vp, "con «Incluir retirados» vuelve, marcado «Retirado de cobro»", (await fila(expedienteId).count()) === 1 && await fila(expedienteId).getByText("Retirado de cobro").isVisible());
      control(vp, "el retirado ya no ofrece «Quitar de cobro»", (await fila(expedienteId).getByRole("button", { name: "Quitar de cobro" }).count()) === 0);
      await sinDesborde(page, vp, "cobro con retirados");
      await foto("06-cobro-retirados", true);
      const envios = await api(token, "GET", `/api/casos/${casoId}/envios-cobro`);
      control(vp, "back: el envío quedó Retirado, sin envíos nuevos", envios.json.length === 1 && envios.json[0].estado === "Retirado", envios.json.map((e) => e.estado).join(","));
    });

    await intentar(vp, "Excel de Cobro del front publicado", async () => {
      const [descarga] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        page.getByRole("button", { name: "Exportar Excel" }).click(),
      ]);
      const destino = path.join(OUT, `publicado-${vp}-cobro.xlsx`);
      await descarga.saveAs(destino);
      control(vp, "descarga directa del archivo fijo (XLSX válido)", fs.readFileSync(destino).subarray(0, 2).toString() === "PK" && /\.xlsx$/i.test(descarga.suggestedFilename()), descarga.suggestedFilename());
      control(vp, "no aparece error de exportación", (await page.getByRole("alert").filter({ hasText: /exportar/i }).count()) === 0);
    });

    await intentar(vp, "el escenario sintético en el front publicado", async () => {
      await page.goto(`${BASE}/cobro`); await quieto(page);
      await page.getByLabel("Incluir retirados").check();
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/expedientes/cobro?") && r.url().includes("busqueda=SINTETICO"), { timeout: 15000 }),
        page.getByLabel("Buscar expedientes de cobro").fill("SINTETICO 50D6"),
      ]);
      await quieto(page);
      const ids = await page.locator("[data-expediente-id]").filter({ visible: true }).evaluateAll((els) => els.map((e) => e.getAttribute("data-expediente-id")).sort());
      control(vp, "los tres judiciales con retirados aparecen una vez cada uno", ids.join(",") === "3,4,5", ids.join(","));
      await foto("07-cobro-sintetico", true);
    });

    await context.close();
  }

  await browser.close();
  const fallas = resultados.filter((r) => !r.ok);
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} controles OK`);
  console.log(`errores de consola: ${erroresConsola.length}`);
  erroresConsola.slice(0, 15).forEach((e) => console.log("  " + e.slice(0, 220)));
  console.log(`respuestas de la API con error: ${respuestasError.length}`);
  respuestasError.slice(0, 15).forEach((e) => console.log("  " + e));
  fs.writeFileSync(path.join(OUT, "resultados-publicado.json"), JSON.stringify({ resultados, erroresConsola, respuestasError }, null, 2));
  process.exit(fallas.length ? 1 : 0);
})();
