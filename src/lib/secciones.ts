/**
 * Cada área de trabajo tiene un color propio para que el usuario reconozca de
 * un vistazo en qué sección está. Los colores viven en globals.css
 * (`[data-seccion="..."]`); acá solo se decide qué sección corresponde a cada ruta.
 */
export type Seccion = "clientes" | "casos" | "expedientes" | "cobro";

const RUTAS_SECCION: { prefijo: string; seccion: Seccion }[] = [
  { prefijo: "/clientes", seccion: "clientes" },
  { prefijo: "/casos", seccion: "casos" },
  { prefijo: "/expedientes", seccion: "expedientes" },
  { prefijo: "/cobro", seccion: "cobro" },
];

export function seccionDeRuta(pathname: string): Seccion | null {
  const coincidencia = RUTAS_SECCION.find(
    ({ prefijo }) => pathname === prefijo || pathname.startsWith(`${prefijo}/`),
  );

  return coincidencia?.seccion ?? null;
}
