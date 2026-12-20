export interface TwistModifier {
  id: string;
  label: string;
  test: (normalizedWord: string) => boolean;
}

export const TWIST_MODIFIERS: TwistModifier[] = [
  {
    id: 'min6',
    label: '⚡ TWIST RULE: 6+ Letters Only!',
    test: (w) => w.replace(/[^a-z]/g, '').length >= 6
  },
  {
    id: 'noE',
    label: '⚡ TWIST RULE: No Letter "E"!',
    test: (w) => !w.includes('e')
  },
  {
    id: 'noA',
    label: '⚡ TWIST RULE: No Letter "A"!',
    test: (w) => !w.includes('a')
  },
  {
    id: 'max7',
    label: '⚡ TWIST RULE: Short & Rare (7 Letters Max)!',
    test: (w) => w.replace(/[^a-z]/g, '').length <= 7
  }
];
