export interface Language {
  code: string;
  name: string;
  flagUrl: string;
  textCode?: string;
}

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', flagUrl: './flags/gb.svg', textCode: 'EN' },
  { code: 'fr', name: 'Français', flagUrl: './flags/fr.svg', textCode: 'FR' },
  { code: 'de', name: 'Deutsch', flagUrl: './flags/de.svg', textCode: 'DE' },
  { code: 'es', name: 'Español', flagUrl: './flags/es.svg', textCode: 'ES' },
  { code: 'pl', name: 'Polski', flagUrl: './flags/pl.svg', textCode: 'PL' },
  { code: 'uk', name: 'Українська', flagUrl: './flags/ua.svg', textCode: 'UA' }
];
