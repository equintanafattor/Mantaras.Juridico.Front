"use client";

import DatosAdministrativosResumen from "@/features/catalogos/components/DatosAdministrativosResumen";

import {
  crearFormCasoInicial,
  datosAdministrativosDesdeForm,
  esCasoFormValido,
  type ClienteInicialCaso,
} from "@/features/casos/lib/casoForm";

import { FormEvent, useState } from "react";
import {
  AlertCircle,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileText,
  FolderOpen,
  Loader2,
  Star,
  UsersRound,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import CasoFormFields, {
  crearRequestDesdeForm as crearCasoRequestDesdeForm,
  type CasoFormState,
} from "@/features/casos/components/CasoFormFields";

import { useClienteNuevoEnCaso } from "@/features/casos/hooks/useClienteNuevoEnCaso";

import { useCrearCasoConExpedientePrincipal } from "../hooks/useCrearCasoConExpedientePrincipal";
import { useCrearExpediente } from "../hooks/useCrearExpediente";
import type { CrearExpedientePrincipalRequest } from "../types/types";

import ExpedienteDatosFormFields from "./ExpedienteDatosFormFields";
import ExpedienteFormFields, {
  crearRequestDesdeForm,
  FORM_EXPEDIENTE_INICIAL,
  type ExpedienteFormState,
} from "./ExpedienteFormFields";

type NuevoExpedienteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  casoIdInicial?: number | null;
  bloquearCaso?: boolean;
  clienteInicial?: ClienteInicialCaso;
  onExpedienteCreado?: () => void;
};

type ModoCaso = "existente" | "nuevo";
type PasoNuevoCaso = 1 | 2 | 3;

const PASOS_NUEVO_CASO = [
  {
    numero: 1 as const,
    label: "Expediente administrativo",
    descripcion: "Datos y participantes",
    icon: BriefcaseBusiness,
  },
  {
    numero: 2 as const,
    label: "Expediente judicial",
    descripcion: "Datos procesales",
    icon: FileText,
  },
  {
    numero: 3 as const,
    label: "Confirmar",
    descripcion: "Revisión final",
    icon: Check,
  },
];

function crearFormInicial(casoIdInicial?: number | null): ExpedienteFormState {
  return {
    ...FORM_EXPEDIENTE_INICIAL,
    casoIds: casoIdInicial == null ? [] : [casoIdInicial],
  };
}

function crearCasoFormInicial(
  clienteInicial?: ClienteInicialCaso,
): CasoFormState {
  return {
    ...crearFormCasoInicial(clienteInicial),
    faseInterna: "Juicio",
  };
}

function normalizarOpcional(value: string) {
  const normalizedValue = value.trim();

  return normalizedValue || null;
}

function mostrarResumen(value: string) {
  return value.trim() || "No informado";
}

function formatearFecha(value: string) {
  if (!value) {
    return "No informada";
  }

  const [year, month, day] = value.split("-");

  if (!year || !month || !day) {
    return value;
  }

  return `${day}/${month}/${year}`;
}

function crearExpedientePrincipalRequestDesdeForm(
  form: ExpedienteFormState,
): CrearExpedientePrincipalRequest {
  return {
    numeroExpediente: normalizarOpcional(form.numeroExpediente),
    caratula: form.caratula.trim(),
    juzgadoId: form.juzgado?.id ?? null,
    fechaInicio: normalizarOpcional(form.fechaInicio),
    estadoLegal: normalizarOpcional(form.estadoLegal),
    tipoTramite: normalizarOpcional(form.tipoTramite),
  };
}

