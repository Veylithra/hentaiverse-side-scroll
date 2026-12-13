"""Package all locale userscripts with Korean instructions (standard-library only)."""
from pathlib import Path
import re,secrets,zipfile,shutil,os

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
SOURCE=next((ROOT/'src').glob('*.user.js'))
version=re.search(r'@version\s+(\S+)',SOURCE.read_text(encoding='utf-8-sig')).group(1)
card='Card-Battle' in SOURCE.name
title='헨버스 TCG 카드배틀' if card else '핸버스 횡스크롤'
program='HentaiVerse-Card-Battle' if card else 'HentaiVerse-Side-Scroll'
guide=f'''{title} {version} — 기능 및 사용법

기능
- 행동 버튼을 눌렀을 때 스킬·주문·아이템 목록이 전투 화면 뒤에 가리는 문제를 수정했습니다. JPX가 중단 사유를 알리면 주황색과 안내 문구로 표시합니다.
- Tampermonkey 스크립트 목록에 금발 도트 성녀 아이콘이 표시되도록 스크립트에 그림을 포함했습니다.
- 연속 공격의 로그와 체력 정보를 한 번에 처리하고 상단 몬스터 목록을 재사용합니다. 배경음 캐시를 정리하고 전투 그래픽과 함께 사용할 때 JPX 버튼의 입력 위치를 바로잡았습니다.
- 세 전투 스크립트를 함께 사용한다면 모두 최신 버전으로 업데이트하세요.
- HentaiVerse 전투를 {'카드배틀' if card else '횡스크롤'} 화면으로 표시합니다.
- 원래 전투 버튼, 대상 선택, JPX 연동, 직업 그림과 피해 숫자를 제공합니다.
{('- 캐릭터 스킬·치명타 컷인 0.7초, 네임드 WARNING 컷인 1초로 맞췄습니다.' if card else '- 네임드 컷인은 표시 0.7초 + 썸네일 이동/퇴장 0.3초로 총 1초입니다. 연속 등장 간격은 1초입니다. 별도 캐릭터 컷인은 없습니다.')}
- TCG의 속성별 폭발과 치명타 연출을 적용했습니다. 맞은 몬스터는 일반 타격에 45ms, 치명타에 90ms 멈칫한 뒤 뒤로 튕깁니다. 효과 그림은 횡스크롤 자체에 포함됩니다.
- 전투 화면을 닫거나 탭을 숨기면 재생 중이거나 로딩 중인 배경음악을 멈춥니다.
- JPX의 자동·수동 상태가 바뀌면 원형 버튼에 바로 반영합니다. 버튼을 누를 때 불필요한 전투 전체 갱신과 효과음 준비 작업을 줄였습니다.
- 네임드 초상화가 도착할 때 카드 전체를 다시 그리는 부담을 줄이고, 체력이 갱신돼도 현재 몬스터 카드로 이동하게 했습니다.
- 성속성 공격의 십자광을 타격 위치에 맞췄습니다. 기본 설정에서 금빛 기둥이 내려오고 빛의 날개가 펼쳐집니다. 치명타는 더 크고 길게 표시됩니다. 레어·엘리트 몬스터의 금색 이름표와 발밑 오라가 가려지던 문제를 고치고, 등급을 늦게 인식해도 반영하도록 했습니다. 캐릭터의 발끝과 그림자를 같은 바닥선에 맞추고 크기 변경과 화면 회전 뒤에도 접지를 유지합니다.
- 피격 효과와 주인공의 포션 회복 효과는 캐릭터와 화면 크기에 맞게 자동으로 조절됩니다.
- 전투 효과 그림은 브라우저가 한가할 때 준비합니다. 연타 중 불꽃과 파편은 한 캔버스에 그리며 라운드가 바뀌면 정리됩니다.
- 연타 피해 숫자를 타격 위치 위로 차례로 쌓아 보여 줍니다.
- 첫 타격음의 잔향을 미리 나눠 준비합니다. 준비 중에는 원음부터 재생합니다.
- 같은 대상의 연타 숫자 표시 예약은 최대 84ms까지만 늦춥니다. 혼합 속성 타격마다 해당 효과를 연결합니다.
- 같은 대상에 65ms 이내로 겹친 동일 속성 연출을 합칩니다. 각 타격의 피해 숫자와 콤보는 따로 처리합니다.
- 라운드 전환 시 이전 등장 예약·애니메이션·잔광과 입자를 정리합니다.
- 전체 화면 흰 번쩍임·흑백 반전·반복 점멸과 컷인 암전은 계속 끕니다.

설치 및 업데이트
1. ZIP을 폴더에 전부 풉니다.
2. Tampermonkey 또는 Violentmonkey가 설치된 브라우저에서 사용할 언어 하나를 선택합니다.
3. 해당 .user.js 파일을 브라우저에 열거나 확장 프로그램의 스크립트 편집기에 가져와 설치/업데이트합니다.
4. 같은 프로그램의 여러 언어판을 중복 설치하지 마세요. 기존 설치와 같은 언어를 업데이트하세요.
5. HentaiVerse 페이지를 새로고침합니다. 자동 업데이트는 스크립트의 GitHub updateURL을 사용합니다.
6. 인터넷이 연결된 상태에서 처음 HentaiVerse 페이지를 열면 파일을 받습니다. 업데이트 중에는 기존에 선택한 보관 범위를 유지합니다.

전투 조작
- 큰 원형 JPX 버튼으로 자동과 수동을 전환하고 ‘JPX 창’으로 원래 패널을 여닫습니다.
- ‘행동’을 누르면 불투명한 창에 여섯 명령이 표시됩니다. 공격을 누른 뒤 대상 몬스터를 선택합니다.
- JPX가 없는 경우 명령창이 기본으로 열립니다. 원래 전투에서 사용할 수 없는 버튼은 흐리게 표시됩니다.
- {'카드 등장 간격을 100ms로 줄이고 연타 숫자의 위치를 분산했습니다.' if card else '가로 화면에서는 좌우 정보창의 폭에 맞춰 몬스터 카드 줄의 폭을 조절합니다.'}

파일 다운로드 및 삭제
- {'TCG 전용 카드, 홀 배경, 배경음악과 효과음 6묶음(약 3.9MB)을 받습니다. 직업·몬스터 그림은 카드 묶음에 포함됩니다. 스파이크는 용족 카드로 표시합니다.' if card else '3개 스타일의 직업 그림, 몬스터, 맵과 소리 36묶음(약 10.5MB)을 받습니다.'}
- 처음부터 전투로 들어가면 파일이 도착하는 대로 화면에 표시합니다. 일반 페이지에서 다운로드를 마치면 전투 진입 시 저장된 파일을 바로 사용합니다.
- 전투 화면에서 톱니바퀴를 열고 리소스 관리에서 저장된 파일 수와 용량을 확인합니다. 용량은 묶음 크기를 기준으로 계산한 근삿값입니다.
- 설정창의 폭은 최대 500px입니다. {'리소스 관리' if card else '추가로 남길 항목'}를 열고 목록 위에서 마우스 휠이나 손가락으로 위아래로 스크롤합니다. 목록 바깥을 스크롤하면 설정창 전체가 이동합니다.
- {'맵과 효과음을' if card else '직업, 맵과 효과음을'} 고르고 ‘선택한 것만 남기기’를 두 번 누르면 나머지를 정리합니다. 맵과 효과음은 하나씩 남깁니다.
- ‘받은 파일 전체 삭제’를 3초 안에 두 번 누르면 해당 프로그램이 현재 사이트에 저장한 다운로드 파일을 지웁니다. 설정, 등록한 음성, 다른 프로그램의 파일은 유지합니다.
- 전체 삭제 후에는 새로고침해도 자동으로 받지 않습니다. ‘파일 다시 받기’를 누르면 기존 선택을 유지해 복구합니다. ‘초기화(전부 다시 받기)’를 두 번 누르면 선택 제한도 해제합니다.
- 다운로드에 실패하면 연결과 저장 공간을 확인한 뒤 ‘파일 다시 받기’를 누릅니다. 이미 저장되어 있고 내용이 같은 파일은 다시 받지 않습니다.
- 전투는 원래 게임 화면에서 진행됩니다. 두 프로그램을 같이 사용해도 자동으로 열리는 전투창은 하나입니다.

언어 파일
한국어: {program}.user.js
English: {program}.en.user.js
日本語: {program}.ja.user.js
简体中文: {program}.zh-CN.user.js
繁體中文: {program}.zh-TW.user.js
ZIP 안에서는 설치 스크립트 이름 앞에 한글 프로그램명이 붙습니다.

지원 범위
- Tampermonkey 또는 Violentmonkey와 IndexedDB를 사용할 수 있는 브라우저에서 동작합니다. 첫 다운로드에는 GitHub 원본 파일에 대한 접근이 필요합니다.
- 브라우저 프로필이나 사이트 주소가 바뀌면 저장소가 달라질 수 있습니다.
- 모의 전투에서 다운로드와 삭제를 확인했습니다. 실제 로그인 전투의 접속 속도는 환경마다 달라집니다.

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
if dest.is_dir() and not os.getenv("HVS_LOCAL_ONLY"):shutil.copy2(zpath,dest/zpath.name)
print(zpath, zpath.stat().st_size, 'bytes; ZIP CRC, 5 locales, UTF-8 filenames, guide BOM+CRLF: PASS')
