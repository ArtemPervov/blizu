import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { User } from "../shared/types";
import { Check, CircleAlert, X } from "lucide-react";
import ru from "../locales/ru.json";
import en from "../locales/en.json";
import sr from "../locales/sr.json";
import { BrandSpark } from "./components/BrandIllustration";

export async function api<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const form = options.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        ...(!form && options.body
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      tr("networkError"),
    );
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(
      tr("serviceUnavailable"),
    );
  }
  if (!response.ok)
    throw new Error(result.error ?? tr("requestFailed"));
  return result as T;
}
export const json = (data: unknown) => JSON.stringify(data);
export const euro = (value: number) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(value);
export const date = (value: string) =>
  new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
export const plural = (n: number, forms: [string, string, string]) =>
  forms[
    n % 100 >= 11 && n % 100 <= 14
      ? 2
      : n % 10 === 1
        ? 0
        : n % 10 >= 2 && n % 10 <= 4
          ? 1
          : 2
  ];
type Language = "ru" | "en" | "sr";
const dictionary = { ru, en, sr };
type Key = keyof typeof ru;
// Текущий язык для кода вне компонентов (его обновляет I18nProvider)
let currentLanguage: Language = "ru";
// Текст по ключу там, где нельзя вызвать useI18n: api(), toast, обычные функции
export const tr = (key: Key) => dictionary[currentLanguage][key];
// Подставляет значения в шаблон: fmt("Ваш город: {city}", { city: "Бар" })
export const fmt = (text: string, params: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ""));
type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  demoLogin: (role: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue>(null!);
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ user: User | null }>("/auth/me"),
    retry: false,
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["me"] });
  };
  const setAuth = async (path: string, body: unknown) => {
    const result = await api<{ user: User }>(path, {
      method: "POST",
      body: json(body),
    });
    await qc.cancelQueries();
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    qc.setQueryData(["me"], result);
  };
  return (
    <AuthContext.Provider
      value={{
        user: data?.user ?? null,
        loading: isPending,
        refresh,
        login: (email, password) => setAuth("/auth/login", { email, password }),
        demoLogin: (role) => setAuth("/auth/demo", { role }),
        logout: async () => {
          await api("/auth/logout", { method: "POST" });
          await qc.cancelQueries();
          qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
          qc.setQueryData(["me"], { user: null });
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
const I18nContext = createContext<{
  language: Language;
  setLanguage: (l: Language) => void;
  t: typeof dictionary.ru;
}>(null!);
export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const l = localStorage.getItem("blizu-language");
      return l === "en" || l === "sr" ? l : "ru";
    } catch {
      return "ru";
    }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem("blizu-language", language);
    } catch {}
  }, [language]);
  currentLanguage = language;
  return (
    <I18nContext.Provider
      value={{ language, setLanguage, t: dictionary[language] }}
    >
      {children}
    </I18nContext.Provider>
  );
}
export const useI18n = () => useContext(I18nContext);
type ToastTone = "info" | "success" | "error";
const ToastContext = createContext<(text: string, tone?: ToastTone) => void>(
  null!,
);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    tone: ToastTone;
  } | null>(null);
  const serial = useRef(0);
  const notify = useCallback(
    (text: string, tone: ToastTone = "info") =>
      setToast(text ? { id: ++serial.current, text, tone } : null),
    [],
  );
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      {toast && (
        <div
          className="toast glass-panel"
          key={toast.id}
          data-tone={toast.tone}
        >
          <span className="toast-mark" aria-hidden="true">
            {toast.tone === "success" ? (
              <Check size={17} />
            ) : toast.tone === "error" ? (
              <CircleAlert size={17} />
            ) : (
              <BrandSpark />
            )}
          </span>
          <span role={toast.tone === "error" ? "alert" : "status"}>
            {toast.text}
          </span>
          <button
            aria-label={tr("closeToast")}
            onClick={() => setToast(null)}
          >
            <X size={15} />
          </button>
          <span className="toast-lifetime" aria-hidden="true" />
        </div>
      )}
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);
