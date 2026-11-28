# 오늘의 앨범 위젯

매일 아침 분위기별로(🔥 신나는 뱅어, 🌙 우울할 때, 🌧 비 올 때, ❄️ 눈 올 때, ☀️ 따뜻할 때)
내 취향에 맞는 숨은 명반을 한 장씩 골라서 iPhone 홈 화면 위젯에 보여줘요.
위젯은 지금 날씨와 시간에 맞는 분위기를 자동으로 고르고, 누르면 Apple Music에서 바로 열려요.

```
config/taste.yaml, rules.yaml  (내 취향, 분위기 목록, 추천 기준)
        │
        ▼  매일 오전 6시 (GitHub Actions)
recommender/recommend.py  ── Claude가 분위기마다 후보 3개 고름 → Apple Music에 있는지 확인
        │
        ▼
data/today.json  ──►  iPhone 위젯이 날씨/시간 보고 분위기 하나 골라서 표시
```

## 폴더 구성

| 파일 | 내용 | 직접 수정? |
|---|---|---|
| `config/taste.yaml` | 좋아하는 앨범, 아티스트, 장르, 싫어하는 것, 요즘 기분 | **네** |
| `config/rules.yaml` | 추천 기준: 모험 정도, 유명도, 연도, 쿨다운 등 | **네** |
| `widget/daily-album.js` | iPhone 위젯 코드. 위쪽 `DESIGN` 부분이 디자인 설정 | **네 (DESIGN만)** |
| `recommender/recommend.py` | 추천 만드는 스크립트 | 아니요 |
| `.github/workflows/daily.yml` | 매일 자동 실행 설정 | 아니요 |
| `data/today.json` | 오늘의 추천 (자동 생성) | 아니요 |
| `data/history.json` | 지금까지 추천받은 기록, 중복 방지용 (자동 생성) | 아니요 |

---

## 설치 방법 (한 번만 하면 돼요)

