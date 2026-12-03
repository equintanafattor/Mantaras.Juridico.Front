"use client"

import { useRef, type ReactNode } from "react"
import { TriangleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { TACTIL } from "@/lib/tactil"
import { cn } from "@/lib/utils"

// Advertencia de cambios sin guardar. El ámbar es exclusivo de esta confirmación:
// bajas, retiros de cobro y otras acciones tienen sus propios diálogos.
// No depende sólo del color: lleva icono, la etiqueta «Cambios sin guardar» y
// acciones con texto explícito. El foco inicial queda en la acción segura.
export default function ConfirmarDescarteDialog({
  open,
  onOpenChange,
  onDescartar,
  titulo = "¿Descartar los cambios?",
  descripcion = "Los cambios sin guardar se perderán.",
  etiqueta = "Cambios sin guardar",
  textoSeguir = "Seguir editando",
  textoDescartar = "Descartar cambios",
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDescartar: () => void
  titulo?: ReactNode
  descripcion?: ReactNode
  etiqueta?: string
  textoSeguir?: string
  textoDescartar?: string
}) {
  const seguirRef = useRef<HTMLButtonElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        role="alertdialog"
        initialFocus={seguirRef}
        data-slot="confirmar-descarte"
        className={cn(TACTIL, "gap-0 overflow-hidden p-0 ring-2 ring-amber-500 sm:max-w-md dark:ring-amber-400")}
      >
        <DialogHeader className="flex-row items-start gap-3 border-b border-amber-300 bg-amber-50 px-4 py-4 pr-12 dark:border-amber-700 dark:bg-amber-950">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-200 text-amber-900 dark:bg-amber-800 dark:text-amber-50">
            <TriangleAlert className="size-5" strokeWidth={2.25} />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold tracking-wide text-amber-900 uppercase dark:text-amber-200">{etiqueta}</p>
            <DialogTitle className="text-base leading-snug font-semibold text-amber-950 dark:text-amber-50">{titulo}</DialogTitle>
          </div>
        </DialogHeader>
        <div className="space-y-4 px-4 py-4">
          <DialogDescription className="text-sm text-foreground">{descripcion}</DialogDescription>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button type="button" variant="destructive" onClick={onDescartar}>{textoDescartar}</Button>
            <Button ref={seguirRef} type="button" onClick={() => onOpenChange(false)}>{textoSeguir}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
