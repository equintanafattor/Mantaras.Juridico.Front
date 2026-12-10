"use client";

import {
  agregarClienteCreado,
  participacionPendiente,
  crearFormCasoInicial,
  esCasoFormValido,
  type ClienteInicialCaso,
} from "@/features/casos/lib/casoForm";

import { FormEvent, useEffect, useRef, useState } from "react";
import { AlertCircle, BriefcaseBusiness, CheckCircle2, Loader2 } from "lucide-react";

import NuevoClienteDialog from "@/features/clientes/components/NuevoClienteDialog";
import type { ClienteResponse } from "@/features/clientes/types/types";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { useCrearCaso } from "../hooks/useCrearCaso";

import CasoFormFields, {
  crearRequestDesdeForm,
  type CasoFormState,
} from "./CasoFormFields";

type NuevoCasoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCasoCreado?: () => void;
  clienteInicial?: ClienteInicialCaso;
};

export default function NuevoCasoDialog({
  open,
  onOpenChange,
  onCasoCreado,
  clienteInicial,
}: NuevoCasoDialogProps) {
  const [form, setForm] = useState<CasoFormState>(() =>
    crearFormCasoInicial(clienteInicial),
  );

  const [nuevoClienteOpen, setNuevoClienteOpen] = useState(false);
  const crearClienteRef = useRef<HTMLButtonElement>(null);
  // Cliente creado que todavía necesita elegir participación: recibe el foco al cerrar.
  const participacionAElegirRef = useRef<number | null>(null);
  const [clienteCreado, setClienteCreado] = useState<{
    clienteId: number;
    nombreCompleto: string;
  } | null>(null);

  const crearCasoMutation = useCrearCaso();

  const formularioValido = esCasoFormValido(form);

  const principal = form.clientes.find((cliente) => cliente.esPrincipal);
  const participanteCreado = clienteCreado
    ? form.clientes.find((cliente) => cliente.clienteId === clienteCreado.clienteId)
    : undefined;
  const clienteInicialEsPrincipal =
    clienteInicial !== undefined &&
    principal?.clienteId === clienteInicial.clienteId;

  // Tras crear el cliente, lleva su tarjeta a la vista (el foco vuelve a «Crear cliente»).
  useEffect(() => {
    if (!clienteCreado || nuevoClienteOpen) {
      return;
    }

    const id = window.setTimeout(() => {
      document
        .getElementById(`participante-caso-${clienteCreado.clienteId}`)
        ?.scrollIntoView({ block: "nearest" });
    }, 50);

    return () => window.clearTimeout(id);
  }, [clienteCreado, nuevoClienteOpen]);

  const actualizarForm = (nextForm: CasoFormState) => {
    setForm(nextForm);

    if (crearCasoMutation.isError || crearCasoMutation.isSuccess) {
      crearCasoMutation.reset();
    }
  };

  const limpiarFormulario = () => {
    setForm(crearFormCasoInicial(clienteInicial));
    setClienteCreado(null);
    setNuevoClienteOpen(false);
    crearCasoMutation.reset();
  };

  const seleccionarClienteCreado = (cliente: ClienteResponse) => {
    // Actualización funcional: conserva todo lo cargado mientras se creaba el cliente.
    setForm((actual) =>
      agregarClienteCreado(actual, {
        clienteId: cliente.clienteId,
        nombreCompleto: cliente.nombreCompleto,
        dni: cliente.dni,
        cuil: cliente.cuil,
      }),
    );
    setClienteCreado({
      clienteId: cliente.clienteId,
      nombreCompleto: cliente.nombreCompleto,
    });
    participacionAElegirRef.current = form.clientes.some((c) => c.esPrincipal)
      ? cliente.clienteId
      : null;

    if (crearCasoMutation.isError || crearCasoMutation.isSuccess) {
      crearCasoMutation.reset();
    }
  };

  const cambiarApertura = (nextOpen: boolean) => {
    // Con el alta de cliente abierta, el cierre corresponde sólo a ese diálogo.
    if (!nextOpen && (crearCasoMutation.isPending || nuevoClienteOpen)) {
      return;
    }

    onOpenChange(nextOpen);

    if (!nextOpen) {
      limpiarFormulario();
    }
  };

  const guardar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!formularioValido) {
      return;
    }

    try {
      await crearCasoMutation.mutateAsync(crearRequestDesdeForm(form));

      onCasoCreado?.();
      onOpenChange(false);
      limpiarFormulario();
    } catch {
      // El error se muestra mediante el estado de la mutation.
    }
  };

  return (
    <Dialog open={open} onOpenChange={cambiarApertura} disablePointerDismissal>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-lg">
        <DialogHeader className="shrink-0 border-b bg-card px-5 py-4 pr-12 text-left sm:px-6 sm:py-5">
          <div className="flex items-start gap-3">
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:flex">
              <BriefcaseBusiness className="size-4" />
            </span>

            <div>
              <DialogTitle>Nuevo expediente administrativo</DialogTitle>

              <DialogDescription className="mt-1">
                {clienteInicial && clienteInicialEsPrincipal
                  ? `${clienteInicial.nombreCompleto} quedará asociado como titular y cliente principal.`
                  : "Registrá el asunto jurídico y asociá sus participantes."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={guardar}>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-6">
            <CasoFormFields
              form={form}
              disabled={crearCasoMutation.isPending}
              onChange={actualizarForm}
              onCrearCliente={() => setNuevoClienteOpen(true)}
              crearClienteRef={crearClienteRef}
            />

            <div role="status" aria-live="polite" className="empty:hidden">
              {participanteCreado && (
                <p className="mt-4 flex gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0">
                    {participanteCreado.esPrincipal
                      ? `Se creó a ${participanteCreado.nombreCompleto} y quedó como cliente principal. Guardá el expediente administrativo para vincularlo.`
                      : participacionPendiente(participanteCreado)
                        ? `Se creó a ${participanteCreado.nombreCompleto} y se agregó como participante. Elegí su participación y, si corresponde, marcalo como principal.`
                        : `Se creó a ${participanteCreado.nombreCompleto} y se agregó como participante. Guardá el expediente administrativo para vincularlo.`}
                  </span>
                </p>
              )}
            </div>

            {crearCasoMutation.isError && (
              <div
                role="alert"
                className="mt-6 flex gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />

                <div>
                  <p className="font-medium text-destructive">
                    No pudimos crear el expediente administrativo
                  </p>

                  <p className="mt-1 text-muted-foreground">
                    {crearCasoMutation.error instanceof Error
                      ? crearCasoMutation.error.message
                      : "Revisá los datos ingresados e intentá nuevamente."}
                  </p>
                </div>
              </div>
            )}
          </div>

          <footer className="flex shrink-0 flex-col-reverse gap-2 border-t bg-card px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <Button
              type="button"
              variant="outline"
              disabled={crearCasoMutation.isPending}
              onClick={() => cambiarApertura(false)}
            >
              Cancelar
            </Button>

            <Button
              type="submit"
              disabled={crearCasoMutation.isPending || !formularioValido}
            >
              {crearCasoMutation.isPending && (
                <Loader2 className="animate-spin" />
              )}

              {crearCasoMutation.isPending ? "Guardando..." : "Guardar expediente administrativo"}
            </Button>
          </footer>
        </form>

        {/* Dentro del diálogo (queda anidado: Escape cierra sólo el de arriba)
            y fuera del <form>, para que su envío no guarde el administrativo. */}
        <NuevoClienteDialog
          open={nuevoClienteOpen}
          onOpenChange={setNuevoClienteOpen}
          onClienteCreado={seleccionarClienteCreado}
          finalFocus={() => {
            const id = participacionAElegirRef.current;
            participacionAElegirRef.current = null;
            return (
              (id !== null && document.getElementById(`participacion-${id}`)) ||
              crearClienteRef.current
            );
          }}
          aviso={
            principal ? (
              <>
                Al guardar, el cliente queda creado y se agrega como
                participante de este expediente administrativo. Vas a tener que
                elegir su participación y, si corresponde, marcarlo como
                principal. Si después cancelás el administrativo, el cliente
                igual queda registrado.
              </>
            ) : (
              <>
                Al guardar, el cliente queda creado y se selecciona como
                principal de este expediente administrativo. Si después cancelás
                el administrativo, el cliente igual queda registrado.
              </>
            )
          }
          descripcionDescarte="Los datos del cliente que cargaste se perderán. El expediente administrativo conserva lo que ya cargaste."
        />
      </DialogContent>
    </Dialog>
  );
}
