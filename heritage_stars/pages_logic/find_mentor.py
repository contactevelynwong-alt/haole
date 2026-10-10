"""Find a Mentor: students find seniors and request a session.

PRIVACY: cards show first name + last initial, culture, general area and
general availability. What a student wants to learn is never displayed;
it is only used behind the scenes for matching.
"""

import datetime

import streamlit as st

from core import branding, data, matching

NEW_STUDENT = "I'm new here"
LANGUAGES = {"cantonese", "mandarin", "spanish", "tagalog", "japanese", "english", "vietnamese"}


def _pick_student():
    """Select an existing student (default Maya) or create a new one."""
    students = data.students()
    labels = [data.short_name(s["name"]) for s in students] + [NEW_STUDENT]
    default = next((i for i, s in enumerate(students) if s["name"] == "Maya"), 0)
    # A student who was just created gets pre-selected (set before the widget draws)
    if "pending_student" in st.session_state:
        st.session_state["mentor_student"] = st.session_state.pop("pending_student")
    if st.session_state.get("mentor_student") not in labels:
        st.session_state["mentor_student"] = labels[default]
    choice = st.selectbox("Learning as", labels, key="mentor_student")

    if choice != NEW_STUDENT:
        return students[labels.index(choice)]

    with st.form("new_student"):
        name = st.text_input("Your name")
        hood = st.selectbox("Neighborhood (kept private)", data.NEIGHBORHOODS)
        wants = st.text_input("What do you hope to learn? (only used to find your mentor)",
                              placeholder="Cantonese, family recipes")
        times = st.multiselect("When are you free?", data.AVAILABILITY_OPTIONS)
        if st.form_submit_button("Continue", type="primary"):
            if not name or not wants:
                st.warning("Please add your name and what you hope to learn.")
            else:
                student = data.add_student(
                    name, hood, [w.strip() for w in wants.split(",") if w.strip()], times)
                st.session_state["pending_student"] = data.short_name(student["name"])
                st.rerun()  # reload so the new student appears in the dropdown
    return None


def _teaches_line(senior, matched):
    """'Teaches Cantonese and dumpling making' (matched skills first, two at most)."""
    ordered = matched + [s for s in senior["skills"] if s not in matched]
    picks = [s if s.lower() in LANGUAGES else s.lower() for s in ordered[:2]]
    return "Teaches " + " and ".join(picks)


def _request_form(student, senior, skill):
    with st.form(f"request_{senior['id']}"):
        c1, c2 = st.columns(2)
        date = c1.date_input("Day", value=datetime.date.today() + datetime.timedelta(days=3),
                             min_value=datetime.date.today())
        time = c2.time_input("Time", value=datetime.time(10, 0), step=1800)
        place = st.selectbox("Where to meet (always a public place)", data.MEETING_PLACES)
        note = st.text_input("A short message (optional)",
                             placeholder="I'd love to learn to talk with my grandmother.")
        if st.form_submit_button("Send request", type="primary"):
            data.add_session(student["id"], senior["id"], skill, date, time, place, note)
            st.session_state["requesting"] = None
            st.session_state["request_sent"] = senior["id"]
            st.rerun()


def _mentor_card(student, match):
    senior = match["senior"]
    with st.container(border=True):
        st.subheader(f"{data.short_name(senior['name'])} · {senior['culture']}")
        st.write(" · ".join([
            _teaches_line(senior, match["skills"]),
            data.general_availability(senior["availability"]),
            data.general_area(senior["neighborhood"]),
        ]))
        if senior.get("quote"):
            branding.handwritten(f"“{senior['quote']}”", size="1.6rem")

        if st.session_state.get("request_sent") == senior["id"]:
            branding.message("Your request is on its way. Every connection starts "
                             "with a single line between two stars.")
        elif st.session_state.get("requesting") == senior["id"]:
            skill = match["skills"][0] if match["skills"] else (senior["skills"] or [""])[0]
            _request_form(student, senior, skill)
        elif st.button("Request a session", key=f"req_{senior['id']}", type="primary"):
            st.session_state["requesting"] = senior["id"]
            st.rerun()


def render(go_to):
    st.title("Find a Mentor")
    st.write("Some things can't be learned from a screen. "
             "Find someone who carries what you're looking for.")

    student = _pick_student()
    if student is None:
        return

    # Sorted by best fit behind the scenes; no scores are shown.
    matches = matching.top_matches(student, data.seniors())
    if not matches:
        branding.message("This corner of the sky is quiet, for now.")
        return
    for match in matches:
        _mentor_card(student, match)

    if st.session_state.get("request_sent"):
        st.button("See it in My Sessions", on_click=go_to, args=("My Sessions",),
                  type="secondary")
