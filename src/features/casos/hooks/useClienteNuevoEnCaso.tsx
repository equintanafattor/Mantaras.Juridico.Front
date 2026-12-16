"use client";

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { CheckCircle2 } from "lucide-react";

import NuevoClienteDialog from "@/features/clientes/components/NuevoClienteDialog";
import type { ClienteResponse } from "@/features/clientes/types/types";

import {
  agregarClienteCreado,
  participacionPendiente,
  type CasoFormState,
} from "../lib/casoForm";

type Opciones = {
  form: CasoFormState;
  setForm: Dispatch<SetStateAction<CasoFormState>>;
  /** Se llama tras agregar el cliente creado (p. ej., para limpiar errores previos). */
  onClienteAgregado?: () => void;
  /** Qué se cancela, para el aviso: «Si después cancelás {cancelacion}, …». */
  cancelacion: string;
  /** Acción que vincula al cliente: «{accionGuardar} para vincularlo». */
  accionGuardar: string;
};

/**
 * Alta de un cliente desde el formulario de un expediente administrativo: el
 * cliente creado se agrega como participante (principal si no había uno).
 * Devuelve las props para CasoFormFields, el mensaje de resultado y el diálogo,
 * que debe quedar dentro del DialogContent del formulario y fuera del <form>.
 */
export function useClienteNuevoEnCaso({
  form,
  setForm,
  onClienteAgregado,
  cancelacion,
  accionGuardar,
}: Opciones) {
  const [abierto, setAbierto] = useState(false);
  const crearClienteRef = useRef<HTMLButtonElement>(null);
  // Cliente creado que todavía necesita elegir participación: recibe el foco al cerrar.
  const participacionAElegirRef = useRef<number | null>(null);
  const [clienteCreado, setClienteCreado] = useState<{
    clienteId: number;
    nombreCompleto: string;
  } | null>(null);

  const principal = form.clientes.find((cliente) => cliente.esPrincipal);
  const participanteCreado = clienteCreado
    ? form.clientes.find((cliente) => cliente.clienteId === clienteCreado.clienteId)
    : undefined;

  // Tras crear el cliente, lleva su tarjeta a la vista (el foco vuelve a «Crear cliente»).
  useEffect(() => {
    if (!clienteCreado || abierto) {
      return;
    }

    const id = window.setTimeout(() => {
      document
        .getElementById(`participante-caso-${clienteCreado.clienteId}`)
        ?.scrollIntoView({ block: "nearest" });
    }, 50);

    return () => window.clearTimeout(id);
  }, [clienteCreado, abierto]);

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

    onClienteAgregado?.();
  };

  const reiniciar = () => {
    setClienteCreado(null);
    setAbierto(false);
  };

  const mensaje = (
    <div role="status" aria-live="polite" className="empty:hidden">
      {participanteCreado && (
        <p className="mt-4 flex gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0">
            {participanteCreado.esPrincipal
              ? `Se creó a ${participanteCreado.nombreCompleto} y quedó como cliente principal. ${accionGuardar} para vincularlo.`
              : participacionPendiente(participanteCreado)
                ? `Se creó a ${participanteCreado.nombreCompleto} y se agregó como participante. Elegí su participación y, si corresponde, marcalo como principal.`
                : `Se creó a ${participanteCreado.nombreCompleto} y se agregó como participante. ${accionGuardar} para vincularlo.`}
          </span>
        </p>
      )}
    </div>
  );

  const dialogo = (
    <NuevoClienteDialog
      open={abierto}
      onOpenChange={setAbierto}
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
            Al guardar, el cliente queda creado y se agrega como participante de
            este expediente administrativo. Vas a tener que elegir su
            participación y, si corresponde, marcarlo como principal. Si después
            cancelás {cancelacion}, el cliente igual queda registrado.
          </>
        ) : (
          <>
            Al guardar, el cliente queda creado y se selecciona como principal
            de este expediente administrativo. Si después cancelás {cancelacion},
            el cliente igual queda registrado.
          </>
        )
      }
      descripcionDescarte="Los datos del cliente que cargaste se perderán. El expediente administrativo conserva lo que ya cargaste."
    />
  );

  return {
    /** Props para CasoFormFields. */
    camposProps: {
      onCrearCliente: () => setAbierto(true),
      crearClienteRef,
    },
    /** Con el alta de cliente abierta, el cierre corresponde sólo a ese diálogo. */
    abierto,
    reiniciar,
    mensaje,
    dialogo,
  };
}
