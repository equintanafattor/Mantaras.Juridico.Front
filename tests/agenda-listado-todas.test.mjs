import test from "node:test";
import assert from "node:assert/strict";
import { rangoListadoTodas } from "../src/features/agenda/lib/listadoAgenda.ts";

test("Todas sin fechas elegidas no envía rango ni el mes: la API incluye todo, también lo que no tiene fecha", () => {
  assert.deepEqual(rangoListadoTodas({ desde: "", hasta: "" }), { orden: "Referencia" });
});

test("Todas respeta el rango que elige el usuario y no suma las entradas sin fecha", () => {
  assert.deepEqual(rangoListadoTodas({ desde: "2025-03-01", hasta: "" }), { desde: "2025-03-01", orden: "Referencia" });
  assert.deepEqual(rangoListadoTodas({ desde: "", hasta: "2027-01-31" }), { hasta: "2027-01-31", orden: "Referencia" });
  const conAmbas = rangoListadoTodas({ desde: "2025-03-01", hasta: "2027-01-31" });
  assert.deepEqual(conAmbas, { desde: "2025-03-01", hasta: "2027-01-31", orden: "Referencia" });
  assert.equal("incluirSinFecha" in conAmbas, false);
});
