// The voice reads Roman letters as English. Hindi words must be in Devanagari to sound Hindi, while
// English words stay as they are: "Paani garam hota hai" is spoken from "पानी गरम होता है".
import { readFileSync } from 'node:fs';

// Common words whose spelling does not follow the rules below, or that look like English words.
const WORDS = new Map(
  `hai है|hain हैं|hoon हूं|hun हूं|tha था|thi थी|ho हो|hota होता|hoti होती|hote होते|hua हुआ|hui हुई|hue हुए
  main मैं|mein में|me में|ka का|ki की|ke के|ko को|se से|par पर|pe पे|aur और|ya या|yeh यह|ye ये|yah यह|woh वह|wo वो|vah वह
  kya क्या|kyu क्यों|kyun क्यों|kyon क्यों|kaise कैसे|kab कब|kahan कहां|kaun कौन|kitna कितना|kitne कितने|kitni कितनी
  is इस|us उस|ise इसे|use उसे|jise जिसे|jis जिस|iska इसका|iski इसकी|iske इसके|uska उसका|uski उसकी|uske उसके|inka इनका
  hum हम|ham हम|aap आप|aapka आपका|aapke आपके|aapki आपकी|apna अपना|apne अपने|apni अपनी|mera मेरा|mere मेरे|meri मेरी
  nahi नहीं|nahin नहीं|na ना|bhi भी|hi ही|to तो|toh तो|ne ने|ek एक|do दो|teen तीन|char चार|sab सब|har हर|bahut बहुत|kam कम
  jab जब|tab तब|ab अब|phir फिर|fir फिर|isliye इसलिए|kyunki क्योंकि|jo जो|koi कोई|kuch कुछ|kuchh कुछ|sirf सिर्फ|log लोग|din दिन|bas बस|ban बन|lekin लेकिन|agar अगर|jaise जैसे|matlab मतलब|yani यानी
  saath साथ|sath साथ|liye लिए|tak तक|baad बाद|pehle पहले|andar अंदर|bahar बाहर|upar ऊपर|neeche नीचे|beech बीच|paas पास
  kar कर|karna करना|karta करता|karti करती|karte करते|karke करके|hokar होकर|jaata जाता|jaati जाती|jaate जाते|jata जाता
  jati जाती|jate जाते|gaya गया|gayi गई|gaye गए|raha रहा|rahi रही|rahe रहे|rehta रहता|rehti रहती|rehte रहते|kehte कहते
  leta लेता|leti लेती|lete लेते|deta देता|deti देती|dete देते|chahiye चाहिए|sakta सकता|sakti सकती|sakte सकते|pahunchta पहुंचता
  paani पानी|pani पानी|hawa हवा|khana खाना|dhoop धूप|suraj सूरज|samundar समंदर|aasmaan आसमान|zameen ज़मीन|jameen ज़मीन
  thandi ठंडी|thanda ठंडा|chhota छोटा|chhoti छोटी|chhote छोटे|bada बड़ा|badi बड़ी|bade बड़े|mitti मिट्टी|patti पत्ती|patta पत्ता|padaarth पदार्थ|padarth पदार्थ
  ped पेड़|paudha पौधा|paudhe पौधे|jad जड़|jadein जड़ें|banta बनता|banti बनती|bante बनते|banata बनाता|banate बनाते|banaate बनाते`
    .split(/[|\n]\s*/u)
    .map((pair) => pair.trim().split(' ') as [string, string])
);
// A sentence without any of these is plain English.
const HINDI_SIGNS = new Set(
  'hai hain hoon hota hoti hote mein ka ki ke ko aur kya nahi nahin jab tab yeh woh raha rahi rahe jaata jaati jaate karta karti karte'.split(' ')
);

