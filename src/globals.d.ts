/** vite.config.ts define 으로 주입되는 빌드 시각 (KST) */
declare const __BUILD_TIME__: string

declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>
  export default classes
}