### 1단계: GitHub 저장소 만들기
1. [github.com](https://github.com)에 가입하거나 로그인해요.
2. 오른쪽 위 **+** → **New repository**를 눌러요.
3. 이름은 `daily-album`, 공개 범위는 **Public**으로 하고 만들어요.
   - Public이어야 위젯이 별도 로그인 없이 결과를 읽을 수 있어요. 취향 파일도 공개되니까 참고하세요.
4. 만든 저장소에서 **uploading an existing file**을 누르고, 이 폴더 안의 파일과 폴더를 전부 끌어다 놓은 뒤 **Commit changes**를 눌러요.
   - `.github` 폴더도 꼭 같이 올라갔는지 확인하세요. 안 보이면 파일 탐색기에서 **보기 → 숨긴 항목**을 켜요.

### 2단계: Claude API 키 등록
1. [console.anthropic.com](https://console.anthropic.com)에 가입하고, 결제 수단 등록 후 **API Keys**에서 키를 만들어요.
2. GitHub 저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**으로 가요.
3. Name은 `ANTHROPIC_API_KEY`, Secret에는 방금 만든 키를 붙여넣고 저장해요.

> 비용: 하루 한 번 호출로 분위기 5개를 한꺼번에 받아서 한 달에 대략 2~4달러 정도예요. 콘솔에서 사용 한도를 걸어두면 안심이에요.

### 3단계: 첫 추천 만들어 보기
1. 저장소의 **Actions** 탭 → 활성화 버튼이 보이면 눌러요.
2. 왼쪽 **오늘의 앨범 추천** → **Run workflow** → `force` 체크 → **Run workflow**를 눌러요.
3. 1~2분 뒤 초록색 체크가 뜨면 `data/today.json`에 추천이 들어가요.
   - 빨간색 X가 뜨면 눌러서 로그를 확인하세요. 대부분 API 키 문제예요.

이후로는 매일 한국시간 오전 6시쯤 자동으로 새 추천이 만들어져요.

### 4단계: iPhone 위젯 설치
1. App Store에서 **Scriptable**(무료)을 설치해요.
2. Scriptable을 열고 오른쪽 위 **+** → `widget/daily-album.js` 내용을 전부 붙여넣어요.
3. 맨 위의 `DATA_URL`에서 `내아이디`를 본인 GitHub 아이디로 바꿔요.
   ```
   https://raw.githubusercontent.com/내아이디/daily-album/main/data/today.json
   ```
4. 스크립트 이름을 `오늘의 앨범`으로 바꾸고, ▶︎로 한 번 실행해요. 오늘의 분위기별 추천 목록이 나오고, 하나를 누르면 위젯 미리보기를 볼 수 있어요.
5. 홈 화면을 길게 누르기 → 왼쪽 위 **+** → **Scriptable** → 원하는 크기 선택 → **위젯 추가**를 눌러요.
6. 추가된 위젯을 길게 누르기 → **위젯 편집** → Script를 `오늘의 앨범`으로 골라요.

### 분위기 고르는 방식
위젯 편집 화면의 **Parameter** 칸으로 정해요.

| Parameter | 동작 |
|---|---|
| (비워두기) | 자동: 눈 오면 ❄️, 비 오면 🌧, 밤 9시~새벽 5시는 🌙, 20°C 이상 맑으면 ☀️, 나머지는 🔥 |
| `뱅어` / `우울` / `비` / `눈` / `따뜻` | 그 분위기로 고정 (영어 `banger`, `melancholy`, `rain`, `snow`, `warm`도 돼요) |

위젯을 여러 개 만들어서 하나는 자동, 하나는 `뱅어` 고정처럼 써도 좋아요.
자동 규칙(기온, 밤 시간, 날씨 위치)은 `widget/daily-album.js` 위쪽 `AUTO`에서 바꿀 수 있어요.
날씨는 무료 서비스 Open-Meteo에서 가져오고, 기본 위치는 서울이에요.

크기별 모양:
- **작게**: 커버 배경에 앨범명, 아티스트
- **중간**: 왼쪽 커버, 오른쪽에 정보와 추천 이유 (추천)
- **크게**: 큰 커버와 추천 이유
- **잠금 화면(직사각형)**: 앨범명, 아티스트 텍스트

---

## 직접 조절하기

### 취향 바꾸기: `config/taste.yaml`
GitHub에서 파일을 열고 연필 아이콘(✏️)으로 바로 수정할 수 있어요. iPhone 브라우저에서도 돼요.
- `favorite_albums`는 10~30개 정도 적으면 추천이 확실히 좋아져요.
- `current_mood`를 가끔 바꿔 주면 계절이나 기분에 맞는 추천이 나와요.

### 추천 기준 바꾸기: `config/rules.yaml`
- `moods`: 분위기 목록이에요. 설명을 고치거나, 새 분위기(예: `id: drive`, `label: "🚗 드라이브"`)를 추가할 수 있어요. 새로 추가한 분위기는 위젯 Parameter에 그 id를 적으면 돼요.
- `adventurousness`: 1이면 안전한 추천, 5면 낯선 장르까지 넓게 추천해요.
- `popularity`: `hidden_gems`로 하면 덜 알려진 명반 위주로 추천해요.
- `extra_rules`: 원하는 규칙을 한국어로 자유롭게 추가해요.

수정하고 바로 결과를 보고 싶으면 3단계처럼 **Run workflow**를 `force` 체크하고 실행하세요.

### 디자인 바꾸기: `widget/daily-album.js`의 `DESIGN`
Scriptable에서 스크립트를 열어 위쪽 값만 바꾸면 돼요.
- `background: "solid"`로 바꾸면 단색 배경이 돼요.
- `accentColor`는 라벨과 장르 색이에요.
- `titleFont`는 `"roundedBold"`, `"serifBold"` 또는 iOS 폰트 이름을 쓸 수 있어요.
- `overlayTop`, `overlayBottom`은 커버 배경을 얼마나 어둡게 할지 정해요.

---

## 나중에 추가할 수 있는 것
- **Spotify 기록 반영**: Spotify 개인정보 설정에서 데이터 다운로드를 요청하면 재생 기록 JSON을 받을 수 있어요. 그걸 분석해서 `taste.yaml`을 채울 수 있어요.
- **좋아요/별로 피드백**: iOS 단축어로 오늘 추천을 평가하면 다음 추천에 반영하게 만들 수 있어요.
- **주간 테마**(예: 이번 주는 90년대 일본) 같은 기능도 추가할 수 있어요.
