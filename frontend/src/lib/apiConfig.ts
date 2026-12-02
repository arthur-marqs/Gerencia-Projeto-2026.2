// VITE_API_URL inclui o prefixo da API (por exemplo, https://setupflow.exemplo/api).
// Uma base relativa como /api permite usar o proxy do ambiente de homologação.
export const API_BASE_URL = (import.meta.env.VITE_API_URL?.trim() || 'http://localhost:8000/api').replace(/\/+$/, '')
