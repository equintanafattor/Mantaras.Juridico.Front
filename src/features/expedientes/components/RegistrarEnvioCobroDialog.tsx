"use client";

import { useId, useState, type FormEvent } from "react";
import { AlertCircle, Info, Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DIALOG_PANEL,
  DIALOG_PANEL_ENCABEZADO,
  DIALOG_PIE,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";

import { useRegistrarEnvioCobro } from "../hooks/useCobro";
import {
  fechaHoyArgentina,
  TIPO_DOCUMENTO_COBRO_LABELS,
  TIPOS_DOCUMENTO_COBRO,
} from "../lib/cobro";
import {
  describirPlazo,
  leerCantidadPlazo,
  nuevaClaveSolicitud,
  PLAZOS_SUGERIDOS,
  TIPO_DIAS_LABELS,
  TIPOS_DIAS_PLAZO,
  type TipoDiasPlazo,
} from "../lib/plazoCobro";
import type { TipoDocumentoCobro } from "../types/types";

export type JudicialParaEnvio = {
  expedienteId: number;
  caratula: string;
  numeroExpediente: string | null;
};

type OpcionPlazo = (typeof PLAZOS_SUGERIDOS)[number] | "otra" | null;

type Props = {
  casoId: number;
  administrativoTitulo: string;
  // Judiciales activos vinculados al administrativo.
  judiciales: JudicialParaEnvio[];
  expedienteIdInicial?: number;
  onClose: () => void;
};

export default function RegistrarEnvioCobroDialog({
  casoId,
  administrativoTitulo,
  judiciales,
  expedienteIdInicial,
  onClose,
}: Props) {
  const id = useId();
  const hoy = fechaHoyArgentina();

  const [expedienteId, setExpedienteId] = useState<number | null>(
    expedienteIdInicial ?? (judiciales.length === 1 ? judiciales[0].expedienteId : null),
  );
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumentoCobro>("Cedula");
  const [fechaEnvio, setFechaEnvio] = useState(hoy);
  const [opcionPlazo, setOpcionPlazo] = useState<OpcionPlazo>(null);
  const [cantidadOtra, setCantidadOtra] = useState("");
  const [tipoDias, setTipoDias] = useState<TipoDiasPlazo | null>(null);
  // Una clave por intento: los reintentos sin cambios la reutilizan y el backend no duplica.
  // Si cambian los datos se genera otra, porque con la misma clave el backend respondería 409.
  const [claveSolicitud, setClaveSolicitud] = useState(nuevaClaveSolicitud);

  const registrar = useRegistrarEnvioCobro();

  const cantidad =
    opcionPlazo === null ? null
      : opcionPlazo === "otra" ? leerCantidadPlazo(cantidadOtra)
        : { cantidad: opcionPlazo };
  const errorCantidad = opcionPlazo === "otra" && cantidadOtra.trim() !== "" ? cantidad?.error : undefined;
  const fechaValida = fechaEnvio !== "" && fechaEnvio <= hoy;
  const valido =
    expedienteId !== null && fechaValida && cantidad?.cantidad !== undefined && tipoDias !== null;

  const cambio = () => {
    setClaveSolicitud(nuevaClaveSolicitud());
    if (registrar.isError) registrar.reset();
  };

  const cambiarApertura = (open: boolean) => {
    if (!open && !registrar.isPending) onClose();
  };

  const guardar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valido || registrar.isPending || cantidad?.cantidad === undefined) return;

    try {
      await registrar.mutateAsync({
        casoId,
        request: {
          expedienteId,
          tipoDocumento,
          fechaEnvio,
          plazoCantidad: cantidad.cantidad,
          tipoDias,
          claveSolicitud,
        },
      });
      onClose();
    } catch {
      // El error se muestra mediante la mutation.
    }
  };

  const resumenPlazo =
    cantidad?.cantidad !== undefined && tipoDias !== null
      ? describirPlazo({ cantidad: cantidad.cantidad, tipoDias })
      : null;

  return (
    <Dialog open onOpenChange={cambiarApertura} disablePointerDismissal>
      <DialogContent
        showCloseButton={!registrar.isPending}
        className={cn(DIALOG_PANEL, TACTIL, "sm:max-w-lg")}
      >
        <DialogHeader className={cn(DIALOG_PANEL_ENCABEZADO, "text-left")}>
          <DialogTitle className="leading-snug">Registrar envío de cobro</DialogTitle>
          <DialogDescription className="break-words">{administrativoTitulo}</DialogDescription>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={guardar}>
          <DialogBody className="gap-5 pb-4">
            <div className="space-y-2">
              <Label htmlFor={`${id}-judicial`}>
                Expediente judicial <span className="text-destructive">*</span>
              </Label>
              {judiciales.length === 1 ? (
                <p id={`${id}-judicial`} className="text-sm">
                  {judiciales[0].caratula}
                  {judiciales[0].numeroExpediente ? ` · ${judiciales[0].numeroExpediente}` : ""}
                </p>
              ) : (
                <select
                  id={`${id}-judicial`}
                  value={expedienteId ?? ""}
                  required
                  disabled={registrar.isPending}
                  className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => {
                    setExpedienteId(event.target.value === "" ? null : Number(event.target.value));
                    cambio();
                  }}
                >
                  <option value="">Seleccionar…</option>
                  {judiciales.map((judicial) => (
                    <option key={judicial.expedienteId} value={judicial.expedienteId}>
                      {judicial.caratula}
                      {judicial.numeroExpediente ? ` · ${judicial.numeroExpediente}` : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <fieldset className="space-y-2" disabled={registrar.isPending}>
              <legend className="text-sm font-medium">
                Documento enviado <span className="text-destructive">*</span>
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {TIPOS_DOCUMENTO_COBRO.map((tipo) => (
                  <Button
                    key={tipo}
                    type="button"
                    variant={tipoDocumento === tipo ? "secondary" : "outline"}
                    aria-pressed={tipoDocumento === tipo}
                    onClick={() => {
                      setTipoDocumento(tipo);
                      cambio();
                    }}
                  >
                    {TIPO_DOCUMENTO_COBRO_LABELS[tipo]}
                  </Button>
                ))}
              </div>
            </fieldset>

            <div className="space-y-2">
              <Label htmlFor={`${id}-fecha`}>
                Fecha de envío <span className="text-destructive">*</span>
              </Label>
              <Input
                id={`${id}-fecha`}
                type="date"
                value={fechaEnvio}
                max={hoy}
                required
                disabled={registrar.isPending}
                onChange={(event) => {
                  setFechaEnvio(event.target.value);
                  cambio();
                }}
              />
              {fechaEnvio > hoy && (
                <p className="text-xs text-destructive">La fecha de envío no puede ser posterior a hoy.</p>
              )}
            </div>

            <fieldset className="space-y-2" disabled={registrar.isPending}>
              <legend className="text-sm font-medium">
                Plazo de seguimiento <span className="text-destructive">*</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {PLAZOS_SUGERIDOS.map((dias) => (
                  <Button
                    key={dias}
                    type="button"
                    variant={opcionPlazo === dias ? "secondary" : "outline"}
                    aria-pressed={opcionPlazo === dias}
                    onClick={() => {
                      setOpcionPlazo(dias);
                      cambio();
                    }}
                  >
                    {dias} días
                  </Button>
                ))}
                <Button
                  type="button"
                  variant={opcionPlazo === "otra" ? "secondary" : "outline"}
                  aria-pressed={opcionPlazo === "otra"}
                  onClick={() => {
                    setOpcionPlazo("otra");
                    cambio();
                  }}
                >
                  Otra cantidad
                </Button>
              </div>

              {opcionPlazo === "otra" && (
                <div className="space-y-1">
                  <Label htmlFor={`${id}-cantidad`} className="text-xs text-muted-foreground">
                    Cantidad de días
                  </Label>
                  <Input
                    id={`${id}-cantidad`}
                    inputMode="numeric"
                    autoFocus
                    value={cantidadOtra}
                    aria-invalid={Boolean(errorCantidad)}
                    onChange={(event) => {
                      setCantidadOtra(event.target.value);
                      cambio();
                    }}
                  />
                  {errorCantidad && <p className="text-xs text-destructive">{errorCantidad}</p>}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                {TIPOS_DIAS_PLAZO.map((tipo) => (
                  <Button
                    key={tipo}
                    type="button"
                    variant={tipoDias === tipo ? "secondary" : "outline"}
                    aria-pressed={tipoDias === tipo}
                    onClick={() => {
                      setTipoDias(tipo);
                      cambio();
                    }}
                  >
                    {TIPO_DIAS_LABELS[tipo].plural[0].toUpperCase() + TIPO_DIAS_LABELS[tipo].plural.slice(1)}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Los días judiciales no cuentan fines de semana ni días inhábiles cargados en Agenda.
              </p>
            </fieldset>

            <div className="flex gap-3 rounded-lg border bg-muted/30 p-4 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="space-y-2 text-muted-foreground">
                <p>
                  {resumenPlazo
                    ? `Se generará una entrada de Agenda que vence a los ${resumenPlazo} desde la fecha de envío, con sus avisos dentro del sistema.`
                    : "Se generará una entrada de Agenda que vence al cumplirse el plazo elegido desde la fecha de envío, con sus avisos dentro del sistema."}{" "}
                  Si la fecha es antigua y el plazo ya pasó, el seguimiento quedará vencido desde el registro.
                </p>
                <p>
                  Cada envío tiene su propio seguimiento. Para corregir uno, anulalo y registrá otro.
                </p>
              </div>
            </div>

            {registrar.isError && (
              <div role="alert" className="flex gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                <div>
                  <p className="font-medium text-destructive">No pudimos registrar el envío</p>
                  <p className="mt-1 text-muted-foreground">
                    {registrar.error instanceof Error
                      ? registrar.error.message
                      : "Revisá los datos e intentá nuevamente."}
                  </p>
                </div>
              </div>
            )}
          </DialogBody>

          <footer className={DIALOG_PIE}>
            <Button type="button" variant="outline" disabled={registrar.isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={registrar.isPending || !valido}>
              {registrar.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              {registrar.isPending ? "Registrando..." : "Registrar envío"}
            </Button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
