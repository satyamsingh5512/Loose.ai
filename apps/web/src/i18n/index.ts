/** i18n bootstrap (react-i18next). English only for now; resources are bundled, init is sync. */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: { en: { translation: en } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false }, // React escapes already
    initAsync: false,
    returnNull: false,
    // i18next ≥25.8 logs a vendor promo to every user's browser console otherwise.
    showSupportNotice: false,
  });
}

export default i18n;
