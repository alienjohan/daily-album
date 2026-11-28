// ─────────────────────────────────────────────────────────
//  오늘의 앨범 위젯 (Scriptable 용) · 페이퍼 매거진 스타일
//  매일 분위기별로 한 장씩 추천된 앨범 중 하나를 보여줘요.
//  홈 화면 위젯 크기: 작게 / 중간 / 크게, 잠금 화면(직사각형) 지원
//
//  어떤 분위기를 보여줄지 정하는 법:
//    위젯 길게 누르기 → 위젯 편집 → Parameter 칸에
//      (비워두기)  → 날씨와 시간에 맞춰 자동 선택
//      banger / melancholy / rain / snow / warm  → 그 분위기로 고정
//      (한국어도 돼요: 뱅어, 우울, 비, 눈, 따뜻)
// ─────────────────────────────────────────────────────────

// ① 추천 데이터 주소
const DATA_URL =
  "https://raw.githubusercontent.com/alienjohan/daily-album/main/data/today.json";

// ② 자동 선택 규칙: 날씨와 시간으로 분위기를 골라요
const AUTO = {
  // 날씨를 볼 위치. 기본은 서울이에요.
  // useLocation 을 true 로 하면 iPhone 현재 위치를 써요 (위치 권한 필요).
  useLocation: false,
  latitude: 37.5665,
  longitude: 126.978,

  warmTemp: 20,      // 이 기온(°C) 이상이고 맑으면 "Warm Day"
  nightStart: 21,    // 이 시각부터
  nightEnd: 5,       // 이 시각 전까지는 "Melancholy"
  defaultMood: "banger", // 위 조건에 안 걸리면
};

// ③ 디자인: 여기 값을 바꿔서 마음대로 꾸미세요
const DESIGN = {
  // 분위기 이름 (위젯에 보이는 글자)
  moodLabels: {
    banger: "Banger",
    melancholy: "Melancholy",
    rain: "Rainy Day",
    snow: "Snow Day",
    warm: "Warm Day",
  },

  // 위쪽 "No. 12 — Melancholy" 줄
  showIssueNumber: true,            // 호수(No.) 표시
  issueStart: "2026-11-28",         // 이 날짜가 No. 1

  showGenres: false,
  showReason: true,                 // 중간/큰 위젯에서 추천 이유 표시
  quoteReason: true,                // 추천 이유를 “ ” 로 감싸기

  // 배경
  background: "solid",              // "solid" = 단색, "cover" = 앨범 커버를 어둡게 깔기
  solidColor: "#F3EDE1",            // 종이 색
  overlayTop: 0.25,                 // background 가 "cover" 일 때 어둡기
  overlayBottom: 0.85,

  // 글자 색
  textColor: "#1A1A1A",
  subTextColor: "#555555",
  accentColor: "#A0522D",           // 호수/분위기 줄 색

  // 글꼴 (iOS 에 있는 폰트 이름. 예: "Georgia", "Didot", "Baskerville", "AvenirNext-Medium")
  titleFont: "Georgia",
  bodyFont: "Georgia",
  labelFont: "Georgia-Italic",
  titleSize: { small: 15, medium: 18, large: 24 },
  bodySize:  { small: 11, medium: 12, large: 14 },

  // 커버
  coverCornerRadius: 0,
  coverSize: { small: 58, medium: 116, large: 150 },

  padding: 14,
};

// ─────────────────────────────────────────────────────────
//  아래부터는 건드리지 않아도 돼요
// ─────────────────────────────────────────────────────────

const MOOD_ALIASES = {
  banger: ["banger", "뱅어", "신나", "신남"],
  melancholy: ["melancholy", "우울", "새벽", "밤"],
  rain: ["rain", "비"],
  snow: ["snow", "눈"],
  warm: ["warm", "따뜻", "따듯", "햇살"],
};

const fm = FileManager.local();
const cacheDir = fm.joinPath(fm.documentsDirectory(), "daily-album");
if (!fm.fileExists(cacheDir)) fm.createDirectory(cacheDir);
const cacheJson = fm.joinPath(cacheDir, "today.json");

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

async function loadToday() {
  try {
    const req = new Request(DATA_URL + "?t=" + Date.now());
    req.timeoutInterval = 15;
    const data = await req.loadJSON();
    if (!data.picks) throw new Error("데이터 형식이 이상해요");
    fm.writeString(cacheJson, JSON.stringify(data));
    return { data };
  } catch (e) {
    // 인터넷이 안 될 때는 마지막으로 받은 추천을 보여줘요
    if (fm.fileExists(cacheJson)) return { data: JSON.parse(fm.readString(cacheJson)) };
    return { data: null, error: String(e) };
  }
}

