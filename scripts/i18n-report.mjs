import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mapsDirectory = path.join(root, 'src/app/config/maps');
const metadataSource = fs.readFileSync(path.join(root, 'src/app/config/game-maps-metadata.config.ts'), 'utf8');
const categoriesSource = fs.readFileSync(path.join(root, 'src/app/config/map-categories.config.ts'), 'utf8');
const languages = ['uk', 'fr', 'de', 'es', 'pl'];
const allowlist = JSON.parse(fs.readFileSync(path.join(root, 'src/app/i18n/identical-allowlist.json'), 'utf8'));

function unescapeTypeScriptString(value) {
  return value.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
}

function metadataEntries() {
  const idMatches = [...metadataSource.matchAll(/^    id: '((?:\\.|[^'])*)',?$/gm)];
  return idMatches.map((match, index) => {
      const block = metadataSource.slice(match.index, idMatches[index + 1]?.index ?? metadataSource.length);
      const readString = key => {
        const match = block.match(new RegExp(`^\\s{4}${key}: '((?:\\\\.|[^'])*)'`, 'm'));
        return match ? unescapeTypeScriptString(match[1]) : undefined;
      };
      const id = unescapeTypeScriptString(match[1]);
      return id ? { id, description: readString('description'), metaDescription: readString('metaDescription') } : null;
    })
    .filter(Boolean);
}

const maps = metadataEntries();
const categoryBlocks = [...categoriesSource.matchAll(/^\s{2}'([^']+)': \{([\s\S]*?)^\s{2}\}/gm)];
const categories = categoryBlocks.map(([, id, block]) => {
  const read = key => block.match(new RegExp(`${key}: '((?:\\\\.|[^'])*)'`))?.[1];
  return { id, displayName: read('displayName'), shortName: read('shortName'), description: read('description') };
});
const content = new Set();

function addContent(value) {
  if (typeof value === 'string' && value.length > 0) content.add(value);
}

for (const file of fs.readdirSync(mapsDirectory).filter(file => file.endsWith('.json'))) {
  const map = JSON.parse(fs.readFileSync(path.join(mapsDirectory, file), 'utf8'));
  for (const layer of map.layers ?? []) addContent(layer.name);
  for (const marker of map.markers ?? []) {
    addContent(marker.title);
    addContent(marker.description);
    for (const connection of marker.connections ?? []) {
      if (connection && typeof connection === 'object') addContent(connection.label);
    }
  }
  for (const objective of map.objectives ?? []) {
    addContent(objective.title);
    addContent(objective.description);
    addContent(objective.floorName);
  }
}

for (const language of languages) {
  const packPath = path.join(root, `src/app/i18n/${language}.json`);
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  const missingContent = [...content].filter(text => !Object.hasOwn(pack.content ?? {}, text));
  const missingMaps = maps.filter(map => !Object.hasOwn(pack.maps ?? {}, map.id)).map(map => map.id);
  const missingCategories = categories.filter(category => !Object.hasOwn(pack.categories ?? {}, category.id)).map(category => category.id);
  const allowed = new Set(allowlist[language] ?? []);
  const identical = {
    ui: Object.entries(pack.ui ?? {}).filter(([key, value]) => value === JSON.parse(fs.readFileSync(path.join(root, 'src/app/i18n/en.json'), 'utf8')).ui[key] && !allowed.has(key)).map(([key]) => key),
    content: [...content].filter(text => pack.content?.[text] === text && !allowed.has(text)),
    maps: maps.flatMap(map => ['description', 'metaDescription'].filter(field =>
      pack.maps?.[map.id]?.[field] === map[field]
    ).map(field => `${map.id}.${field}`)),
    categories: categories.flatMap(category => ['displayName', 'shortName', 'description'].filter(field =>
      pack.categories?.[category.id]?.[field] === category[field]
    ).map(field => `${category.id}.${field}`))
  };
  const missing = missingContent.length + missingMaps.length + missingCategories.length;
  const untranslated = Object.values(identical).reduce((sum, entries) => sum + entries.length, 0);
  console.log(`${language}: missing ${missing}; untranslated ${untranslated} (ui ${identical.ui.length}, content ${identical.content.length}, maps ${identical.maps.length}, categories ${identical.categories.length})`);
  if (missingContent.length) console.log(`  missing content: ${missingContent.join(' | ')}`);
  if (missingMaps.length) console.log(`  missing maps: ${missingMaps.join(', ')}`);
  if (missingCategories.length) console.log(`  missing categories: ${missingCategories.join(', ')}`);
  for (const [section, entries] of Object.entries(identical)) {
    if (entries.length) console.log(`  untranslated ${section}: ${entries.join(' | ')}`);
  }
}
