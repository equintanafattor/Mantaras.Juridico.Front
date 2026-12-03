"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import ConfirmarDescarteDialog from "@/components/ui/confirmar-descarte-dialog";
import { DIALOG_PANEL, DIALOG_PANEL_ENCABEZADO, Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";

export type EventosConfiguracionAgenda = { onClose: () => void; onDirty: (value: boolean) => void; onPending: (value: boolean) => void };
const EventosContext = createContext<EventosConfiguracionAgenda | null>(null);
export function useEventosConfiguracionAgenda() {
  const events = useContext(EventosContext);
  if (!events) throw new Error("El formulario debe estar dentro del diálogo de configuración.");
  return events;
}
export default function AgendaConfiguracionDialog({ titulo, descripcion, onClose, children, avisoCierre }: { titulo: string; descripcion: string; onClose: () => void; children: ReactNode; avisoCierre?: string }) {
  const [pending, setPending] = useState(false), [dirty, setDirty] = useState(false), [confirmar, setConfirmar] = useState(false);
  const estado = useRef({ pending: false, dirty: false });
  function cerrar() { if (estado.current.pending) return; if (estado.current.dirty) setConfirmar(true); else onClose(); }
  useEffect(() => {
    if (!dirty && !pending) return;
    const proteger = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", proteger);
    return () => window.removeEventListener("beforeunload", proteger);
  }, [dirty, pending]);
  return <Dialog open onOpenChange={(open, details) => { if (!open) { if (estado.current.pending || estado.current.dirty) details.cancel(); cerrar(); } }}>
    <DialogContent showCloseButton={!pending} className={cn(DIALOG_PANEL, TACTIL, "sm:max-w-2xl")}>
      <DialogHeader className={DIALOG_PANEL_ENCABEZADO}><DialogTitle className="break-words leading-snug">{titulo}</DialogTitle><DialogDescription className="break-words">{descripcion}</DialogDescription></DialogHeader>
      <DialogBody>
        <EventosContext.Provider value={{ onClose: cerrar, onDirty: value => { estado.current.dirty = value; setDirty(value); }, onPending: value => { estado.current.pending = value; setPending(value); } }}>{children}</EventosContext.Provider>
      </DialogBody>
      <ConfirmarDescarteDialog open={confirmar} onOpenChange={setConfirmar} onDescartar={onClose} descripcion={avisoCierre} />
    </DialogContent>
  </Dialog>;
}
