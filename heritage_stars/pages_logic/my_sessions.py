"""My Sessions: students see their requests; seniors accept or suggest a new time."""

import datetime

import streamlit as st

from core import branding, data
from pages_logic.common import show_story_card

STUDENT_VIEW = "I'm a student"
SENIOR_VIEW = "I'm a senior or family"


def _when(session):
    d, t = session["date"], session["time"]
    hour = t.hour % 12 or 12
    ampm = "AM" if t.hour < 12 else "PM"
    return f"{d:%A, %B} {d.day} at {hour}:{t.minute:02d} {ampm} · {session['place']}"


def _confirm(session):
    """Confirm, then remember what to celebrate on the next redraw."""
    lit_up = data.confirm_session(session)
    st.session_state["just_confirmed"] = {"id": session["id"], "lit_up": lit_up}


def _celebrate():
    """After a confirmation: warm messages + the shareable story card."""
    info = st.session_state.get("just_confirmed")
    if not info:
        return
    session = next(s for s in data.sessions() if s["id"] == info["id"])
    senior = data.find_person(session["senior_id"])
    branding.message("Two generations, one story. Your session is set.")
    if info["lit_up"]:
        branding.message("A fading star shines again.")
    title = f"{session['skill']} with {data.short_name(senior['name'])}"
    show_story_card(title, senior["culture"], key=f"session_{session['id']}")


def _student_view():
    students = data.students()
    labels = [data.short_name(s["name"]) for s in students]
    default = next((i for i, s in enumerate(students) if s["name"] == "Maya"), 0)
    student = students[labels.index(st.selectbox("Student", labels, index=default))]

    mine = [s for s in data.sessions() if s["student_id"] == student["id"]]
    if not mine:
        branding.message("This corner of the sky is quiet, for now. "
                         "Find a mentor to request your first session.")
        return

    for session in reversed(mine):
        senior = data.find_person(session["senior_id"])
        with st.container(border=True):
            st.subheader(f"{session['skill']} with {data.short_name(senior['name'])}")
            st.write(_when(session))
            st.caption(f"Status: {session['status']}")
            if session["status"] == "New time suggested":
                st.button("Accept the new time", key=f"accept_new_{session['id']}",
                          on_click=_confirm, args=(session,), type="primary")
            elif session["status"] == "Confirmed":
                _what_you_learned(student, senior, session)


def _what_you_learned(student, senior, session):
    """A student's own archive entry, linked to both the student and the senior."""
    saved = None
    with st.expander("Add what you learned to the archive"):
        with st.form(f"learned_{session['id']}", clear_on_submit=True):
            entry_type = st.selectbox("Type", data.ARCHIVE_TYPES, index=1)
            title = st.text_input("Title", placeholder="Jo san (早晨) - Good morning")
            content = st.text_area("What did you learn?")
            show_name = st.checkbox("Show my name (first name and last initial)", value=True)
            if st.form_submit_button("Preserve it", type="primary"):
                if title and content:
                    saved = data.add_archive_entry(
                        entry_type, title, senior["culture"], content,
                        shared_by=student["id"], created_by_role="student",
                        linked_senior_id=senior["id"], show_name=show_name)
                else:
                    st.warning("Please add a title and what you learned.")
        # The story card goes outside the form (download buttons can't live in forms)
        if saved:
            branding.message("This story is now preserved for those who come next.")
            show_story_card(saved["title"], senior["culture"], key=saved["id"])


def _senior_view():
    seniors = data.seniors()
    labels = [data.short_name(s["name"]) for s in seniors]
    # Start on the senior with the newest pending request (handy for the demo)
    pending = [s for s in data.sessions() if s["status"] == "Pending"]
    ids = [s["id"] for s in seniors]
    default = ids.index(pending[-1]["senior_id"]) if pending else 0
    senior = seniors[labels.index(st.selectbox("Senior", labels, index=default))]

    incoming = [s for s in data.sessions() if s["senior_id"] == senior["id"]]
    if not incoming:
        branding.message("This corner of the sky is quiet, for now.")
        return

    for session in reversed(incoming):
        student = data.find_person(session["student_id"])
        with st.container(border=True):
            st.subheader(f"{data.short_name(student['name'])} would like to learn {session['skill']}")
            st.write(_when(session))
            if session.get("note"):
                branding.handwritten(f"“{session['note']}”", size="1.5rem")
            st.caption(f"Status: {session['status']}")

            if session["status"] != "Pending":
                continue
            c1, c2 = st.columns(2)
            c1.button("Accept", key=f"accept_{session['id']}", on_click=_confirm,
                      args=(session,), type="primary", width="stretch")
            if c2.button("Suggest another time", key=f"suggest_{session['id']}",
                         type="secondary", width="stretch"):
                st.session_state["suggesting"] = session["id"]

            if st.session_state.get("suggesting") == session["id"]:
                with st.form(f"suggest_form_{session['id']}"):
                    d1, d2 = st.columns(2)
                    new_date = d1.date_input("New day", value=session["date"] + datetime.timedelta(days=1),
                                             min_value=datetime.date.today())
                    new_time = d2.time_input("New time", value=session["time"], step=1800)
                    if st.form_submit_button("Send the new time", type="primary"):
                        data.suggest_time(session, new_date, new_time)
                        st.session_state["suggesting"] = None
                        st.rerun()


def render():
    st.title("My Sessions")
    st.write("Every session is a line drawn between two stars.")

    _celebrate()

    view = st.radio("View", [STUDENT_VIEW, SENIOR_VIEW], horizontal=True,
                    label_visibility="collapsed", key="sessions_view")
    if view == STUDENT_VIEW:
        _student_view()
    else:
        _senior_view()
