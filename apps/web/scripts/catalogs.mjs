import fs from 'node:fs';
import path from 'node:path';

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

// In uniform palettes only the style and colour vary. Rebuild the two derived strings instead
// of transferring hundreds of copies. Fall back to the full columns if any row differs.
function palette({ g, c }, prefix, label) {
  const pad = (n) => String(n).padStart(2, '0');
  return { id: `${prefix}_${pad(g)}_${pad(c)}`, label: `${label} ${g} · สี ${c}` };
}

function unpack(columns, names) {
  let rows;
  for (const [key, column] of Object.entries(columns)) {
    const values = typeof column === 'string' ? column.split('|') : column;
    rows ??= Array.from({ length: values.length }, () => ({}));
    for (let i = 0; i < rows.length; i++) if (values[i] !== null) rows[i][key] = values[i];
  }
  if (names) for (const row of rows) Object.assign(row, palette(row, ...names));
  return rows;
}

export function catalogModule(catalog, emitItems) {
  const fields = Object.entries(catalog).map(([key, value]) => {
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
      const url = emitItems(JSON.stringify(pack(value)));
      return `items:[],async loadItems(){this.items=unpack(await (await fetch(${url})).json())}`;
    }
    const names = key === 'outfit' ? ['Outfit', 'ชุด'] : key === 'hair' ? ['Hairstyle', 'ทรง'] : null;
    if (
      table &&
      names &&
      value.every((row) => {
        const { id, label } = palette(row, ...names);
        return row.id === id && row.label === label;
      })
    ) {
      const columns = pack(value);
      delete columns.id;
      delete columns.label;
      return `${JSON.stringify(key)}:unpack(${JSON.stringify(columns)},${JSON.stringify(names)})`;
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
      return catalogModule(JSON.parse(fs.readFileSync(file, 'utf8')), (source) => {
        const ref = this.emitFile({ type: 'asset', name: 'decor.json', source });
        return `import.meta.ROLLUP_FILE_URL_${ref}`;
      });
    },
  };
}
