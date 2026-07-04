import type { ITheme } from '@xterm/xterm'
import type { ThemeName, ThreadHue } from '../../shared/types'

export const termFontFamily = `'JetBrains Mono Variable', 'SF Mono', Menlo, monospace`

export const hueOrder: ThreadHue[] = ['brass', 'sage', 'sky', 'rose', 'mauve', 'sea']

export const threadHues: Record<ThreadHue, string> = {
  brass: '#D3A95C',
  sage: '#A3BE8A',
  sky: '#89A9C9',
  rose: '#D98A80',
  mauve: '#BD93BD',
  sea: '#8CBFB4'
}

/** darker variants for the light theme so hues keep contrast on paper */
export const threadHuesDawn: Record<ThreadHue, string> = {
  brass: '#A0762B',
  sage: '#5F7D43',
  sky: '#46698C',
  rose: '#B05A50',
  mauve: '#8A5E8C',
  sea: '#3E7D72'
}

export function hueFor(hue: ThreadHue, theme: ThemeName): string {
  return theme === 'dawn' ? threadHuesDawn[hue] : threadHues[hue]
}

const dusk: ITheme = {
  background: '#100F0D',
  foreground: '#DDD8CD',
  cursor: '#D3A95C',
  cursorAccent: '#100F0D',
  selectionBackground: '#D3A95C3D',
  selectionInactiveBackground: '#D3A95C24',
  black: '#26231F',
  red: '#E0756A',
  green: '#A3BE8A',
  yellow: '#D9B36B',
  blue: '#89A9C9',
  magenta: '#BD93BD',
  cyan: '#8CBFB4',
  white: '#CFC9BE',
  brightBlack: '#5F5B52',
  brightRed: '#EC8B80',
  brightGreen: '#B5D09B',
  brightYellow: '#E6C687',
  brightBlue: '#9FBEDD',
  brightMagenta: '#CFA6CF',
  brightCyan: '#A3D4C9',
  brightWhite: '#EBE7DE'
}

const dawn: ITheme = {
  background: '#FBF9F3',
  foreground: '#3A362E',
  cursor: '#A0762B',
  cursorAccent: '#FBF9F3',
  selectionBackground: '#A0762B33',
  selectionInactiveBackground: '#A0762B1F',
  black: '#57524A',
  red: '#B04A3C',
  green: '#5F7D43',
  yellow: '#96702A',
  blue: '#46698C',
  magenta: '#8A5E8C',
  cyan: '#3E7D72',
  white: '#B8B2A6',
  brightBlack: '#8F8A7E',
  brightRed: '#C9604F',
  brightGreen: '#6F9251',
  brightYellow: '#AD8335',
  brightBlue: '#587EA6',
  brightMagenta: '#A172A3',
  brightCyan: '#4E9385',
  brightWhite: '#3A362E'
}

export function xtermTheme(name: ThemeName): ITheme {
  return name === 'dawn' ? dawn : dusk
}

/** CSS color for an xterm palette index above the themed 16 (256-color set). */
export function xterm256(idx: number): string {
  if (idx < 16) return `var(--ansi-${idx})` // themed via tokens.css
  if (idx < 232) {
    const v = idx - 16
    const step = (n: number): number => (n === 0 ? 0 : 55 + n * 40)
    const r = step(Math.floor(v / 36))
    const g = step(Math.floor((v % 36) / 6))
    const b = step(v % 6)
    return `rgb(${r},${g},${b})`
  }
  const gray = 8 + (idx - 232) * 10
  return `rgb(${gray},${gray},${gray})`
}
