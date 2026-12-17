'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { localeFor, setActiveLang, type Lang } from './locale';

export type { Lang } from './locale';

const STORAGE_KEY = 'umantai:rediseno:lang';

/**
 * Textos de la interfaz. La clave es el texto en español: si falta una
 * traducción, la interfaz sigue mostrando español en vez de una clave rota.
 *
 * El diccionario inglés vive en su propio chunk (`i18n-en.ts`) y solo se pide
 * si el visitante cambia a inglés o ya lo tenía guardado. El idioma por defecto
 * no descarga esos ~58 KB.
 */
let enDict: Record<string, string> | null = null;
let enLoad: Promise<Record<string, string>> | null = null;

function loadEn(): Promise<Record<string, string>> {
  if (enDict) return Promise.resolve(enDict);
  if (!enLoad) {
    enLoad = import('./i18n-en')
      .then((module) => {
        enDict = module.EN;
        return module.EN;
      })
      .catch(() => {
        enLoad = null;
        return {};
      });
  }
  return enLoad;
}

export function tr(text: string, lang: Lang): string {
  if (lang === 'es') return text;
  return enDict?.[text] ?? text;
}

type LangContextValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  toggle: () => void;
  t: (text: string) => string;
  tf: (text: string, vars: Record<string, string | number>) => string;
};

const LangContext = createContext<LangContextValue | null>(null);

export function useLang(): LangContextValue {
  const value = useContext(LangContext);
  if (!value) throw new Error('useLang debe usarse dentro de <LangProvider>');
  return value;
}

function readSavedLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'en' ? 'en' : 'es';
  } catch {
    return 'es';
  }
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('es');
  const [en, setEn] = useState<Record<string, string> | null>(null);

  const ensureEn = useCallback(() => {
    if (en) return;
    void loadEn().then((dict) => {
      if (dict && Object.keys(dict).length > 0) setEn(dict);
    });
  }, [en]);

  useEffect(() => {
    // Se lee en el siguiente tick, como el estado de la demo: así el HTML del
    // servidor y el primer render coinciden y no se encadenan renders.
    const id = window.setTimeout(() => {
      const saved = readSavedLang();
      setActiveLang(saved);
      document.documentElement.lang = saved;
      if (saved === 'en') {
        setLangState(saved);
        ensureEn();
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [ensureEn]);

  const setLang = useCallback(
    (next: Lang) => {
      setActiveLang(next);
      setLangState(next);
      document.documentElement.lang = next;
      if (next === 'en') ensureEn();
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* almacenamiento bloqueado: el idioma sigue en memoria */
      }
    },
    [ensureEn],
  );

  const value = useMemo<LangContextValue>(() => {
    const t = (text: string) => (lang === 'es' ? text : (en?.[text] ?? text));
    const tf = (text: string, vars: Record<string, string | number>) =>
      Object.entries(vars).reduce(
        (acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)),
        t(text),
      );
    return { lang, setLang, toggle: () => setLang(lang === 'es' ? 'en' : 'es'), t, tf };
  }, [lang, en, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export { localeFor };
