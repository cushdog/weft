// Art-directed fixtures for design QA screenshots (WEFT_DEMO=1).
// Never touches persisted state — main's store writes are disabled in demo mode.

import type { PersistedState, Settings } from '../../shared/types'
import { defaultSettings } from '../../shared/types'

const R = '\x1b[0m'
const dim = (s: string): string => `\x1b[2m${s}${R}`
const bold = (s: string): string => `\x1b[1m${s}${R}`
const red = (s: string): string => `\x1b[31m${s}${R}`
const green = (s: string): string => `\x1b[32m${s}${R}`
const yellow = (s: string): string => `\x1b[33m${s}${R}`
const blue = (s: string): string => `\x1b[34m${s}${R}`
const magenta = (s: string): string => `\x1b[35m${s}${R}`
const cyan = (s: string): string => `\x1b[36m${s}${R}`

const prompt = (cwd: string): string => `${dim(cwd)} ${yellow('❯')} `

function lines(rows: string[]): string {
  return rows.join('\r\n') + '\r\n'
}

const transcripts: Record<string, string> = {
  'd-test': lines([
    prompt('~/dev/shop') + 'npx vitest run checkout',
    '',
    ` ${green('✓')} src/checkout/promo.test.ts ${dim('(9 tests)')}`,
    ` ${green('✓')} src/checkout/tax.test.ts ${dim('(4 tests)')}`,
    ` ${green('✓')} src/checkout/PaymentSheet.test.tsx ${dim('(12 tests)')}`,
    '',
    ` ${bold(green('PASS'))}  ${bold('25 passed')} ${dim('(25)')} · 1.42s`,
    '',
    prompt('~/dev/shop') + 'git status -sb',
    cyan('## feat/payment-retry'),
    ` ${red('M')} src/checkout/PaymentSheet.tsx`,
    `${green('A')}  src/checkout/useIdempotencyKey.ts`,
    ''
  ]),
  'd-server': lines([
    prompt('~/dev/shop') + 'pnpm dev',
    '',
    `  ${bold(magenta('VITE'))} ${dim('v6.3.1')}  ready in ${bold('312')} ms`,
    '',
    `  ${green('➜')}  Local:   ${cyan('http://localhost:5173/')}`,
    `  ${green('➜')}  Network: ${dim('use --host to expose')}`,
    '',
    `${dim('12:04:11')} ${blue('[vite]')} hmr update ${dim('/src/checkout/PaymentSheet.tsx')}`,
    `${dim('12:04:11')} ${blue('[vite]')} hmr update ${dim('/src/checkout/useIdempotencyKey.ts')}`,
    ''
  ]),
  'd-agent': lines([
    `${yellow('✳')} ${bold('Claude Code')} ${dim('· ~/dev/shop · claude-fable-5')}`,
    '',
    `${bold('❯')} the payment sheet double-charges when a request times`,
    '  out — add an idempotency key and make the retry safe',
    '',
    `${dim('⏺')} I'll trace the charge path first.`,
    `${dim('⏺ Read')} src/checkout/PaymentSheet.tsx ${dim('· 210 lines')}`,
    `${dim('⏺ Read')} src/api/charge.ts ${dim('· 88 lines')}`,
    '',
    '  The timeout path re-submits without a key, so the server',
    '  cannot dedupe the retry. Plan:',
    `  ${dim('1.')} mint an idempotency key per checkout session`,
    `  ${dim('2.')} send it with every charge() attempt`,
    `  ${dim('3.')} retry timeouts with backoff, same key`,
    '',
    `${green('⏺ Write')} src/checkout/useIdempotencyKey.ts ${green('+38')}`,
    `${green('⏺ Edit')} src/checkout/PaymentSheet.tsx ${green('+12')} ${red('-4')}`,
    `${dim('⏺ Bash')} npx vitest run checkout ${dim('· 25 passed')}`,
    '',
    `${green('✓')} Done — timeouts now retry with the same key.`,
    '  Want the server-side dedupe hardened as well?',
    ''
  ]),
  'd-tf': lines([
    prompt('~/infra') + 'terraform plan -out=bake',
    '',
    dim('Refreshing state... 14/14'),
    '',
    `Plan: ${green('4 to add')}, ${yellow('1 to change')}, 0 to destroy.`,
    '',
    `${dim('Saved the plan to:')} bake`,
    ''
  ]),
  'd-logs': lines([
    prompt('~/infra') + 'kubectl logs -f bake-worker --tail=6',
    `${dim('14:02:11')} ${green('INFO')}  worker: image bake queued ${dim('(sha 41c9f2)')}`,
    `${dim('14:02:14')} ${green('INFO')}  layers: 12 cached · 3 to build`,
    `${dim('14:03:02')} ${yellow('WARN')}  apt mirror slow, retrying`,
    `${dim('14:04:40')} ${green('INFO')}  bake complete in 2m38s`,
    ''
  ])
}

export function demoTranscript(tabId: string): string | null {
  return transcripts[tabId] ?? null
}

export function demoState(home: string): PersistedState {
  return {
    version: 1,
    threads: [
      {
        id: 'th-checkout',
        name: 'checkout flow',
        hue: 'sage',
        cwd: home,
        activeTabId: 'd-test',
        pinnedTabId: 'd-agent',
        splitOn: true,
        splitRatio: 0.52,
        collapsed: false,
        tabs: [
          { id: 'd-agent', kind: 'agent', title: 'claude', userTitled: true, cwd: home, composerOn: true },
          { id: 'd-test', kind: 'shell', title: 'vitest', userTitled: true, cwd: home, composerOn: true },
          { id: 'd-server', kind: 'shell', title: 'dev server', userTitled: true, cwd: home, composerOn: true }
        ]
      },
      {
        id: 'th-infra',
        name: 'infra bake',
        hue: 'sky',
        cwd: home,
        activeTabId: 'd-tf',
        pinnedTabId: null,
        splitOn: false,
        splitRatio: 0.5,
        collapsed: false,
        tabs: [
          { id: 'd-tf', kind: 'shell', title: 'terraform', userTitled: true, cwd: home, composerOn: true },
          { id: 'd-logs', kind: 'shell', title: 'logs', userTitled: true, cwd: home, composerOn: true }
        ]
      },
      {
        id: 'th-scratch',
        name: 'scratch',
        hue: 'mauve',
        cwd: home,
        activeTabId: 'd-scratch',
        pinnedTabId: null,
        splitOn: false,
        splitRatio: 0.5,
        collapsed: true,
        tabs: [{ id: 'd-scratch', kind: 'shell', title: '~', userTitled: true, cwd: home, composerOn: true }]
      }
    ],
    activeThreadId: 'th-checkout',
    sidebarWidth: 248,
    sidebarOpen: true
  }
}

export function demoSettings(shotState: string): Settings {
  return {
    ...defaultSettings,
    welcomed: shotState !== 'welcome',
    theme: shotState === 'light' ? 'dawn' : 'dusk'
  }
}

export function demoHistory(): Record<string, string[]> {
  return {
    'th-checkout': [
      'pnpm dev',
      'npx vitest run checkout',
      'git status -sb',
      'git diff src/checkout/PaymentSheet.tsx',
      'npx vitest run checkout --coverage'
    ],
    'th-infra': ['terraform init', 'terraform plan -out=bake', 'kubectl logs -f bake-worker --tail=6']
  }
}
