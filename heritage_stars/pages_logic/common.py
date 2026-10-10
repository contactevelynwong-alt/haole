"""Small pieces shared by several pages: the story card and archive cards."""

import html
import re

import streamlit as st

from core import branding, data, share_card


@st.cache_data(show_spinner=False)
def _story_card_png(title, culture, _version):
    """Cache the PNG so reruns don't redraw it. _version changes when the sky changes."""
    return share_card.make_story_card(title, culture)


def show_story_card(title, culture, key):
    """Preview + download button for a shareable story card."""
    branding.message("Share your story. Every star you light helps another find its way.")
    version = len(data.connections()) + len(data.archive())
    png = _story_card_png(title, culture, version)
    left, _ = st.columns([1, 2])
    left.image(png, width="stretch")
    filename = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "story"
    left.download_button("Download your story card", png, file_name=f"haole-{filename}.png",
                         mime="image/png", key=f"download_{key}")


def placeholder_art(height=170):
    """A gold constellation in place of a photo."""
    st.markdown(
        f'<div style="height:{height}px;display:flex;align-items:center;justify-content:center;'
        f'background:{branding.NIGHT};border-radius:10px">'
        f'{branding.constellation_svg(int(height * 0.7))}</div>',
        unsafe_allow_html=True,
    )


def archive_card(item):
    """Photo-first card. item = {type, title, content, shared_label, photos}."""
    with st.container(border=True):
        if item["photos"]:
            st.image(item["photos"][0], width="stretch")
        else:
            placeholder_art()
        branding.handwritten(item["title"], size="1.7rem")
        st.markdown(f'<span class="haole-muted">{html.escape(item["type"])} · '
                    f'{html.escape(item["shared_label"])}</span>', unsafe_allow_html=True)
        with st.expander("Read more"):
            st.write(item["content"])
            for extra in item["photos"][1:]:
                st.image(extra, width="stretch")
