import { expect, it } from 'vitest';
import { spokenHinglish } from '../services/hinglishSpeech.js';

const english = (word: string) =>
  ['water', 'vapour', 'cycle', 'gas', 'condensation', 'plant', 'energy', 'rain', 'is', 'to', 'jo', 'koi'].includes(word);

it.each([
  ['Condensation mein water vapour aasmaan mein thandi hokar badal jaati hai.', 'Condensation में water vapour आसमान में ठंडी होकर बदल जाती है.'],
  ['Jab boondein milkar bhaari ho jaati hain, tab baarish hoti hai.', 'जब बूंदें मिलकर भारी हो जाती हैं, तब बारिश होती है.'],
  ['Baarish ka paani nadiyon mein pahunchta hai.', 'बारिश का पानी नदियों में पहुंचता है.'],
  ['Pattiyan woh padaarth hain jo paani leti hain, koi gas nahi.', 'पत्तियां वह पदार्थ हैं जो पानी लेती हैं, कोई gas नहीं.'],
  ['Suraj paani ko garam karta hai.', 'सूरज पानी को गरम करता है.'],
  ['Plants ko energy chahiye, 25% kam nahi!', 'Plants को energy चाहिए, 25% कम नहीं!'],
])('writes the Hindi words of Hinglish in Devanagari and keeps English words: %s', (roman, spoken) => {
  expect(spokenHinglish(roman, english)).toBe(spoken);
});

it('leaves English sentences and text that is already Devanagari alone', () => {
  for (const text of ['Rain is heavy water.', 'Water to gas.', 'पानी गरम होता है।'])
    expect(spokenHinglish(text, english)).toBe(text);
});
