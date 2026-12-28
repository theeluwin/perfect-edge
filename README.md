# Perfect Edge

피겨 스케이팅 경기를 직접 조작하고 프로그램을 구성해 여러 각도와 배속으로 분석하는 게임입니다.

## 빌드

```sh
uv sync --locked
npm ci
npm run dev
```

- 개발 서버는 기본적으로 http://127.0.0.1:4173/ 에서 실행됩니다.
- `npm test`는 YAML 검사 후 Node 테스트를 실행합니다.
- `npm run build`는 `dist/`를 새로 만듭니다.
- `npm run preview`로 빌드 결과를 확인합니다. 개발 서버가 실행 중이라면 `npm run preview -- --port 4174`를 사용합니다.