const CONSONANTS: [string, string][] = [
  ['chh', 'छ'], ['ksh', 'क्ष'], ['kh', 'ख'], ['gh', 'घ'], ['ch', 'च'], ['jh', 'झ'], ['th', 'थ'], ['dh', 'ध'],
  ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'], ['k', 'क'], ['g', 'ग'], ['j', 'ज'], ['t', 'त'], ['d', 'द'], ['n', 'न'],
  ['p', 'प'], ['b', 'ब'], ['m', 'म'], ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'], ['s', 'स'],
  ['h', 'ह'], ['f', 'फ़'], ['z', 'ज़'], ['q', 'क'], ['c', 'क'], ['x', 'क्स'],
]; // prettier-ignore
// Roman vowel, sign after a consonant, letter on its own.
const VOWELS: [string, string, string][] = [
  ['aa', 'ा', 'आ'], ['ai', 'ै', 'ऐ'], ['au', 'ौ', 'औ'], ['ee', 'ी', 'ई'], ['oo', 'ू', 'ऊ'], ['ou', 'ौ', 'औ'],
  ['a', '', 'अ'], ['e', 'े', 'ए'], ['i', 'ि', 'इ'], ['o', 'ो', 'ओ'], ['u', 'ु', 'उ'],
]; // prettier-ignore
const AT_END: Record<string, [string, string]> = { a: ['ा', 'आ'], i: ['ी', 'ई'], u: ['ू', 'ऊ'] };

function toDevanagari(word: string): string {
  let out = '';
  let afterConsonant = false;
  for (let at = 0; at < word.length; ) {
    const rest = word.slice(at);
    // "-ein", "-on", "-oon" and "-iyan" end in a nasal vowel: boondein, nadiyon, pattiyan.
    const nasal = afterConsonant && /^(ein|on|oon|iyan|iyaan)$/u.exec(rest)?.[0];
    if (nasal) return out + { ein: 'ें', on: 'ों', oon: 'ूं', iyan: 'ियां', iyaan: 'ियां' }[nasal]!;
    const vowel = VOWELS.find(([roman]) => rest.startsWith(roman));
    if (vowel) {
      const [roman, sign, letter] = vowel;
      const end = rest === roman ? AT_END[roman] : undefined;
      out += afterConsonant ? (end?.[0] ?? sign) : (end?.[1] ?? letter);
      afterConsonant = false;
      at += roman.length;
      continue;
    }
    const consonant = CONSONANTS.find(([roman]) => rest.startsWith(roman));
    if (!consonant) return word;
    const [roman, letter] = consonant;
    const next = rest.slice(roman.length);
    if (roman === 'n' && out && /^[bcdfgjkpqstz]/u.test(next)) {
      out += 'ं';
    } else {
      out += letter;
      afterConsonant = true;
      // Join doubled letters (pakka) and openings such as "pr" in "prakash".
      if (next.startsWith(roman) || (at === 0 && /^[rylvw]/u.test(next))) out += '्';
    }
    at += roman.length;
  }
  return out;
}

let dictionary: Set<string> | undefined;
// macOS ships this word list. Without it, only the words listed above are converted.
function isEnglishWord(word: string): boolean {
  if (!dictionary) {
    try {
      dictionary = new Set(readFileSync('/usr/share/dict/words', 'utf8').split('\n'));
    } catch {
      dictionary = new Set();
    }
  }
  return !dictionary.size || dictionary.has(word);
}

export function spokenHinglish(text: string, isEnglish: (word: string) => boolean = isEnglishWord): string {
  const words = text.toLowerCase().match(/[a-z]+/gu) ?? [];
  if (!words.some((word) => HINDI_SIGNS.has(word))) return text;
  const english = (word: string) =>
    isEnglish(word) || ['s', 'es', 'ed', 'ing', 'ly'].some((end) => word.endsWith(end) && isEnglish(word.slice(0, -end.length)));
  return text.replace(/[A-Za-z]+/gu, (original) => {
    const word = original.toLowerCase();
    return WORDS.get(word) ?? (english(word) ? original : toDevanagari(word));
  });
}
