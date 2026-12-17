import catalog from './decor.json';

// The production build splits the packed table into a content-addressed data file. In dev and
// tests the source JSON already has every row. Load it once before constructing the house.
export async function loadFurniture() {
  const data: typeof catalog & { loadItems?: () => Promise<void> } = catalog;
  if (!data.items.length) await data.loadItems?.();
}

export default catalog;
