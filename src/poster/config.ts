/**
 * The Order of Worship poster, measured from the church's Canva design (3000 × 3000 px).
 * Every coordinate is in poster pixels; preview and export draw from these same numbers.
 */
export const POSTER = {
  size: 3000,
  /** Already darkened in the source image, so no overlay is drawn. */
  background: 'img/background.png',
  logo: {
    src: 'img/logo.png',
    // logo.png (990 × 830) has transparent padding; its visible mark sits at 2557–2858 × 2625–2848.
    x: 2547,
    y: 2609,
    width: 320,
    /** Text whose line box reaches into this band must end left of `clearX`. */
    top: 2600,
    clearX: 2520,
  },
  font: 'Lora',
  colors: {
    heading: '#f0b943',
    body: '#ffffff',
    date: '#ffffff',
    divider: '#a1a3a1',
  },
  heading: { text: 'ORDER OF WORSHIP', weight: 400, centerX: 1508, width: 2344, baseline: 474 },
  divider: { x0: 0, x1: 2079, y: 581.5, thickness: 12 },
  date: { weight: 700, size: 78, right: 2844, baseline: 605 },
  body: {
    weight: 400,
    size: 69.3,
    /** Baseline-to-baseline distance at the design size. */
    lineHeight: 86.3,
    left: 318,
    bulletCenterX: 385,
    bulletRadius: 10.5,
    bulletTextX: 435,
    /** Wrapped continuation lines of a labelled item start this far in (× font size). */
    hangingIndent: 0.8,
    firstBaseline: 767,
    right: 2700,
    bottom: 2885,
    /** Below this the text is still drawn in full, but flagged as hard to read. */
    readableSize: 58,
    minSize: 40,
  },
} as const

export const posterFont = (weight: number, size: number) => `${weight} ${size}px ${POSTER.font}`
