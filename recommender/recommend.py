"""분위기별 오늘의 앨범 추천을 만들어서 data/today.json 에 저장해요.

사용법:
    python recommender/recommend.py            # Claude 로 추천 (ANTHROPIC_API_KEY 필요)
    python recommender/recommend.py --dry-run  # API 없이 예시 후보로 흐름만 확인
    python recommender/recommend.py --force    # 오늘 추천이 이미 있어도 새로 만들기
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import yaml

ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = ROOT / "config"
DATA_DIR = ROOT / "data"
TODAY_PATH = DATA_DIR / "today.json"
HISTORY_PATH = DATA_DIR / "history.json"

KST = ZoneInfo("Asia/Seoul")
MODEL = "claude-opus-5-5"

CANDIDATE_ITEM = {
    "type": "object",
    "properties": {
        "artist": {"type": "string"},
        "artist_latin": {"type": "string"},
        "album": {"type": "string"},
        "year": {"type": "integer"},
        "genres": {"type": "array", "items": {"type": "string"}},
        "reason": {"type": "string"},
    },
    "required": ["artist", "artist_latin", "album", "year", "genres", "reason"],
    "additionalProperties": False,
}

SYSTEM_PROMPT = """당신은 Rate Your Music 수준의 깊은 음악 지식을 가진 앨범 큐레이터예요.
사용자의 취향 프로필과 추천 기준을 읽고, 분위기마다 오늘 들을 앨범 후보를 고릅니다.

지켜야 할 것:
- 실제로 존재하는 앨범만, 아티스트명과 앨범명은 정확한 공식 표기로 적어요.
- artist_latin 에는 글로벌 Apple Music 에 표시되는 로마자 아티스트명을 적어요 (예: 실리카겔 → Silica Gel). 원래 로마자면 artist 와 같게.
- 취향 프로필의 favorite_albums, already_heard, 그리고 최근 추천 기록에 있는 앨범은 절대 고르지 않아요.
- 쿨다운 중인 아티스트는 고르지 않아요.
- dislikes 에 해당하는 음악은 어떤 분위기에서도 고르지 않아요.
- 각 분위기의 description 에 잘 맞으면서도 사용자의 취향과 연결되는 앨범을 골라요.
- 오늘 전체 후보에서 아티스트가 겹치지 않게 하고, 분위기마다 1번이 가장 강력한 추천이 되도록 순서를 매겨요.
- genres 에는 RYM 스타일의 구체적인 장르를 1~3개 적어요.
- reason 은 추천 기준의 reason_style 을 따라요."""


# ── 파일 입출력 ─────────────────────────────────────────

def load_yaml(name: str) -> dict:
    with open(CONFIG_DIR / name, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def load_history() -> list[dict]:
    if HISTORY_PATH.exists():
        return json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
    return []


def save_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


# ── 비교용 정규화 ───────────────────────────────────────

def norm(text: str) -> str:
    text = (text or "").lower()
    text = re.sub(r"\(.*?\)|\[.*?\]", "", text)  # (Deluxe Edition), [Remastered] 등 제거
    text = re.sub(r"[^\w\s]", "", text)
    return re.sub(r"\s+", " ", text).strip()


def similar(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()


def artist_names(item: dict) -> set[str]:
    return {n for n in (norm(item.get("artist")), norm(item.get("artist_latin"))) if n}


def same_album(a: dict, b: dict) -> bool:
    return bool(artist_names(a) & artist_names(b)) and norm(a["album"]) == norm(b["album"])


# ── 제외 목록 ───────────────────────────────────────────

def build_exclusions(taste: dict, rules: dict, history: list[dict], today: date):
    known = [*(taste.get("favorite_albums") or []), *(taste.get("already_heard") or [])]
    cooldown = int(rules.get("same_artist_cooldown_days") or 0)
    cutoff = today - timedelta(days=cooldown)
    cooldown_artists = sorted({
        item["artist"] for item in history if date.fromisoformat(item["date"]) >= cutoff
    })
    return known, cooldown_artists


# ── Claude 에게 후보 받기 ───────────────────────────────

def ask_claude(taste: dict, rules: dict, history: list[dict], cooldown_artists: list[str],
               today: date) -> dict[str, list[dict]]:
    import anthropic

    client = anthropic.Anthropic()  # ANTHROPIC_API_KEY 환경변수 사용
    mood_ids = [m["id"] for m in rules["moods"]]
    n = int(rules.get("candidates_per_mood") or 3)

    schema = {
        "type": "object",
        "properties": {mid: {"type": "array", "items": CANDIDATE_ITEM} for mid in mood_ids},
        "required": mood_ids,
        "additionalProperties": False,
    }
    recent = [{"artist": h["artist"], "album": h["album"]} for h in history[-500:]]

    user_prompt = f"""오늘 날짜: {today.isoformat()} ({today.strftime('%A')})

<taste_profile>
{yaml.safe_dump(taste, allow_unicode=True, sort_keys=False)}
</taste_profile>

<recommendation_rules>
{yaml.safe_dump(rules, allow_unicode=True, sort_keys=False)}
</recommendation_rules>

<recently_recommended>
{json.dumps(recent, ensure_ascii=False)}
</recently_recommended>

<cooldown_artists>
{json.dumps(cooldown_artists, ensure_ascii=False)}
</cooldown_artists>

