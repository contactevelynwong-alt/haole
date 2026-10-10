"""Constellation & Archive: the whole sky, and each culture's archive.

SKY VIEW (default): every culture as a cluster of stars. Click a culture's
center star (or its button below the chart) to open CULTURE VIEW.
CULTURE VIEW: that culture's constellation plus its photo-first archive.
"""

import streamlit as st

from core import branding, data, graph
from pages_logic.common import archive_card, show_story_card

TYPES = ["Recipe", "Phrase", "Song", "Story", "Skill"]


def _open_culture(culture):
    st.session_state["open_culture"] = culture


def _back_to_sky():
    st.session_state["open_culture"] = None
    # A new chart key clears the old click, so we don't jump straight back in
    st.session_state["sky_key"] = st.session_state.get("sky_key", 0) + 1


def _clicked_culture(event):
    """Read which culture star was clicked from the chart's selection event."""
    try:
        points = event.selection.points
    except AttributeError:
        return None
    for point in points:
        node_id = point.get("customdata")
        if isinstance(node_id, list):
            node_id = node_id[0] if node_id else None
        if isinstance(node_id, str) and node_id.startswith("C:"):
            return node_id[2:]
    return None


def _sky_view():
    st.title("The Constellation")
    st.write("Each gold star is a culture. Around it shine the skills and stories it "
             "carries. Faded stars are skills no one is learning yet. "
             "Click a culture to open its archive.")

    nodes, edges = graph.build_graph()
    event = st.plotly_chart(
        graph.draw(nodes, edges), width="stretch",
        config={"displayModeBar": False}, on_select="rerun", selection_mode="points",
        key=f"sky_{st.session_state.get('sky_key', 0)}",
    )
    clicked = _clicked_culture(event)
    if clicked:
        _open_culture(clicked)
        st.rerun()

    # Reliable fallback: one small button per culture
    st.caption("Or choose a culture:")
    cultures = data.all_cultures()
    for col, culture in zip(st.columns(len(cultures)), cultures):
        col.button(culture, key=f"open_{culture}", on_click=_open_culture, args=(culture,),
                   type="secondary", width="stretch")


def _archive_items(culture):
    """Everything this culture has to share: archive entries and seniors' skills."""
    items = []
    for entry in reversed(data.archive()):  # newest first
        if entry["culture"] == culture:
            items.append({"type": entry["type"], "title": entry["title"],
                          "content": entry["content"], "shared_label": data.shared_by_label(entry),
                          "photos": data.photos_for(entry["id"])})
    for senior in reversed(data.seniors()):  # newest first
        if senior["culture"] != culture:
            continue
        for skill in senior["skills"]:
            items.append({
                "type": "Skill", "title": skill,
                "content": (f"{data.general_availability(senior['availability'])} · "
                            f"{data.general_area(senior['neighborhood'])}. "
                            "Request a session on Find a Mentor."),
                "shared_label": data.shared_by_label({"shared_by": senior["id"],
                                                      "show_name": senior.get("show_name", True)}),
                "photos": data.photos_for(senior["id"]),
            })
    items.sort(key=lambda item: not item["photos"])  # cards with photos first
    return items


def _add_form(culture):
    """'Add to this culture's archive': type, title, content, photos, name checkbox."""
    saved = None
    with st.expander(f"Add to the {culture} archive"):
        with st.form(f"add_{culture}", clear_on_submit=True):
            entry_type = st.selectbox("Type", data.ARCHIVE_TYPES)
            title = st.text_input("Title", placeholder="Jo san (早晨) - Good morning")
            content = st.text_area("Write it down", height=140,
                                   placeholder="The recipe, the phrase and its meaning, the song, or the story...")
            name = st.text_input("Your name")
            show_name = st.checkbox("Show my name (first name and last initial)", value=True)
            photos = st.file_uploader("Add photos (optional): a dish, a craft, a family moment.",
                                      type=["jpg", "jpeg", "png"], accept_multiple_files=True)
            if st.form_submit_button("Preserve it", type="primary"):
                if title and content:
                    saved = data.add_archive_entry(entry_type, title, culture, content,
                                                   shared_by=name.strip(), created_by_role="family",
                                                   show_name=show_name and bool(name.strip()))
                    data.add_photos(saved["id"], photos)
                else:
                    st.warning("Please add a title and a few words.")
    # Outside the form: download buttons can't live inside forms
    if saved:
        branding.message("This story is now preserved for those who come next.")
        show_story_card(saved["title"], culture, key=saved["id"])


def _culture_view(culture):
    st.button("Back to sky", on_click=_back_to_sky, type="secondary")
    st.markdown(f'<h1 class="haole-wordmark" style="font-size:3.4rem">{culture}</h1>',
                unsafe_allow_html=True)

    nodes, edges = graph.filter_graph(*graph.build_graph(), culture)
    st.plotly_chart(graph.draw(nodes, edges, height=320), width="stretch",
                    config={"displayModeBar": False, "staticPlot": True})

    c1, c2 = st.columns([1, 2])
    kind = c1.selectbox("Type", ["Everything"] + TYPES)
    search = c2.text_input("Search", placeholder="dumpling, prosperity, crane...")

    items = _archive_items(culture)
    if kind != "Everything":
        items = [i for i in items if i["type"] == kind]
    if search:
        items = [i for i in items
                 if search.lower() in f"{i['title']} {i['content']}".lower()]

    if not items:
        branding.message("This corner of the sky is quiet, for now.")
    else:
        # Photo-first cards in a three-column grid
        columns = st.columns(3)
        for n, item in enumerate(items):
            with columns[n % 3]:
                archive_card(item)

    st.write("")
    _add_form(culture)


def render():
    culture = st.session_state.get("open_culture")
    if culture and culture in data.all_cultures():
        _culture_view(culture)
    else:
        _sky_view()