function IndicadorPasos({
  pasoActual,
  disabled,
  onSelect,
}: {
  pasoActual: PasoNuevoCaso;
  disabled: boolean;
  onSelect: (paso: PasoNuevoCaso) => void;
}) {
  return (
    <nav aria-label="Pasos para crear el expediente administrativo y expediente judicial">
      <ol className="grid grid-cols-3">
        {PASOS_NUEVO_CASO.map((paso, index) => {
          const Icon = paso.icon;
          const completado = paso.numero < pasoActual;
          const activo = paso.numero === pasoActual;
          const disponible = paso.numero <= pasoActual;

          return (
            <li key={paso.numero} className="relative">
              {index < PASOS_NUEVO_CASO.length - 1 && (
                <span
                  aria-hidden="true"
                  className={
                    completado
                      ? "absolute left-1/2 top-5 h-px w-full bg-primary/50"
                      : "absolute left-1/2 top-5 h-px w-full bg-border"
                  }
                />
              )}

              <button
                type="button"
                disabled={disabled || !disponible}
                onClick={() => onSelect(paso.numero)}
                className="relative z-10 flex w-full flex-col items-center px-2 text-center disabled:cursor-default"
              >
                <span
                  className={
                    activo
                      ? "flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
                      : completado
                        ? "flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
                        : "flex size-10 items-center justify-center rounded-full border bg-card text-muted-foreground"
                  }
                >
                  {completado ? (
                    <Check className="size-4" />
                  ) : (
                    <Icon className="size-4" />
                  )}
                </span>

                <span
                  className={
                    activo
                      ? "mt-2 text-xs font-semibold text-foreground"
                      : "mt-2 text-xs font-medium text-muted-foreground"
                  }
                >
                  {paso.label}
                </span>

                <span className="mt-0.5 hidden text-[11px] text-muted-foreground sm:block">
                  {paso.descripcion}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ResumenCreacion({
  caso,
  expediente,
}: {
  caso: CasoFormState;
  expediente: ExpedienteFormState;
}) {
  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-lg border bg-card">
        <header className="flex items-center gap-3 border-b bg-muted/30 px-4 py-4 sm:px-5">
          <span className="flex size-9 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
            <BriefcaseBusiness className="size-4" />
          </span>

          <div>
            <h3 className="text-sm font-semibold">Nuevo expediente administrativo</h3>

            <p className="mt-0.5 text-xs text-muted-foreground">
              Información interna y participantes.
            </p>
          </div>
        </header>

        <dl className="grid gap-4 p-4 text-sm sm:grid-cols-2 sm:p-5">
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Título</dt>
            <dd className="mt-1 font-medium">{mostrarResumen(caso.titulo)}</dd>
          </div>

          <div>
            <dt className="text-xs text-muted-foreground">Fase interna</dt>
            <dd className="mt-1">{caso.faseInterna}</dd>
          </div>


        </dl>

        <div className="border-t px-4 py-4 sm:px-5"><DatosAdministrativosResumen datos={datosAdministrativosDesdeForm(caso)} /></div>

        <div className="border-t px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <UsersRound className="size-4 text-muted-foreground" />

            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Participantes
            </p>
          </div>

          <div className="mt-3 divide-y rounded-md border">
            {caso.clientes.map((cliente) => (
              <div
                key={cliente.clienteId}
                className="flex items-center justify-between gap-3 px-3 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {cliente.nombreCompleto}
                  </p>

                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {cliente.tipoParticipacion}
                  </p>
                </div>

                {cliente.esPrincipal && (
                  <Badge
                    variant="outline"
                    className="rounded-sm bg-accent text-accent-foreground"
                  >
                    <Star className="size-3" />
                    Principal
                  </Badge>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg border bg-card">
        <header className="flex items-center gap-3 border-b bg-muted/30 px-4 py-4 sm:px-5">
          <span className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
            <FileText className="size-4" />
          </span>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">Expediente judicial principal</h3>

              <Badge
                variant="outline"
                className="rounded-sm bg-primary/10 text-primary"
              >
                Principal
              </Badge>
            </div>

            <p className="mt-0.5 text-xs text-muted-foreground">
              Se creará junto con el expediente administrativo.
            </p>
          </div>
        </header>

        <dl className="grid gap-4 p-4 text-sm sm:grid-cols-2 sm:p-5">
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Carátula</dt>
            <dd className="mt-1 font-medium">
              {mostrarResumen(expediente.caratula)}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-muted-foreground">
              Número de expediente judicial
            </dt>
            <dd className="mt-1">
              {mostrarResumen(expediente.numeroExpediente)}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-muted-foreground">Fecha de inicio</dt>
            <dd className="mt-1">{formatearFecha(expediente.fechaInicio)}</dd>
          </div>

          <div>
            <dt className="text-xs text-muted-foreground">Juzgado</dt>
            <dd className="mt-1">{mostrarResumen(expediente.juzgado?.nombre ?? "")}</dd>
          </div>

          <div>
            <dt className="text-xs text-muted-foreground">Estado legal</dt>
            <dd className="mt-1">{mostrarResumen(expediente.estadoLegal)}</dd>
          </div>
        </dl>
      </section>

      <div className="flex gap-3 rounded-lg border border-sidebar-primary/30 bg-accent/40 p-4 text-sm">
        <Check className="mt-0.5 size-4 shrink-0 text-accent-foreground" />

        <p className="leading-6 text-muted-foreground">
          El expediente administrativo y su expediente judicial principal se guardarán en una única operación.
          Si ocurre un error, no quedará un expediente administrativo incompleto.
        </p>
      </div>
    </div>
  );
}

function NuevoExpedienteDialogContenido({
  open,
  onOpenChange,
  casoIdInicial,
  bloquearCaso = false,
  clienteInicial,
  onExpedienteCreado,
}: NuevoExpedienteDialogProps) {
  const permiteCrearCasoNuevo = !bloquearCaso && casoIdInicial == null;

  // Con un cliente de origen se arranca creando ambos expedientes.
  const modoCasoInicial: ModoCaso =
    permiteCrearCasoNuevo && clienteInicial ? "nuevo" : "existente";

  const [modoCaso, setModoCaso] = useState<ModoCaso>(modoCasoInicial);
  const [pasoNuevoCaso, setPasoNuevoCaso] = useState<PasoNuevoCaso>(1);

  const [expedienteExistenteForm, setExpedienteExistenteForm] =
    useState<ExpedienteFormState>(() => crearFormInicial(casoIdInicial));

  const [casoNuevoForm, setCasoNuevoForm] = useState<CasoFormState>(() =>
    crearCasoFormInicial(clienteInicial),
  );

  const [expedienteNuevoForm, setExpedienteNuevoForm] =
    useState<ExpedienteFormState>(() => crearFormInicial());

  const crearExpedienteMutation = useCrearExpediente();
  const crearCasoConExpedienteMutation = useCrearCasoConExpedientePrincipal();

  const operacionPendiente =
    crearExpedienteMutation.isPending ||
    crearCasoConExpedienteMutation.isPending;

  const requierePadre = expedienteExistenteForm.tipoExpediente !== "Principal";

  const formularioExistenteValido =
    expedienteExistenteForm.casoIds.length > 0 &&
    expedienteExistenteForm.caratula.trim().length > 0 &&
    (!requierePadre || expedienteExistenteForm.expedientePadreId !== null);

  const pasoCasoValido = esCasoFormValido(casoNuevoForm);

  const pasoExpedienteValido = expedienteNuevoForm.caratula.trim().length > 0;

  const formularioNuevoValido = pasoCasoValido && pasoExpedienteValido;

  const formularioValido =
    modoCaso === "nuevo" ? formularioNuevoValido : formularioExistenteValido;

  const resetearMutaciones = () => {
    if (crearExpedienteMutation.isError || crearExpedienteMutation.isSuccess) {
      crearExpedienteMutation.reset();
    }

    if (
      crearCasoConExpedienteMutation.isError ||
      crearCasoConExpedienteMutation.isSuccess
    ) {
      crearCasoConExpedienteMutation.reset();
    }
  };

  const clienteNuevo = useClienteNuevoEnCaso({
    form: casoNuevoForm,
    setForm: setCasoNuevoForm,
    onClienteAgregado: resetearMutaciones,
    cancelacion: "la creación de los expedientes",
    accionGuardar: "Continuá y creá ambos expedientes",
  });

  const actualizarExpedienteExistente = (nextForm: ExpedienteFormState) => {
    setExpedienteExistenteForm(nextForm);
    resetearMutaciones();
  };

  const actualizarCasoNuevo = (nextForm: CasoFormState) => {
    setCasoNuevoForm(nextForm);
    resetearMutaciones();
  };

  const actualizarExpedienteNuevo = (nextForm: ExpedienteFormState) => {
    setExpedienteNuevoForm(nextForm);
    resetearMutaciones();
  };

  const cambiarModo = (nextModo: ModoCaso) => {
    if (operacionPendiente) {
      return;
    }

    setModoCaso(nextModo);
    setPasoNuevoCaso(1);
    resetearMutaciones();
  };

  const limpiarFormulario = () => {
    setModoCaso(modoCasoInicial);
    setPasoNuevoCaso(1);
    setExpedienteExistenteForm(crearFormInicial(casoIdInicial));
    setCasoNuevoForm(crearCasoFormInicial(clienteInicial));
    setExpedienteNuevoForm(crearFormInicial());
    clienteNuevo.reiniciar();

    crearExpedienteMutation.reset();
    crearCasoConExpedienteMutation.reset();
  };

  const cambiarApertura = (nextOpen: boolean) => {
    // Con el alta de cliente abierta, el cierre corresponde sólo a ese diálogo.
    if (!nextOpen && (operacionPendiente || clienteNuevo.abierto)) {
      return;
    }

    onOpenChange(nextOpen);

    if (!nextOpen) {
      limpiarFormulario();
    }
  };

  const avanzarPaso = () => {
    if (pasoNuevoCaso === 1 && pasoCasoValido) {
      setPasoNuevoCaso(2);
      return;
    }

    if (pasoNuevoCaso === 2 && pasoExpedienteValido) {
      setPasoNuevoCaso(3);
    }
  };

  const retrocederPaso = () => {
    setPasoNuevoCaso((currentPaso) => (currentPaso === 3 ? 2 : 1));
  };

  const guardar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (modoCaso === "nuevo" && pasoNuevoCaso < 3) {
      avanzarPaso();
      return;
    }

    if (!formularioValido) {
      return;
    }

    try {
      if (modoCaso === "nuevo") {
        await crearCasoConExpedienteMutation.mutateAsync({
          caso: crearCasoRequestDesdeForm(casoNuevoForm),
          expediente:
            crearExpedientePrincipalRequestDesdeForm(expedienteNuevoForm),
        });
      } else {
        await crearExpedienteMutation.mutateAsync(
          crearRequestDesdeForm(expedienteExistenteForm),
        );
      }

      onExpedienteCreado?.();
      onOpenChange(false);
      limpiarFormulario();
    } catch {
      // El error se muestra mediante la mutation correspondiente.
    }
  };

  const mutationConError =
    modoCaso === "nuevo"
      ? crearCasoConExpedienteMutation
      : crearExpedienteMutation;

  const botonPrincipalDeshabilitado =
    operacionPendiente ||
    (modoCaso === "existente"
      ? !formularioExistenteValido
      : pasoNuevoCaso === 1
        ? !pasoCasoValido
        : pasoNuevoCaso === 2
          ? !pasoExpedienteValido
          : !formularioNuevoValido);

  const etiquetaBotonPrincipal = operacionPendiente
    ? "Guardando..."
    : modoCaso === "existente"
      ? "Guardar expediente judicial"
      : pasoNuevoCaso < 3
        ? "Continuar"
        : "Crear ambos expedientes";

  return (
    <Dialog open={open} onOpenChange={cambiarApertura} disablePointerDismissal>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-lg">
        <DialogHeader className="shrink-0 border-b bg-card px-5 py-4 pr-12 text-left sm:px-6 sm:py-5">
          <DialogTitle>Nuevo expediente judicial</DialogTitle>

          <DialogDescription className="mt-1">
            {modoCaso === "nuevo"
              ? "Creá el expediente administrativo y su expediente judicial principal en una sola operación."
              : "Registrá los datos procesales y vinculá el expediente judicial con un expediente administrativo existente."}
          </DialogDescription>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={guardar}>
          {permiteCrearCasoNuevo && (
            <section className="shrink-0 border-b bg-muted/20 px-5 py-3 sm:px-6">
              <div className="grid gap-1 rounded-lg bg-muted p-1 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={operacionPendiente}
                  onClick={() => cambiarModo("existente")}
                  className={
                    modoCaso === "existente"
                      ? "flex items-center justify-center gap-2 rounded-md bg-card px-3 py-2.5 text-sm font-medium text-foreground shadow-sm"
                      : "flex items-center justify-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  }
                >
                  <FolderOpen className="size-4" />
                  Usar un expediente administrativo existente
                </button>

                <button
                  type="button"
                  disabled={operacionPendiente}
                  onClick={() => cambiarModo("nuevo")}
                  className={
                    modoCaso === "nuevo"
                      ? "flex items-center justify-center gap-2 rounded-md bg-card px-3 py-2.5 text-sm font-medium text-foreground shadow-sm"
                      : "flex items-center justify-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  }
                >
                  <FilePlus2 className="size-4" />
                  Crear un expediente administrativo nuevo
                </button>
              </div>
            </section>
          )}

          {modoCaso === "nuevo" && permiteCrearCasoNuevo && (
            <section className="shrink-0 border-b bg-card px-5 py-4 sm:px-6">
              <IndicadorPasos
                pasoActual={pasoNuevoCaso}
                disabled={operacionPendiente}
                onSelect={setPasoNuevoCaso}
              />
            </section>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-6">
            {modoCaso === "nuevo" && permiteCrearCasoNuevo ? (
              <>
                {pasoNuevoCaso === 1 && (
                  <section>
                    <div className="mb-6">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary/70">
                        Paso 1 de 3
                      </p>

                      <h2 className="mt-2 text-lg font-semibold">
                        Datos del expediente administrativo y participantes
                      </h2>

                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        Completá la información interna y elegí exactamente un
                        cliente principal.
                      </p>
                    </div>

                    <CasoFormFields
                      form={casoNuevoForm}
                      disabled={operacionPendiente}
                      onChange={actualizarCasoNuevo}
                      {...clienteNuevo.camposProps}
                    />

                    {clienteNuevo.mensaje}
                  </section>
                )}

                {pasoNuevoCaso === 2 && (
                  <section>
                    <div className="mb-6">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary/70">
                        Paso 2 de 3
                      </p>

                      <h2 className="mt-2 text-lg font-semibold">
                        Expediente judicial principal
                      </h2>

                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        Se registrará como expediente judicial principal y no tendrá un
                        expediente judicial de origen.
                      </p>
                    </div>

                    <ExpedienteDatosFormFields
                      form={expedienteNuevoForm}
                      idPrefix="expediente-principal"
                      disabled={operacionPendiente}
                      onChange={actualizarExpedienteNuevo}
                    />
                  </section>
                )}

                {pasoNuevoCaso === 3 && (
                  <section>
                    <div className="mb-6">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary/70">
                        Paso 3 de 3
                      </p>

                      <h2 className="mt-2 text-lg font-semibold">
                        Revisar y confirmar
                      </h2>

                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        Verificá la información antes de crear ambos registros.
                      </p>
                    </div>

                    <ResumenCreacion
                      caso={casoNuevoForm}
                      expediente={expedienteNuevoForm}
                    />
                  </section>
                )}
              </>
            ) : (
              <ExpedienteFormFields
                form={expedienteExistenteForm}
                bloquearCaso={bloquearCaso}
                disabled={operacionPendiente}
                onChange={actualizarExpedienteExistente}
              />
            )}

            {mutationConError.isError && (
              <div
                role="alert"
                className="mt-6 flex gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />

                <div>
                  <p className="font-medium text-destructive">
                    {modoCaso === "nuevo"
                      ? "No pudimos crear el expediente administrativo y el expediente judicial"
                      : "No pudimos crear el expediente judicial"}
                  </p>

                  <p className="mt-1 text-muted-foreground">
                    {mutationConError.error instanceof Error
                      ? mutationConError.error.message
                      : "Revisá los datos ingresados e intentá nuevamente."}
                  </p>
                </div>
              </div>
            )}
          </div>

          <footer className="flex shrink-0 flex-col-reverse gap-3 border-t bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              {modoCaso === "nuevo" && pasoNuevoCaso > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={operacionPendiente}
                  onClick={retrocederPaso}
                >
                  <ChevronLeft />
                  Volver
                </Button>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={operacionPendiente}
                onClick={() => cambiarApertura(false)}
              >
                Cancelar
              </Button>

              <Button type="submit" disabled={botonPrincipalDeshabilitado}>
                {operacionPendiente && <Loader2 className="animate-spin" />}

                {etiquetaBotonPrincipal}

                {!operacionPendiente &&
                  modoCaso === "nuevo" &&
                  pasoNuevoCaso < 3 && <ChevronRight />}
              </Button>
            </div>
          </footer>
        </form>

        {/* Dentro del diálogo (queda anidado: Escape cierra sólo el de arriba)
            y fuera del <form>, para que su envío no avance el asistente. */}
        {clienteNuevo.dialogo}
      </DialogContent>
    </Dialog>
  );
}

// Cada apertura obtiene estado y mutaciones nuevos. También se reinicia al
// cambiar el administrativo de origen mientras el diálogo está abierto.
export default function NuevoExpedienteDialog(props: NuevoExpedienteDialogProps) {
  if (!props.open) return null;

  return (
    <NuevoExpedienteDialogContenido
      key={props.casoIdInicial ?? "sin-caso"}
      {...props}
    />
  );
}
