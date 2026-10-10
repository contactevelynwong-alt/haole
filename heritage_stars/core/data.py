"""
Data layer for Haole.

There is no database. On startup we read the CSV files in data/ into
st.session_state as plain Python lists of dicts. Every page reads from and
writes to these lists, so anything added on one page shows up everywhere
(including the constellation) immediately.

    st.session_state["seniors"]      -> list of senior dicts
    st.session_state["students"]     -> list of student dicts
    st.session_state["archive"]      -> list of archive-entry dicts
    st.session_state["connections"]  -> list of {student_id, senior_id, skill}
                                        (a confirmed session adds one)
    st.session_state["sessions"]     -> list of session requests (My Sessions)
    st.session_state["photos"]       -> {senior id or archive id: [image bytes, ...]}

List-type fields (skills, languages, availability, wants_to_learn) are
stored as Python lists. In the CSVs they are semicolon-separated.

PRIVACY: full names stay inside the data. Anything shown on screen goes
through display_name() / shared_by_label(), which show "First L." only.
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
MEETING_PLACES = ["Senior center", "Public library", "Community center", "School"]

# Neighborhood -> general area (mentor cards never show exact neighborhoods)
GENERAL_AREA = {
    "Sunset": "West side of SF", "Richmond": "West side of SF",
    "Chinatown": "Central SF", "Japantown": "Central SF", "Western Addition": "Central SF",
    "Mission": "Southeast SF", "Excelsior": "Southeast SF", "Bayview": "Southeast SF",
    "Visitacion Valley": "Southeast SF", "Daly City": "Just south of SF",
}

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
        row.setdefault("show_name", True)  # sample data: names may be shown (as "First L.")
    return rows


def init_state():
    """Load the sample data into session_state (only once per browser session)."""
    if "loaded" in st.session_state:
        return
    st.session_state["seniors"] = _load_csv("seniors.csv")
    st.session_state["students"] = _load_csv("students.csv")
    st.session_state["archive"] = _load_csv("archive.csv")
    st.session_state["connections"] = _load_csv("connections.csv")
    st.session_state["sessions"] = []
    st.session_state["photos"] = {}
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


def sessions():
    return st.session_state["sessions"]


def photos_for(item_id):
    """Uploaded photos (as bytes) for a senior or an archive entry."""
    return st.session_state["photos"].get(item_id, [])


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


# ---------- Privacy helpers ----------

def short_name(full_name):
    """'Lily Wong' -> 'Lily W.'   'Maya' -> 'Maya'."""
    parts = str(full_name).split()
    if not parts:
        return "A community member"
    if len(parts) == 1:
        return parts[0]
    return f"{parts[0]} {parts[-1][0]}."


def display_name(person_id):
    """Public name for a senior/student id (or a plain typed name)."""
    person = find_person(person_id)
    return short_name(person["name"] if person else person_id)


def shared_by_label(entry):
    """'Shared by Lily W.' or 'Shared by a community member.'"""
    if not entry.get("show_name", True) or not entry.get("shared_by"):
        return "Shared by a community member"
    return f"Shared by {display_name(entry['shared_by'])}"


def general_area(neighborhood):
    return GENERAL_AREA.get(neighborhood, "San Francisco")


def general_availability(slots):
    """['Sat AM', 'Sun PM', 'Wed PM'] -> 'Weekend mornings, weekend afternoons, weekday afternoons'."""
    labels = []
    for slot in slots:
        day, _, part = slot.partition(" ")
        when = "weekend" if day in ("Sat", "Sun") else "weekday"
        time = "mornings" if part == "AM" else "afternoons"
        label = f"{when} {time}"
        if label not in labels:
            labels.append(label)
    text = ", ".join(labels) or "flexible times"
    return text[0].upper() + text[1:]


def _next_id(prefix, rows):
    """Make the next id like S7, T4, A11."""
    numbers = [int(r["id"][1:]) for r in rows if r["id"][1:].isdigit()]
    return f"{prefix}{max(numbers, default=0) + 1}"


# ---------- Write helpers (each returns the new record) ----------

def add_senior(name, neighborhood, culture, languages, skills, bio, availability,
               age="", quote="", show_name=True):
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
        "quote": quote,
        "show_name": show_name,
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
        "show_name": True,
    }
    students().append(student)
    return student


def add_archive_entry(entry_type, title, culture, content, shared_by,
                      created_by_role, linked_senior_id="", show_name=True):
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
        "show_name": show_name,
    }
    archive().append(entry)
    return entry


def add_photos(item_id, uploaded_files):
    """Store uploaded images (from st.file_uploader) under a senior or archive id."""
    if uploaded_files:
        store = st.session_state["photos"].setdefault(item_id, [])
        store.extend(f.getvalue() for f in uploaded_files)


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


# ---------- Sessions (request -> confirm) ----------

def add_session(student_id, senior_id, skill, date, time, place, note=""):
    session = {
        "id": f"X{len(sessions()) + 1}",
        "student_id": student_id, "senior_id": senior_id, "skill": skill,
        "date": date, "time": time, "place": place, "note": note,
        "status": "Pending",
    }
    sessions().append(session)
    return session


def suggest_time(session, date, time):
    session["date"], session["time"] = date, time
    session["status"] = "New time suggested"


def confirm_session(session):
    """Confirm a session. Returns True if this lit up a skill nobody was learning."""
    senior = find_person(session["senior_id"])
    was_at_risk = skill_is_at_risk(senior["culture"], session["skill"])
    session["status"] = "Confirmed"
    add_connection(session["student_id"], session["senior_id"], session["skill"])
    return was_at_risk


def skill_is_at_risk(culture, skill):
    """A skill is 'at risk' when no student is learning it in that culture yet."""
    for c in connections():
        senior = find_person(c["senior_id"])
        if senior and senior["culture"] == culture and c["skill"].lower() == skill.lower():
            return False
    return True


def mark_new_star(*ids):
    """Remember ids added this session (kept for future highlighting)."""
    new_ids = st.session_state.setdefault("new_star_ids", [])
    new_ids.extend(i for i in ids if i and i not in new_ids)
