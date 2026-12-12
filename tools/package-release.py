"""Package all locale userscripts with Korean instructions (standard-library only)."""
from pathlib import Path
import re,secrets,zipfile,shutil

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
SOURCE=next((ROOT/'src').glob('*.user.js'))
version=re.search(r'@version\s+(\S+)',SOURCE.read_text(encoding='utf-8-sig')).group(1)
card='Card-Battle' in SOURCE.name
title='헨버스 TCG 카드배틀' if card else '핸버스 횡스크롤'
program='HentaiVerse-Card-Battle' if card else 'HentaiVerse-Side-Scroll'
guide=f'''{title} {version} — 기능 및 사용법

기능
- HentaiVerse 전투를 {'카드배틀' if card else '횡스크롤'} 화면으로 표시합니다.
- 원래 전투 버튼, 대상 선택, JPX 연동, 직업 그림과 피해 숫자를 제공합니다.
- 라운드가 바뀌면 이전 카드/몬스터의 등장 대기열·예약 작업·애니메이션을 정리합니다.
- JPX 버튼을 배치하는 스타일 변경이 전투 갱신을 끝없이 다시 예약하던 문제를 수정합니다.
- JPX 정보와 라운드를 찾을 때 오래된 전투 로그를 건너뛰어 장기 전투의 탐색 비용을 줄입니다.
{('- 컷인의 띠·속도선 이동과 그림자를 가볍게 처리하고, 지난 라운드의 카드·WARNING 컷인 예약을 정리합니다.' if card else '- 이전 라운드의 네임드 컷인을 취소합니다. 보상 알림은 최대 5개씩 표시하며 대기 중 시각 알림은 최근 40개로 제한합니다. 실제 보상과 원래 전투 로그에는 영향을 주지 않습니다.')}
- 약하게 복원한 타격 동작·피해 숫자·입자·효과음·짧은 흔들림은 유지합니다.
- 전체 화면 흰 번쩍임·흑백 반전·반복 점멸과 컷인 암전은 계속 끕니다.

설치 및 업데이트
1. ZIP을 폴더에 전부 풉니다.
2. Tampermonkey 또는 Violentmonkey가 설치된 브라우저에서 사용할 언어 하나를 선택합니다.
3. 해당 .user.js 파일을 브라우저에 열거나 확장 프로그램의 스크립트 편집기에 가져와 설치/업데이트합니다.
4. 같은 프로그램의 여러 언어판을 중복 설치하지 마세요. 기존 설치와 같은 언어를 업데이트하세요.
5. HentaiVerse 페이지를 새로고침합니다. 자동 업데이트는 스크립트의 GitHub updateURL을 사용합니다.
6. 처음 필요한 그림·음악 묶음은 GitHub에서 받아 브라우저에 저장하므로 첫 실행은 인터넷 연결이 필요합니다.

언어 파일
한국어: {program}.user.js
English: {program}.en.user.js
日本語: {program}.ja.user.js
简体中文: {program}.zh-CN.user.js
繁體中文: {program}.zh-TW.user.js
ZIP 안에서는 모든 파일 이름 앞에 한글 프로그램명이 붙습니다.

지원 및 검증 범위
- 한국어 메인 원본과 저장소 번역표에서 5개 언어판을 생성했습니다.
- 3가지 연출 강도와 7가지 속성에서 대상 주변 효과의 크기·밝기 제한과 전체 화면 점멸 차단을 코드 실행 검사했습니다.
- 설치 파일 5개와 그 안의 iframe 스크립트 문법, 언어 및 버전을 검사했습니다.
- 별도 헤드리스 브라우저에서 실제 그림과 100회 빠른 라운드 전환, 3만 줄 로그, 컷인·보상 알림을 검사했습니다.
{('- CPU를 4배 느리게 제한한 테스트에서 첫 WARNING 컷인의 순간 지연이 관측됐습니다. 기기별 첫 그래픽 준비 비용까지 완전히 없앤 것은 아닙니다.' if card else '- 네임드 컷인이 끝난 뒤 관련 DOM과 애니메이션이 제거되는지 검사했습니다.')}
- 실제 로그인 전투 화면에서의 장시간 사용은 이번 작업에서 확인하지 않았습니다.
- 설치 후 다른 유저스크립트의 효과가 겹치는 경우에는 해당 스크립트도 확인해 주세요.

소스와 업데이트
https://github.com/Veylithra/{'hentaiverse-card-battle' if card else 'hentaiverse-side-scroll'}
이 ZIP에는 외부 브라우저 확장 프로그램이나 별도 런타임을 포함하지 않습니다.
첫 미리보기 이미지는 의뢰자가 제공한 이미지입니다.
'''
guide_path=DIST/'기능 및 사용법.txt'
guide_path.write_bytes(b'\xef\xbb\xbf'+guide.replace('\n','\r\n').encode('utf-8'))
zpath=DIST/f'{title} {version} 배포.zip'
icon=Path('C:/Users/ansgy/OneDrive/Desktop/핸버스 관련/이미지/hentaiverse.png')
with zipfile.ZipFile(zpath,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    if icon.is_file():z.write(icon,'0.'+str(secrets.randbelow(90_000_000)+10_000_000)+'.png')
    for suffix in ['', '.en','.ja','.zh-CN','.zh-TW']:
        file=DIST/(program+suffix+'.user.js')
        z.write(file,title+' - '+file.name)
    z.write(guide_path,guide_path.name)
    for name in ['LICENSE','LICENSE.txt','LICENSE.md','NOTICE']:
        if (ROOT/name).is_file():z.write(ROOT/name,name)
with zipfile.ZipFile(zpath) as z:
    assert z.testzip() is None
    assert re.fullmatch(r'0\.\d{8}\.png',z.namelist()[0])
    assert len([n for n in z.namelist() if n.endswith('.user.js')])==5
    b=z.read('기능 및 사용법.txt')
    assert b.startswith(b'\xef\xbb\xbf') and b'\n' not in b.replace(b'\r\n',b'')
    for n in z.namelist():
        if any(ord(c)>127 for c in n):assert z.getinfo(n).flag_bits&0x800
dest=Path('D:/00/다운로드/프로그램')
if dest.is_dir():shutil.copy2(zpath,dest/zpath.name)
print(zpath, zpath.stat().st_size, 'bytes; ZIP CRC, 5 locales, UTF-8 filenames, guide BOM+CRLF: PASS')
