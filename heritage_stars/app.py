"""
Haole, the entry point.

Run with:   streamlit run app.py

This file only does four things:
  1. Loads the brand styles (core/branding.py)
  2. Loads the sample data into st.session_state (core/data.py)
  3. Draws the sidebar: logo + navigation
  4. Calls the render() function of the selected page (pages_logic/)
"""

import streamlit as st

from core import branding, data
from pages_logic import constellation, find_mentor, home, my_sessions, share_skill

st.set_page_config(page_title=branding.APP_NAME, layout="wide")
branding.inject_css()
data.init_state()

PAGES = ["Home", "Share a Skill", "Find a Mentor", "My Sessions", "Constellation & Archive"]


def go_to(page):
    """Button callback: switch the sidebar selection to another page."""
    st.session_state["nav"] = page


with st.sidebar:
    branding.show_logo(size=40)
    st.markdown(f'<div class="haole-mono haole-muted" style="margin:0.3rem 0 1.2rem">'
                f"{branding.TAGLINE}</div>", unsafe_allow_html=True)
    page = st.radio("Navigation", PAGES, key="nav", label_visibility="collapsed")

if page == "Home":
    home.render(go_to)
elif page == "Share a Skill":
    share_skill.render()
elif page == "Find a Mentor":
    find_mentor.render(go_to)
elif page == "My Sessions":
    my_sessions.render()
else:
    constellation.render()
