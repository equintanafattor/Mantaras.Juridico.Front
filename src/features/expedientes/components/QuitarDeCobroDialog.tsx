"use client";

import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInvalidarAgenda } from "@/features/agenda/hooks/useInvalidarAgenda";
import { TACTIL } from "@/lib/tactil";

import { quitarDeCobro } from "../api/expedientesApi";

export default function QuitarDeCobroDialog({
  expedienteId,
  onClose,
}: {
  expedienteId: number;
  onClose: () => void;
}) {
  const guardando = useRef(false);
  const cancelar = useRef<HTMLButtonElement>(null);
  const invalidarAgenda = useInvalidarAgenda();
  const { error, isPending, mutate } = useMutation({
    mutationFn: quitarDeCobro,
    retry: false,
    onSuccess: invalidarAgenda,
    onSettled: () => {
      guardando.current = false;
    },
  });

  function confirmar() {
    if (guardando.current || isPending) return;
    guardando.current = true;
    mutate(expedienteId, { onSuccess: onClose });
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
          <DialogTitle>Quitar de cobro</DialogTitle>
          <DialogDescription>
            El expediente dejará de aparecer en Cobro y se cancelará su seguimiento pendiente. Se conservará el historial
          </DialogDescription>
        </DialogHeader>

        {error && (
          <p role="alert" className="text-sm text-destructive">{error.message}</p>
        )}

        <DialogFooter>
          <Button ref={cancelar} type="button" variant="outline" onClick={cerrar} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" variant="destructive" onClick={confirmar} disabled={isPending}>
            {isPending ? "Quitando de cobro…" : "Quitar de cobro"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
