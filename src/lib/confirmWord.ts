/** 확인 입력 비교: 한글 정규화(NFC)·공백 차이를 무시 */
export const sameWord = (value: string, word: string) =>
  value.normalize('NFC').replace(/\s/g, '') === word.normalize('NFC').replace(/\s/g, '')
