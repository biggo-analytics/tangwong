import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

// Repeated labels, identifiers and atlas coordinates compress better next to values of the same kind.
// Only homogeneous top-level tables are packed. A null cell denotes an absent optional property.
function pack(rows) {
  // English labels often share words with IDs. Keep the two columns within gzip's sliding window.
  const keys = new Set([...['id', 'en'].filter((k) => k in rows[0]), ...rows.flatMap(Object.keys)]);
  return Object.fromEntries(
    Array.from(keys, (key) => {
      const values = rows.map((row) => row[key]);
      const strings = values.every((s) => typeof s === 'string' && !s.includes('|'));
      return [key, strings ? values.join('|') : values];
    }),
  );
}

// Character styles are contiguous groups of colour swatches on the same 20-column atlas.
// Emit the RGB bytes once, plus the group lengths and an accessory name per style.
function palette(prefix, label, encoded, counts, names) {
  const bytes = atob(encoded);
  const rows = [];
  const pad = (n) => String(n).padStart(2, '0');
  for (const [k, count] of (counts ?? [bytes.length / 3]).entries()) {
    const g = k + 1;
    const pair = names?.[k];
    const id = counts ? `${prefix}_${pad(g)}${pair ? `_${pair[0]}` : ''}` : prefix;
    const title = pair ? pair[1] : `${label} ${g}`;
    for (let c = 1; c <= count; c++) {
      const i = rows.length;
      const offset = i * 3;
      rows.push({
        id: `${id}_${pad(c)}`,
        ...(counts ? { g, c } : {}),
        ...(pair ? { name: pair[1] } : {}),
        label: counts ? `${title} · สี ${c}` : `${label} ${c}`,
        rgb: [bytes.charCodeAt(offset), bytes.charCodeAt(offset + 1), bytes.charCodeAt(offset + 2)],
        x: (i % 20) * 16,
        y: Math.floor(i / 20) * 24,
      });
    }
  }
  return rows;
}

const palettes = {
  body: ['Body', 'สีผิว'],
  eyes: ['Eyes', 'ตา'],
  hair: ['Hairstyle', 'ทรง'],
  outfit: ['Outfit', 'ชุด'],
  acc: ['Accessory', ''],
};

// Build time only. A new property, an out-of-order id or a different atlas uses the original columns.
function packedPalette(key, rows) {
  if (!Object.hasOwn(palettes, key) || !Array.isArray(rows) || !rows.length) return;
  if (!rows.every((r) => Array.isArray(r?.rgb) && typeof r.id === 'string')) return;
  const bytes = Buffer.from(rows.flatMap((r) => r.rgb)).toString('base64');
  const args = [...palettes[key], bytes];
  if (rows[0].g !== undefined) {
    const groups = Object.values(Object.groupBy(rows, (row) => row.g));
    args.push(groups.map((group) => group.length));
    if (key === 'acc') args.push(groups.map(([r]) => [r.id.slice('Accessory_01_'.length, -3), r.name]));
  }
  if (isDeepStrictEqual(palette(...args), rows)) return `palette(...${JSON.stringify(args)})`;
}

function unpack(columns) {
  let rows;
  for (const [key, column] of Object.entries(columns)) {
    const values = typeof column === 'string' ? column.split('|') : column;
    rows ??= Array.from({ length: values.length }, () => ({}));
    for (let i = 0; i < rows.length; i++) if (values[i] !== null) rows[i][key] = values[i];
  }
  return rows;
}

export function catalogModule(catalog, emitItems, trees) {
  const fields = Object.entries(catalog).map(([key, value]) => {
    const compact = packedPalette(key, value);
    if (compact) return `${JSON.stringify(key)}:${compact}`;
    const table =
      Array.isArray(value) &&
      value.length >= 40 &&
      value.every(
        (row) =>
          row &&
          typeof row === 'object' &&
          !Array.isArray(row) &&
          Object.keys(row).length &&
          !Object.values(row).includes(null),
      );
    // The large furniture table can be cached independently across client releases. The lazy
    // house module awaits it once, before any consumers construct their synchronous lookups.
    if (table && key === 'items' && emitItems) {
      // Tree labels and coordinates change with the furniture catalog. Fetch and cache them together.
      const url = emitItems(JSON.stringify({ items: pack(value), trees: { ...trees, statics: pack(trees.statics) } }));
      return `items:[],async loadItems(){
        const {items,trees}=await (await fetch(${url})).json();
        this.trees={...trees,statics:unpack(trees.statics)};
        this.items=unpack(items)
      }`;
    }
    const data = table ? `unpack(${JSON.stringify(pack(value))})` : JSON.stringify(value);
    return `${JSON.stringify(key)}:${data}`;
  });
  return `const palette=${palette.toString()};const unpack=${unpack.toString()};export default {${fields.join(',')}}`;
}

/** Keep source JSON, imports, types, search and catalog order identical in development and production. */
export function compactCatalogs() {
  const prefix = '\0tw-catalog:';
  return {
    name: 'tangwong-compact-catalogs',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      const name = /^\.\/(chars|decor)\.json$/.exec(source)?.[1];
      if (!name || !importer?.endsWith(`/src/art/${name === 'decor' ? 'furniture' : name}.ts`)) return;
      return `${prefix + path.resolve(path.dirname(importer), source)}.js`;
    },
    load(id) {
      if (!id.startsWith(prefix)) return;
      const file = id.slice(prefix.length, -3);
      this.addWatchFile(file);
      let trees;
      if (path.basename(file) === 'decor.json') {
        const treeFile = path.join(path.dirname(file), 'trees.json');
        this.addWatchFile(treeFile);
        trees = JSON.parse(fs.readFileSync(treeFile, 'utf8'));
      }
      return catalogModule(
        JSON.parse(fs.readFileSync(file, 'utf8')),
        (source) => {
          const ref = this.emitFile({ type: 'asset', name: 'decor.json', source });
          return `import.meta.ROLLUP_FILE_URL_${ref}`;
        },
        trees,
      );
    },
  };
}
