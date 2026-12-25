import { cookies } from 'next/headers';
import i18next from './i18next';
import { cookieName, fallbackLng, languages } from './i18n.config';

export async function getT(ns?: string, options?: any) {
  if (ns && !i18next.hasLoadedNamespace(ns)) {
    await i18next.loadNamespaces(ns);
  }
  // the singleton is shared by all requests, the language is per request
  const chosen = (await cookies()).get(cookieName)?.value;
  const language =
    chosen && languages.includes(chosen) ? chosen : fallbackLng;
  await i18next.loadLanguages(language);
  return i18next.getFixedT(
    language,
    Array.isArray(ns) ? ns[0] : ns,
    options?.keyPrefix
  );
}
