"use client";

import { useState, type FormEvent, type SetStateAction } from "react";
import Link from "next/link";
import { AlertCircle, BriefcaseBusiness, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import CasoFormFields from "@/features/casos/components/CasoFormFields";
import { useClienteNuevoEnCaso } from "@/features/casos/hooks/useClienteNuevoEnCaso";
import {
  crearRequestDesdeForm,
  esCasoFormValido,
  FORM_CASO_INICIAL,
  type CasoFormState,
} from "@/features/casos/lib/casoForm";

import { useBorradorAdministrativoCobro, useCrearAdministrativoCobro } from "../hooks/useCobro";
import { rutaCaso } from "../lib/clienteCobro";
import { casoIdExistente, formDesdeBorrador } from "../lib/cobroAdministrativo";
import type { ExpedienteDetalleResponse } from "../types/types";

const PANEL =
  "flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-lg";

const AVISO =
  "rounded-md border border-amber-600/40 bg-amber-50/50 px-3 py-2 text-sm dark:bg-amber-950/10";

function AdministrativoExistente({ casoId, onClose }: { casoId: number; onClose: () => void }) {
  return (
    <div role="alert" className={`space-y-3 ${AVISO} p-4`}>
      <p className="font-medium">Este judicial ya tiene un administrativo de cobro.</p>
      <p className="text-muted-foreground">Registrá los envíos desde ese administrativo.</p>
      <div className="flex flex-wrap gap-2">
        <Link
          href={rutaCaso(casoId)}
          className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-10"
        >
          Abrir administrativo de cobro
        </Link>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>Cerrar</Button>
      </div>
    </div>
  );
}

export default function CrearAdministrativoCobroDialog({
  expediente,
  onClose,
  onCreado,
}: {
  expediente: ExpedienteDetalleResponse;
  onClose: () => void;
  onCreado: (casoId: number) => void;
}) {
  const borrador = useBorradorAdministrativoCobro(expediente.expedienteId);
  const crear = useCrearAdministrativoCobro(expediente.expedienteId);

  // El formulario se arma una sola vez, cuando llega el borrador; después lo edita el usuario.
  const [formEditado, setFormEditado] = useState<CasoFormState | null>(null);
  if (formEditado === null && borrador.data && borrador.data.administrativoCobroExistenteId === null) {
    setFormEditado(formDesdeBorrador(borrador.data));
  }
  const form = formEditado ?? FORM_CASO_INICIAL;
  const setForm = (accion: SetStateAction<CasoFormState>) =>
    setFormEditado((actual) => (typeof accion === "function" ? accion(actual ?? FORM_CASO_INICIAL) : accion));

  const clienteNuevo = useClienteNuevoEnCaso({
    form,
    setForm,
    onClienteAgregado: () => {
      if (crear.isError) crear.reset();
    },
    cancelacion: "el administrativo de cobro",
    accionGuardar: "Guardá el administrativo de cobro",
  });

  const existente = borrador.data?.administrativoCobroExistenteId ?? casoIdExistente(crear.error);
  const valido = formEditado !== null && esCasoFormValido(form);
  const sinPrincipal = form.clientes.length > 0 && !form.clientes.some((cliente) => cliente.esPrincipal);

  const cerrar = () => {
    // Con el alta de cliente abierta, el cierre corresponde sólo a ese diálogo.
    if (!crear.isPending && !clienteNuevo.abierto) onClose();
  };

  const actualizar = (siguiente: CasoFormState) => {
    setFormEditado(siguiente);
    if (crear.isError) crear.reset();
  };

  const guardar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valido || crear.isPending) return;
    try {
      const creado = await crear.mutateAsync(crearRequestDesdeForm(form));
      onCreado(creado.casoId);
    } catch {
      // El error se muestra mediante la mutation.
    }
  };

  return (
    <Dialog open disablePointerDismissal onOpenChange={(open) => {
      if (!open) cerrar();
    }}>
      <DialogContent className={PANEL} showCloseButton={!crear.isPending}>
        <DialogHeader className="shrink-0 border-b bg-card px-5 py-4 pr-12 text-left sm:px-6 sm:py-5">
          <div className="flex items-start gap-3">
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:flex">
              <BriefcaseBusiness className="size-4" />
            </span>
            <div>
              <DialogTitle>Crear administrativo de cobro</DialogTitle>
              <DialogDescription className="mt-1 break-words">
                Se crea como SENTENCIA JUDICIAL y queda vinculado a «{expediente.caratula}». Los datos precargados se pueden editar.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {borrador.isPending ? (
          <div className="space-y-3 px-5 py-6 sm:px-6" role="status" aria-label="Cargando datos sugeridos">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : borrador.isError ? (
          <div className="space-y-3 px-5 py-6 sm:px-6" role="alert">
            <p className="text-sm text-destructive">
              {borrador.error instanceof Error ? borrador.error.message : "No pudimos preparar el administrativo de cobro."}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void borrador.refetch()}>Reintentar</Button>
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cerrar</Button>
            </div>
          </div>
        ) : formEditado === null && existente !== null ? (
          <div className="px-5 py-6 sm:px-6">
            <AdministrativoExistente casoId={existente} onClose={onClose} />
          </div>
        ) : (
          <form className="flex min-h-0 flex-1 flex-col" onSubmit={guardar}>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-6 sm:px-6">
              {form.clientes.length === 0 && (
                <p role="note" className={AVISO}>
                  El judicial no tiene clientes activos para precargar. Agregá al menos uno.
                </p>
              )}
              {sinPrincipal && (
                <p role="note" className={AVISO}>
                  No hay un cliente principal inequívoco. Elegí cuál es el principal.
                </p>
              )}

              <CasoFormFields
                form={form}
                disabled={crear.isPending}
                onChange={actualizar}
                tipoAdministrativoFijo
                {...clienteNuevo.camposProps}
              />

              {clienteNuevo.mensaje}

              {existente !== null ? (
                <AdministrativoExistente casoId={existente} onClose={onClose} />
              ) : crear.isError && (
                <div role="alert" className="flex gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div>
                    <p className="font-medium text-destructive">No pudimos crear el administrativo de cobro</p>
                    <p className="mt-1 text-muted-foreground">
                      {crear.error instanceof Error ? crear.error.message : "Revisá los datos e intentá nuevamente."}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <footer className="flex shrink-0 flex-col-reverse gap-2 border-t bg-card px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
              <Button type="button" variant="outline" disabled={crear.isPending} onClick={cerrar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={crear.isPending || !valido || existente !== null}>
                {crear.isPending && <Loader2 className="animate-spin" />}
                {crear.isPending ? "Creando..." : "Crear administrativo de cobro"}
              </Button>
            </footer>
          </form>
        )}

        {/* Dentro del diálogo y fuera del <form>, para que el alta de cliente no envíe este formulario. */}
        {clienteNuevo.dialogo}
      </DialogContent>
    </Dialog>
  );
}
