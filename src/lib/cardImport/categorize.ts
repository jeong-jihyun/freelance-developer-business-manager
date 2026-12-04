/**
 * 경비 분류 추천: ① 학습(사용자가 고친 분류) → ② 키워드 규칙 → ③ Gemini AI(선택)
 * AI 에는 가맹점명만 보냅니다. 금액·날짜·카드번호는 보내지 않습니다.
 */
import { EXPENSE_CATEGORY_LABEL } from '../ledger'
import type { ExpenseCategory } from '../schema'
import { merchantKey } from './parse'

export type CategorySource = 'learned' | 'rule' | 'ai' | 'none'

/** 키워드 규칙 (소문자·공백 제거 후 포함 여부) */
const RULES: [ExpenseCategory, string[]][] = [
  [
    'software',
    ['aws', 'amazonwebservices', 'github', 'gitlab', 'google cloud', 'googlecloud', 'gcp', 'azure', 'microsoft', 'adobe', 'jetbrains', 'notion', 'slack', 'figma', 'openai', 'chatgpt', 'anthropic', 'claude', 'vercel', 'netlify', 'cloudflare', 'heroku', 'digitalocean', 'apple.com', 'icloud', 'dropbox', 'zoom', 'atlassian', 'jira', 'docker', 'npm', 'cursor', '가비아', '카페24', '네이버클라우드', 'ncloud', '호스팅', '도메인'],
  ],
  ['telecom', ['skt', 'sk텔레콤', 'kt', '케이티', 'lgu', 'lg유플러스', '유플러스', '알뜰폰', '통신', '인터넷', 'sk브로드밴드', '브로드밴드']],
  [
    'transport',
    ['택시', '카카오t', '카카오모빌리티', '티머니', '코레일', 'ktx', 'srt', '고속버스', '버스', '지하철', '주유', 'sk에너지', 'gs칼텍스', 's-oil', '에쓰오일', '현대오일뱅크', '주차', '하이패스', '도로공사', '쏘카', '그린카', '대한항공', '아시아나', '제주항공', '진에어', '티웨이'],
  ],
  [
    'meals',
    ['식당', '음식', '배달의민족', '배민', '요기요', '쿠팡이츠', '스타벅스', '커피', '카페', '투썸', '이디야', '메가커피', '빽다방', '맥도날드', '버거킹', '롯데리아', '김밥', '치킨', '피자', '베이커리', '파리바게뜨', '뚜레쥬르', '한식', '중식', '일식', '분식', '레스토랑', '주점'],
  ],
  ['office', ['다이소', '오피스', '문구', '알파', '모닝글로리', '복사', '인쇄', '프린트', '토너', '잉크']],
  ['equipment', ['애플스토어', '삼성전자', '하이마트', '전자랜드', '컴퓨터', '노트북', '모니터', '키보드', '마우스', '다나와', '컴퓨존']],
  ['education', ['교보문고', '영풍문고', 'yes24', '예스24', '알라딘', '리디', '인프런', '패스트캠퍼스', '유데미', 'udemy', 'coursera', '클래스101', '노마드코더', '세미나', '컨퍼런스', '서점']],
  ['rent', ['공유오피스', '위워크', 'wework', '패스트파이브', '스파크플러스', '임대료', '관리비']],
  ['insurance', ['국민건강보험', '건강보험', '국민연금', '보험', '세무서', '국세', '지방세', '위택스', '공과금', '한전', '전기요금', '도시가스']],
]

const PREPARED = RULES.map(([cat, words]) => [cat, words.map((w) => merchantKey(w))] as const)

export function ruleCategory(merchant: string): ExpenseCategory | null {
  const k = merchantKey(merchant)
  if (!k) return null
  for (const [cat, words] of PREPARED) {
    // 짧은 영문 키워드(kt 등)는 앞부분 일치만 인정해 오탐을 줄임
    if (words.some((w) => (w.length <= 3 ? k.startsWith(w) : k.includes(w)))) return cat
  }
  return null
}

export type Suggestion = { category: ExpenseCategory | null; source: CategorySource }

export function suggestCategory(merchant: string, learned: Record<string, ExpenseCategory>): Suggestion {
  const k = merchantKey(merchant)
  if (k && learned[k]) return { category: learned[k], source: 'learned' }
  const r = ruleCategory(merchant)
  if (r) return { category: r, source: 'rule' }
  return { category: null, source: 'none' }
}

const CATEGORY_KEYS = Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]

/**
 * Gemini 로 가맹점명 분류 (Firebase AI Logic, Gemini Developer API)
 * 결과는 추천값이며 사용자가 검토 화면에서 확인·수정합니다.
 */
export async function aiCategorize(merchants: string[]): Promise<Record<string, ExpenseCategory>> {
  const unique = [...new Set(merchants.map((m) => m.trim()).filter(Boolean))].slice(0, 80)
  if (!unique.length) return {}
  const [{ getAI, getGenerativeModel, GoogleAIBackend, Schema }, { getFirebaseApp }] = await Promise.all([
    import('firebase/ai'),
    import('../firebase'),
  ])
  const app = getFirebaseApp()
  if (!app) throw new Error('Firebase 설정이 없습니다.')
  const ai = getAI(app, { backend: new GoogleAIBackend() })
  const model = getGenerativeModel(ai, {
    model: import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.5-flash-lite',
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: Schema.array({
        items: Schema.object({
          properties: {
            merchant: Schema.string(),
            category: Schema.enumString({ enum: CATEGORY_KEYS }),
          },
        }),
      }),
      temperature: 0,
    },
  })
  const guide = CATEGORY_KEYS.map((k) => `${k}: ${EXPENSE_CATEGORY_LABEL[k]}`).join('\n')
  const prompt = `한국 IT 프리랜서 개발자의 사업용 카드 가맹점명을 경비 분류로 나눠 주세요.
분류(키: 설명):
${guide}
모르겠으면 other. 입력 가맹점명을 그대로 merchant 에 넣으세요.
가맹점명 목록:
${unique.map((m) => `- ${m}`).join('\n')}`
  const res = await model.generateContent(prompt)
  const parsed = JSON.parse(res.response.text()) as { merchant: string; category: string }[]
  const out: Record<string, ExpenseCategory> = {}
  for (const x of parsed) {
    if (CATEGORY_KEYS.includes(x.category as ExpenseCategory)) out[merchantKey(x.merchant)] = x.category as ExpenseCategory
  }
  return out
}

/** AI 오류를 사용자 문구로 */
export function describeAiError(e: unknown): string {
  const msg = String((e as { message?: string })?.message ?? e)
  if (/api-not-enabled|not been used|disabled|SERVICE_DISABLED|firebasevertexai|firebaseml|AI Logic/i.test(msg))
    return 'Gemini 가 아직 켜져 있지 않습니다. Firebase 콘솔에서 AI Logic 을 설정해 주세요. (규칙 분류 결과는 그대로 사용할 수 있습니다)'
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(msg)) return 'AI 무료 사용 한도를 넘었습니다. 잠시 후 다시 시도해 주세요.'
  if (/network|fetch/i.test(msg)) return '네트워크 오류로 AI 분류에 실패했습니다.'
  return 'AI 분류에 실패했습니다. 규칙 분류 결과로 계속할 수 있습니다.'
}
