/** The furniture library panel: search, category filter and draggable cards. */
import { CATALOG, CATEGORIES, type Category, type CatalogEntry } from '../core/catalog';
import { formatLength, type UnitSystem } from '../core/units';
import { icon, type IconName } from '../ui/icons';

const CAT_ICON: Record<Category, IconName> = {
  living: 'sofa',
  bedroom: 'bed',
  dining: 'dining',
  work: 'work',
  kitchen: 'kitchen',
  bath: 'bath',
  decor: 'decor',
};

export interface LibraryHost {
  add(type: string): void;
  importModel(): void;
  unit(): UnitSystem;
}

export function mountLibrary(root: HTMLElement, host: LibraryHost): { refresh(): void } {
  let cat: Category | 'all' = 'all';
  let q = '';
  root.innerHTML = `
    <div class="panel-head"><span class="chip-ic">${icon('layers')}</span><h2>Furniture</h2></div>
    <label class="search">${icon('search')}<input id="lib-q" type="search" placeholder="Search furniture" aria-label="Search furniture" /></label>
    <div class="cats" role="tablist" aria-label="Categories" id="lib-cats"></div>
    <div class="cards" id="lib-cards" role="list"></div>
    <button class="btn wide import" id="lib-import">${icon('upload')}<span>Import your .glb model</span></button>
    <p class="fine">Drag a piece onto the plan, or tap it to drop it in the middle of the view. Pieces that belong against a wall snap to the nearest one.</p>`;
  const cats = root.querySelector('#lib-cats')!;
  const cards = root.querySelector('#lib-cards')!;
  const all: { id: Category | 'all'; name: string }[] = [{ id: 'all', name: 'All' }, ...CATEGORIES];
  cats.innerHTML = all
    .map(
      (c) =>
        `<button role="tab" class="cat" data-cat="${c.id}" aria-selected="${c.id === cat}">${c.id === 'all' ? icon('grid') : icon(CAT_ICON[c.id as Category])}<span>${c.name}</span></button>`,
    )
    .join('');
  cats.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cat]');
    if (!b) return;
    cat = b.dataset.cat as Category | 'all';
    for (const x of cats.querySelectorAll('[data-cat]')) x.setAttribute('aria-selected', String(x === b));
    draw();
  });
  root.querySelector<HTMLInputElement>('#lib-q')!.addEventListener('input', (e) => {
    q = (e.target as HTMLInputElement).value.trim().toLowerCase();
    draw();
  });
  root.querySelector('#lib-import')!.addEventListener('click', () => host.importModel());

  const card = (e: CatalogEntry, i: number) => {
    const u = host.unit();
    return `<button class="card" role="listitem" draggable="true" data-type="${e.type}" style="--c:${e.color};--i:${i}" aria-label="Add ${e.name}, ${formatLength(e.w, u)} by ${formatLength(e.d, u)}">
      <span class="card-ic">${icon(CAT_ICON[e.category])}</span>
      <span class="card-name">${e.name}</span>
      <span class="card-size">${formatLength(e.w, u).replace(' m', '')} × ${formatLength(e.d, u)}</span>
    </button>`;
  };
  function draw() {
    const list = CATALOG.filter(
      (e) =>
        (cat === 'all' || e.category === cat) &&
        (!q || e.name.toLowerCase().includes(q) || e.category.includes(q)),
    );
    cards.innerHTML = list.length
      ? list.map(card).join('')
      : `<p class="empty">${icon('search')}<span>Nothing matches “${q.replace(/[<>&"]/g, '')}”</span></p>`;
  }
  cards.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-type]');
    if (b) host.add(b.dataset.type!);
  });
  cards.addEventListener('dragstart', (ev) => {
    const e = ev as DragEvent;
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-type]');
    if (!b || !e.dataTransfer) return;
    e.dataTransfer.setData('text/x-space-item', b.dataset.type!);
    e.dataTransfer.effectAllowed = 'copy';
  });
  draw();
  return { refresh: draw };
}
