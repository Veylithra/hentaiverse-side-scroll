# 핸버스 횡스크롤

HentaiVerse 전투 화면을 읽어 독립된 횡스크롤 관전 화면으로 그리는 Tampermonkey 사용자 스크립트입니다. [헨버스 전투 그래픽](https://github.com/Veylithra/hentaiverse-battle-graphics)의 횡스크롤 모드를 분리한 프로젝트이며, 전투 그래픽 스크립트 없이 단독으로 동작합니다.

## 현재 기능

- HentaiVerse 전투 페이지에 들어가면 메이플스토리·슬레이 더 스파이어 느낌의 전투 화면이 바로 열립니다. ✕ 또는 Esc로 닫으면 그 페이지에서만 닫히고, 오른쪽 위 `⚔ 횡스크롤` 버튼으로 다시 열 수 있습니다.
- 위쪽 바에 체력·마나·스피릿과 라운드, 우리 턴 여부를 표시합니다.
- 불법사(오른쪽을 바라봄)와 몬스터가 동굴 무대에 서고, 발밑에 체력바와 이름표가 붙습니다. 네임드는 금색 오라와 큰 크기로 구분합니다.
- 공격·스킬 시 메이플식 피해 숫자, 치명타 표시, 타격 섬광, "N차 공격" 리본, 처치 시 KILL! 연출을 보여 줍니다.
- 원래 JPX 조작부는 화면 아래에 붙어 있어 공격·스킬·아이템을 그대로 누를 수 있습니다. 스크립트가 게임 행동을 대신 실행하지는 않습니다.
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