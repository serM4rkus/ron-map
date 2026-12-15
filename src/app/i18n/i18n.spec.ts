import en from './en.json';
import uk from './uk.json';
import fr from './fr.json';
import de from './de.json';
import es from './es.json';
import pl from './pl.json';
import identicalAllowlist from './identical-allowlist.json';

const packs = { uk, fr, de, es, pl };
const placeholders = (value: string) => [...value.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]).sort();

describe('translation packs', () => {
  for (const [language, pack] of Object.entries(packs)) {
    it(`${language} has exactly the English UI keys and matching placeholders`, () => {
      const englishKeys = Object.keys(en.ui).sort();
      const translatedKeys = Object.keys(pack.ui).sort();

      expect(translatedKeys).toEqual(englishKeys);
      const allowed = new Set(identicalAllowlist[language as keyof typeof identicalAllowlist]);
      for (const key of englishKeys) {
        expect(typeof pack.ui[key as keyof typeof pack.ui]).withContext(`${language}.${key}`).toBe('string');
        expect(pack.ui[key as keyof typeof pack.ui].trim()).withContext(`${language}.${key}`).not.toBe('');
        if (!allowed.has(key)) {
          expect(pack.ui[key as keyof typeof pack.ui])
            .withContext(`${language}.${key} must be translated`)
            .not.toBe(en.ui[key as keyof typeof en.ui]);
        }
        expect(placeholders(pack.ui[key as keyof typeof pack.ui]))
          .withContext(`${language}.${key}`)
          .toEqual(placeholders(en.ui[key as keyof typeof en.ui]));
      }
    });
  }
});
