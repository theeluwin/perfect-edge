# 테스트

[개발 환경 설정](../README.md)을 마친 뒤 저장소 루트에서 `npm test`를 실행합니다. YAML을 검증하고 생성 모듈을 갱신한 뒤 모든 `*.test.mjs`를 실행합니다.

일부만 확인할 때는 최초 실행 시와 YAML 변경 후에 `node scripts/content.mjs`를 먼저 실행합니다.

```sh
node --test "test/plush/*.test.mjs"
node --test test/content/locales.test.mjs
```

| 폴더 | 검증 범위 |
| --- | --- |
| `simulation` | 입력, 기술 실행, 활주 궤적과 자원 소모 |
| `judging` | 물리, 경기 규칙, 기술점과 구성점, 판정표 |
| `program` | 프로그램 구성, SP·FS·EX 샘플, 저장과 리플레이 |
| `editor` | 편집 화면, 기술 삽입과 순서 변경 |
| `interface` | 조작 설정, 도움말, 훈련, 기록과 재생 화면 |
| `motion` | 자세 전환, 관절 간격과 블레이드 접촉 |
| `rendering` | 선수 외형, 카메라, 갈라쇼 조명과 빙판, 경기 종료 장면과 영상 출력 |
| `audio` | 음악 재생, 효과음과 음량 조절 |
| `badge` | 테스트 과제의 시범, 성공 판정과 진행 기록 |
| `plush` | 인형 도감, 획득 조건과 표시 |
| `content` | YAML 검증, 번역, 언어별 정적 페이지, 설정값과 모듈 로딩 |

새 테스트는 해당 폴더에 `이름.test.mjs`로 추가합니다. 공통 골격과 브라우저 모형 등은 `support/`에 둡니다.
