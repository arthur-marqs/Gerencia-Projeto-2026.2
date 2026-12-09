import { toast } from 'react-toastify'

type TipoNotificacao = 'success' | 'error' | 'warning' | 'info'

/** Chamar após a resposta da API, nunca durante a renderização. */
export function notificar(tipo: TipoNotificacao, mensagem: string, seletor?: string) {
  const conteudo = seletor ? <span data-cy={seletor}>{mensagem}</span> : mensagem
  return toast[tipo](conteudo, {
    autoClose: tipo === 'error' ? 8000 : tipo === 'warning' ? 6000 : 4000,
    role: tipo === 'error' || tipo === 'warning' ? 'alert' : 'status',
  })
}
