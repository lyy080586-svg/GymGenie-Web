import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import enCommon from '@/locales/en/common.json'
import arCommon from '@/locales/ar/common.json'

const resources = {
  en: { common: enCommon },
  ar: { common: arCommon },
}

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: localStorage.getItem('gymgenie-language') === 'ar' ? 'ar' : 'en',
    defaultNS: 'common',
    // A missing Arabic key must be visible to developers instead of silently
    // leaking English into the Arabic interface.
    fallbackLng: false,
    supportedLngs: ['en', 'ar'],
    interpolation: {
      escapeValue: false,
    },
    saveMissing: import.meta.env.DEV,
    missingKeyHandler: (languages, namespace, key) => {
      if (import.meta.env.DEV) {
        console.warn(`[i18n] Missing translation: ${namespace}:${key} (${languages.join(', ')})`)
      }
    },
  })

export default i18n
