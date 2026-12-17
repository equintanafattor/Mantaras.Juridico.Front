import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA_PLAYWRIGHT ?? "playwright");
const ExcelJS = require(process.env.QA_EXCELJS ?? "exceljs");
const out = new URL("./", import.meta.url);
const api = "http://localhost:5099";
const credenciales = JSON.parse(await readFile(process.env.QA_LOGIN_FILE, "utf8"));
const login = await fetch(api + "/api/auth/login", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credenciales),
});
assert.equal(login.status, 200);
const sesion = await login.json();
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const resultados = [];

try {
  for (const ancho of [1440, 390]) {
    const contexto = await navegador.newContext({
      viewport: { width: ancho, height: 880 }, isMobile: ancho === 390, hasTouch: ancho === 390,
    });
    try {
      await contexto.addInitScript(datos => sessionStorage.setItem("mantaras.auth.session", datos), JSON.stringify(sesion));
      const pagina = await contexto.newPage();
      let descargas = 0;
      pagina.on("download", () => descargas++);
      await pagina.goto("http://localhost:3000/clientes");
      const exportar = pagina.getByRole("button", { name: "Exportar Excel" });
      const respuesta = estado => pagina.waitForResponse(r =>
        r.url().startsWith(api + "/api/clientes/exportar?") && r.status() === estado,
      );

      const [fallo] = await Promise.all([respuesta(400), exportar.click()]);
      const error = (await fallo.json()).errors[0];
      assert.equal(error.code, "Exportacion.LimiteSuperado");
      const mensaje = pagina.getByRole("alert").getByText(error.message, { exact: true });
      await mensaje.waitFor();
      assert.match(error.message, /5000.*filtros/);
      assert.equal(descargas, 0);
      assert.equal(await exportar.isEnabled(), true);
      await exportar.locator("xpath=..").screenshot({ path: fileURLToPath(new URL(`limite-real-${ancho}.png`, out)) });

      const filtro = "Érica";
      const [listado] = await Promise.all([
        pagina.waitForResponse(r => {
          const url = new URL(r.url());
          return url.pathname === "/api/clientes" && url.searchParams.get("busqueda") === filtro && r.ok();
        }),
        pagina.getByRole("textbox", { name: "Buscar clientes" }).fill(filtro),
      ]);
      const { totalItems } = await listado.json();
      assert.ok(totalItems > 0 && totalItems <= 5000);

      const [correcta, descarga] = await Promise.all([
        respuesta(200), pagina.waitForEvent("download"), exportar.click(),
      ]);
      assert.equal(new URL(correcta.url()).searchParams.get("busqueda"), filtro);
      assert.equal(descargas, 1);
      assert.equal(await mensaje.count(), 0);
      assert.match(descarga.suggestedFilename(), /^clientes-\d{4}-\d{2}-\d{2}\.xlsx$/);
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.readFile(await descarga.path());
      assert.equal(libro.worksheets[0].rowCount, totalItems + 1);
      resultados.push({ ancho, status: 400, codigo: error.code, mensaje: error.message,
        descargasTrasError: 0, filtro, descargasTrasReintento: descargas, filas: totalItems });
    } finally {
      await contexto.close();
    }
  }
  await writeFile(new URL("limite-real.json", out), JSON.stringify(resultados, null, 2) + "\n");
  console.log(JSON.stringify(resultados));
} finally {
  await navegador.close();
}
