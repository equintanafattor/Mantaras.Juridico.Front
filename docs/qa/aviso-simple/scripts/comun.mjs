// Ayudas de QA. Usar solo con una API local (:5099) conectada a una base aislada y el front en :3000.
import fs from "node:fs";
import { createRequire } from "node:module";

export const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT ?? "playwright");
export const FRONT = "http://localhost:3000", API = "http://localhost:5099";
const login = process.env.QA_LOGIN_FILE
  ? JSON.parse(fs.readFileSync(process.env.QA_LOGIN_FILE, "utf8"))
  : { email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD };
const auth = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: login.email, password: login.password }) });
if (!auth.ok) throw new Error(`Login de QA: ${auth.status}`);
export const sesion = await auth.json();

export async function api(ruta, method = "GET", body) {
  const r = await fetch(API + ruta, { method, headers: { Authorization: `Bearer ${sesion.accessToken}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${method} ${ruta}: ${r.status} ${texto}`);
  return texto ? JSON.parse(texto) : null;
}
export const opciones = await api("/api/agenda/opciones");
export const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
export function dia(n, desde = hoy) { const d = new Date(`${desde}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** Instante UTC de una fecha y hora de Argentina, escrito aparte del código del front. */
export const utc = (fecha, hora) => new Date(`${fecha}T${hora}:00-03:00`).getTime();
export const avisos = async id => (await api(`/api/recordatorios-agenda?entradaAgendaId=${id}&page=1&pageSize=50`)).items;
export const avisar = (id, baseCalculo, minutosAnticipacion) => api(`/api/recordatorios-agenda/entrada/${id}`, "POST", { baseCalculo, minutosAnticipacion });
export function datosEntrada(clase, titulo, extra) {
  const tipo = opciones.tiposEntrada.find(x => x.clasePredeterminada === clase);
  return { clase, tipoEntradaAgendaId: tipo.id, titulo, descripcion: null, prioridad: "Normal", fechaInicio: dia(10), horaInicio: null, fechaFin: null, horaFin: null, fechaVencimiento: null, horaVencimiento: null, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [], ...extra };
}
export const crearEntrada = (clase, titulo, extra) => api("/api/agenda", "POST", datosEntrada(clase, titulo, extra));

export const TAMANOS = [
  { nombre: "escritorio", viewport: { width: 1440, height: 900 }, movil: false },
  { nombre: "celular", viewport: { width: 390, height: 844 }, movil: true },
];
export async function abrirPagina(browser, { viewport, movil }) {
  const ctx = await browser.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 1, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  await ctx.addInitScript(s => sessionStorage.setItem("mantaras.auth.session", s), JSON.stringify(sesion));
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  return page;
}
/** Abre el detalle desde Agenda › Pendientes y despliega sus avisos. */
export async function abrirAvisos(page, titulo) {
  await page.goto(`${FRONT}/agenda`);
  await page.getByRole("button", { name: titulo }).locator("visible=true").first().click();
  const dialogo = page.getByRole("dialog").first();
  await dialogo.getByRole("button", { name: /^Avisos/ }).click();
  await dialogo.getByText(/^\d+ avisos?$/).waitFor();
  return dialogo;
}
/** Abre el alta, elige la clase y la fecha, y va a la sección de avisos. */
export async function abrirAlta(page, { clase, titulo, fecha, hora }) {
  await page.goto(`${FRONT}/agenda`);
  await page.getByRole("button", { name: "Agregar", exact: true }).first().click();
  const dialogo = page.getByRole("dialog").first();
  await dialogo.getByText(clase, { exact: true }).first().click();
  await dialogo.getByLabel("¿Qué tenés que hacer?").fill(titulo);
  if (fecha) {
    await dialogo.getByRole("button", { name: "Elegir fecha" }).click();
    await dialogo.getByLabel(/Fecha$/).first().fill(fecha);
  }
  if (hora) await dialogo.getByLabel(/^(Desde|Hora)/).first().fill(hora);
  await dialogo.locator("section[aria-labelledby=agenda-form-resumen-avisos]").getByRole("button", { name: /avisos?$/ }).click();
  return dialogo;
}
