import type { Game } from '../game/game';

/**
 * Dev-only F3 panel: buttons that force each story and game system on, so they can be
 * tested without playing to them. Never part of the game proper (dev builds only).
 */
export class DebugPanel {
  private readonly el: HTMLDivElement;

  constructor(game: Game) {
    this.el = document.createElement('div');
    Object.assign(this.el.style, {
      position: 'fixed',
      top: '8px',
      right: '8px',
      display: 'none',
      flexDirection: 'column',
      gap: '4px',
      padding: '6px',
      background: 'rgba(11, 13, 16, 0.8)',
      font: '12px/1.3 ui-monospace, Consolas, monospace',
      zIndex: '20',
    } satisfies Partial<CSSStyleDeclaration>);
    const d = game.dev;
    const buttons: [string, () => void][] = [
      ['Light all spillway lamps', d.lightLamps],
      ['Reset lamps', d.resetLamps],
      ['Start far runners', d.startRunners],
      ['Show hints again', d.resetHints],
      ['Finish the zone (lift to the next)', d.finish],
      ['Zone 1: Intake Hall', () => d.zone(0)],
      ['Zone 2: Pump Galleries', () => d.zone(1)],
      ['Zone 3: Counterweight Shafts', () => d.zone(2)],
      ['Autosave now', d.autosave],
      ['Clear autosaves', d.clearSaves],
      ['Replay title sequence', d.replayIntro],
    ];
    for (const [label, fn] of buttons) {
      const b = document.createElement('button');
      b.textContent = label;
      Object.assign(b.style, { font: 'inherit', color: '#d4d9dc', background: '#1a1e23', border: '1px solid #3a4047', padding: '3px 8px', cursor: 'pointer', textAlign: 'left' });
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
      this.el.appendChild(b);
    }
    document.body.appendChild(this.el);
  }

  setVisible(on: boolean): void {
    this.el.style.display = on ? 'flex' : 'none';
  }
}
