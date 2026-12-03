// Tecleo de hora en "Nueva regla" en tres motores. Uso: node repro-hora-navegadores.mjs <salida>
import fs from "node:fs/promises";
import { createRequire } from "node:module";
const pw = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT);
const out = process.argv[2]; await fs.mkdir(out, { recursive: true });
const apiUrl = "http://localhost:5099", front = "http://localhost:3000";
const login = JSON.parse(await fs.readFile(process.env.QA_LOGIN_FILE, "utf8"));
const session = await (await fetch(apiUrl + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login) })).json();
const H = { Authorization: `Bearer ${session.accessToken}` };
const log = [];
for (const motor of ["chromium", "firefox", "webkit"]) {
  const browser = await pw[motor].launch(motor === "chromium" ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const [texto, esperado] of [["0830", "08:30:00"], ["1445", "14:45:00"]]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-AR" });
    await ctx.addInitScript(d => sessionStorage.setItem("mantaras.auth.session", d), JSON.stringify(session));
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    await page.goto(front + "/agenda/configuracion");
    await page.getByRole("button", { name: "Nueva regla" }).click();
    const nombre = `HORA ${motor} ${texto} ${Date.now().toString(36)}`;
    await page.locator("#regla-nombre").fill(nombre);
    await page.locator("#regla-tipo").selectOption({ index: 1 });
    const hora = page.locator("#regla-hora");
    await hora.click({ position: { x: 14, y: 12 } });
    await page.keyboard.type(texto);
    const visible = await hora.inputValue();
    await page.screenshot({ path: `${out}/${motor}-${texto}.png`, clip: { x: 0, y: 0, width: 1280, height: 900 } });
    await page.getByRole("button", { name: "Guardar regla" }).click();
    await page.waitForTimeout(2500);
    const reglas = await (await fetch(apiUrl + "/api/reglas-vencimiento?soloActivas=false", { headers: H })).json();
    const guardada = (reglas.items ?? reglas).find(r => r.nombre === nombre);
    log.push({ motor, texto, valorInput: visible, guardada: guardada ? guardada.horaSugerida : "no guardada", ok: guardada?.horaSugerida === esperado });
    await ctx.close();
  }
  await browser.close();
}
console.log(JSON.stringify(log, null, 1)); await fs.writeFile(`${out}/resultado.json`, JSON.stringify(log, null, 1));
