import { Languages } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LANGUAGES } from '../../i18n';

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      className="inline-flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label={t('nav.languageLabel')}
    >
      {!compact && (
        <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-600 mr-1">
          <Languages className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{t('nav.languageLabel')}</span>
        </span>
      )}
      {LANGUAGES.map((lang) => {
        const active = language === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            aria-pressed={active}
            onClick={() => setLanguage(lang.code)}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
              active
                ? 'bg-[#FACC15] text-[#0F2A4A] border border-[#EAB308]'
                : 'bg-white text-[#0F2A4A] border border-slate-200 hover:bg-slate-100'
            }`}
          >
            {lang.label}
          </button>
        );
      })}
    </div>
  );
}
