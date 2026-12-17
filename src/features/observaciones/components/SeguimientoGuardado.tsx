import { useState } from "react";
import { Button } from "@/components/ui/button";
import AgendaDetalleDialog from "@/features/agenda/components/AgendaDetalleDialog";
import AgendaFormDialog, { type EditorAgenda } from "@/features/agenda/components/AgendaFormDialog";
import type { ResumenEntradaAgenda } from "@/features/agenda/types/types";

export default function SeguimientoGuardado({ entrada }: { entrada: ResumenEntradaAgenda }) {
  const [abierto, setAbierto] = useState(false);
  const [editor, setEditor] = useState<EditorAgenda>();
  return <>
    <div role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
      Movimiento y seguimiento guardados.
      <Button type="button" variant="outline" onClick={() => setAbierto(true)}>Ver seguimiento</Button>
    </div>
    {abierto && <AgendaDetalleDialog entrada={entrada} onClose={() => setAbierto(false)}
      onEdit={item => { setAbierto(false); setEditor({ modo: "editar", entrada: item }); }} />}
    {editor && <AgendaFormDialog editor={editor} onClose={() => setEditor(undefined)}
      onSaved={() => { setEditor(undefined); setAbierto(true); }} />}
  </>;
}
