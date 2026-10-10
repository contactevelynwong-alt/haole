"""
Data layer for Heritage Stars.

There is no database. On startup we read the CSV files in data/ into
st.session_state as plain Python lists of dicts. Every page reads from and
writes to these lists, so anything added on one page shows up everywhere
(including the constellation) immediately.

    st.session_state["seniors"]      -> list of senior dicts
    st.session_state["students"]     -> list of student dicts
    st.session_state["archive"]      -> list of archive-entry dicts
    st.session_state["connections"]  -> list of {student_id, senior_id, skill}

List-type fields (skills, languages, availability, wants_to_learn) are
stored as Python lists. In the CSVs they are semicolon-separated.
"""

from pathlib import Path

import pandas as pd
import streamlit as st

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

# Dropdown options used across the forms. Edit these to add more choices.
NEIGHBORHOODS = [
    "Sunset", "Richmond", "Chinatown", "Mission", "Excelsior", "Japantown",
    "Western Addition", "Bayview", "Visitacion Valley", "Daly City", "Other",
]
CULTURES = ["Cantonese", "Mexican", "Filipino", "Japanese"]
AVAILABILITY_OPTIONS = [
    "Mon PM", "Tue PM", "Wed PM", "Thu PM", "Fri PM",
    "Sat AM", "Sat PM", "Sun AM", "Sun PM",
]
ARCHIVE_TYPES = ["Recipe", "Phrase", "Song", "Story"]
TYPE_ICONS = {"Recipe": "🍲", "Phrase": "💬", "Song": "🎵", "Story": "📖"}

# Columns that hold semicolon-separated lists in the CSV files.
LIST_COLUMNS = {"skills", "languages", "availability", "wants_to_learn"}


def _split(value):
    """Turn 'a;b;c' into ['a', 'b', 'c'] (empty or NaN -> [])."""
    if pd.isna(value) or str(value).strip() == "":
        return []
    return [part.strip() for part in str(value).split(";") if part.strip()]


def _load_csv(filename):
    """Read one CSV into a list of dicts, converting list columns."""
    df = pd.read_csv(DATA_DIR / filename, dtype=str).fillna("")
    rows = df.to_dict(orient="records")
    for row in rows:
        for col in LIST_COLUMNS & row.keys():
            row[col] = _split(row[col])
    return rows


def init_state():
    """Load the sample data into session_state (only once per browser session)."""
    if "loaded" in st.session_state:
        return
    st.session_state["seniors"] = _load_csv("seniors.csv")
    st.session_state["students"] = _load_csv("students.csv")
    st.session_state["archive"] = _load_csv("archive.csv")
    st.session_state["connections"] = _load_csv("connections.csv")
    st.session_state["loaded"] = True


# ---------- Read helpers ----------

def seniors():
    return st.session_state["seniors"]


def students():
    return st.session_state["students"]


def archive():
    return st.session_state["archive"]


def connections():
    return st.session_state["connections"]


def all_cultures():
    """Every culture that appears anywhere in the data, plus the defaults."""
    found = set(CULTURES)
    found.update(s["culture"] for s in seniors() if s.get("culture"))
    found.update(a["culture"] for a in archive() if a.get("culture"))
    return sorted(found)


def find_person(person_id):
    """Look up a senior or student by id. Returns the dict, or None."""
    for person in seniors() + students():
        if person["id"] == person_id:
            return person
    return None


def person_name(person_id):
    """Display name for an id. Archive entries may also store a plain name."""
    person = find_person(person_id)
    return person["name"] if person else (person_id or "Anonymous")


def _next_id(prefix, rows):
    """Make the next id like S7, T4, A11."""
    numbers = [int(r["id"][1:]) for r in rows if r["id"][1:].isdigit()]
    return f"{prefix}{max(numbers, default=0) + 1}"


# ---------- Write helpers (each returns the new record) ----------

def add_senior(name, neighborhood, culture, languages, skills, bio, availability, age=""):
    senior = {
        "id": _next_id("S", seniors()),
        "name": name,
        "age": str(age),
        "neighborhood": neighborhood,
        "culture": culture,
        "languages": list(languages),
        "skills": list(skills),
        "bio": bio,
        "availability": list(availability),
    }
    seniors().append(senior)
    return senior


def add_student(name, neighborhood, wants_to_learn, availability, grade=""):
    student = {
        "id": _next_id("T", students()),
        "name": name,
        "grade": str(grade),
        "neighborhood": neighborhood,
        "wants_to_learn": list(wants_to_learn),
        "availability": list(availability),
    }
    students().append(student)
    return student


def add_archive_entry(entry_type, title, culture, content, shared_by,
                      created_by_role, linked_senior_id=""):
    """shared_by is a senior/student id, or a plain name for someone new.
    linked_senior_id is set when a student records what a mentor taught them."""
    entry = {
        "id": _next_id("A", archive()),
        "type": entry_type,
        "title": title,
        "culture": culture,
        "content": content,
        "shared_by": shared_by,
        "created_by_role": created_by_role,
        "linked_senior_id": linked_senior_id,
    }
    archive().append(entry)
    return entry


def add_connection(student_id, senior_id, skill=""):
    """Connect a student to a senior (ignored if they are already connected)."""
    if is_connected(student_id, senior_id):
        return None
    conn = {"student_id": student_id, "senior_id": senior_id, "skill": skill}
    connections().append(conn)
    return conn


def is_connected(student_id, senior_id):
    return any(c["student_id"] == student_id and c["senior_id"] == senior_id
               for c in connections())


def mark_new_star(*ids):
    """Remember ids added this session so the constellation can make them glow."""
    new_ids = st.session_state.setdefault("new_star_ids", [])
    new_ids.extend(i for i in ids if i and i not in new_ids)
