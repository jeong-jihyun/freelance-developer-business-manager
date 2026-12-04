/** 데이터는 지웠지만 로그인 계정 삭제에 실패한 경우 */
export class PartialDeleteError extends Error {
  cause: unknown
  constructor(cause: unknown) {
    super('데이터는 모두 삭제했지만 로그인 계정 삭제에 실패했습니다. 다시 로그인한 뒤 계정 탈퇴를 한 번 더 진행해 주세요.')
    this.cause = cause
  }
}

