"""
Skill tagging: turn a free-text description into structured tags.

    extract_skills(text) -> {"skills": [...], "languages": [...], "culture": str,
                             "source": "ai" or "fallback"}

If ANTHROPIC_API_KEY is set, we ask Claude to extract the tags.
If there's no key, or anything goes wrong, we use a keyword dictionary,
so the demo always works offline.
"""

import json
import os

# keyword (lowercase, partial) -> skill tag. Add more lines to teach it new skills.
SKILL_KEYWORDS = {
    "cantonese": "Cantonese",
    "mandarin": "Mandarin",
    "spanish": "Spanish",
    "tagalog": "Tagalog",
    "japanese": "Japanese",
    "dumpling": "Dumpling making",
    "erhu": "Erhu",
    "calligraph": "Calligraphy",
    "tamale": "Tamales",
    "pozole": "Pozole",
    "lumpia": "Lumpia",
    "adobo": "Adobo",
    "origami": "Origami",
    "embroider": "Embroidery",
    "sew": "Sewing",
    "guitar": "Guitar",
    "folk song": "Folk songs",
    "sing": "Folk songs",
    "story": "Folk stories",
    "stories": "Folk stories",
    "recipe": "Family recipes",
    "cook": "Family recipes",
    "mahjong": "Mahjong",
    "tai chi": "Tai chi",
    "dance": "Folk dance",
}

LANGUAGE_KEYWORDS = {
    "cantonese": "Cantonese", "mandarin": "Mandarin", "spanish": "Spanish",
    "tagalog": "Tagalog", "japanese": "Japanese", "english": "English",
}

# keyword -> culture. First match wins.
CULTURE_KEYWORDS = {
    "cantonese": "Cantonese", "guangzhou": "Cantonese", "hong kong": "Cantonese",
    "dumpling": "Cantonese", "erhu": "Cantonese",
    "mexic": "Mexican", "oaxaca": "Mexican", "jalisco": "Mexican", "tamale": "Mexican",
    "filipin": "Filipino", "philippines": "Filipino", "manila": "Filipino",
    "tagalog": "Filipino", "lumpia": "Filipino",
    "japan": "Japanese", "tokyo": "Japanese", "origami": "Japanese",
}


def keyword_extract(text):
    """Offline fallback: look for known keywords in the text."""
    lower = text.lower()
    skills = []
    for keyword, tag in SKILL_KEYWORDS.items():
        if keyword in lower and tag not in skills:
            skills.append(tag)
    languages = []
    for keyword, lang in LANGUAGE_KEYWORDS.items():
        if keyword in lower and lang not in languages:
            languages.append(lang)
    culture = next((c for k, c in CULTURE_KEYWORDS.items() if k in lower), "")
    return {"skills": skills, "languages": languages, "culture": culture, "source": "fallback"}


PROMPT = """A senior is describing the cultural knowledge they can teach.
Extract short skill tags (e.g. "Dumpling making", "Erhu", "Cantonese"),
the languages they speak, and their culture (one or two words, e.g.
"Cantonese", "Mexican", "Filipino", "Japanese").

Reply with ONLY a JSON object in exactly this shape, nothing else:
{{"skills": ["..."], "languages": ["..."], "culture": "..."}}

Description:
{text}"""


def ai_extract(text):
    """Ask Claude for the tags. Raises on any problem (caller falls back)."""
    import anthropic  # imported here so the app runs even if it's not installed

    # Reads ANTHROPIC_API_KEY from the environment. Short timeout so a slow
    # network never freezes the demo; on failure we use the keyword fallback.
    client = anthropic.Anthropic(timeout=20, max_retries=1)
    response = client.messages.create(
        model=os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-5-5"),
        max_tokens=1024,
        output_config={"effort": "low"},  # simple extraction: keep it fast
        messages=[{"role": "user", "content": PROMPT.format(text=text)}],
    )
    if response.stop_reason == "refusal":
        raise ValueError("Model declined the request")

    reply = "".join(block.text for block in response.content if block.type == "text")
    # Be forgiving: grab the JSON object even if extra text slipped in
    start, end = reply.find("{"), reply.rfind("}")
    parsed = json.loads(reply[start:end + 1])
    return {
        "skills": [str(s) for s in parsed.get("skills", [])],
        "languages": [str(l) for l in parsed.get("languages", [])],
        "culture": str(parsed.get("culture", "")),
        "source": "ai",
    }


def extract_skills(text):
    """Use AI when a key is available, otherwise (or on any error) keywords."""
    if os.environ.get("ANTHROPIC_API_KEY"):
        try:
            return ai_extract(text)
        except Exception:
            pass  # network down, bad key, odd reply... fall back quietly
    return keyword_extract(text)
