"use client";

import {
  crearFormCasoInicial,
  esCasoFormValido,
  type ClienteInicialCaso,
} from "@/features/casos/lib/casoForm";

import { FormEvent, useState } from "react";
import { AlertCircle, BriefcaseBusiness, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { useClienteNuevoEnCaso } from "../hooks/useClienteNuevoEnCaso";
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

  const crearCasoMutation = useCrearCaso();

  const formularioValido = esCasoFormValido(form);

  const principal = form.clientes.find((cliente) => cliente.esPrincipal);
  const clienteInicialEsPrincipal =
    clienteInicial !== undefined &&
    principal?.clienteId === clienteInicial.clienteId;

  const clienteNuevo = useClienteNuevoEnCaso({
    form,
    setForm,
    onClienteAgregado: () => {
      if (crearCasoMutation.isError || crearCasoMutation.isSuccess) {
        crearCasoMutation.reset();
      }
    },
    cancelacion: "el administrativo",
    accionGuardar: "Guardá el expediente administrativo",
  });

  const actualizarForm = (nextForm: CasoFormState) => {
    setForm(nextForm);

    if (crearCasoMutation.isError || crearCasoMutation.isSuccess) {
      crearCasoMutation.reset();
    }
  };

  const limpiarFormulario = () => {
    setForm(crearFormCasoInicial(clienteInicial));
    clienteNuevo.reiniciar();
    crearCasoMutation.reset();
  };

  const cambiarApertura = (nextOpen: boolean) => {
    // Con el alta de cliente abierta, el cierre corresponde sólo a ese diálogo.
    if (!nextOpen && (crearCasoMutation.isPending || clienteNuevo.abierto)) {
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
              {...clienteNuevo.camposProps}
            />

            {clienteNuevo.mensaje}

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
        {clienteNuevo.dialogo}
      </DialogContent>
    </Dialog>
  );
}
