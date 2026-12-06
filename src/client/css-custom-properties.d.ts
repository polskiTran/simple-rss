import 'react'

declare module 'react' {
  interface CSSProperties {
    readonly '--strength'?: string
    readonly '--from'?: number
    readonly '--to'?: number
    readonly '--x-bone'?: string
  }
}
