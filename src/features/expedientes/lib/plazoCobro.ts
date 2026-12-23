// Cobro por administrativo (v2): plazo y estado de cada envío.
// Contrato: Mantaras.Juridico.Back/docs/brief-front-cobro-por-administrativo-v2.md.

export type TipoDiasPlazo = "Corridos" | "Judiciales";

export type PlazoCobro = {
  cantidad: number;
  tipoDias: TipoDiasPlazo;
};

export type EstadoEnvioCobro = "Vigente" | "Anulado" | "Retirado";

export const TIPO_DIAS_LABELS: Record<TipoDiasPlazo, { singular: string; plural: string }> = {
  Corridos: { singular: "día corrido", plural: "días corridos" },
  Judiciales: { singular: "día judicial", plural: "días judiciales" },
};

export const TIPOS_DIAS_PLAZO: TipoDiasPlazo[] = ["Judiciales", "Corridos"];

// Atajos del formulario; "Otra" permite una cantidad libre.
export const PLAZOS_SUGERIDOS = [30, 120] as const;

export const PLAZO_MINIMO = 1;
export const PLAZO_MAXIMO = 3650;

export const ESTADO_ENVIO_LABELS: Record<EstadoEnvioCobro, string> = {
  Vigente: "Vigente",
  Anulado: "Anulado",
  // Retirado no significa cobrado.
  Retirado: "Retirado de cobro",
};

export const PLAZO_NO_REGISTRADO = "Plazo no registrado";

/** "120 días judiciales", "1 día corrido". Sin plazo (envíos históricos): «Plazo no registrado». */
export function describirPlazo(plazo: PlazoCobro | null | undefined) {
  if (!plazo) return PLAZO_NO_REGISTRADO;
  const etiqueta = TIPO_DIAS_LABELS[plazo.tipoDias];
  if (!etiqueta) return `${plazo.cantidad} días`;
  return `${plazo.cantidad} ${plazo.cantidad === 1 ? etiqueta.singular : etiqueta.plural}`;
}

/** Valida el texto del campo de cantidad. Devuelve la cantidad o un mensaje de error. */
export function leerCantidadPlazo(
  texto: string,
): { cantidad: number; error?: undefined } | { cantidad?: undefined; error: string } {
  const limpio = texto.trim();
  if (limpio === "") return { error: "Indicá la cantidad de días." };
  if (!/^\d+$/.test(limpio)) return { error: "La cantidad tiene que ser un número entero de días." };
  const cantidad = Number(limpio);
  if (cantidad < PLAZO_MINIMO || cantidad > PLAZO_MAXIMO) {
    return { error: `La cantidad tiene que estar entre ${PLAZO_MINIMO} y ${PLAZO_MAXIMO} días.` };
  }
  return { cantidad };
}

/** Solo un envío vigente tiene un plazo en curso; anulados y retirados son historial. */
export function envioVigente(envio: { estado: EstadoEnvioCobro }) {
  return envio.estado === "Vigente";
}

/** Vigentes primero (por vencimiento más próximo), después el historial por fecha de envío descendente. */
export function ordenarEnvios<
  T extends { estado: EstadoEnvioCobro; fechaSeguimiento: string; fechaEnvio: string; envioCobroExpedienteId: number },
>(envios: readonly T[]): T[] {
  return [...envios].sort((a, b) => {
    const va = envioVigente(a);
    const vb = envioVigente(b);
    if (va !== vb) return va ? -1 : 1;
    if (va) {
      const porVencimiento = a.fechaSeguimiento.localeCompare(b.fechaSeguimiento);
      if (porVencimiento !== 0) return porVencimiento;
    } else {
      const porEnvio = b.fechaEnvio.localeCompare(a.fechaEnvio);
      if (porEnvio !== 0) return porEnvio;
    }
    return b.envioCobroExpedienteId - a.envioCobroExpedienteId;
  });
}

/** Clave de idempotencia del alta: una por intento del formulario, se reutiliza en los reintentos. */
export function nuevaClaveSolicitud() {
  return `envio-cobro:${crypto.randomUUID()}`;
}
