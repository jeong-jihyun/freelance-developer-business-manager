// 개발·테스트용 Firebase AI 모의: 가맹점명에 '렌탈'이 있으면 equipment, 나머지는 other
type Prop = Record<string, unknown>
export const getAI = () => ({})
export class GoogleAIBackend {}
export const Schema = {
  array: (x: Prop) => x,
  object: (x: Prop) => x,
  string: () => ({}),
  enumString: (x: Prop) => x,
}
export const getGenerativeModel = () => ({
  generateContent: async (prompt: string) => {
    const names = [...prompt.matchAll(/^- (.+)$/gm)].map((m) => m[1])
    const out = names.map((merchant) => ({ merchant, category: /렌탈/.test(merchant) ? 'equipment' : 'other' }))
    return { response: { text: () => JSON.stringify(out) } }
  },
})
