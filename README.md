# 핸버스 횡스크롤

HentaiVerse 전투 화면을 읽어 독립된 횡스크롤 관전 화면으로 그리는 Tampermonkey 사용자 스크립트입니다. [헨버스 전투 그래픽](https://github.com/Veylithra/hentaiverse-battle-graphics)의 횡스크롤 모드를 분리한 프로젝트이며, 전투 그래픽 스크립트 없이 단독으로 동작합니다.

## 현재 기능

- HentaiVerse 전투 페이지에 들어가면 창 전체를 채우는 모바일 횡스크롤 게임식 전투 화면이 바로 열립니다. ✕ 또는 Esc로 닫으면 그 페이지에서만 닫히고, 오른쪽 위 `⚔ 횡스크롤` 버튼으로 다시 열 수 있습니다.
- 화면 구성: 왼쪽 위 프로필(체력·마나·스피릿), 가운데 위 랜덤 인카운터 남은 시간, 가운데 아래 스태미나와 라운드, 왼쪽 아래 퀵바, 오른쪽 아래 행동 버튼(공격·스킬·아이템·스피릿·방어·집중)과 둥근 JPX 버튼. 세로 화면에서는 위가 전투, 아래가 조작 영역입니다.
- 원래 핸버스 버튼을 그대로 씁니다: 행동 버튼·퀵바는 원래 버튼을 누르고, 몬스터를 누르면 그 몬스터를 대상으로 지정하며, 스킬·아이템 목록은 원래 메뉴가 화면 위로 떠오릅니다. 스크립트가 스스로 행동을 실행하지는 않습니다.
- JPX는 오른쪽 아래 둥근 버튼으로 펼치고 접으며, 수동/자동 버튼은 항상 크게 보여 줍니다.
- 몬스터는 하나씩 걸어 들어와 한 줄로 서고(체력 적은 네임드 > 네임드 > 체력 적은 일반 > 일반 순으로 앞·위), 가끔 점프하거나 불법사에게 돌진합니다. 부딪히면 몬스터는 튕겨 나가고 불법사는 붉게 번쩍입니다. 몬스터가 공격하면 그 몬스터가 돌진해 부딪히는 순간 피해가 표시됩니다.
- 불꽃 탄·폭발·치명타·콤보·KILL! 연출과 메이플스토리·테일즈위버 느낌을 참고해 직접 합성한 효과음.
- 결과창의 [전투 마치기]/[다음 라운드]는 핸버스의 원래 계속 버튼을 누릅니다.
- 몬스터 13종 스프라이트와 동굴 배경은 ComfyUI(SDXL)로 만들었습니다 (`assets/generated/`).

## 설치

1. Tampermonkey가 설치된 브라우저에서 [핸버스 횡스크롤 설치](https://raw.githubusercontent.com/Veylithra/hentaiverse-side-scroll/main/dist/HentaiVerse-Side-Scroll.user.js)를 열고 설치를 누릅니다. 새 버전이 올라오면 Tampermonkey가 자동으로 업데이트합니다.
2. HentaiVerse 페이지를 새로고침합니다.
3. 전투 화면에서 오른쪽 위 `횡스크롤` 버튼을 누릅니다.
4. 횡스크롤을 닫으면 JPX 조작부가 원래 자리로 돌아옵니다.

## 개발

`src/HentaiVerse-Side-Scroll.user.js`는 독립적인 HentaiVerse 연결과 오버레이를 관리합니다. 횡스크롤 UI는 `src/ui/` 아래 파일에서 편집합니다. 사용자 스크립트 안에는 UI, 고정 캐릭터, 몬스터 초상이 한 파일로 번들됩니다.

```powershell
node tools/build.cjs
powershell -ExecutionPolicy Bypass -File tools/package-release.ps1
```

## 파일

- `src/HentaiVerse-Side-Scroll.user.js`: 독립 사용자 스크립트 원본
- `src/ui/`: 전투 표시 화면 소스
- `assets/characters/fire-mage.png`: 사용자가 지정한 고정 불법사 그림
- `assets/monsters/`: 핸버스 전투 그래픽 프로젝트에서 추출한 내장 몬스터 초상 및 매핑
- `dist/`: 설치용 번들 및 배포 ZIP

몬스터 그림과 게임 관련 명칭은 HentaiVerse 전투 그래픽 프로젝트에서 재사용했습니다. 그 외 제3자 자료는 포함하지 않았습니다.