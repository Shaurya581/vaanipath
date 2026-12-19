import { Globe2, ChevronDown } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LANGUAGES } from '../../i18n';

export function LanguageSelector() {
  const { language, setLanguage, t } = useLanguage();

  return (
    <label className="locale-picker">
      <Globe2 size={19} aria-hidden="true" />
      <span aria-hidden="true">{LANGUAGES.find((l) => l.code === language)?.label}</span>
      <ChevronDown size={16} aria-hidden="true" />
      <select
        aria-label={t('nav.languageLabel')}
        value={language}
        onChange={(event) => {
          const selected = LANGUAGES.find((l) => l.code === event.target.value);
          if (selected) setLanguage(selected.code);
        }}
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} lang={l.htmlLang} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
