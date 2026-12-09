# 핸버스 횡스크롤

HentaiVerse 전투 화면을 읽어 독립된 횡스크롤 관전 화면으로 그리는 Tampermonkey 사용자 스크립트입니다. [헨버스 전투 그래픽](https://github.com/Veylithra/hentaiverse-battle-graphics)의 횡스크롤 모드를 분리한 프로젝트이며, 전투 그래픽 스크립트 없이 단독으로 동작합니다.

## 현재 기능

- 페이지에 표시되는 `횡스크롤` 버튼으로 전투 화면을 열고 닫습니다.
- 원본 JPX 조작부를 화면 위쪽에 잠시 옮겨 원래 전투 입력을 그대로 사용할 수 있습니다.
- 실제 몬스터 슬롯, 이름, 체력, 전투 로그를 핸버스 페이지에서 직접 읽습니다.
- 기존 전투 그래픽의 내장 몬스터 초상과 속성 몬스터 매핑을 자체 파일로 포함합니다.
- 프로젝트에 포함한 불법사 이미지를 플레이어 그림으로 고정합니다.
- 몬스터는 오른쪽에서 왼쪽을 향해 접근하고, 멀리서는 어둡고 가까워질수록 밝아집니다.
- 체력 50% 이하에서는 노란색, 30% 이하에서는 빨간색을 적용합니다.
- 타격·피격 모션, 피해 숫자, Web Audio 합성 효과음을 표시합니다. 효과음은 전투 화면의 스피커 버튼으로 끌 수 있습니다.

횡스크롤은 관전 표시입니다. 공격·스킬·아이템 입력은 원본 JPX 조작부가 처리하며 스크립트는 게임 행동을 대신 실행하지 않습니다.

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