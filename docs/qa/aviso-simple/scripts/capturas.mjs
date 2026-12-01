// Capturas comparables: mismos datos y pasos, sin guardar nada desde el navegador.
// Uso: node capturas.mjs <antes|despues> <carpeta>
import path from "node:path";
import { abrirAlta, abrirAvisos, abrirPagina, avisar, chromium, crearEntrada, dia, FRONT, TAMANOS } from "./comun.mjs";

const [fase, out] = process.argv.slice(2);
const sello = Date.now().toString(36).toUpperCase();
const titulo = `Contestar el traslado ${sello}`;
const entrada = await crearEntrada("Vencimiento", titulo, { fechaInicio: dia(0), fechaVencimiento: dia(10), horaVencimiento: "15:30:00" });
await avisar(entrada.entradaAgendaId, "Vencimiento", 2880);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
for (const tamano of TAMANOS) {
  const page = await abrirPagina(browser, tamano);
  const captura = nombre => page.screenshot({ path: path.join(out, `${tamano.nombre}-${fase}-${nombre}.png`) });
  const detalle = await abrirAvisos(page, titulo);
  await detalle.getByRole("button", { name: "Agregar aviso", exact: true }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await captura("1-agregar-detalle");
  await detalle.getByRole("button", { name: "Reprogramar", exact: true }).first().click();
  await page.getByRole("dialog").last().getByRole("button", { name: "Reprogramar aviso" }).waitFor();
  await page.waitForTimeout(400);
  await captura("2-reprogramar");
  await abrirAlta(page, { clase: "Cita o audiencia", titulo: "Audiencia de conciliación", fecha: dia(10), hora: "10:00" });
  await page.waitForTimeout(600);
  await captura("3-alta");
  await page.goto(`${FRONT}/agenda/configuracion`);
  await page.locator("#agenda-config-tipo").selectOption({ index: 1 });
  await page.getByRole("region", { name: "Avisos automáticos por categoría" }).getByRole("button", { name: "Configurar avisos" }).click();
  await page.getByRole("dialog").getByText("Sin avisos.").waitFor();
  await page.waitForTimeout(400);
  await captura("4-configuracion-automaticos");
  await page.context().close();
}
await browser.close();
console.log("capturas listas");
