"""
Mentor matching: score every senior 0-100 for a given student.

    Skill / language overlap   70 points
    Shared availability        20 points
    Same / nearby neighborhood 10 points

Each score comes with human-readable reasons so the UI can explain the match.
"""

# Words a student might type -> words that appear in seniors' skills.
# "recipes" should match cooking skills like "Dumpling making" or "Tamales".
SYNONYMS = {
    "recipes": ["recipe", "dumpling", "tamale", "lumpia", "pozole", "cooking", "family recipes"],
    "cooking": ["recipe", "dumpling", "tamale", "lumpia", "pozole"],
    "food": ["recipe", "dumpling", "tamale", "lumpia", "pozole"],
    "music": ["erhu", "guitar", "folk songs", "song"],
    "songs": ["folk songs", "song", "erhu", "guitar"],
    "language": ["cantonese", "spanish", "tagalog", "japanese", "mandarin"],
    "chinese": ["cantonese", "mandarin", "calligraphy"],
    "filipino": ["tagalog", "lumpia"],
    "art": ["calligraphy", "origami", "embroidery"],
    "crafts": ["origami", "embroidery", "calligraphy"],
    "stories": ["folk stories", "story"],
    "sewing": ["embroidery"],
}

# Neighborhoods that count as "nearby" each other (no map math needed).
NEARBY = {
    "Richmond": ["Sunset", "Japantown", "Western Addition"],
    "Sunset": ["Richmond", "Excelsior"],
    "Chinatown": ["Japantown", "Mission"],
    "Japantown": ["Western Addition", "Richmond", "Chinatown"],
    "Western Addition": ["Japantown", "Richmond"],
    "Mission": ["Excelsior", "Bayview", "Chinatown"],
    "Excelsior": ["Mission", "Visitacion Valley", "Sunset", "Daly City"],
    "Bayview": ["Mission", "Visitacion Valley"],
    "Visitacion Valley": ["Excelsior", "Bayview", "Daly City"],
    "Daly City": ["Excelsior", "Visitacion Valley"],
}


def _terms_for(want):
    """Expand a wish like 'Family recipes' into search terms."""
    want = want.lower().strip()
    terms = {want}
    for word, extra in SYNONYMS.items():
        if word in want:
            terms.update(extra)
    return terms


def _matches(want, offered):
    """Partial, case-insensitive match between one wish and one skill."""
    offered = offered.lower()
    return any(t in offered or offered in t for t in _terms_for(want))


def score_senior(student, senior):
    """Return (score 0-100, matched_skills, shared_times, reasons)."""
    reasons = []
    offered = senior["skills"] + senior["languages"]
    wants = student["wants_to_learn"]

    # --- Skills: 70 points, split evenly across what the student wants ---
    matched_wants, matched_skills = [], []
    for want in wants:
        hits = [o for o in offered if _matches(want, o)]
        if hits:
            matched_wants.append(want)
            # case-insensitive de-dupe ("Cantonese" can be both a skill and a language)
            for hit in hits:
                if hit.lower() not in [m.lower() for m in matched_skills]:
                    matched_skills.append(hit)
    skill_points = 70 * len(matched_wants) / len(wants) if wants else 0
    if matched_wants:
        reasons.append(f"Can teach {', '.join(matched_skills)}")

    # --- Availability: 20 points if any time slot overlaps ---
    shared_times = [t for t in student["availability"] if t in senior["availability"]]
    time_points = 20 if shared_times else 0
    if shared_times:
        reasons.append(f"Both free {', '.join(shared_times)}")

    # --- Neighborhood: 10 same, 6 nearby ---
    s_hood, m_hood = student["neighborhood"], senior["neighborhood"]
    if s_hood == m_hood:
        hood_points = 10
        reasons.append(f"Both live in the {s_hood}")
    elif m_hood in NEARBY.get(s_hood, []):
        hood_points = 6
        reasons.append(f"{m_hood} is close to the {s_hood}")
    else:
        hood_points = 0

    score = round(skill_points + time_points + hood_points)
    return score, matched_skills, shared_times, reasons


def top_matches(student, seniors, n=3):
    """Best n seniors for this student, highest score first."""
    results = []
    for senior in seniors:
        score, skills, times, reasons = score_senior(student, senior)
        results.append({"senior": senior, "score": score, "skills": skills,
                        "times": times, "reasons": reasons})
    results.sort(key=lambda r: r["score"], reverse=True)
    return results[:n]
