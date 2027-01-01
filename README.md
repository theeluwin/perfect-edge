# Perfect Edge

[퍼펙트 엣지 플레이하기](https://theeluwin.github.io/perfect-edge/)
* [한국어](https://theeluwin.github.io/perfect-edge/ko/)
* [English](https://theeluwin.github.io/perfect-edge/en/)
* [日本語](https://theeluwin.github.io/perfect-edge/ja/)

키보드나 터치로 활주와 점프, 스핀을 직접 조작하는 3D 피겨 스케이팅 게임입니다.

음악에 맞춰 프로그램을 짜고, 경기에서 직접 연기하거나 리플레이를 영상으로 저장할 수 있습니다.

- **테스트**에서 과제에 도전합니다.
- **경기**에서 쇼트프로그램(SP)과 프리스케이팅(FS)을 연기합니다. **일반** 경기와 **시즌** 경기가 있습니다.
- **프로그램**에서 SP, FS, 그리고 갈라쇼(EX) 프로그램을 구성할 수 있습니다.
- **연습**에서는 기술표에서 원하는 동작을 고르고 입력 기록과 판정, 체력 증감을 확인합니다.

## 빌드와 실행

```sh
uv sync --locked
npm ci
npm run dev
```

- 개발 서버는 기본적으로 http://127.0.0.1:4173/ 에서 실행됩니다.
- `npm test`는 컨텐츠를 검증하고 [자동 테스트](test/README.md)를 실행합니다.
- `npm run build`는 `dist/`를 새로 만들고 언어별 HTML과 사이트맵, 로컬 리소스 경로, 음원 파일을 검사합니다.
- `npm run preview`로 빌드 결과를 확인합니다.
