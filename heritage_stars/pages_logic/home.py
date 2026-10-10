"""Home: a minimal hero, two big buttons, and the phrase of the day."""

import html

import streamlit as st

from core import branding
from core.phrases import phrase_of_the_day


def _hero():
    """Cream circle with the serif wordmark, flanked by thin ring outlines."""
    st.markdown(
        f"""
        <div class="haole-hero">
          <div class="haole-ring" style="left:-260px"></div>
          <div class="haole-ring" style="right:-260px"></div>
          <div class="haole-hero-circle">
            {branding.constellation_svg(54)}
            <div class="haole-mono" style="margin-top:0.6rem">{branding.TAGLINE.replace(". ", ".<br>")}</div>
            <div class="haole-wordmark">{branding.APP_NAME}</div>
            <div class="haole-hero-theme">CRAFTING<br>CONSTELLATIONS</div>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def _phrase_card():
    phrase, roman, language, meaning = phrase_of_the_day()
    roman_line = f"{html.escape(roman)} · " if roman else ""
    st.markdown(
        f"""
        <div class="haole-phrase">
          <div class="haole-mono haole-muted">Phrase of the day</div>
          <div class="haole-hand" style="font-size:3rem;margin:0.4rem 0">{html.escape(phrase)}</div>
          <div>{roman_line}{html.escape(language)}</div>
          <div class="haole-muted">&ldquo;{html.escape(meaning)}&rdquo;</div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render(go_to):
    """go_to(page_name) is a callback from app.py that switches pages."""
    _hero()

    _, middle, _ = st.columns([1, 3, 1])
    with middle:
        st.markdown(
            '<p style="text-align:center;font-size:1.2rem">Seniors and families share '
            "languages, recipes, and traditions. Students learn them in person, before "
            "they're lost.</p>",
            unsafe_allow_html=True,
        )
        left, right = st.columns(2)
        left.button("I want to teach", on_click=go_to, args=("Share a Skill",),
                    width="stretch", type="primary")
        right.button("I want to learn", on_click=go_to, args=("Find a Mentor",),
                     width="stretch", type="primary")

        _, link, _ = st.columns([1, 2, 1])
        link.button("Explore the constellation", on_click=go_to,
                    args=("Constellation & Archive",), type="tertiary", width="stretch")

        st.write("")
        _phrase_card()