async function loadCover(url) {
  if (!url) return null;
  const path = fm.joinPath(cacheDir, "cover-" + hash(url) + ".jpg");
  if (fm.fileExists(path)) return fm.readImage(path);
  try {
    const img = await new Request(url).loadImage();
    fm.writeImage(path, img);
    return img;
  } catch (e) {
    return null;
  }
}

async function currentWeather() {
  try {
    let { latitude, longitude } = AUTO;
    if (AUTO.useLocation) {
      Location.setAccuracyToThreeKilometers();
      const loc = await Location.current();
      latitude = loc.latitude;
      longitude = loc.longitude;
    }
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(2)}` +
      `&longitude=${longitude.toFixed(2)}&current=temperature_2m,weather_code`;
    const req = new Request(url);
    req.timeoutInterval = 10;
    const json = await req.loadJSON();
    return { temp: json.current.temperature_2m, code: json.current.weather_code };
  } catch (e) {
    return null;
  }
}

// WMO 날씨 코드: https://open-meteo.com/en/docs
const isSnow = (c) => (c >= 71 && c <= 77) || c === 85 || c === 86;
const isRain = (c) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;

function moodFromParameter(param) {
  if (!param) return null;
  const p = param.trim().toLowerCase();
  for (const [id, words] of Object.entries(MOOD_ALIASES)) {
    if (words.some((w) => p.includes(w))) return id;
  }
  return p; // rules.yaml 에 직접 추가한 분위기 id
}

async function chooseMood(data) {
  const fixed = moodFromParameter(args.widgetParameter);
  if (fixed && data.picks[fixed]) return fixed;

  const weather = await currentWeather();
  const hour = new Date().getHours();
  let mood = AUTO.defaultMood;
  if (weather && isSnow(weather.code)) mood = "snow";
  else if (weather && isRain(weather.code)) mood = "rain";
  else if (hour >= AUTO.nightStart || hour < AUTO.nightEnd) mood = "melancholy";
  else if (weather && weather.temp >= AUTO.warmTemp) mood = "warm";

  if (data.picks[mood]) return mood;
  return Object.keys(data.picks)[0];
}

function moodLabel(pick) {
  return DESIGN.moodLabels[pick.mood] || pick.mood_label || pick.mood;
}

function issueNumber(dateStr) {
  const start = new Date(DESIGN.issueStart + "T00:00:00");
  const d = new Date(dateStr + "T00:00:00");
  return Math.max(1, Math.round((d - start) / 86400000) + 1);
}

function headerLine(pick, date) {
  const label = moodLabel(pick);
  return DESIGN.showIssueNumber ? `No. ${issueNumber(date)} — ${label}` : label;
}

// ── 그리기 ─────────────────────────────────────────────

function makeFont(name, size) {
  switch (name) {
    case "boldSystem": return Font.boldSystemFont(size);
    case "system": return Font.systemFont(size);
    case "roundedBold": return Font.boldRoundedSystemFont(size);
    default: return new Font(name, size);
  }
}

function addText(stack, text, opts) {
  const t = stack.addText(text);
  t.font = opts.font;
  t.textColor = new Color(opts.color);
  if (opts.lines) t.lineLimit = opts.lines;
  t.minimumScaleFactor = opts.scale ?? 0.8;
  return t;
}

// 커버 위에 위→아래로 점점 어두워지는 그라데이션을 입힌 배경 이미지를 만들어요
function darkenedCover(cover) {
  const s = cover.size;
  const ctx = new DrawContext();
  ctx.size = s;
  ctx.opaque = true;
  ctx.drawImageInRect(cover, new Rect(0, 0, s.width, s.height));
  const bands = 24;
  const bandH = s.height / bands;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    const alpha = DESIGN.overlayTop + (DESIGN.overlayBottom - DESIGN.overlayTop) * t;
    ctx.setFillColor(new Color("#000000", alpha));
    ctx.fillRect(new Rect(0, i * bandH, s.width, bandH + 1));
  }
  return ctx.getImage();
}

function applyBackground(w, cover) {
  if (DESIGN.background === "cover" && cover) {
    w.backgroundImage = darkenedCover(cover);
  } else {
    w.backgroundColor = new Color(DESIGN.solidColor);
  }
}

function addCover(stack, cover, size) {
  const img = stack.addImage(cover);
  const s = DESIGN.coverSize[size];
  img.imageSize = new Size(s, s);
  img.cornerRadius = DESIGN.coverCornerRadius;
  return img;
}

function addHeader(stack, pick, date, size) {
  addText(stack, headerLine(pick, date), {
    font: makeFont(DESIGN.labelFont, DESIGN.bodySize[size] - 1),
    color: DESIGN.accentColor,
    lines: 1,
  });
}

function addInfo(stack, pick, date, size, { header, reason }) {
  if (header) {
    addHeader(stack, pick, date, size);
    stack.addSpacer(5);
  }
  addText(stack, pick.album, {
    font: makeFont(DESIGN.titleFont, DESIGN.titleSize[size]),
    color: DESIGN.textColor,
    lines: 2,
  });
  stack.addSpacer(2);
  addText(stack, `${pick.artist}, ${pick.year}`, {
    font: makeFont(DESIGN.bodyFont, DESIGN.bodySize[size]),
    color: DESIGN.subTextColor,
    lines: 1,
  });
  if (DESIGN.showGenres && pick.genres?.length) {
    stack.addSpacer(3);
    addText(stack, pick.genres.join(" / "), {
      font: makeFont(DESIGN.labelFont, DESIGN.bodySize[size] - 1),
      color: DESIGN.accentColor,
      lines: 1,
    });
  }
  if (reason && DESIGN.showReason && pick.reason) {
    stack.addSpacer(7);
    const text = DESIGN.quoteReason ? `“${pick.reason}”` : pick.reason;
    addText(stack, text, {
      font: makeFont(DESIGN.bodyFont, DESIGN.bodySize[size] - 1),
      color: DESIGN.subTextColor,
      lines: size === "large" ? 4 : 2,
      scale: 0.7,
    });
  }
}

function buildWidget(pick, cover, date, error) {
  const size = config.widgetFamily || "medium";
  const w = new ListWidget();

  if (!pick) {
    w.backgroundColor = new Color(DESIGN.solidColor);
    addText(w, "추천을 불러오지 못했어요", { font: makeFont(DESIGN.titleFont, 13), color: DESIGN.textColor });
    addText(w, error || "", { font: Font.systemFont(10), color: DESIGN.subTextColor, lines: 3 });
    return w;
  }

  w.url = pick.apple_music_url;  // 탭하면 Apple Music 에서 열려요
  // 날씨가 바뀌면 분위기도 바뀌도록 30분마다 새로고침 요청
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  // 잠금 화면 위젯 (시스템 색을 따라가요)
  if (size === "accessoryRectangular" || size === "accessoryInline") {
    addText(w, pick.album, { font: Font.boldSystemFont(13), color: "#FFFFFF", lines: 1 });
    if (size === "accessoryRectangular") {
      addText(w, pick.artist, { font: Font.systemFont(12), color: "#FFFFFF", lines: 1 });
      addText(w, moodLabel(pick), { font: Font.italicSystemFont(11), color: "#FFFFFF", lines: 1 });
    }
    return w;
  }

  w.setPadding(DESIGN.padding, DESIGN.padding, DESIGN.padding, DESIGN.padding);
  applyBackground(w, cover);

  if (size === "small") {
    addHeader(w, pick, date, "small");
    w.addSpacer(6);
    if (cover) addCover(w, cover, "small");
    w.addSpacer();
    addInfo(w, pick, date, "small", { header: false, reason: false });
    return w;
  }

  if (size === "medium") {
    const row = w.addStack();
    row.centerAlignContent();
    if (cover) {
      addCover(row, cover, "medium");
      row.addSpacer(14);
    }
    const col = row.addStack();
    col.layoutVertically();
    addInfo(col, pick, date, "medium", { header: true, reason: true });
    return w;
  }

  // large
  addHeader(w, pick, date, "large");
  w.addSpacer(10);
  if (cover) {
    const top = w.addStack();
    top.addSpacer();
    addCover(top, cover, "large");
    top.addSpacer();
    w.addSpacer(12);
  }
  addInfo(w, pick, date, "large", { header: false, reason: true });
  w.addSpacer();
  return w;
}

// ── 실행 ───────────────────────────────────────────────

const { data, error } = await loadToday();

if (config.runsInWidget || !data) {
  const pick = data ? data.picks[await chooseMood(data)] : null;
  const cover = pick ? await loadCover(pick.artwork) : null;
  const widget = buildWidget(pick, cover, data?.date, error);
  if (config.runsInWidget) Script.setWidget(widget);
  else await widget.presentMedium();
} else {
  // 앱에서 직접 실행하면 오늘의 분위기별 추천 목록을 보여줘요. 누르면 위젯 미리보기.
  const table = new UITable();
  table.showSeparators = true;
  const header = new UITableRow();
  header.isHeader = true;
  header.addText(`No. ${issueNumber(data.date)} · ${data.date}`);
  table.addRow(header);
  for (const m of data.moods) {
    const pick = data.picks[m.id];
    const row = new UITableRow();
    row.height = 64;
    row.addText(moodLabel(pick), `${pick.artist} - ${pick.album}`);
    row.dismissOnSelect = false;
    row.onSelect = async () => {
      const cover = await loadCover(pick.artwork);
      await buildWidget(pick, cover, data.date).presentMedium();
    };
    table.addRow(row);
  }
  await table.present();
}
Script.complete();
