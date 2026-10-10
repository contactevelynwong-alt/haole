"""Feature 2: Culture Archive. A shared library of recipes, phrases, songs, stories."""

import streamlit as st

from core import data

NEW_NAME = "✏️ Someone new (type a name)"


def _connected_to(entry):
    """Names this entry is linked to (who shared it + the mentor, if any)."""
    names = [data.person_name(entry["shared_by"])]
    if entry.get("linked_senior_id"):
        names.append(data.person_name(entry["linked_senior_id"]))
    return " + ".join(names)


def _entry_card(entry):
    icon = data.TYPE_ICONS.get(entry["type"], "⭐")
    with st.container(border=True):
        st.markdown(f"#### {icon} {entry['title']}")
        st.write(f"**{entry['type']}** · {entry['culture']} constellation · "
                 f"shared by {data.person_name(entry['shared_by'])} ({entry['created_by_role']})")
        with st.expander("Read it"):
            st.write(entry["content"])
        st.caption(f"⭐ Connected to: {_connected_to(entry)}")

        # Show the links between stars of the same culture
        siblings = [a["title"] for a in data.archive()
                    if a["culture"] == entry["culture"] and a["id"] != entry["id"]]
        if siblings:
            st.caption("More from this constellation: " + " · ".join(siblings[:4]))


def _browse():
    c1, c2, c3 = st.columns([1, 1, 2])
    culture = c1.selectbox("Culture", ["All"] + data.all_cultures())
    entry_type = c2.selectbox("Type", ["All"] + data.ARCHIVE_TYPES)
    search = c3.text_input("Search", placeholder="dumpling, prosperity, crane...")

    results = []
    for entry in data.archive():
        if culture != "All" and entry["culture"] != culture:
            continue
        if entry_type != "All" and entry["type"] != entry_type:
            continue
        text = f"{entry['title']} {entry['content']}".lower()
        if search and search.lower() not in text:
            continue
        results.append(entry)

    st.write(f"**{len(results)}** entries")
    for entry in reversed(results):  # newest first
        _entry_card(entry)


def _add():
    # "Shared by" options: every senior and student, or a new name
    people = data.seniors() + data.students()
    labels = [f"{p['name']} ({'senior' if p['id'].startswith('S') else 'student'})"
              for p in people]

    with st.form("archive_add", clear_on_submit=True):
        entry_type = st.selectbox("Type", data.ARCHIVE_TYPES)
        title = st.text_input("Title", placeholder="Jo san (早晨) - Good morning")
        culture = st.selectbox("Culture", data.all_cultures() + ["Other"])
        other_culture = st.text_input("If Other, which culture?")
        content = st.text_area("Content", height=150,
                               placeholder="The recipe, the phrase and its meaning, the song, or the story...")
        who = st.selectbox("Shared by", labels + [NEW_NAME])
        new_name = st.text_input("If someone new, their name")
        submitted = st.form_submit_button("⭐ Add to the Archive", type="primary")

    if not submitted:
        return
    if culture == "Other":
        culture = other_culture.strip()
    if not title or not content or not culture:
        st.warning("Please fill in a title, culture, and content.")
        return

    if who == NEW_NAME:
        shared_by, role = (new_name.strip() or "Anonymous"), "family"
    else:
        person = people[labels.index(who)]
        shared_by = person["id"]
        role = "senior" if person["id"].startswith("S") else "student"

    entry = data.add_archive_entry(entry_type, title, culture, content, shared_by, role)
    data.mark_new_star(entry["id"])
    # Rerun so the Browse tab includes the new entry; the message shows at the top
    st.session_state["archive_flash"] = f"⭐ New star added to the {culture} constellation."
    st.rerun()


def render():
    st.title("📖 Culture Archive")
    st.write("Recipes, phrases, songs, and stories, kept safe for the next generation.")
    if st.session_state.get("archive_flash"):
        st.success(st.session_state.pop("archive_flash"))
        st.balloons()
    browse_tab, add_tab = st.tabs(["Browse", "Add to the Archive"])
    with browse_tab:
        _browse()
    with add_tab:
        _add()
