# Teampling Frontend

팀플링 웹 프론트엔드입니다. React 19 + Vite + TypeScript로 만들었고, 백엔드(Teampling/Backend_Main) API를 사용합니다.

## 로컬 실행

```bash
npm ci
npm run dev
```

- 개발 서버는 기본으로 http://localhost:5173 에서 열립니다.
- `/api` 요청은 Vite 프록시를 통해 백엔드로 전달됩니다. 기본 대상은 `http://127.0.0.1:8000`이며, 다른 주소를 쓰려면 `.env.example`을 참고해 `.env.local`에 `BACKEND_DEV_URL`을 설정하세요.
- 백엔드를 먼저 실행해 두어야 로그인 이후 화면이 동작합니다. 백엔드 실행 방법은 Backend_Main 저장소의 readme를 참고하세요.

## 검증

```bash
npm test        # node --test 기반 테스트
npm run build   # 타입 검사(tsc --noEmit) 후 프로덕션 빌드
npm run preview # 빌드 결과 미리보기
```

운영 서버 반영은 `Teampling/Deploy`의 중앙 CD가 main 푸시 뒤의 CI 성공을 확인해 처리합니다.

## 구조

- `src/app` — 앱 셸, 인증, 홈 대시보드, 라우팅
- `src/projects` — 프로젝트 목록·상세·멤버·자료·초대
- `src/tasks` — 할 일 보드·상세·검토
- `src/coordination` — 팀 작업 조정(먼저 끝낼 일, 도움과 인계)
- `src/chat`, `src/notices`, `src/notifications` — 채팅, 공지, 알림
- `src/revisions` — 수정 요청
- `src/submission` — 제출 계획·점검
- `src/api` — 백엔드 API 클라이언트
- `src/shared` — 공용 컴포넌트와 유틸
- `tests` — 화면 규칙과 UX 회귀를 검증하는 테스트
