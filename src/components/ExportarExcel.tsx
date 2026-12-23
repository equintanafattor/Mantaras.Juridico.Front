"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DIALOG_PANEL,
  DIALOG_PANEL_ENCABEZADO,
  DIALOG_PIE,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, apiRequest, solicitarExcel } from "@/lib/api/apiClient";
import {
  ENCABEZADO_COLUMNAS,
  EXPORTACION_ADMINISTRATIVOS,
  EXPORTACION_CLIENTES,
  EXPORTACION_JUDICIALES,
  alternarColumna,
  consultaExportacion,
  errorColumnasAplicadas,
  errorSeleccion,
  esCatalogoValido,
  seleccionInicial,
  type ColumnaCatalogo,
  type ConfiguracionExportacion,
} from "@/lib/exportaciones/columnas";
import { EXPORTACION_COBRO } from "@/lib/exportaciones/columnasCobro";
import { cn } from "@/lib/utils";

type Listado = "clientes" | "casos" | "expedientes" | "cobro";

type Props = {
  listado: Listado;
  filtros: URLSearchParams;
  disabled: boolean;
};

const CONFIGURACIONES: Record<Listado, ConfiguracionExportacion> = {
  clientes: EXPORTACION_CLIENTES,
  casos: EXPORTACION_ADMINISTRATIVOS,
  expedientes: EXPORTACION_JUDICIALES,
  cobro: EXPORTACION_COBRO,
};

// Descarga compartida por la exportación directa y por la modal de columnas.
// `validar` revisa la respuesta antes de entregar el archivo; si devuelve un mensaje, no se descarga.
function useDescargaExcel(listado: Listado) {
  const pendiente = useRef(false);
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState("");

  async function descargar(
    consulta: URLSearchParams,
    validar?: (respuesta: Response) => string | undefined,
  ): Promise<boolean> {
    if (pendiente.current) return false;
    pendiente.current = true;
    setExportando(true);
    setError("");
    try {
      const respuesta = await solicitarExcel(`/api/${listado}/exportar?${consulta}`);
      const disposicion = respuesta.headers.get("Content-Disposition") ?? "";
      const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposicion)?.[1];
      const nombre = utf8
        ? decodeURIComponent(utf8)
        : /filename="?([^";]+)/i.exec(disposicion)?.[1];
      const archivo = await respuesta.blob();
      const firma = new Uint8Array(await archivo.slice(0, 4).arrayBuffer());
      if (!nombre?.toLowerCase().endsWith(".xlsx") || archivo.type.includes("json") ||
          firma[0] !== 80 || firma[1] !== 75 || firma[2] !== 3 || firma[3] !== 4) {
        throw new Error("Respuesta Excel inválida");
      }
      const rechazo = validar?.(respuesta);
      if (rechazo) {
        setError(rechazo);
        return false;
      }
      const enlace = document.createElement("a");
      enlace.download = nombre;
      enlace.href = URL.createObjectURL(archivo);
      setTimeout(() => URL.revokeObjectURL(enlace.href), 60000);
      enlace.click();
      return true;
    } catch (e) {
      setError(e instanceof ApiError && e.status === 400
        ? e.message
        : "No se pudo exportar. Reintentá.");
      return false;
    } finally {
      setExportando(false);
      pendiente.current = false;
    }
  }

  return { descargar, exportando, error, setError, pendiente };
}

export function ExportarExcel(props: Props) {
  const config = CONFIGURACIONES[props.listado];
  // Sin selección en el servidor se exporta directo un archivo fijo.
  return config.seleccionEnServidor
    ? <ExportarConColumnas {...props} config={config} />
    : <ExportarDirecto {...props} />;
}

function ExportarDirecto({ listado, filtros, disabled }: Props) {
  const { descargar, exportando, error } = useDescargaExcel(listado);

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="outline" className="h-10" disabled={disabled || exportando}
        onClick={() => void descargar(new URLSearchParams(filtros))}>
        {exportando ? <LoaderCircle className="animate-spin" /> : <Download />}
        {exportando ? "Exportando…" : "Exportar Excel"}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive wrap-anywhere md:max-w-64">{error}</span>
      )}
    </div>
  );
}

async function obtenerCatalogo(listado: Listado, signal: AbortSignal): Promise<ColumnaCatalogo[]> {
  const catalogo = await apiRequest<unknown>(`/api/${listado}/exportar/columnas`, { signal });
  if (!esCatalogoValido(catalogo)) throw new Error("Catálogo de columnas inválido");
  return catalogo;
}

