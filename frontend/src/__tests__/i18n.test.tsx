import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LanguageSelector } from '../components/common/LanguageSelector';
import { LanguageProvider, useLanguage } from '../context/LanguageContext';
import en from '../i18n/en.json';
import hi from '../i18n/hi.json';
import hinglish from '../i18n/hinglish.json';
import ta from '../i18n/ta.json';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return flattenKeys(value as Record<string, unknown>, path);
    }
    expect(value, path).toEqual(expect.stringMatching(/\S/));
    return [path];
  });
}

function LanguageProbe() {
  const { language, t } = useLanguage();
  return (
    <div>
      <LanguageSelector />
      <p data-testid="active-lang">{language}</p>
      <h1 data-testid="hero-title">{t('landing.heroTitle')}</h1>
      <span data-testid="ask-btn">{t('dashboard.askDoubt')}</span>
    </div>
  );
}

describe('4-Language i18n & LanguageSelector', () => {
  it('ensures en, hi, hinglish, and ta dictionaries have identical keys and non-empty strings', () => {
    const enKeys = flattenKeys(en).sort();
    const hiKeys = flattenKeys(hi).sort();
    const hinglishKeys = flattenKeys(hinglish).sort();
    const taKeys = flattenKeys(ta).sort();

    expect(hiKeys).toEqual(enKeys);
    expect(hinglishKeys).toEqual(enKeys);
    expect(taKeys).toEqual(enKeys);
  });

  it('describes VaaniPath as a general study companion in every homepage language', () => {
    for (const dictionary of [en, hi, hinglish, ta]) {
      expect(dictionary.landing.heroSubtitle).toMatch(/notes|नोट्स|notes|குறிப்புகள்/i);
      expect(dictionary.landing.heroSubtitle).toMatch(/PDF|pdf/i);
      expect(dictionary.landing.heroSubtitle).not.toMatch(/NCERT|Class 7|कक्षा 7|வகுப்பு 7/i);
      expect(dictionary.landing.explanation).toContain('VaaniPath');
      expect(dictionary.landing.explanation).toMatch(/notes|नोट्स|குறிப்புகள்/i);
    }
  });

  it('switches UI text immediately across English, Hindi, Hinglish, and Tamil', async () => {
    localStorage.clear();
    const user = userEvent.setup();

    render(
      <LanguageProvider>
        <LanguageProbe />
      </LanguageProvider>
    );

    expect(screen.getByTestId('active-lang')).toHaveTextContent('en');
    expect(screen.getByTestId('hero-title')).toHaveTextContent(en.landing.heroTitle);

    await user.selectOptions(screen.getByRole('combobox'), 'hi');
    expect(screen.getByTestId('active-lang')).toHaveTextContent('hi');
    expect(screen.getByTestId('hero-title')).toHaveTextContent(hi.landing.heroTitle);

    await user.selectOptions(screen.getByRole('combobox'), 'hinglish');
    expect(screen.getByTestId('active-lang')).toHaveTextContent('hinglish');
    expect(screen.getByTestId('hero-title')).toHaveTextContent(hinglish.landing.heroTitle);

    await user.selectOptions(screen.getByRole('combobox'), 'ta');
    expect(screen.getByTestId('active-lang')).toHaveTextContent('ta');
    expect(screen.getByTestId('hero-title')).toHaveTextContent(ta.landing.heroTitle);
  });
});
