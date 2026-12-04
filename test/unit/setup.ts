// 모의 Firestore 가 window 에 디버그용 저장소를 붙이므로 Node 에서도 window 를 제공
;(globalThis as unknown as { window: unknown }).window ??= globalThis