function ExportarConColumnas({ listado, filtros, disabled, config }: Props & { config: ConfiguracionExportacion }) {
  const { descargar, exportando, error, setError, pendiente } = useDescargaExcel(listado);
  const [abierta, setAbierta] = useState(false);
  const [seleccion, setSeleccion] = useState<string[] | undefined>(undefined);

  const catalogoQuery = useQuery({
    queryKey: ["exportacion-columnas", listado],
    queryFn: ({ signal }) => obtenerCatalogo(listado, signal),
    enabled: abierta,
    staleTime: 5 * 60_000,
  });
  const catalogo = catalogoQuery.data;
  // Hasta que el usuario toque algo, todas las columnas del catálogo quedan marcadas.
  const elegidas = seleccion ?? (catalogo ? seleccionInicial(catalogo) : []);
  const faltaColumna = catalogo ? errorSeleccion(elegidas) : undefined;

  function cambiarApertura(abrir: boolean) {
    if (!abrir && pendiente.current) return;
    if (abrir) {
      setSeleccion(undefined);
      setError("");
    }
    setAbierta(abrir);
  }

  async function exportar() {
    if (!catalogo || faltaColumna) return;
    const pedidas = [...elegidas];
    const listo = await descargar(
      consultaExportacion(filtros, pedidas),
      (respuesta) => errorColumnasAplicadas(respuesta.headers.get(ENCABEZADO_COLUMNAS), pedidas),
    );
    if (listo) setAbierta(false);
  }

  return (
    <Dialog open={abierta} onOpenChange={cambiarApertura}>
      <Button type="button" variant="outline" className="h-10" disabled={disabled} onClick={() => cambiarApertura(true)}>
        <Download />
        Exportar Excel
      </Button>

      <DialogContent className={cn(DIALOG_PANEL, "sm:max-w-2xl")}>
        <DialogHeader className={DIALOG_PANEL_ENCABEZADO}>
          <DialogTitle className="leading-snug">Exportar {config.titulo.toLowerCase()}</DialogTitle>
          <DialogDescription>
            Se exportan todos los resultados con la búsqueda y los filtros que tenés aplicados, no solo la página visible.
            {config.nota && <> {config.nota}</>}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="pb-4">
          {catalogoQuery.isPending ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />Cargando columnas…
            </p>
          ) : !catalogo ? (
            <div role="alert" className="space-y-2">
              <p className="text-sm text-destructive">No se pudieron cargar las columnas disponibles.</p>
              <Button type="button" variant="outline" size="sm" className="pointer-coarse:h-10"
                onClick={() => void catalogoQuery.refetch()}>
                Reintentar
              </Button>
            </div>
          ) : (
            <fieldset disabled={exportando} className="min-w-0 space-y-3">
              <legend className="sr-only">Columnas a incluir</legend>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="pointer-coarse:h-10"
                  onClick={() => setSeleccion(seleccionInicial(catalogo))}>
                  Marcar todas
                </Button>
                <Button type="button" variant="outline" size="sm" className="pointer-coarse:h-10"
                  onClick={() => setSeleccion([])}>
                  Quitar todas
                </Button>
                <span className="text-sm text-muted-foreground" aria-live="polite">
                  {elegidas.length} de {catalogo.length} columnas
                </span>
              </div>

              <div className="grid gap-1 sm:grid-cols-2">
                {catalogo.map((columna) => (
                  <label key={columna.clave}
                    className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring pointer-coarse:min-h-10">
                    <input type="checkbox" className="size-4 shrink-0 accent-primary"
                      checked={elegidas.includes(columna.clave)}
                      onChange={(e) => setSeleccion(alternarColumna(catalogo, elegidas, columna.clave, e.target.checked))} />
                    <span className="wrap-anywhere">{columna.encabezado}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {faltaColumna && (
            <p role="alert" className="text-sm text-destructive">{faltaColumna}</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive wrap-anywhere">{error}</p>
          )}
        </DialogBody>

        <div className={DIALOG_PIE}>
          <DialogClose render={<Button variant="outline" disabled={exportando} />}>Cancelar</DialogClose>
          <Button type="button" disabled={exportando || !catalogo || Boolean(faltaColumna)} onClick={exportar}>
            {exportando ? <LoaderCircle className="animate-spin" /> : <Download />}
            {exportando ? "Exportando…" : "Descargar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
