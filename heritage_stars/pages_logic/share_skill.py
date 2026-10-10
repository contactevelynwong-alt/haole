"""Share a Skill: seniors (or family on their behalf) add what they know."""

import streamlit as st

from core import branding, data, tagging
from pages_logic.common import show_story_card

EXAMPLE_TEXT = (
    "I grew up in Guangzhou and have spoken Cantonese my whole life. I make "
    "dumplings every Lunar New Year and used to play the erhu."
)
NEW_CULTURE = "Add a new culture"


def _fill_example():
    """Runs when 'Try an example' is clicked, before the page redraws."""
    st.session_state["share_text"] = EXAMPLE_TEXT
    st.session_state["share_name"] = st.session_state.get("share_name") or "Grace Lau"
    st.session_state["share_hood"] = "Richmond"
    st.session_state["share_culture"] = "Cantonese"
    st.session_state["share_times"] = ["Sat AM", "Sun PM"]
    st.session_state["share_quote"] = "Every Lunar New Year, my kitchen fills with dumplings and laughter."


def _short_quote(quote, skills, max_words=15):
    """The quote for mentor cards: theirs (trimmed to ~15 words), or a warm default.
    We don't pull it from their story, which may hold identifying details."""
    words = quote.split()
    if words:
        return " ".join(words[:max_words]) + ("..." if len(words) > max_words else "")
    if skills:
        return f"Come learn {skills[0].lower()} with me. I'll show you how."
    return "Come sit with me. I have stories to share."


def render():
    st.title("Share a Skill")
    st.write("Every recipe, every word, every song you carry is a star. "
             "Tell us yours, and it will join the sky.")

    who = st.radio("Who is sharing?",
                   ["I'm a senior", "I'm family, sharing for a senior"], horizontal=True)
    name_label = "Your name" if who == "I'm a senior" else "The senior's name"

    c1, c2 = st.columns(2)
    name = c1.text_input(name_label, key="share_name")
    hood = c2.selectbox("Neighborhood (kept private, used only for matching)",
                        data.NEIGHBORHOODS, key="share_hood")
    show_name = st.checkbox("Show my name (first name and last initial)", value=True)

    c3, c4 = st.columns(2)
    culture = c3.selectbox("Culture", data.all_cultures() + [NEW_CULTURE], key="share_culture")
    new_culture = c4.text_input("Name of the culture") if culture == NEW_CULTURE else ""
    times = st.multiselect("When are you available?", data.AVAILABILITY_OPTIONS, key="share_times")

    st.button("Try an example", on_click=_fill_example, type="secondary")
    text = st.text_area("Tell us what you know, in your own words.", height=160, key="share_text")
    quote = st.text_input("A short line for students to read (optional, about 15 words)",
                          key="share_quote", placeholder="Come fold dumplings with me.")

    photos = st.file_uploader("Add photos (optional): a dish, a craft, a family moment.",
                              type=["jpg", "jpeg", "png"], accept_multiple_files=True)

    # Optional: also save something to the archive
    save_archive = st.checkbox("Also save a recipe, phrase, song, or story to the archive")
    if save_archive:
        a_type = st.selectbox("Type", data.ARCHIVE_TYPES)
        a_title = st.text_input("Title", placeholder="My Lunar New Year dumplings")
        a_content = st.text_area("Write it down", placeholder="The recipe, phrase, song or story...")

    if not st.button("Add my star", type="primary"):
        return

    # ---- Submit ----
    if not name or not text:
        st.warning("Please add a name and a few words about what you know.")
        return
    if culture == NEW_CULTURE:
        culture = new_culture.strip().title()
        if not culture:
            st.warning("Please give the new culture a name.")
            return
    is_new_culture = culture not in data.all_cultures()

    tags = tagging.extract_skills(text)
    senior = data.add_senior(
        name=name, neighborhood=hood, culture=culture,
        languages=tags["languages"] or ["English"],
        skills=tags["skills"], bio=text, availability=times,
        quote=_short_quote(quote, tags["skills"]), show_name=show_name,
    )
    data.add_photos(senior["id"], photos)  # shown on this senior's skill cards

    entry = None
    if save_archive and a_title and a_content:
        role = "senior" if who == "I'm a senior" else "family"
        entry = data.add_archive_entry(a_type, a_title, culture, a_content,
                                       shared_by=senior["id"], created_by_role=role,
                                       show_name=show_name)
        data.add_photos(entry["id"], photos)

    st.markdown(branding.pills(tags["skills"] or ["Your story"]), unsafe_allow_html=True)
    source = "Tagged by AI (Claude)" if tags["source"] == "ai" else "Tagged by keyword matching (offline mode)"
    st.caption(source)

    branding.message("A new star joins the sky. Thank you for sharing your story.")
    if is_new_culture:
        branding.message("A new constellation begins to glow.")
    if entry:
        branding.message("This story is now preserved for those who come next.")
        show_story_card(entry["title"], culture, key=entry["id"])
