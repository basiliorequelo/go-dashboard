/** Token de API inyectado en build (Vite) o vacío en local sin .env. */
export const API_TOKEN = String(import.meta.env.VITE_APP_TOKEN ?? "").trim();

export function apiHeaders(extra?: HeadersInit): HeadersInit {
  return {
    ...(API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {}),
    ...extra,
  };
}
