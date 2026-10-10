"""
Skill tagging: turn a free-text description into structured tags.

    extract_skills(text) -> {"skills": [...], "languages": [...], "culture": str}

It looks for known keywords (e.g. "dumpling" -> "Dumpling making").
To teach it a new skill, add a line to SKILL_KEYWORDS below.
"""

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
    """Look for known keywords in the text."""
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
    return {"skills": skills, "languages": languages, "culture": culture}


def extract_skills(text):
    """Turn a senior's own words into skill tags, using the keyword lists above."""
    return keyword_extract(text)
