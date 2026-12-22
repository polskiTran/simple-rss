import 'react'

declare module 'react' {
  interface CSSProperties {
    readonly '--strength'?: string
    readonly '--x-bone'?: string
  }
}
