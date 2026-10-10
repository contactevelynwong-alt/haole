"""
Heritage Stars, the entry point.

Run with:   streamlit run app.py

This file only does three things:
  1. Loads the sample data into st.session_state (core/data.py)
  2. Draws the sidebar navigation
  3. Calls the render() function of the selected page (pages_logic/)
"""

import streamlit as st

from core import data
from pages_logic import archive, constellation, find_mentor, home, share_skill

st.set_page_config(page_title="Heritage Stars", page_icon="⭐", layout="wide")

# Larger, friendlier fonts (seniors may use the sign-up form)
st.markdown(
    """
    <style>
      html, body, [class*="css"], .stMarkdown p, label { font-size: 1.12rem; }
      .stTextInput input, .stTextArea textarea { font-size: 1.15rem; }
      .stButton button { font-size: 1.1rem; padding: 0.6rem 1.2rem; }
    </style>
    """,
    unsafe_allow_html=True,
)

data.init_state()

PAGES = ["Home", "Share a Skill", "Culture Archive", "Find a Mentor", "The Constellation"]


def go_to(page):
    """Button callback: switch the sidebar selection to another page."""
    st.session_state["nav"] = page


with st.sidebar:
    st.markdown("## ⭐ Heritage Stars")
    page = st.radio("Go to", PAGES, key="nav")

if page == "Home":
    home.render(go_to)
elif page == "Share a Skill":
    share_skill.render()
elif page == "Culture Archive":
    archive.render()
elif page == "Find a Mentor":
    find_mentor.render()
else:
    constellation.render()

# Drawn last so the counts include anything the page just added
with st.sidebar:
    st.divider()
    st.caption(f"⭐ {len(data.seniors())} seniors · {len(data.students())} students · "
               f"{len(data.archive())} archive stars · {len(data.connections())} connections")
    st.caption("Crafting Constellations 🌌")
