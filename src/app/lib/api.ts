import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { respostaDemo, AVISO_DEMO } from './demoApi';

const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000' : '');

const api = axios.create({ baseURL: API_URL });

// Modo demonstração: o DemoProvider liga esta chave. Enquanto ligada, nada
// sai para o servidor (exceto login e notificações): leituras recebem dados de
// exemplo e gravações são recusadas, para nada fictício entrar no banco.
let modoDemo = false;
export function setModoDemo(ativo: boolean) { modoDemo = ativo; }

function respostaFalsa(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  return { data, status, statusText: status === 200 ? "OK" : "Demo", headers: {}, config };
}

api.interceptors.request.use((config) => {
  if (!modoDemo) return config;
  const caminho = (config.url || "").replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  if (/^\/api\/(login|push\/|health)/.test(caminho)) return config;
  const leitura = (config.method || "get").toLowerCase() === "get";
  config.adapter = async (cfg) => {
    const dado = leitura ? respostaDemo(caminho) : undefined;
    if (dado !== undefined) return respostaFalsa(cfg, 200, dado);
    const erro = leitura ? "Esta informação não tem exemplo no modo demonstração." : AVISO_DEMO;
    const resp = respostaFalsa(cfg, leitura ? 404 : 409, { error: erro });
    throw new AxiosError(erro, "ERR_DEMO", cfg, null, resp);
  };
  return config;
});

// Attach JWT to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle expired / invalid token globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const isLoginCall = error?.config?.url?.includes('/api/login');
      if (!isLoginCall) {
        localStorage.removeItem('token');
        // Redirect to login and show expiry message
        window.location.href = '/login?session_expired=1';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
export { API_URL };
