import './ui.css';

/**
 * Menu screens as a DOM overlay over the canvas. One screen shows at a time; each is a
 * list of items driven by keyboard (W/S or arrows to move, A/D or arrows to change a
 * setting, Enter/Space/E to choose, Esc to go back) and by mouse.
 */

export interface MenuItem {
  label: string;
  /** A second line (save slots). */
  sub?: string;
  disabled?: boolean;
  onSelect?: () => void;
  /** A slider 0..1 (`value` reads it, `change` sets it) or a toggle. */
  slider?: { value: () => number; change: (v: number) => void; step?: number };
  toggle?: { value: () => boolean; change: (v: boolean) => void };
}

export interface ScreenSpec {
  /** 'side': left column over the live scene; 'center': full dim, centered. */
  layout: 'side' | 'center';
  title?: string;
  tagline?: string;
  heading?: string;
  /** Free text block (end card lines, controls). HTML is built from trusted strings only. */
  body?: HTMLElement;
  items: MenuItem[];
  /** Esc / back. */
  onBack?: () => void;
  /** Keep the scene bright (main menu) or dim it (pause, end). */
  scrim?: 'side' | 'full';
  /** Small line at the bottom centre (the main menu's credit). */
  footer?: HTMLElement;
}

type UiSound = (kind: 'move' | 'select' | 'back') => void;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class Menus {
  readonly root: HTMLDivElement;
  private current: { node: HTMLDivElement; spec: ScreenSpec; rows: HTMLDivElement[]; index: number } | null = null;
  private readonly hintLayer: HTMLDivElement;
  private readonly hintNodes = new Map<string, HTMLDivElement>();
  private readonly prompt: HTMLDivElement;
  private readonly sound: UiSound;

  constructor(sound: UiSound) {
    this.sound = sound;
    this.root = el('div');
    this.root.id = 'ui';
    this.hintLayer = el('div', 'hints');
    this.root.appendChild(this.hintLayer);
    this.prompt = el('div', 'screen');
    const center = el('div', 'center');
    center.appendChild(el('div', 'prompt', 'Press any key'));
    center.appendChild(el('div', 'note', 'Best with sound'));
    this.prompt.appendChild(center);
    this.root.appendChild(this.prompt);
    document.body.appendChild(this.root);
    window.addEventListener('keydown', this.onKey, true);
  }

  get isOpen(): boolean {
    return this.current !== null;
  }

  showPrompt(on: boolean): void {
    this.prompt.classList.toggle('shown', on);
  }

  /** Shows a screen (replacing any other), with an optional fade-in delay. */
  show(spec: ScreenSpec): void {
    this.hide();
    const node = el('div', 'screen');
    node.appendChild(el('div', spec.scrim === 'full' || spec.layout === 'center' ? 'scrim full' : 'scrim'));
    const box = el('div', spec.layout === 'center' ? 'center card' : 'column');
    if (spec.title) box.appendChild(el('h1', 'title', spec.title));
    if (spec.tagline) box.appendChild(el('div', 'tagline', spec.tagline));
    if (spec.heading) box.appendChild(el('h2', undefined, spec.heading));
    if (spec.body) box.appendChild(spec.body);
    const list = el('div', 'list');
    const rows = spec.items.map((item, i) => {
      const row = el('div', `item${item.sub ? ' slot' : ''}${item.disabled ? ' off' : ''}`);
      row.appendChild(el('span', 'label', item.label));
      if (item.sub) row.appendChild(el('span', 'sub', item.sub));
      if (item.slider) {
        const bar = el('span', 'bar');
        bar.appendChild(el('i'));
        row.appendChild(bar);
      }
      if (item.toggle) row.appendChild(el('span', 'value'));
      row.addEventListener('mouseenter', () => this.focus(i));
      row.addEventListener('click', (e) => {
        this.focus(i);
        if (item.slider) {
          const bar = row.querySelector('.bar') as HTMLElement;
          const r = bar.getBoundingClientRect();
          if (e.clientX >= r.left - 8) item.slider.change(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
          this.refresh();
        } else this.activate();
      });
      list.appendChild(row);
      return row;
    });
    box.appendChild(list);
    node.appendChild(box);
    if (spec.footer) {
      spec.footer.classList.add('footer');
      node.appendChild(spec.footer);
    }
    this.root.appendChild(node);
    const first = spec.items.findIndex((i) => !i.disabled);
    this.current = { node, spec, rows, index: Math.max(0, first) };
    this.refresh();
    requestAnimationFrame(() => node.classList.add('shown'));
  }

  hide(): void {
    const c = this.current;
    if (!c) return;
    this.current = null;
    c.node.classList.remove('shown');
    setTimeout(() => c.node.remove(), 650);
  }

  /** Control prompts over the game (positions 0..1 from the top left). */
  setHints(list: { id: string; keys: readonly string[]; label: string; x: number; y: number; alpha: number }[]): void {
    const seen = new Set<string>();
    for (const h of list) {
      seen.add(h.id);
      let node = this.hintNodes.get(h.id);
      if (!node) {
        node = el('div', h.keys.length ? 'hint' : 'hint notice');
        node.dataset.hint = h.id;
        if (h.keys.length) {
          const caps = el('div');
          for (const k of h.keys) caps.appendChild(el('span', 'cap', k));
          node.appendChild(caps);
        }
        node.appendChild(el('div', undefined, h.label));
        this.hintLayer.appendChild(node);
        this.hintNodes.set(h.id, node);
      }
      node.style.left = `${h.x * 100}%`;
      node.style.top = `${h.y * 100}%`;
      node.style.opacity = String(h.alpha);
    }
    for (const [id, node] of this.hintNodes) if (!seen.has(id)) node.style.opacity = '0';
  }

  private focus(i: number): void {
    const c = this.current;
    if (!c || c.spec.items[i]?.disabled || c.index === i) return;
    c.index = i;
    this.sound('move');
    this.refresh();
  }

  private move(dir: number): void {
    const c = this.current;
    if (!c) return;
    const n = c.spec.items.length;
    for (let k = 1; k <= n; k++) {
      const i = (c.index + dir * k + n) % n;
      if (!c.spec.items[i]!.disabled) {
        this.focus(i);
        return;
      }
    }
  }

  private activate(): void {
    const c = this.current;
    const item = c?.spec.items[c.index];
    if (!item || item.disabled) return;
    if (item.toggle) {
      item.toggle.change(!item.toggle.value());
      this.sound('select');
      this.refresh();
      return;
    }
    if (item.slider) return;
    this.sound('select');
    item.onSelect?.();
  }

  private adjust(dir: number): void {
    const c = this.current;
    const item = c?.spec.items[c.index];
    if (!item) return;
    if (item.slider) {
      const step = item.slider.step ?? 0.1;
      item.slider.change(Math.min(1, Math.max(0, Math.round((item.slider.value() + dir * step) * 100) / 100)));
      this.sound('move');
      this.refresh();
    } else if (item.toggle) this.activate();
  }

  private refresh(): void {
    const c = this.current;
    if (!c) return;
    c.rows.forEach((row, i) => {
      const item = c.spec.items[i]!;
      row.classList.toggle('on', i === c.index && !item.disabled);
      if (item.slider) (row.querySelector('.bar i') as HTMLElement).style.width = `${item.slider.value() * 100}%`;
      if (item.toggle) (row.querySelector('.value') as HTMLElement).textContent = item.toggle.value() ? 'On' : 'Off';
    });
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.current || e.repeat && !['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) return;
    const k = e.code;
    let handled = true;
    if (k === 'ArrowUp' || k === 'KeyW') this.move(-1);
    else if (k === 'ArrowDown' || k === 'KeyS') this.move(1);
    else if (k === 'ArrowLeft' || k === 'KeyA') this.adjust(-1);
    else if (k === 'ArrowRight' || k === 'KeyD') this.adjust(1);
    else if (k === 'Enter' || k === 'Space' || k === 'KeyE') this.activate();
    else if (k === 'Escape' || k === 'Backspace') {
      if (this.current.spec.onBack) {
        this.sound('back');
        this.current.spec.onBack();
      }
    } else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation(); // menus own the keys: the game never sees them
    }
  };
}
