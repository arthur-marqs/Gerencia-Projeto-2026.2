export type Planejamento = {
  id_planejamento: string
  nome: string
  criado_em: string
  itens: {
    id_item: string
    ordem_id: string
    posicao: number
    maquina_id?: string | null
  }[]
}

export type SugestaoPlanejamento = {
  id_sugestao: string
  planejamento_id?: string | null
  geracao?: number | null
  tempo_setup_total_minutos: number
  itens: {
    ordem_id: string
    maquina_id: string | null
    posicao: number
    setup_minutos: number
  }[]
}

export type ComparacaoPlanejamento = {
  planejamento: Planejamento
  sugestao: SugestaoPlanejamento
  indicadores?: IndicadoresComparacao | null
  setup: {
    manual_minutos: number
    sugerido_minutos: number
    diferenca_minutos: number
    referencia: 'registrado' | 'atual'
  } | null
}

export type CargaMaquina = {
  maquina_id: string
  fabricacao_minutos: number
  setup_minutos: number
  carga_minutos: number
  ordens_atrasadas: number
}

export type IndicadoresAlternativa = {
  fabricacao_minutos: number
  setup_minutos: number
  conclusao_minutos: number
  ordens_atrasadas: number
  atrasadas_alta: number
  atrasadas_media: number
  atrasadas_baixa: number
  maquinas: CargaMaquina[]
}

export type IndicadoresComparacao = {
  inicio_simulacao: string
  manual: IndicadoresAlternativa
  sugerida: IndicadoresAlternativa
  recomendacao: 'EMPATE' | 'MANUAL' | 'SUGERIDA' | 'DECISAO'
}


export type OrigemAprovacao = 'manual' | 'sugerida'
export type AprovacaoPlanejamento = {
  id_aprovacao: string
  origem: OrigemAprovacao
  origem_id: string
  nome: string
  aprovado_em: string
  itens: { ordem_id: string; codigo_ordem: string; posicao: number; maquina_id: string | null; codigo_maquina: string | null }[]
}
