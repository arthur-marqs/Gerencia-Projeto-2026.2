import { useId, useLayoutEffect, useRef, useState } from 'react'

export default function HelpTip({ titulo, texto }: { titulo: string; texto: string }) {
  const id = useId()
  const botaoRef = useRef<HTMLButtonElement>(null)
  const balaoRef = useRef<HTMLSpanElement>(null)
  const [fixado, setFixado] = useState(false)
  const [hover, setHover] = useState(false)
  const [foco, setFoco] = useState(false)
  const aberto = fixado || hover || foco

  useLayoutEffect(() => {
    const botao = botaoRef.current
    const balao = balaoRef.current
    if (!aberto || !botao || !balao) return

    // Popover nativo: pertence ao modal, mas fica acima da sua área de rolagem.
    if (!balao.matches(':popover-open')) balao.showPopover()

    const posicionar = () => {
      const margem = 12
      const distancia = 6
      const larguraTela = document.documentElement.clientWidth
      const alturaTela = document.documentElement.clientHeight
      const ancora = botao.getBoundingClientRect()
      const modal = (botao.closest('[data-sf-scroll]') ?? botao.closest('dialog'))?.getBoundingClientRect()
      const visivel = ancora.bottom > 0 && ancora.top < alturaTela && ancora.right > 0 && ancora.left < larguraTela &&
        (!modal || (ancora.bottom > modal.top && ancora.top < modal.bottom && ancora.right > modal.left && ancora.left < modal.right))
      balao.style.visibility = visivel ? 'visible' : 'hidden'
      balao.style.width = `${Math.min(256, Math.max(0, larguraTela - margem * 2))}px`
      balao.style.maxHeight = `${Math.max(0, alturaTela - margem * 2)}px`

      const tamanho = balao.getBoundingClientRect()
      const esquerda = Math.max(margem, Math.min(ancora.left, larguraTela - tamanho.width - margem))
      const abaixo = ancora.bottom + distancia
      const acima = ancora.top - distancia - tamanho.height
      const preferido = abaixo + tamanho.height <= alturaTela - margem || acima < margem ? abaixo : acima
      const topo = Math.max(margem, Math.min(preferido, alturaTela - tamanho.height - margem))
      balao.style.left = `${esquerda}px`
      balao.style.top = `${topo}px`
    }

    posicionar()
    window.addEventListener('resize', posicionar)
    window.addEventListener('scroll', posicionar, true)
    const observador = new ResizeObserver(posicionar)
    observador.observe(botao)
    observador.observe(balao)
    return () => {
      window.removeEventListener('resize', posicionar)
      window.removeEventListener('scroll', posicionar, true)
      observador.disconnect()
      if (balao.matches(':popover-open')) balao.hidePopover()
    }
  }, [aberto, texto])

  const fechar = () => { setFixado(false); setHover(false); setFoco(false) }

  return <span className="relative inline-flex align-middle" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
    <button ref={botaoRef} type="button" aria-label={`Ajuda: ${titulo}`} aria-describedby={aberto ? id : undefined} aria-expanded={aberto} onFocus={() => setFoco(true)} onBlur={() => { setFoco(false); setFixado(false) }} onClick={() => { if (fixado) fechar(); else setFixado(true) }} onKeyDown={event => { if (event.key === 'Escape' && aberto) { event.preventDefault(); event.stopPropagation(); fechar() } }} className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-slate-600 hover:bg-blue-100 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-blue-600">
      <span aria-hidden="true" className="grid size-4 place-items-center rounded-full border border-current">?</span>
    </button>
    {aberto && <span ref={balaoRef} id={id} role="tooltip" popover="manual" style={{ position: 'fixed', inset: 'auto', margin: 0, visibility: 'hidden' }} className="pointer-events-none box-border overflow-y-auto rounded-lg border-0 bg-slate-900 p-3 text-left text-xs font-normal leading-5 text-white shadow-lg wrap-break-word">{texto}</span>}
  </span>
}
