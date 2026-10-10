"""Feature 1: Share a Skill. Seniors (or family on their behalf) add what they know."""

import streamlit as st

from core import data, tagging

EXAMPLE_TEXT = (
    "I grew up in Guangzhou and have spoken Cantonese my whole life. I make "
    "dumplings every Lunar New Year and used to play the erhu."
)


def _fill_example():
    """Runs when 'Try an example' is clicked, before the page redraws."""
    st.session_state["share_text"] = EXAMPLE_TEXT
    st.session_state["share_name"] = st.session_state.get("share_name") or "Grace Lau"
    st.session_state["share_hood"] = "Richmond"
    st.session_state["share_culture"] = "Cantonese"
    st.session_state["share_times"] = ["Sat AM", "Sun PM"]


def _chips(items):
    """Show a list of tags as gold 'chips'."""
    return " ".join(f":orange-background[**{i}**]" for i in items) or "_none found_"


def render():
    st.title("⭐ Share a Skill")
    st.write("Every recipe, word, and song you know is a star. Let's add yours to the sky.")

    who = st.radio("Who is sharing?",
                   ["Senior", "Family member on behalf of a senior"], horizontal=True)
    name_label = "Your name" if who == "Senior" else "The senior's name"

    c1, c2 = st.columns(2)
    name = c1.text_input(name_label, key="share_name")
    hood = c2.selectbox("Neighborhood", data.NEIGHBORHOODS, key="share_hood")

    c3, c4 = st.columns(2)
    culture = c3.selectbox("Culture", data.all_cultures() + ["Other"], key="share_culture")
    other_culture = c4.text_input("If Other, which culture?") if culture == "Other" else ""
    times = st.multiselect("When are you available?", data.AVAILABILITY_OPTIONS, key="share_times")

    st.button("✨ Try an example", on_click=_fill_example)
    text = st.text_area("Tell us what you know, in your own words.", height=160, key="share_text")

    # Optional: also save something to the Culture Archive
    save_archive = st.checkbox("Also save this to the Culture Archive")
    if save_archive:
        a_type = st.selectbox("Archive type", data.ARCHIVE_TYPES)
        a_title = st.text_input("Archive title", placeholder="My Lunar New Year dumplings")
        a_content = st.text_area("Archive content", placeholder="The recipe, phrase, song or story...")

    if not st.button("⭐ Add my star", type="primary"):
        return

    # ---- Submit ----
    if not name or not text:
        st.warning("Please add a name and tell us what you know.")
        return

    tags = tagging.extract_skills(text)
    culture = other_culture.strip() if culture == "Other" else culture
    culture = culture or tags["culture"] or "Other"

    senior = data.add_senior(
        name=name, neighborhood=hood, culture=culture,
        languages=tags["languages"] or ["English"],
        skills=tags["skills"], bio=text, availability=times,
    )
    new_ids = [senior["id"]]

    if save_archive and a_title and a_content:
        entry = data.add_archive_entry(a_type, a_title, culture, a_content,
                                       shared_by=senior["id"], created_by_role=(
                                           "senior" if who == "Senior" else "family"))
        new_ids.append(entry["id"])
    data.mark_new_star(*new_ids)

    st.markdown("**Skills we found:** " + _chips(tags["skills"]))
    st.markdown("**Languages:** " + _chips(tags["languages"]))
    source = "✨ Tagged by AI (Claude)" if tags["source"] == "ai" else "🔤 Tagged by keyword matching (offline mode)"
    st.caption(source)

    st.success(f"⭐ You just added a new star to the **{culture}** constellation!")
    if len(new_ids) > 1:
        st.success("📖 Your archive entry was saved too, and linked to your star.")
    st.balloons()