분위기({", ".join(mood_ids)})마다 앨범 후보 {n}개씩, 추천 순서대로 골라 주세요."""

    response = client.beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        thinking={"type": "adaptive"},
        output_config={
            "effort": "medium",
            "format": {"type": "json_schema", "schema": schema},
        },
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_prompt}],
    )

    if response.stop_reason == "refusal":
        raise RuntimeError(f"Claude 가 요청을 거절했어요: {response.stop_details}")
    if response.stop_reason == "max_tokens":
        raise RuntimeError("응답이 max_tokens 에서 잘렸어요.")

    text = "".join(block.text for block in response.content if block.type == "text")
    return json.loads(text)


def dry_run_candidates(rules: dict) -> dict[str, list[dict]]:
    sample = {
        "artist": "Duster", "artist_latin": "Duster", "album": "Stratosphere", "year": 1998,
        "genres": ["Slowcore", "Space Rock"],
        "reason": "(dry-run 예시) Have a Nice Life 와 Sun Kil Moon 사이 어딘가의 먹먹한 질감이에요.",
    }
    return {m["id"]: [sample] for m in rules["moods"]}


# ── Apple Music (iTunes Search API) 에서 확인 ──────────

def itunes_get(endpoint: str, params: dict) -> list[dict]:
    query = urllib.parse.urlencode(params)
    req = urllib.request.Request(
        f"https://itunes.apple.com/{endpoint}?{query}",
        headers={"User-Agent": "daily-album-widget/1.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8")).get("results", [])


def find_on_apple_music(artist: str, album: str, link_country: str = "KR") -> dict | None:
    """앨범이 Apple Music 에 있는지 찾고, 커버/링크를 돌려줘요. API 키 필요 없음.

    한국 스토어는 검색 API 결과가 비어 있어서, 미국 스토어에서 검색한 뒤
    같은 앨범 ID 를 한국 스토어에서 조회해 한국 링크를 받아요.
    """
    results = itunes_get("search", {
        "term": f"{artist} {album}", "entity": "album", "country": "US", "limit": 15,
    })

    best, best_score = None, 0.0
    for r in results:
        artist_score = similar(artist, r.get("artistName", ""))
        album_score = similar(album, r.get("collectionName", ""))
        if album_score < 0.6 or (artist_score < 0.6 and album_score < 0.9):
            continue
        score = artist_score + album_score + (0.1 if r.get("trackCount", 0) >= 5 else 0)
        if score > best_score:
            best, best_score = r, score

    if best is None:
        return None

    url = best.get("collectionViewUrl", "")
    local = itunes_get("lookup", {"id": best["collectionId"], "country": link_country})
    if local and local[0].get("collectionViewUrl"):
        url = local[0]["collectionViewUrl"]

    artwork = best.get("artworkUrl100", "")
    return {
        "artwork": re.sub(r"/\d+x\d+bb\.", "/600x600bb.", artwork),
        "apple_music_url": url.split("?")[0],
    }


# ── 메인 ────────────────────────────────────────────────

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Claude 대신 예시 후보 사용")
    parser.add_argument("--force", action="store_true", help="오늘 추천이 있어도 새로 생성")
    args = parser.parse_args()

    today = datetime.now(KST).date()

    if TODAY_PATH.exists() and not args.force:
        current = json.loads(TODAY_PATH.read_text(encoding="utf-8"))
        if current.get("date") == today.isoformat():
            print(f"오늘({today}) 추천이 이미 있어요.")
            return 0

    taste = load_yaml("taste.yaml")
    rules = load_yaml("rules.yaml")
    history = load_history()
    known, cooldown_artists = build_exclusions(taste, rules, history, today)
    cooldown = {norm(a) for a in cooldown_artists}

    by_mood = dry_run_candidates(rules) if args.dry_run else ask_claude(
        taste, rules, history, cooldown_artists, today)

    picks: dict[str, dict] = {}
    used_artists: set[str] = set()
    for mood in rules["moods"]:
        mid = mood["id"]
        for cand in by_mood.get(mid, []):
            label = f"[{mid}] {cand['artist']} - {cand['album']}"
            names = artist_names(cand)
            if names & cooldown or (names & used_artists and not args.dry_run):
                print(f"건너뜀 (아티스트 중복/쿨다운): {label}")
                continue
            if any(same_album(cand, k) for k in known + history):
                print(f"건너뜀 (이미 아는 앨범): {label}")
                continue
            apple = find_on_apple_music(cand["artist_latin"] or cand["artist"], cand["album"])
            if apple is None:
                print(f"건너뜀 (Apple Music 에서 못 찾음): {label}")
                continue

            picks[mid] = {
                "mood": mid,
                "mood_label": mood["label"],
                "artist": cand["artist"],
                "album": cand["album"],
                "year": cand["year"],
                "genres": cand["genres"],
                "reason": cand["reason"],
                **apple,
            }
            used_artists |= names
            print(f"{mood['label']}: {cand['artist']} - {cand['album']} ({cand['year']})")
            break
        else:
            print(f"경고: '{mid}' 분위기에 쓸 수 있는 후보가 없었어요.", file=sys.stderr)

    if not picks:
        print("후보를 모두 쓸 수 없었어요. 다시 실행해 주세요.", file=sys.stderr)
        return 1

    save_json(TODAY_PATH, {
        "date": today.isoformat(),
        "generated_at": datetime.now(KST).isoformat(timespec="seconds"),
        "moods": [{"id": m["id"], "label": m["label"]} for m in rules["moods"] if m["id"] in picks],
        "picks": picks,
    })
    if not args.dry_run:
        for p in picks.values():
            history.append({"date": today.isoformat(), "mood": p["mood"],
                            "artist": p["artist"], "album": p["album"]})
        save_json(HISTORY_PATH, history)
    return 0


if __name__ == "__main__":
    sys.exit(main())
