# Orbit Life

[English](README.md)

Orbit Life는 윈도우 바탕화면에 조용히 떠 있는 흑백 픽셀아트 데스크톱 동반 앱입니다. 가운데에는 픽셀 달이 있고, 기울어진 세 개의 궤도 고리를 따라 도구들이 돌며, 시계는 왼쪽 아래에 고정되어 있습니다.

![Orbit Life 실행 화면](docs/screenshot.png)

## 기능

- 디데이와 알람을 함께 보는 **시계와 미니 달력**
- 프리셋과 직접 입력을 지원하는 **타이머**
- 랩 기록이 있는 **스톱워치**
- 집중과 휴식 시간을 바꿀 수 있는 **뽀모도로**
- 폴더, 검색, 핀 고정, 휴지통, 서식 편집, 이미지 삽입, 내보내기를 지원하는 **메모**
- 메모 옆에 붙은 **할 일 목록**
- **트레이 상주**와 변경 가능한 전역 단축키
  - `Ctrl+Space`: Orbit Life 보이기/숨기기
  - `Ctrl+Shift+Space`: 빠른 메모 열기
- **한국어와 영어 화면**
- 위성 아이콘, 글자 크기, 궤도 움직임, 별똥별, 알림 소리, 항상 위에 표시, 윈도우 시작 시 자동 실행 설정
- 기기 안에만 저장되는 데이터, 자동 백업 세 개, JSON 백업 내보내기

Orbit Life는 계정이 필요 없고 메모를 서버로 보내지 않습니다. 윈도우에서는 두 빌드가 모두 `%APPDATA%\orbit-life\orbit-data.json` 파일을 함께 사용하므로, Electron판과 Tauri판을 오가도 메모와 설정이 그대로 이어집니다. 같은 폴더에는 최대 세 개의 백업 파일이 함께 유지됩니다.

## 다운로드: Electron판과 Tauri판

GitHub Releases에는 기능이 같은 윈도우 설치 파일 두 종류가 올라갑니다.

- **Tauri판** (`Orbit-Life-Tauri-...-x64-setup.exe`): 브라우저 엔진을 앱에 넣지 않고 윈도우의 WebView2를 사용하는 가벼운 빌드입니다.
- **Electron판** (`Orbit-Life-Electron-...-x64-setup.exe`): Chromium과 Node를 함께 담은 원래 빌드입니다.

두 빌드는 같은 `%APPDATA%\orbit-life\orbit-data.json` 파일을 읽고 씁니다. 평소에는 하나만 설치해서 써도 되고, 메모를 옮기지 않고 다른 빌드로 바꿔도 됩니다. 설치 파일에는 코드 서명이 없어 처음 실행할 때 윈도우 SmartScreen 확인이 뜰 수 있습니다.

## 개발과 빌드

필요한 것은 Node.js와 npm입니다. Tauri판을 만들려면 Rust 안정 버전과 Tauri 사전 준비물이 추가로 필요하고, 설치 파일 제작과 트레이, 전역 단축키의 완전한 동작은 윈도우를 기준으로 합니다.

```powershell
npm ci
```

개발 중 Electron판을 실행하려면 다음 명령을 씁니다.

```powershell
npm run dev:electron
```

개발 중 Tauri판을 실행하려면 다음 명령을 씁니다.

```powershell
npm run dev:tauri
```

공통 화면만 빌드하려면 다음 명령을 씁니다.

```powershell
npm run build
```

윈도우 설치 파일은 각각 다음 명령으로 만듭니다.

```powershell
npm run dist:electron
npm run dist:tauri
```

Electron 설치 파일은 `release/` 폴더에, Tauri 설치 파일은 `src-tauri/target/release/bundle/nsis/` 폴더에 생성됩니다. `v*` 태그를 푸시하면 GitHub Actions가 두 설치 파일을 모두 빌드해 같은 이름의 GitHub Release에 올립니다.

## 프로젝트 구조

```text
electron/       Electron 메인 프로세스와 프리로드 연결
src-tauri/      Tauri Rust 백엔드와 번들 설정
src/            공통 화면, 스타일, 폰트 로딩, Tauri 연결
public/assets/  달, 톱니, 위성 아이콘, 별밭, 번들 폰트
assets/         윈도우 앱과 트레이 아이콘
docs/           레포 이미지
licenses/       제3자 라이선스 원문
```

## 데이터와 개인정보

- 계정, 분석 도구, 광고, 네트워크 기능이 없습니다.
- 메모에 넣은 이미지는 데이터 파일 안에 데이터 주소 형태로 저장되므로, 아주 큰 이미지를 넣으면 파일이 빠르게 커질 수 있습니다.
- 저장할 때는 임시 파일을 먼저 쓴 뒤 교체하고, 이전 데이터는 `.bak1`, `.bak2`, `.bak3`로 순환 보관합니다.

## 라이선스와 출처

프로젝트 라이선스는 [LICENSE](LICENSE), 함께 들어간 폰트와 아이콘의 출처 및 조건은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 확인하세요.
