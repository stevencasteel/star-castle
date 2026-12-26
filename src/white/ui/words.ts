// Words and minimal world-toned cues: title, one hint at a time, porcelain colour ring, place names, and edge rim.
// The points and the ending have files of their own.
import { keyName } from './options.ts';
import { PAD } from './pad.ts';
import { HOLLOWS, PLACE, tintAt, type Hollow, type World, type GameEvent } from '../model/index.ts';
import { DUEL, chiefIn, duelOf, HERE, thievesIn } from '../sim/index.ts';
import { computeDanger } from './danger.ts';
import { Ending } from './ending.ts';
import { Tags } from './tags.ts';
import { Purse, type Place } from './purse.ts';
import { Teacher, type Lesson } from './teach.ts';

const WOUNDS = ['It cracked!', 'It cracked again!'];

const SAME: Partial<Record<Lesson, string>> = {
  whirl: 'Whirl round the groove till you glow',
  fetch: 'Fetch your blade: six keep you up',
  spring: 'Roll onto the spring',
  strike: 'Its mouth is open: hit it now!',
  duel: 'Dash at it! Out of the ring it must go',
  charm: 'Roll over one charm: it is yours to keep',
};
const LINES: Record<'touch' | 'pad' | 'keys', () => Partial<Record<Lesson, string>>> = {
  touch: () => ({
    move: 'Drag on the left to move',
    shoot: 'Hold Shoot',
    catch: 'Hold Catch near a shot',
    throw: 'Let go to throw it back',
    dash: 'Tap Dash to knock a thief over',
    ram: 'Glowing! Tap Dash to ram',
    dive: 'Tap Dash up here to dive',
    respin: 'Run round it and round it. Give it your spin',
  }),
  pad: () => ({
    move: 'Left stick to move',
    shoot: PAD.nameOf('shoot') + '  Hold to shoot',
    catch: PAD.nameOf('hold') + '  Hold to catch',
    throw: 'Let go to throw it back',
    dash: PAD.nameOf('dash') + '  Dash into a thief',
    ram: 'Glowing!  ' + PAD.nameOf('dash') + '  Ram',
    dive: PAD.nameOf('dash') + '  Dive onto a thief',
    respin: 'Run round it and round it. Give it your spin',
  }),
  keys: () => ({
    move: ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'].map(keyName).join(' ') + '  Move',
    shoot: keyName('KeyC') + '  Hold to shoot',
    catch: keyName('KeyX') + '  Hold to catch',
    throw: 'Let go to throw it back',
    dash: keyName('KeyZ') + '  Dash into a thief',
    ram: 'Glowing!  ' + keyName('KeyZ') + '  Ram',
    dive: keyName('KeyZ') + '  Dive onto a thief',
    respin: 'Run round it and round it. Give it your spin',
  }),
};

function lineFor(lesson: Lesson): string {
  const { classList } = document.body;
  const hands = classList.contains('touch') ? 'touch' : classList.contains('pad') ? 'pad' : 'keys';
  return SAME[lesson] ?? LINES[hands]()[lesson]!;
}

/** What to do about a rival right now. */
function duelLine(world: World): string {
  const does = duelOf(world)?.does;
  if (does === 'aims' || does === 'leaps') return 'It is coming: step aside!';
  return does === 'spent' ? 'It totters! Dash at it!' : SAME.duel!;
}

export class Words {
  private readonly title: HTMLElement;
  private readonly hints: HTMLElement;
  private readonly drop: HTMLElement;
  private readonly ending: Ending;
  private readonly purse: Purse;
  private readonly tags: Tags;
  private readonly teacher = new Teacher();
  private readonly danger: HTMLElement;
  private last = '';
  private readonly place: HTMLElement;
  private readonly entered = new Set<string>();
  private placeUntil = 0;
  private hollow: Hollow | undefined;
  private readonly countries = new Set<number>();

  constructor(root: HTMLElement) {
    root.insertAdjacentHTML(
      'beforeend',
      `
      <div class="danger" aria-hidden="true"></div>
      <div class="hints" aria-hidden="true"></div>
      <div class="place" role="status"></div>
      <div class="drop" aria-label="Land colour"></div>`,
    );
    this.danger = root.querySelector<HTMLElement>('.danger')!;
    this.title = root.querySelector<HTMLElement>('.title')!;
    this.hints = root.querySelector<HTMLElement>('.hints')!;
    this.place = root.querySelector<HTMLElement>('.place')!;
    this.drop = root.querySelector<HTMLElement>('.drop')!;
    this.tags = new Tags(root);
    this.purse = new Purse(root);
    this.ending = new Ending(root);
  }

  /** Asked at the ending: your best here until now. */
  set judge(judge: Ending['judge']) {
    this.ending.judge = judge;
  }

  /** A new run: the names of the places come again, but what you have learnt you keep. */
  again(): void {
    this.purse.again();
    this.entered.clear();
    this.countries.clear();
    this.hollow = undefined;
    this.placeUntil = 0;
  }

