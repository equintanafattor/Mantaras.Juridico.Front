"use client";

import { useState, type Ref } from "react";
import Link from "next/link";
import CatalogoSelect from "@/features/catalogos/components/CatalogoSelect";
import CatalogoNombreSelect from "@/features/catalogos/components/CatalogoNombreSelect";
import type { ReferenciaCatalogo } from "@/features/catalogos/types/types";
import { participacionPendiente, type CasoFormState } from "../lib/casoForm";
export { crearFormDesdeCaso, crearRequestDesdeForm, FORM_CASO_INICIAL } from "../lib/casoForm";
export type { CasoFormState, CasoParticipanteForm } from "../lib/casoForm";
import { Plus, Search, Star, UserPlus, UserRound, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

import { useClientes } from "@/features/clientes/hooks/useClientes";
import type { ClienteResponse } from "@/features/clientes/types/types";

import type {
  FaseCaso,
  TipoParticipacionCliente,
} from "../types/types";

type CasoFormFieldsProps = {
  form: CasoFormState;
  disabled?: boolean;
  onChange: (form: CasoFormState) => void;
  /** Si se indica, ofrece «Crear cliente» junto al buscador de participantes. */
  onCrearCliente?: () => void;
  crearClienteRef?: Ref<HTMLButtonElement>;
  /** El tipo lo fija el sistema (p. ej. SENTENCIA JUDICIAL en el administrativo de cobro): se muestra sin selector. */
  tipoAdministrativoFijo?: boolean;
};

const PARTICIPACIONES: Array<{
  value: TipoParticipacionCliente;
  label: string;
}> = [
  { value: "Titular", label: "Titular" },
  { value: "Conyuge", label: "Cónyuge" },
  { value: "Continuador", label: "Continuador" },
  { value: "Heredero", label: "Heredero" },
  { value: "Otro", label: "Otro" },
];

function ClienteResultado({
  cliente,
  disabled,
  onAgregar,
}: {
  cliente: ClienteResponse;
  disabled: boolean;
  onAgregar: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <UserRound className="size-4" />
        </span>

        <div className="min-w-0">
          <p className="truncate text-sm font-medium">
            {cliente.nombreCompleto}
          </p>

          <p className="mt-0.5 text-xs text-muted-foreground">
            {cliente.dni
              ? `DNI ${cliente.dni}`
              : cliente.cuil
                ? `CUIL ${cliente.cuil}`
                : "Sin documento informado"}
          </p>
        </div>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={onAgregar}
      >
        <Plus />
        Agregar
      </Button>
    </div>
  );
}

export default function CasoFormFields({
  form,
  disabled = false,
  onChange,
  onCrearCliente,
  crearClienteRef,
  tipoAdministrativoFijo = false,
}: CasoFormFieldsProps) {
  const [busquedaCliente, setBusquedaCliente] = useState("");

  const busquedaDebounced = useDebouncedValue(busquedaCliente.trim(), 350);

  const clientesQuery = useClientes({
    page: 1,
    pageSize: 10,
    busqueda: busquedaDebounced || undefined,
    soloActivos: true,
  });

  const clientesSeleccionadosIds = new Set(
    form.clientes.map((cliente) => cliente.clienteId),
  );

  const clientesDisponibles =
    clientesQuery.data?.items.filter(
      (cliente) => !clientesSeleccionadosIds.has(cliente.clienteId),
    ) ?? [];

  const actualizarCampo = <K extends keyof CasoFormState>(
    campo: K,
    value: CasoFormState[K],
  ) => {
    onChange({
      ...form,
      [campo]: value,
    });
  };

  // Precarga el título con el nombre del tipo, sin pisar uno escrito a mano.
  const cambiarTipoAdministrativo = (item: ReferenciaCatalogo | null) => {
    const tituloActual = form.titulo.trim();
    const tituloAutocompletado =
      tituloActual === "" || tituloActual === form.tipoAdministrativo?.nombre.trim();

    onChange({
      ...form,
      tipoAdministrativo: item,
      titulo: item && tituloAutocompletado ? item.nombre : form.titulo,
    });
  };

  const agregarCliente =(cliente: ClienteResponse) => {
    if (clientesSeleccionadosIds.has(cliente.clienteId)) {
      return;
    }

    const esPrimerCliente = form.clientes.length === 0;

    actualizarCampo("clientes", [
      ...form.clientes,
      {
        clienteId: cliente.clienteId,
        nombreCompleto: cliente.nombreCompleto,
        dni: cliente.dni,
        cuil: cliente.cuil,
        tipoParticipacion: esPrimerCliente ? "Titular" : "Otro",
        esPrincipal: esPrimerCliente,
      },
    ]);

    setBusquedaCliente("");
  };

  const quitarCliente = (clienteId: number) => {
    actualizarCampo(
      "clientes",
      form.clientes.filter((cliente) => cliente.clienteId !== clienteId),
    );
  };

  const cambiarParticipacion = (
    clienteId: number,
    tipoParticipacion: TipoParticipacionCliente,
  ) => {
    actualizarCampo(
      "clientes",
      form.clientes.map((cliente) =>
        cliente.clienteId === clienteId
          ? {
              ...cliente,
              tipoParticipacion,
            }
          : cliente,
      ),
    );
  };

  const marcarPrincipal = (clienteId: number) => {
    actualizarCampo(
      "clientes",
      form.clientes.map((cliente) => ({
        ...cliente,
        esPrincipal: cliente.clienteId === clienteId,
      })),
    );
  };

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="caso-titulo">
            Título <span className="text-destructive">*</span>
          </Label>

          <Input
            id="caso-titulo"
            value={form.titulo}
            disabled={disabled}
            maxLength={300}
            required
            placeholder="Ej.: Reajuste de haberes - Apellido"
            onChange={(event) => actualizarCampo("titulo", event.target.value)}
          />
        </div>

        <CatalogoNombreSelect
          tipo="fases"
          label="Fase interna"
          value={form.faseInterna}
          required
          disabled={disabled}
          onChange={(value) => actualizarCampo("faseInterna", value as FaseCaso)}
        />


      </section>

      <section className="space-y-4 border-t pt-5" aria-label="Datos administrativos">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Datos administrativos</h3>
          {/* rel="opener": la sesión vive en sessionStorage y solo se copia a la pestaña nueva si conserva el opener. */}
          <Link href="/catalogos" target="_blank" rel="opener" className="text-xs text-primary underline">Administrar catálogos (otra pestaña)</Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="caso-anses">Número de expediente ANSES</Label>
            <Input id="caso-anses" value={form.numeroExpedienteAnses} maxLength={100} disabled={disabled} placeholder="Opcional; conservá los ceros y separadores" onChange={(event) => actualizarCampo("numeroExpedienteAnses", event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="caso-numero-beneficio">Número de beneficio</Label>
            <Input id="caso-numero-beneficio" value={form.numeroBeneficio} maxLength={100} disabled={disabled} placeholder="Opcional; conservá los ceros y separadores" onChange={(event) => actualizarCampo("numeroBeneficio", event.target.value)} />
          </div>
          <CatalogoSelect tipo="beneficios" label="Tipo de beneficio" value={form.tipoBeneficio?.id ?? null} original={form.tipoBeneficioOriginal} seleccionado={form.tipoBeneficio} disabled={disabled} onChange={(item) => actualizarCampo("tipoBeneficio", item)} />
          {tipoAdministrativoFijo ? (
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-medium">Tipo de expediente administrativo</p>
              <p className="flex h-10 items-center rounded-md border border-input bg-muted/40 px-3 text-sm">{form.tipoAdministrativo?.nombre ?? "—"}</p>
              <p className="text-xs text-muted-foreground">Lo fija el sistema para los administrativos de cobro.</p>
            </div>
          ) : (
            <CatalogoSelect tipo="administrativos" label="Tipo de expediente administrativo" value={form.tipoAdministrativo?.id ?? null} original={form.tipoAdministrativoOriginal} seleccionado={form.tipoAdministrativo} disabled={disabled} onChange={cambiarTipoAdministrativo} />
          )}
        </div>
        <p className="text-xs text-muted-foreground">Estos campos son opcionales. “Sin asignar” quita la relación al guardar; no elimina el catálogo.</p>
      </section>

      <section className="space-y-4 border-t pt-5">
        <div>
          <h3 className="text-sm font-medium">
            Participantes <span className="text-destructive">*</span>
          </h3>

          <p className="mt-1 text-xs text-muted-foreground">
            Agregá al menos un cliente y elegí exactamente un principal.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="buscar-cliente">Buscar cliente activo</Label>

            {onCrearCliente && (
              <Button
                ref={crearClienteRef}
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                className="pointer-coarse:h-10"
                onClick={onCrearCliente}
              >
                <UserPlus />
                Crear cliente
              </Button>
            )}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              id="buscar-cliente"
              value={busquedaCliente}
              disabled={disabled}
              placeholder="Nombre, apellido, DNI o CUIL..."
              className="pl-9"
              onChange={(event) => setBusquedaCliente(event.target.value)}
            />
          </div>
        </div>

        {clientesQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : clientesQuery.isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            No pudimos consultar los clientes activos.
          </div>
        ) : clientesDisponibles.length > 0 ? (
          <div className="max-h-52 space-y-2 overflow-y-auto rounded-lg border p-2">
            {clientesDisponibles.map((cliente) => (
              <ClienteResultado
                key={cliente.clienteId}
                cliente={cliente}
                disabled={disabled}
                onAgregar={() => agregarCliente(cliente)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            {busquedaDebounced
              ? "No se encontraron clientes activos para esa búsqueda."
              : "No hay más clientes activos disponibles para agregar."}
          </div>
        )}

        {form.clientes.length > 0 && (
          <div className="space-y-3 pt-2">
            {form.clientes.map((cliente) => (
              <article
                key={cliente.clienteId}
                id={`participante-caso-${cliente.clienteId}`}
                className="rounded-lg border p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{cliente.nombreCompleto}</p>

                      {cliente.esPrincipal && (
                        <Badge variant="secondary">
                          <Star className="size-3" />
                          Principal
                        </Badge>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-muted-foreground">
                      {cliente.dni
                        ? `DNI ${cliente.dni}`
                        : cliente.cuil
                          ? `CUIL ${cliente.cuil}`
                          : "Sin documento informado"}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={disabled}
                    aria-label={`Quitar a ${cliente.nombreCompleto}`}
                    onClick={() => quitarCliente(cliente.clienteId)}
                  >
                    <X />
                  </Button>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div className="space-y-2">
                    <Label htmlFor={`participacion-${cliente.clienteId}`}>
                      Participación
                    </Label>

                    <select
                      id={`participacion-${cliente.clienteId}`}
                      value={cliente.tipoParticipacion}
                      disabled={disabled}
                      required
                      aria-invalid={participacionPendiente(cliente) || undefined}
                      aria-describedby={
                        participacionPendiente(cliente)
                          ? `participacion-${cliente.clienteId}-pendiente`
                          : undefined
                      }
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
                      onChange={(event) =>
                        cambiarParticipacion(
                          cliente.clienteId,
                          event.target.value as TipoParticipacionCliente,
                        )
                      }
                    >
                      {participacionPendiente(cliente) && (
                        <option value="" disabled>
                          Elegí la participación
                        </option>
                      )}
                      {PARTICIPACIONES.map((participacion) => (
                        <option
                          key={participacion.value}
                          value={participacion.value}
                        >
                          {participacion.label}
                        </option>
                      ))}
                    </select>

                    {participacionPendiente(cliente) && (
                      <p
                        id={`participacion-${cliente.clienteId}-pendiente`}
                        className="text-xs text-destructive"
                      >
                        Elegí la participación para poder guardar.
                      </p>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant={cliente.esPrincipal ? "secondary" : "outline"}
                    disabled={disabled || cliente.esPrincipal}
                    onClick={() => marcarPrincipal(cliente.clienteId)}
                  >
                    <Star />
                    {cliente.esPrincipal ? "Es principal" : "Marcar principal"}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
