import type {Recap} from '@/features/recap/api';

/* The share card: a 1080×1350 PNG (the 4:5 portrait most apps show uncropped), drawn in the browser. Navy board, gold
   numbers, the OA mark and the member's first name. Own numbers only: no rankings, nobody else's data (D14). */

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

const NAVY = '#070552';
const NAVY_2 = '#1c1a78';
const GOLD = '#f2c14e';
const DONE = '#8fd19e';
const WHITE = '#ffffff';
const MUTED = '#d3d4f0';
const LINE = 'rgba(255,255,255,.16)';
const FONT = '"Archivo Variable", "Segoe UI", system-ui, sans-serif';
const PAD = 96;

/** Draws the whole card onto a 1080×1350 canvas. `mark` is the OA mark image, or null if it didn't load. */
export function drawShareCard(canvas: HTMLCanvasElement, recap: Recap, mark: CanvasImageSource | null) {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const text = (value: string, x: number, y: number, size: number, weight: number, color: string, options: {condensed?: boolean; align?: CanvasTextAlign; maxWidth?: number} = {}) => {
    let fontSize = size;
    const setFont = () => {
      ctx.font = `${weight} ${fontSize}px ${FONT}`;
      if ('fontStretch' in ctx) ctx.fontStretch = options.condensed ? 'condensed' : 'normal';
    };
    setFont();
    while (options.maxWidth && fontSize > 24 && ctx.measureText(value).width > options.maxWidth) {
      fontSize -= 4;
      setFont();
    }
    ctx.fillStyle = color;
    ctx.textAlign = options.align ?? 'left';
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
  };

  // The board: OA navy easing toward royal, with the faint rank chevrons in the corner (as on the Progress scoreboard).
  const background = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  background.addColorStop(0, NAVY);
  background.addColorStop(0.45, NAVY);
  background.addColorStop(1, NAVY_2);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(CARD_WIDTH - 520, 0);
  ctx.lineTo(CARD_WIDTH, 0);
  ctx.lineTo(CARD_WIDTH, 520);
  ctx.closePath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,.07)';
  ctx.lineWidth = 26;
  for (let offset = 0; offset < 1100; offset += 72) {
    ctx.beginPath();
    ctx.moveTo(CARD_WIDTH - 560 + offset, -40);
    ctx.lineTo(CARD_WIDTH + offset, 520);
    ctx.stroke();
  }
  ctx.restore();

  // Header: the mark, then who and when.
  if (mark) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PAD, PAD, 112, 112, 26);
    ctx.clip();
    ctx.drawImage(mark, PAD, PAD, 112, 112);
    ctx.restore();
  }
  const headerX = mark ? PAD + 140 : PAD;
  text('ONE ARMY POINTS', headerX, PAD + 46, 30, 700, MUTED);
  text(recap.semester.name, headerX, PAD + 98, 44, 750, GOLD, {condensed: true, maxWidth: CARD_WIDTH - headerX - PAD});

  const owner = recap.firstName ? `${recap.firstName}’s semester` : 'My semester';
  text(owner, PAD, 382, 124, 800, WHITE, {condensed: true, maxWidth: CARD_WIDTH - 2 * PAD});

  // The hero number: events attended.
  const heroWidth = text(String(recap.eventsAttended), PAD - 8, 668, 320, 800, GOLD, {condensed: true});
  text(recap.eventsAttended === 1 ? 'event' : 'events', PAD + heroWidth + 28, 578, 56, 700, WHITE);
  text('attended', PAD + heroWidth + 28, 646, 56, 700, WHITE);

  ctx.fillStyle = LINE;
  ctx.fillRect(PAD, 726, CARD_WIDTH - 2 * PAD, 2);

  // Three stats.
  const stats: Array<[string, string]> = [
    [recap.mandatoryPercent === null ? '–' : `${recap.mandatoryPercent}%`, 'mandatory meetings'],
    [String(recap.longestStreak), 'longest streak'],
    [`${recap.categoriesCompleted}/${recap.categories.length}`, 'categories done'],
  ];
  const column = (CARD_WIDTH - 2 * PAD) / 3;
  stats.forEach(([value, label], i) => {
    const x = PAD + i * column + (i > 0 ? 32 : 0);
    const width = column - (i > 0 ? 56 : 24);
    text(value, x, 852, 128, 800, WHITE, {condensed: true, maxWidth: width});
    text(label, x, 900, 28, 600, MUTED, {maxWidth: width});
    if (i > 0) {
      ctx.fillStyle = LINE;
      ctx.fillRect(PAD + i * column, 764, 2, 156);
    }
  });

  // Points per category: gold while earning, green once complete (done is green, never gold).
  recap.categories.forEach((category, i) => {
    const y = 1000 + i * 78;
    text(category.name, PAD, y, 34, 650, WHITE);
    text(`${category.earned} / ${category.required}${category.complete ? '  ✓' : ''}`, CARD_WIDTH - PAD, y, 34, 700, category.complete ? DONE : MUTED, {align: 'right'});
    const barWidth = CARD_WIDTH - 2 * PAD;
    const share = category.required ? Math.min(1, category.earned / category.required) : 1;
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.beginPath();
    ctx.roundRect(PAD, y + 18, barWidth, 14, 7);
    ctx.fill();
    if (share > 0) {
      ctx.fillStyle = category.complete ? DONE : GOLD;
      ctx.beginPath();
      ctx.roundRect(PAD, y + 18, Math.max(14, barWidth * share), 14, 7);
      ctx.fill();
    }
  });

  text('Showing up, together.', PAD, CARD_HEIGHT - PAD + 8, 30, 600, MUTED);
  ctx.fillStyle = GOLD;
  ctx.fillRect(CARD_WIDTH - PAD - 72, CARD_HEIGHT - PAD - 4, 72, 8);
}

/** Loads the font and the mark, draws the card and returns it as a PNG. */
export async function renderShareCard(recap: Recap): Promise<Blob> {
  await Promise.all([
    document.fonts?.load(`800 100px ${FONT}`).catch(() => undefined),
    document.fonts?.load(`600 30px ${FONT}`).catch(() => undefined),
  ]);
  const mark = new Image();
  mark.src = '/oa-mark.png';
  const loaded = await mark.decode().then(() => mark, () => null);
  const canvas = document.createElement('canvas');
  drawShareCard(canvas, recap, loaded);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The card could not be drawn.'))), 'image/png'));
}

/** "one-army-fall-2026-recap.png" */
export const shareCardFileName = (recap: Recap) =>
  `one-army-${recap.semester.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-recap.png`;
