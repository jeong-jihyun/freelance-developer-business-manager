/**
 * 경비 분류 추천: ① 학습(사용자가 고친 분류) → ② 키워드 규칙 → ③ Gemini AI(선택)
 * AI 에는 가맹점명만 보냅니다. 금액·날짜·카드번호는 보내지 않습니다.
 */
import { EXPENSE_CATEGORY_LABEL } from '../ledger'
import type { ExpenseCategory } from '../schema'
import { merchantKey } from './parse'

export type CategorySource = 'learned' | 'rule' | 'ai' | 'none'

/** 먼저 확인하는 예외 (일반 규칙과 겹치는 가맹점) */
const EXCEPTIONS: [ExpenseCategory, string[]][] = [
  ['meals', ['코레일유통', '스토리웨이']], // 역 안 매장(편의점·식음료) — '코레일' 교통 규칙보다 우선
  ['rent', ['공유오피스', '위워크', '패스트파이브', '스파크플러스']], // '오피스'(사무용품) 규칙보다 우선
]

/** 키워드 규칙 (소문자·공백 제거 후 포함 여부) */
const RULES: [ExpenseCategory, string[]][] = [
  [
    'software',
    ['aws', 'amazonwebservices', 'github', 'gitlab', 'google cloud', 'googlecloud', 'gcp', 'azure', 'microsoft', 'adobe', 'jetbrains', 'notion', 'slack', 'figma', 'openai', 'chatgpt', 'anthropic', 'claude', 'vercel', 'netlify', 'cloudflare', 'heroku', 'digitalocean', 'apple.com', 'icloud', 'dropbox', 'zoom', 'atlassian', 'jira', 'docker', 'npm', 'cursor', '가비아', '카페24', '네이버클라우드', 'ncloud', '호스팅', '도메인'],
  ],
  ['telecom', ['skt', 'sk텔레콤', 'kt', '케이티', 'lgu', 'lg유플러스', '유플러스', '알뜰폰', '통신', '인터넷', 'sk브로드밴드', '브로드밴드']],
  [
    'transport',
    ['택시', '카카오t', '카카오모빌리티', '티머니', '코레일', 'ktx', 'srt', '고속버스', '시외버스', 'kobus', '버스', '지하철', '터미널', '승차권', '철도', '주유', 'sk에너지', 'gs칼텍스', 's-oil', '에쓰오일', '현대오일뱅크', '주차', '하이패스', '도로공사', '쏘카', '그린카', '대한항공', '아시아나', '제주항공', '진에어', '티웨이'],
  ],
  [
    'meals',
    ['식당', '음식', '외식', '배달의민족', '배민', '요기요', '쿠팡이츠', '스타벅스', '커피', '카페', '다방', '투썸', '이디야', '메가커피', '컴포즈', '맥도날드', '버거킹', '롯데리아', '서브웨이', '김밥', '치킨', '닭집', '피자', '베이커리', '제과', '빵', '파리바게뜨', '뚜레쥬르', '한식', '중식', '일식', '분식', '반점', '국밥', '해장', '냉면', '칼국수', '짬뽕', '돈까스', '초밥', '라멘', '갈비', '고기', '삼겹', '막창', '곱창', '족발', '보쌈', '횟집', '떡볶이', '도시락', '레스토랑', '주점',
     // 편의점
     'gs25', '지에스25', '세븐일레븐', '씨유', 'cu', '이마트24', '미니스톱'],
  ],
  ['office', ['다이소', '오피스', '문구', '알파', '모닝글로리', '복사', '인쇄', '프린트', '토너', '잉크']],
  ['equipment', ['애플스토어', '삼성전자', '하이마트', '전자랜드', '컴퓨터', '노트북', '모니터', '키보드', '마우스', '다나와', '컴퓨존']],
  ['education', ['교보문고', '영풍문고', 'yes24', '예스24', '알라딘', '리디', '인프런', '패스트캠퍼스', '유데미', 'udemy', 'coursera', '클래스101', '노마드코더', '세미나', '컨퍼런스', '서점', '도서관', '에듀', '학원']],
  ['rent', ['공유오피스', '위워크', 'wework', '패스트파이브', '스파크플러스', '임대료', '관리비']],
  ['insurance', ['국민건강보험', '건강보험', '국민연금', '보험', '세무서', '국세', '지방세', '위택스', '공과금', '한전', '전기요금', '도시가스']],
  // 생활성 가맹점(업무 관련성 낮음) — '기타'로 두고 사용자가 등록 여부를 판단
  ['other', ['마트', '정육', '야채', '청과', '시장', '상회', '반찬', '수산', '약국', '의원', '병원', '치과', '한의원', '쿠팡', '쿠페이', '11번가', 'g마켓', '옥션', '무신사', '올리브영']],
]

const prep = (rules: [ExpenseCategory, string[]][]) => rules.map(([cat, words]) => [cat, words.map((w) => merchantKey(w))] as const)
const PREPARED = [...prep(EXCEPTIONS), ...prep(RULES)]

export function ruleCategory(merchant: string): ExpenseCategory | null {
  const k = merchantKey(merchant)
  if (!k) return null
  for (const [cat, words] of PREPARED) {
    // 짧은 영문 키워드(kt, cu 등)는 앞부분 일치만 인정해 오탐을 줄이고, 한글은 포함 여부로 판단
    if (words.some((w) => (w.length <= 3 && /^[a-z0-9]+$/.test(w) ? k.startsWith(w) : k.includes(w)))) return cat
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
/** 한 번 요청에 보낼 가맹점 수, 버튼 한 번에 처리할 최대 가맹점 수(무료 한도 보호) */
export const AI_BATCH = 80
export const AI_MAX_PER_RUN = 400

export async function aiCategorize(
  merchants: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<Record<string, ExpenseCategory>> {
  const all = [...new Set(merchants.map((m) => m.trim()).filter(Boolean))].slice(0, AI_MAX_PER_RUN)
  const out: Record<string, ExpenseCategory> = {}
  for (let i = 0; i < all.length; i += AI_BATCH) {
    Object.assign(out, await aiCategorizeBatch(all.slice(i, i + AI_BATCH)))
    onProgress?.(Math.min(i + AI_BATCH, all.length), all.length)
  }
  return out
}

async function aiCategorizeBatch(unique: string[]): Promise<Record<string, ExpenseCategory>> {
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
