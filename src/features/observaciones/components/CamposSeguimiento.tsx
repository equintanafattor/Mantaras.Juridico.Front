import { useId } from "react";
import { Input } from "@/components/ui/input";
import CuandoAviso from "@/features/agenda/components/CuandoAviso";
import { BORRADOR_AVISO, type BorradorAviso } from "@/features/agenda/lib/borradorAviso";

export type SeguimientoForm = {
  activo: boolean;
  titulo: string;
  habiles: boolean;
  fecha: string;
  dias: string;
  base?: string;
  avisar: boolean;
  aviso: BorradorAviso;
};

export const inicial: SeguimientoForm = {
  activo: false, titulo: "", habiles: false, fecha: "", dias: "",
  avisar: false, aviso: { ...BORRADOR_AVISO, opcion: "mismoDia" },
};

export default function CamposSeguimiento({ form, fechaMovimiento, limite, onChange }: {
  form: SeguimientoForm;
  fechaMovimiento: string;
  limite?: string;
  onChange: (form: SeguimientoForm) => void;
}) {
  const id = useId();
  function cambiar(datos: Partial<SeguimientoForm>) {
    onChange({ ...form, ...datos });
  }
  return <div className="mt-3 min-w-0 space-y-3 text-sm">
    <label className="flex min-h-10 cursor-pointer items-center gap-2 font-medium">
      <input type="checkbox" className="size-4 shrink-0" checked={form.activo}
        onChange={e => cambiar({ activo: e.target.checked })} />
      Crear seguimiento en Agenda
    </label>
    {form.activo && <div className="@container min-w-0 space-y-3 rounded-md border bg-background p-3">
      <label className="block space-y-1">
        <span>Título del seguimiento</span>
        <Input required maxLength={300} value={form.titulo} onChange={e => cambiar({ titulo: e.target.value })} />
      </label>
      <div role="radiogroup" aria-label="Cómo definir la fecha límite" className="flex flex-wrap gap-x-4">
        {["Fecha exacta", "Días hábiles"].map((texto, i) =>
          <label key={texto} className="flex min-h-10 cursor-pointer items-center gap-2">
            <input type="radio" name={id} checked={form.habiles === Boolean(i)}
              onChange={() => cambiar({ habiles: Boolean(i) })} />
            {texto}
          </label>)}
      </div>
      {form.habiles ? <div className="grid gap-3 @sm:grid-cols-2">
        <label className="min-w-0 space-y-1">Cantidad
          <Input type="number" inputMode="numeric" required min={1} max={36500} step={1}
            value={form.dias} onChange={e => cambiar({ dias: e.target.value })} />
        </label>
        <label className="min-w-0 space-y-1">Contar desde
          <Input type="date" required value={form.base ?? fechaMovimiento}
            onChange={e => cambiar({ base: e.target.value })} />
        </label>
      </div> : <label className="block max-w-xs space-y-1">Fecha límite
        <Input type="date" required value={form.fecha} onChange={e => cambiar({ fecha: e.target.value })} />
      </label>}
      <label className="flex min-h-10 cursor-pointer items-center gap-2">
        <input type="checkbox" className="size-4" checked={form.avisar}
          onChange={e => cambiar({ avisar: e.target.checked })} />
        Avisarme
      </label>
      {form.avisar && <CuandoAviso id={id} borrador={form.aviso} basePredeterminada="Vencimiento"
        fechas={{ fechaInicio: limite ?? null, horaInicio: null, fechaVencimiento: limite ?? null, horaVencimiento: null }}
        onChange={aviso => cambiar({ aviso })} />}
    </div>}
  </div>;
}
