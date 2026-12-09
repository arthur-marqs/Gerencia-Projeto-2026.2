import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

type FormDialogProps = {
  titulo: string
  descricao?: string
  bloqueado?: boolean
  largo?: boolean
  onClose: () => void
  children: ReactNode
}

// Mount only when open. Native dialog provides focus trapping and an inert background.
export default function FormDialog({ titulo, descricao, bloqueado = false, largo = false, onClose, children }: FormDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const tituloRef = useRef<HTMLHeadingElement>(null)
  const tituloId = useId()
  const descricaoId = useId()
  useEffect(() => {
    const dialog = ref.current
    const titulo = tituloRef.current
    if (dialog && !dialog.open) {
      // O título recebe o foco inicial, mesmo se os botões estiverem bloqueados.
      titulo?.setAttribute('autofocus', '')
      dialog.showModal()
      titulo?.focus({ preventScroll: true })
    }
    return () => { if (dialog?.open) dialog.close() }
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={tituloId} aria-describedby={descricao ? descricaoId : undefined}
      onCancel={event => { event.preventDefault(); if (!bloqueado) onClose() }}
      data-size={largo ? 'wide' : 'normal'}
      className="sf-dialog fixed inset-0 m-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-[2px]">
      <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
        <div><h2 ref={tituloRef} id={tituloId} tabIndex={-1} className="text-lg font-semibold outline-none">{titulo}</h2>
          {descricao && <p id={descricaoId} className="mt-1 text-sm text-slate-500">{descricao}</p>}</div>
        <button type="button" aria-label="Fechar formulário" disabled={bloqueado} onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-lg text-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50">×</button>
      </header>
      <div data-sf-scroll className="sf-dialog-body p-5 sm:p-6">{children}</div>
    </dialog>
  )
}
