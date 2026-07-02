/// <reference types="vite/client" />

import type { WeftApi } from '../../shared/types'

declare global {
  interface Window {
    weft: WeftApi
  }
}

export {}
