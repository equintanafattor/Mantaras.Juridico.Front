"use client";

import { useRef, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, solicitarExcel } from "@/lib/api/apiClient";

type Props = {
  listado: "clientes" | "casos" | "expedientes" | "expedientes/cobro";
  filtros: URLSearchParams;
  disabled: boolean;
};

export function ExportarExcel({ listado, filtros, disabled }: Props) {
  const pendiente = useRef(false);
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState("");

  async function exportar() {
    if (pendiente.current) return;
    pendiente.current = true;
    setExportando(true);
    setError("");
    try {
      const respuesta = await solicitarExcel(`/api/${listado}/exportar?${filtros}`);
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
      const enlace = document.createElement("a");
      enlace.download = nombre;
      enlace.href = URL.createObjectURL(archivo);
      setTimeout(() => URL.revokeObjectURL(enlace.href), 60000);
      enlace.click();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 400
        ? e.message
        : "No se pudo exportar. Reintentá.");
    } finally {
      setExportando(false);
      pendiente.current = false;
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="outline" className="h-10" disabled={disabled || exportando} onClick={exportar}>
        {exportando ? <LoaderCircle className="animate-spin" /> : <Download />}
        {exportando ? "Exportando…" : "Exportar Excel"}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive wrap-anywhere md:max-w-64">{error}</span>
      )}
    </div>
  );
}
