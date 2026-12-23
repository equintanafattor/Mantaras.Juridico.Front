"use client";

import { useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TACTIL } from "@/lib/tactil";

import { useAnularEnvioCobro } from "../hooks/useCobro";
import { formatearFechaCobro, TIPO_DOCUMENTO_COBRO_LABELS } from "../lib/cobro";
import { describirPlazo } from "../lib/plazoCobro";
import type { EnvioCobroResponse } from "../types/types";

export const MOTIVO_ANULACION_MAXIMO = 500;

export default function AnularEnvioCobroDialog({
  envio,
  onClose,
}: {
  envio: EnvioCobroResponse;
  onClose: () => void;
}) {
  const id = useId();
  const guardando = useRef(false);
  const cancelar = useRef<HTMLButtonElement>(null);
  const [motivo, setMotivo] = useState("");
  const { error, isPending, mutate } = useAnularEnvioCobro();
  const motivoLargo = motivo.trim().length > MOTIVO_ANULACION_MAXIMO;

  function confirmar() {
    if (guardando.current || isPending || motivoLargo) return;
    guardando.current = true;
    mutate(
      { envioCobroExpedienteId: envio.envioCobroExpedienteId, request: { motivo: motivo.trim() || null } },
      {
        onSuccess: onClose,
        onSettled: () => {
          guardando.current = false;
        },
      },
    );
  }

  function cerrar() {
    if (!guardando.current && !isPending) onClose();
  }

  return (
    <Dialog open disablePointerDismissal onOpenChange={(open) => {
      if (!open) cerrar();
    }}>
      <DialogContent className={TACTIL} showCloseButton={false} initialFocus={cancelar}>
        <DialogHeader>
          <DialogTitle>Anular envío</DialogTitle>
          <DialogDescription>
            Envío del {formatearFechaCobro(envio.fechaEnvio)} · {TIPO_DOCUMENTO_COBRO_LABELS[envio.tipoDocumento]} ·{" "}
            {describirPlazo(envio.plazo)}. Se cancelará su seguimiento si está abierto. El envío, sus fechas y
            avisos se conservan como historial, y los demás envíos no cambian. Para corregirlo, registrá uno nuevo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor={`${id}-motivo`}>Motivo (opcional)</Label>
          <Textarea
            id={`${id}-motivo`}
            value={motivo}
            disabled={isPending}
            rows={3}
            aria-invalid={motivoLargo}
            aria-describedby={`${id}-ayuda`}
            onChange={(event) => setMotivo(event.target.value)}
          />
          <p id={`${id}-ayuda`} className={motivoLargo ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {motivo.trim().length} de {MOTIVO_ANULACION_MAXIMO} caracteres
          </p>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">{error.message}</p>
        )}

        <DialogFooter>
          <Button ref={cancelar} type="button" variant="outline" onClick={cerrar} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" variant="destructive" onClick={confirmar} disabled={isPending || motivoLargo}>
            {isPending && <Loader2 className="animate-spin" />}
            {isPending ? "Anulando…" : "Anular envío"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
