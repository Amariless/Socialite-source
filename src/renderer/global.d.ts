/// <reference types="vite/client" />
import type { SocialiteApi } from '../preload/index'

declare global {
  interface Window {
    socialite: SocialiteApi
  }
}

export {}
