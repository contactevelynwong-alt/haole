"""Feature 3: Find a Mentor. Students get matched with seniors."""

import streamlit as st

from core import data, matching

NEW_STUDENT = "➕ I'm new here"


def _pick_student():
    """Select an existing student (default Maya) or create a new one."""
    students = data.students()
    names = [s["name"] for s in students] + [NEW_STUDENT]
    default = next((i for i, s in enumerate(students) if s["name"] == "Maya"), 0)
    # A student who was just created gets pre-selected (set before the widget draws)
    if "pending_student" in st.session_state:
        st.session_state["mentor_student"] = st.session_state.pop("pending_student")
    if st.session_state.get("mentor_student") not in names:
        st.session_state["mentor_student"] = names[default]
    choice = st.selectbox("Who is looking for a mentor?", names, key="mentor_student")

    if choice != NEW_STUDENT:
        return next(s for s in students if s["name"] == choice)

    with st.form("new_student"):
        name = st.text_input("Your name")
        hood = st.selectbox("Neighborhood", data.NEIGHBORHOODS)
        wants = st.text_input("What do you want to learn? (separate with commas)",
                              placeholder="Cantonese, family recipes")
        times = st.multiselect("When are you free?", data.AVAILABILITY_OPTIONS)
        if st.form_submit_button("Save me as a student", type="primary"):
            if not name or not wants:
                st.warning("Please add your name and what you want to learn.")
            else:
                student = data.add_student(
                    name, hood, [w.strip() for w in wants.split(",") if w.strip()], times)
                data.mark_new_star(student["id"])
                st.session_state["pending_student"] = student["name"]
                st.rerun()  # reload so the new student appears in the dropdown
    return None


def _learn_before_you_meet(senior):
    """1-2 archive entries from this senior, or else from their culture."""
    entries = [a for a in data.archive() if a["shared_by"] == senior["id"]]
    if len(entries) < 2:
        entries += [a for a in data.archive()
                    if a["culture"] == senior["culture"] and a not in entries]
    return entries[:2]


def _match_card(student, match, rank):
    senior = match["senior"]
    with st.container(border=True):
        left, right = st.columns([3, 1])
        left.subheader(f"{rank}. {senior['name']}")
        age = f" · age {senior['age']}" if senior.get("age") else ""
        left.write(f"**{senior['culture']}** · {senior['neighborhood']}{age}")
        right.metric("Match", f"{match['score']}%")

        # Highlight the skills that matched what the student wants
        skill_text = " ".join(
            f":orange-background[**{s}**]" if s in match["skills"] else s
            for s in senior["skills"]
        )
        st.markdown(f"**Skills:** {skill_text}")
        times = ", ".join(match["times"]) if match["times"] else "no overlap yet"
        st.write(f"**Shared availability:** {times}")
        st.write(f"*“{senior['bio']}”*")
        if match["reasons"]:
            st.caption("Why this match: " + " · ".join(match["reasons"]))

        with st.expander("📖 Learn before you meet"):
            for entry in _learn_before_you_meet(senior):
                icon = data.TYPE_ICONS.get(entry["type"], "⭐")
                st.markdown(f"**{icon} {entry['title']}**")
                st.write(entry["content"])

        if data.is_connected(student["id"], senior["id"]):
            st.success(f"🤝 You're connected to {senior['name']}.")
        elif st.button(f"🤝 Connect with {senior['name']}", key=f"connect_{senior['id']}",
                       type="primary"):
            skill = match["skills"][0] if match["skills"] else ""
            data.add_connection(student["id"], senior["id"], skill)
            data.mark_new_star(student["id"])
            st.session_state["last_connection"] = (student["id"], senior["id"])
            st.rerun()


def _add_what_you_learned(student, senior):
    """After connecting: record what you learned. Linked to BOTH people."""
    st.markdown("### ⭐ Add what you learned to the Archive")
    st.write(f"Your entry will be linked to you **and** {senior['name']}, "
             "so the constellation grows.")
    with st.form("learned_form", clear_on_submit=True):
        entry_type = st.selectbox("Type", data.ARCHIVE_TYPES, index=1)
        title = st.text_input("Title", placeholder="Jo san (早晨) - Good morning")
        content = st.text_area("What did you learn?")
        if st.form_submit_button("Add to the Archive", type="primary"):
            if not title or not content:
                st.warning("Please add a title and what you learned.")
                return
            entry = data.add_archive_entry(
                entry_type, title, senior["culture"], content,
                shared_by=student["id"], created_by_role="student",
                linked_senior_id=senior["id"])
            data.mark_new_star(entry["id"])
            st.success(f"New star added to the {senior['culture']} constellation, "
                       f"linked to {student['name']} and {senior['name']}!")


def render():
    st.title("🤝 Find a Mentor")
    st.write("Tell us what you want to learn, and we'll find a senior who carries it.")

    student = _pick_student()
    if student is None:
        return

    st.info(f"**{student['name']}** wants to learn: {', '.join(student['wants_to_learn'])}  \n"
            f"Neighborhood: {student['neighborhood']} · Free: {', '.join(student['availability'])}")

    # Celebrate a connection that was just made (survives the rerun)
    last = st.session_state.get("last_connection")
    if last and last[0] == student["id"]:
        senior = data.find_person(last[1])
        st.success(f"You're now connected to {senior['name']}. "
                   "A new line was drawn in your constellation! ✨")
        st.balloons()
        st.session_state["last_connection"] = None
        st.session_state["learned_from"] = (student["id"], senior["id"])

    st.markdown("### Your top 3 matches")
    for rank, match in enumerate(matching.top_matches(student, data.seniors()), start=1):
        _match_card(student, match, rank)

    # Offer the "what I learned" form for this student's most recent mentor
    learned = st.session_state.get("learned_from")
    if learned and learned[0] == student["id"]:
        _add_what_you_learned(student, data.find_person(learned[1]))