  update(world: World, events: readonly GameEvent[], place: Place): void {
    const { phase, paint, top } = world;
    for (const event of events) {
      const { type, n } = event;
      if (HERE.calls) {
        const { big, sign, colour = '#8f4bf0' } = HERE.calls(world, event) ?? {};
        if (big) this.purse.title(big, colour);
        if (sign) {
          this.place.textContent = sign;
          this.place.style.setProperty('--fill', colour);
          this.placeUntil = world.phaseTime + 2.6;
        }
        continue;
      }
      if (type === 'hollow') {
        this.purse.title(HERE.sign?.(world)?.won ?? HOLLOWS[n!]!.name + ' is yours!', HOLLOWS[n!]!.colour);
        this.placeUntil = 0;
      }
      const rival = duelOf(world)?.rival.name;
      if (type === 'duel-ready') {
        this.place.textContent = n === DUEL.lives ? `${rival} wants a duel` : `${rival} · ${n} to go`;
        this.place.style.setProperty('--fill', '#ff8a1f');
        this.placeUntil = world.phaseTime + 2;
      }
      if (type === 'duel-won') this.purse.title(`${rival} is beaten!`, '#ff8a1f');
      if (type === 'boss-wound') this.purse.title((HERE.wounded ?? WOUNDS)[n! - 1]!, '#8f4bf0');
      if (type === 'boss-freed') this.purse.title(PLACE.creature + ' is free!', '#8f4bf0');
    }
    this.purse.update(world, events, place);
    this.tags.update(world, place);
    this.ending.update(world);
    const lesson = this.teacher.update(world, events);
    if (phase === 'play' && world.thrown < 0) {
      if (top.down < 0 && world.boss.mood !== 'freed') {
        let here: typeof this.hollow;
        const sign = HERE.sign?.(world);
        if (sign) here = { ...HOLLOWS[sign.which]!, name: sign.name };
        else if (top.y >= PLACE.wilds) for (const area of HOLLOWS) if (top.y <= area.entrance) here = area;
        if (this.hollow?.name !== here?.name) {
          this.hollow = here;
          this.drop.style.setProperty('--fill', here?.colour ?? 'transparent');
          if (here && !this.entered.has(here.name)) {
            this.entered.add(here.name);
            this.place.textContent = here.name;
            this.place.style.setProperty('--fill', here.colour);
            this.placeUntil = world.phaseTime + 2;
          }
        }
      }
      for (const event of events) {
        if ((event.type === 'foe-burst' || event.type === 'peak') && this.hollow) {
          const which = HOLLOWS.findIndex(({ x, y }) => x === this.hollow!.x && y === this.hollow!.y);
          const left = thievesIn(world, which);
          if (left) {
            this.place.textContent = `${chiefIn(world, which) ?? this.hollow.name} · ${left} to go`;
            this.placeUntil = world.phaseTime + 2.5;
          }
        }
        if (event.type !== 'bloom' || world.boss.mood === 'freed') continue;
        const country = Math.round(tintAt(event.x, event.y));
        if (this.countries.has(country)) continue;
        this.countries.add(country);
        this.drop.style.setProperty(
          '--country',
          ['#ff3b48', '#ffab0f', '#1fc75a', '#1496f5', '#8f4bf0'][country]!,
        );
        this.drop.classList.remove('pulse');
        void this.drop.offsetWidth;
        this.drop.classList.add('pulse');
      }
    }

    this.place.classList.toggle(
      'on',
      phase === 'play' &&
        world.thrown < 0 &&
        world.boss.mood !== 'freed' &&
        world.phaseTime < this.placeUntil,
    );
    if (lesson) {
      const text =
        (lesson === 'own' ? HERE.hint?.(world) : lesson === 'duel' ? duelLine(world) : lineFor(lesson)) ?? '';
      if (this.hints.textContent !== text) this.hints.textContent = text;
    }
    const edge = computeDanger(world);
    const dangerKey = `${edge.color}:${edge.left.toFixed(2)}:${edge.right.toFixed(2)}:${edge.top.toFixed(2)}:${edge.bottom.toFixed(2)}`;
    const now = `${phase} ${Math.floor(paint.share * 100)} ${lesson ?? ''} ${dangerKey}`;
    if (now === this.last) return;
    this.last = now;

    this.title.classList.toggle('on', phase === 'title');
    this.drop.classList.toggle('on', phase === 'play');
    document.body.classList.toggle('playing', phase === 'play');
    this.drop.style.setProperty('--share', String(Math.round(paint.share * 360)));

    this.hints.classList.toggle('on', lesson !== null);

    const hasDanger = Math.max(edge.left, edge.right, edge.top, edge.bottom) > 0.05;
    this.danger.classList.toggle('on', hasDanger);
    this.danger.style.setProperty('--danger-color', edge.color);
    this.danger.style.setProperty('--d-left', edge.left.toFixed(3));
    this.danger.style.setProperty('--d-right', edge.right.toFixed(3));
    this.danger.style.setProperty('--d-top', edge.top.toFixed(3));
    this.danger.style.setProperty('--d-bottom', edge.bottom.toFixed(3));
  }
}
