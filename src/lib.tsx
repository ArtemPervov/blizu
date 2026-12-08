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
import type { MembershipInfo } from "../shared/membership";
import { Check, CircleAlert, X } from "lucide-react";
import { BrandSpark } from "./components/BrandIllustration";
import { translateUi } from "./ui-translations";
import { availableLanguages, localeCatalogs, type Language } from "./locales";

export type { Language } from "./locales";

export class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
    public reason?: string,
  ) {
    super(message);
  }
}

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
      translateUi(preferredLanguage(), "ui.couldnTConnectCheckYourConnectionAnd"),
    );
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(
      translateUi(preferredLanguage(), "ui.theServiceIsTemporarilyUnavailableTryAgain"),
    );
  }
  if (!response.ok)
    throw new ApiError(
      result.error ?? translateUi(preferredLanguage(), "ui.theRequestFailed"),
      result.code,
      result.reason,
    );
  return result as T;
}
export const json = (data: unknown) => JSON.stringify(data);
const locales = { ru: "ru-RU", en: "en-IE", me: "sr-Latn-ME" } as const;
export function preferredLanguage(): Language {
  try {
    const selected = localStorage.getItem("blizu-language");
    const language = selected === "me" || selected === "sr"
      ? "me"
      : selected === "en"
        ? "en"
        : "ru";
    return availableLanguages.includes(language) ? language : "ru";
  } catch {
    return "ru";
  }
}
const numbers = new Map<Language, Intl.NumberFormat>();
const dates = new Map<string, Intl.DateTimeFormat>();
export function euro(value: number, language = preferredLanguage()) {
  let format = numbers.get(language);
  if (!format) {
    format = new Intl.NumberFormat(locales[language], {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 0,
    });
    numbers.set(language, format);
  }
  return format.format(value);
}
export function date(
  value: string,
  variant: "time" | "short" | "long" = "time",
) {
  const language = preferredLanguage();
  const key = `${language}-${variant}`;
  let format = dates.get(key);
  if (!format) {
    const options: Intl.DateTimeFormatOptions =
      variant === "long"
        ? { dateStyle: "long" }
        : variant === "short"
          ? { day: "numeric", month: "short" }
          : {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            };
    format = new Intl.DateTimeFormat(locales[language], options);
    dates.set(key, format);
  }
  return format.format(new Date(value));
}
export const plural = (n: number, forms: readonly string[]) =>
  forms[
    n % 100 >= 11 && n % 100 <= 14
      ? 2
      : n % 10 === 1
        ? 0
        : n % 10 >= 2 && n % 10 <= 4
          ? 1
          : 2
  ];
const dictionary = {
  ru: {
    ...localeCatalogs.ru.common,
    listingsCount: (n: number) => `${n} ${plural(n, localeCatalogs.ru.listingCountForms)}`,
  },
  en: {
    ...localeCatalogs.en.common,
    listingsCount: (n: number) => `${n} ${localeCatalogs.en.listingCountForms[n === 1 ? 0 : 1]}`,
  },
  me: {
    ...localeCatalogs.me.common,
    listingsCount: (n: number) => `${n} ${localeCatalogs.me.listingCountForms[n % 10 === 1 && n % 100 !== 11 ? 0 : 1]}`,
  },
};

type SessionInfo = { user: User | null; membership?: MembershipInfo };
type CharterInput = {
  name: string;
  city: string;
  contact: string;
  version: string;
  accepted: boolean;
};
type AuthContextValue = {
  user: User | null;
  pendingUser: User | null;
  membership?: MembershipInfo;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  demoLogin: (role: string) => Promise<User>;
  miniAppLogin: (initData: string,intent?:'sign-in'|'link') => Promise<User>;
  acceptCharter: (input: CharterInput) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue>(null!);
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: ["me"],
    queryFn: () => api<SessionInfo>("/auth/me"),
    retry: false,
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["me"] });
  };
  const setAuth = async (path: string, body: unknown) => {
    const result = await api<{ user: User; membership?: MembershipInfo }>(path, {
      method: "POST",
      body: json(body),
    });
    await qc.cancelQueries();
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    qc.setQueryData(["me"], result);
    return result.user;
  };
  return (
    <AuthContext.Provider
      value={{
        user: data?.user?.charterPending ? null : data?.user ?? null,
        pendingUser: data?.user?.charterPending ? data.user : null,
        membership: data?.membership,
        loading: isPending,
        refresh,
        login: (email, password) => setAuth("/auth/login", { email, password }),
        demoLogin: (role) => setAuth("/auth/demo", { role }),
        miniAppLogin: (initData,intent='sign-in') => setAuth("/auth/telegram-mini-app", { initData,intent }),
        acceptCharter: (input) => setAuth("/auth/charter", input),
        logout: async () => {
          await api("/auth/logout", { method: "POST" });
          await qc.cancelQueries();
          qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
          qc.setQueryData<SessionInfo>(["me"], (session) => ({ ...session, user: null }));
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
  const [language, setLanguageState] = useState<Language>(preferredLanguage);
  const setLanguage = (next: Language) => {
    if (!availableLanguages.includes(next)) return;
    try {
      localStorage.setItem("blizu-language", next);
    } catch {}
    setLanguageState(next);
  };
  useEffect(() => {
    document.documentElement.lang =
      language === "me" ? "cnr-Latn-ME" : language;
    document.title = `blizu — ${dictionary[language].services}`;
  }, [language]);
  return (
    <I18nContext.Provider
      value={{ language, setLanguage, t: dictionary[language] }}
    >
      {children}
    </I18nContext.Provider>
  );
}
export const useI18n = () => useContext(I18nContext);
export function useUiText() {
  const { language } = useI18n();
  return (source: string, ...values: (string | number)[]) =>
    translateUi(language, source, ...values);
}
type ToastTone = "info" | "success" | "error";
const ToastContext = createContext<(text: string, tone?: ToastTone) => void>(
  null!,
);
export function ToastProvider({ children }: { children: ReactNode }) {
  const tr = useUiText();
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
            {tr(toast.text)}
          </span>
          <button
            aria-label={tr("ui.dismissNotification")}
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
