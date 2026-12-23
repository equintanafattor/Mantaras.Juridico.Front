// QA de navegador de cobro por administrativo v2 contra el front local (localhost:3000) y la API QA (localhost:5098).
// Uso: node ui.cjs <archivo-credenciales> <dir-salida>
// Variables opcionales: PLAYWRIGHT_MODULE (ruta al paquete playwright), CHROMIUM_PATH (ejecutable),
// FRONT_URL (default http://localhost:3000) y API_URL (default http://localhost:5098).
// El archivo de credenciales es un JSON { "email", "password" } local: no se versiona.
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
  return (await r.json()).expedienteId;
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const token = await apiToken();

  for (const [vp, opciones] of Object.entries(VIEWPORTS)) {
    const context = await browser.newContext({ viewport: { width: opciones.width, height: opciones.height }, isMobile: opciones.isMobile, hasTouch: opciones.hasTouch, acceptDownloads: true });
    const page = await context.newPage();
    page.on("console", (m) => { if (m.type() === "error") erroresConsola.push(`[${vp}] ${m.text()}`); });
    page.on("pageerror", (e) => erroresConsola.push(`[${vp}] pageerror ${e.message}`));
    const foto = (n, full = false) => page.screenshot({ path: path.join(OUT, `${vp}-${n}.png`), fullPage: full });

    await page.goto(`${BASE}/login`);
    await page.locator("input[type=email]").fill(cred.email);
    await page.locator("input[type=password]").fill(cred.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });

    // --- Escenario sintético (solo lectura): réplica ficticia de judicial 10 / casos 10 y 30 / tres retirados.
    await intentar(vp, "listado sintético sin históricos", async () => {
      await page.goto(`${BASE}/cobro`);
      await page.getByRole("heading", { name: "Expedientes de cobro", level: 1 }).waitFor();
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/cobro?") && r.url().includes("busqueda=SINTETICO"), { timeout: 15000 }),
        page.getByLabel("Buscar expedientes de cobro").fill("SINTETICO 50D6"),
      ]);
      await quieto(page);
      const filas = page.locator("article[data-caso-id]");
      const ids = await filas.evaluateAll((els) => els.map((e) => e.getAttribute("data-caso-id")));
      control(vp, "sin históricos: solo el SENTENCIA (caso 6), sin envíos", ids.length === 1 && ids[0] === "6", ids.join(","));
      control(vp, "fila 6 dice «Sin envíos vigentes (solo historial)» o «Sin envíos registrados»", await page.locator('article[data-caso-id="6"]').getByText(/Sin envíos/).first().isVisible());
      await sinDesborde(page, vp, "cobro");
      await foto("01-cobro-sintetico", true);
    });

    await intentar(vp, "listado sintético con históricos", async () => {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/cobro?") && r.url().includes("incluirHistoricos=true"), { timeout: 15000 }),
        page.getByLabel("Incluir anulados y retirados").check(),
      ]);
      await quieto(page);
      const ids = await page.locator("article[data-caso-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-caso-id")).sort());
      control(vp, "con históricos: casos 6, 7 y 9; nunca el 5", ids.join(",") === "6,7,9", ids.join(","));
      const envio5 = page.locator('[data-envio-id="5"]');
      control(vp, "envío 1 (id 5) aparece una sola vez", (await envio5.count()) === 1, String(await envio5.count()));
      control(vp, "envío retirado: «Plazo no registrado»", await envio5.getByText("Plazo no registrado").isVisible());
      control(vp, "envío retirado: badge «Retirado de cobro»", await envio5.getByText("Retirado de cobro").first().isVisible());
      control(vp, "envío retirado: sin botón Anular", (await page.locator('[data-estado-envio="Retirado"]').getByRole("button", { name: "Anular envío" }).count()) === 0);
      control(vp, "judicial compartido muestra «También en» el original", await page.locator('article[data-caso-id="6"]').getByText("También en:").isVisible());
      control(vp, "caso 7 y 9 marcados «solo historial»", (await page.locator('article[data-caso-id="7"], article[data-caso-id="9"]').getByText(/solo historial/).count()) >= 2);
      await sinDesborde(page, vp, "cobro con históricos");
      await foto("02-cobro-historicos", true);
    });

    await intentar(vp, "ver seguimiento de un retirado", async () => {
      await page.locator('[data-envio-id="5"]').getByRole("button", { name: "Ver seguimiento" }).click();
      const dialogo = page.getByRole("dialog");
      await dialogo.waitFor();
      await quieto(page);
      control(vp, "abre la entrada de Agenda del retirado", await dialogo.isVisible());
      control(vp, "la entrada retirada no ofrece reabrir", (await dialogo.getByRole("button", { name: /Reabrir|Deshacer/ }).count()) === 0);
      await foto("03-seguimiento-retirado");
      await page.keyboard.press("Escape");
      await dialogo.waitFor({ state: "hidden" });
    });

    await intentar(vp, "detalle judicial compartido", async () => {
      await page.goto(`${BASE}/expedientes/3`); await quieto(page);
      const card = page.locator('section[data-seccion="cobro"]');
      await card.waitFor();
      control(vp, "judicial 3: no ofrece crear administrativo (ya tiene SENTENCIA)", (await card.getByRole("button", { name: "Crear administrativo de cobro" }).count()) === 0);
      control(vp, "judicial 3: lista el administrativo de cobro", await card.getByRole("list", { name: "Administrativos de cobro" }).isVisible());
      control(vp, "judicial 3: sin badge «En cobro»", (await card.getByText("En cobro", { exact: true }).count()) === 0);
      await card.getByRole("button", { name: /Ver historial/ }).click();
      control(vp, "judicial 3: historial con el retirado y «Plazo no registrado»", await card.locator('[data-envio-id="5"]').getByText("Plazo no registrado").isVisible());
      await sinDesborde(page, vp, "detalle judicial");
      await card.scrollIntoViewIfNeeded(); await foto("04-judicial-compartido");
    });

    await intentar(vp, "ficha de administrativo con solo historial", async () => {
      await page.goto(`${BASE}/casos/7`); await quieto(page);
      const card = page.locator('section[data-seccion="cobro"]');
      await card.waitFor();
      control(vp, "caso 7 (no SENTENCIA): muestra historial sin «Registrar envío»", (await card.getByRole("button", { name: "Registrar envío" }).count()) === 0 && await card.getByText(/no es de cobro/).isVisible());
      control(vp, "caso 7: retirado sin Anular", (await card.getByRole("button", { name: "Anular envío" }).count()) === 0);
      await card.scrollIntoViewIfNeeded(); await foto("05-caso-historial");
    });

    await intentar(vp, "ficha del administrativo original sin cobro", async () => {
      await page.goto(`${BASE}/casos/5`); await quieto(page);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await page.waitForTimeout(800);
      control(vp, "caso 5 (original, sin envíos propios): no muestra tarjeta de cobro", (await page.locator('section[data-seccion="cobro"]').count()) === 0);
    });

    // --- Circuito completo con datos propios.
    const marca = `QA FRONT UI ${vp.toUpperCase()} ${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const expedienteId = await crearJudicialPropio(token, marca);
    let casoCobroId = null;

    await intentar(vp, "crear administrativo de cobro desde el judicial", async () => {
      await page.goto(`${BASE}/expedientes/${expedienteId}`); await quieto(page);
      const card = page.locator('section[data-seccion="cobro"]');
      await card.getByRole("button", { name: "Crear administrativo de cobro" }).click();
      const dialogo = page.getByRole("dialog");
      await dialogo.getByLabel(/^Título/).waitFor();
      await quieto(page);
      control(vp, "borrador: título precargado con la carátula", (await dialogo.getByLabel(/^Título/).inputValue()) === `${marca} c/ ANSES s/ cobro`);
      control(vp, "borrador: tipo fijo SENTENCIA JUDICIAL", await dialogo.getByText(/SENTENCIA JUDICIAL/).first().isVisible());
      control(vp, "borrador: cliente precargado", (await dialogo.getByText(/Titular|principal/i).count()) > 0);
      const guardar = dialogo.getByRole("button", { name: "Crear administrativo de cobro" });
      control(vp, "sin fase el botón está deshabilitado", await guardar.isDisabled());
      await foto("06-crear-administrativo");
      const fase = dialogo.getByLabel(/Fase interna/);
      const opciones = await fase.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
      await fase.selectOption(opciones[0]);
      await dialogo.getByLabel(/^Título/).fill(`${marca} cobro editado`);
      await guardar.click();
      await dialogo.waitFor({ state: "hidden", timeout: 15000 });
      await quieto(page);
      const link = card.getByRole("list", { name: "Administrativos de cobro" }).getByRole("link");
      control(vp, "el judicial muestra el administrativo de cobro nuevo con el título editado", (await link.textContent()).includes(`${marca} cobro editado`));
      casoCobroId = Number((await link.getAttribute("href")).split("/").pop());
      control(vp, "ya no ofrece crear otro", (await card.getByRole("button", { name: "Crear administrativo de cobro" }).count()) === 0);
    });

    async function registrar(card, { dias, otra, tipoDias, documento }) {
      await card.getByRole("button", { name: "Registrar envío" }).first().click();
      const d = page.getByRole("dialog");
      await d.getByRole("heading", { name: "Registrar envío de cobro" }).waitFor();
      const enviar = d.getByRole("button", { name: "Registrar envío" });
      control(vp, "sin plazo elegido no se puede registrar", await enviar.isDisabled());
      if (documento) await d.getByRole("button", { name: documento, exact: true }).click();
      if (otra) {
        await d.getByRole("button", { name: "Otra cantidad" }).click();
        await d.getByLabel("Cantidad de días").fill("0");
        control(vp, "otra cantidad 0 muestra error", await d.getByText(/entre 1 y 3650/).isVisible());
        await d.getByLabel("Cantidad de días").fill(String(otra));
      } else {
        await d.getByRole("button", { name: `${dias} días`, exact: true }).click();
      }
      await d.getByRole("button", { name: tipoDias, exact: true }).click();
      await foto(`07-registrar-${otra ?? dias}`);
      await enviar.click();
      await d.waitFor({ state: "hidden", timeout: 15000 });
      await quieto(page);
    }

    await intentar(vp, "registrar tres envíos con plazos distintos", async () => {
      const card = page.locator('section[data-seccion="cobro"]');
      await registrar(card, { dias: 120, tipoDias: "Días judiciales" });
      await registrar(card, { dias: 30, tipoDias: "Días corridos", documento: "Oficio" });
      await registrar(card, { otra: 45, tipoDias: "Días corridos" });
      const vigentes = card.locator('[data-estado-envio="Vigente"]');
      control(vp, "tres envíos vigentes independientes", (await vigentes.count()) === 3, String(await vigentes.count()));
      for (const texto of ["120 días judiciales", "30 días corridos", "45 días corridos"]) {
        control(vp, `muestra plazo «${texto}»`, await card.getByText(texto, { exact: true }).first().isVisible());
      }
      control(vp, "badge «En cobro» en el judicial", await card.getByText("En cobro", { exact: true }).isVisible());
      await card.scrollIntoViewIfNeeded(); await foto("08-judicial-tres-envios", true);
    });

    await intentar(vp, "anular un envío sin afectar los demás", async () => {
      const card = page.locator('section[data-seccion="cobro"]');
      const objetivo = card.locator('[data-estado-envio="Vigente"]').filter({ hasText: "30 días corridos" });
      await objetivo.getByRole("button", { name: "Anular envío" }).click();
      const d = page.getByRole("dialog");
      await d.getByLabel("Motivo (opcional)").fill("x".repeat(501));
      control(vp, "motivo de 501 bloquea la anulación", await d.getByRole("button", { name: "Anular envío" }).isDisabled());
      await d.getByLabel("Motivo (opcional)").fill("Cargado por error (QA)");
      await foto("09-anular");
      await d.getByRole("button", { name: "Anular envío" }).click();
      await d.waitFor({ state: "hidden", timeout: 15000 });
      await quieto(page);
      control(vp, "quedan 2 vigentes", (await card.locator('[data-estado-envio="Vigente"]').count()) === 2);
      await card.getByRole("button", { name: /Ver historial/ }).click();
      const anulado = card.locator('[data-estado-envio="Anulado"]');
      control(vp, "el anulado queda en el historial con motivo y auditoría", (await anulado.count()) === 1 && await anulado.getByText(/Motivo: Cargado por error \(QA\)/).isVisible());
      control(vp, "el anulado no ofrece Anular", (await anulado.getByRole("button", { name: "Anular envío" }).count()) === 0);
      await card.scrollIntoViewIfNeeded(); await foto("10-judicial-anulado", true);
    });

    await intentar(vp, "ficha del administrativo de cobro", async () => {
      await page.goto(`${BASE}/casos/${casoCobroId}`); await quieto(page);
      const card = page.locator('section[data-seccion="cobro"]');
      await card.waitFor(); await quieto(page);
      control(vp, "ficha: 3 envíos (2 vigentes + 1 anulado) con «Registrar envío»", (await card.locator("[data-envio-id]").count()) === 3 && await card.getByRole("button", { name: "Registrar envío" }).isVisible(), String(await card.locator("[data-envio-id]").count()));
      control(vp, "ficha: badge «2 vigentes»", await card.getByText("2 vigentes").isVisible());
      await sinDesborde(page, vp, "ficha administrativo");
      await card.scrollIntoViewIfNeeded(); await foto("11-ficha-cobro", true);
    });

    await intentar(vp, "listado con los datos propios y Excel", async () => {
      await page.goto(`${BASE}/cobro`); await quieto(page);
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/cobro?") && r.url().includes("busqueda=QA"), { timeout: 15000 }),
        page.getByLabel("Buscar expedientes de cobro").fill(marca),
      ]);
      await quieto(page);
      const fila = page.locator(`article[data-caso-id="${casoCobroId}"]`);
      control(vp, "una sola fila para el administrativo de cobro (el original no aparece)", (await page.locator("article[data-caso-id]").count()) === 1 && await fila.isVisible());
      control(vp, "fila: «2 envíos vigentes» y próximo vencimiento", await fila.getByText("2 envíos vigentes").isVisible() && await fila.getByText(/Próximo vencimiento/).isVisible());
      control(vp, "fila: sin históricos oculta el anulado", (await fila.locator('[data-estado-envio="Anulado"]').count()) === 0);
      await page.getByRole("button", { name: "Exportar Excel" }).click();
      const d = page.getByRole("dialog");
      await d.getByText(/columnas$/).waitFor({ timeout: 15000 });
      const marcadas = await d.locator("input[type=checkbox]").count();
      control(vp, "modal de columnas de Cobro con el catálogo del servidor", marcadas >= 12, String(marcadas));
      control(vp, "la modal de Cobro aclara «una fila por envío»", await d.getByText(/una fila por envío/).isVisible());
      await foto("12-excel-columnas");
      const [descarga] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        d.getByRole("button", { name: "Descargar" }).click(),
      ]);
      const destino = path.join(OUT, `${vp}-cobro.xlsx`);
      await descarga.saveAs(destino);
      const firma = fs.readFileSync(destino).subarray(0, 2).toString();
      control(vp, "descarga un XLSX válido de Cobro", firma === "PK" && /\.xlsx$/i.test(descarga.suggestedFilename()), descarga.suggestedFilename());
      await sinDesborde(page, vp, "cobro propio");
      await foto("13-cobro-propio", true);
    });

    await intentar(vp, "Excel de los otros listados conserva su selección", async () => {
      for (const ruta of ["/clientes", "/casos", "/expedientes"]) {
        await page.goto(`${BASE}${ruta}`); await quieto(page);
        await page.getByRole("button", { name: "Exportar Excel" }).click();
        const d = page.getByRole("dialog");
        await d.getByText(/columnas$/).waitFor({ timeout: 15000 });
        control(vp, `${ruta}: modal de columnas sigue disponible`, (await d.locator("input[type=checkbox]").count()) > 0);
        await page.keyboard.press("Escape");
        await d.waitFor({ state: "hidden" });
      }
    });

    await context.close();
  }

  await browser.close();
  const fallas = resultados.filter((r) => !r.ok);
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} controles OK`);
  console.log(`errores de consola: ${erroresConsola.length}`);
  erroresConsola.slice(0, 15).forEach((e) => console.log("  " + e.slice(0, 220)));
  fs.writeFileSync(path.join(OUT, "resultados.json"), JSON.stringify({ resultados, erroresConsola }, null, 2));
  process.exit(fallas.length ? 1 : 0);
})();
