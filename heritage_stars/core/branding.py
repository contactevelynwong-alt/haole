"""
Haole branding: colors, the logo, fonts, and the CSS that styles every page.

Use ONLY the colors below. If you want to change the look of the app,
this is the file to edit.
"""

import html
import math

import streamlit as st

APP_NAME = "Haole"
TAGLINE = "Generations connected. Stories preserved."

# ---- The palette (use only these) ----
GOLD = "#F2B53A"        # logo, headings, buttons, highlights, stars, links
NIGHT = "#14101F"       # main background
DEEP_NIGHT = "#1F1A2E"  # cards, sidebar, inputs, expanders
CREAM = "#FAF3E6"       # body text
MUTED = "#B8B0A2"       # captions, secondary text, faded "at risk" stars


def rgba(hex_color, alpha):
    """'#F2B53A', 0.3 -> 'rgba(242,181,58,0.3)' (for see-through versions of a color)."""
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return f"rgba({r},{g},{b},{alpha})"


def _star_shape_points(cx, cy, radius):
    """Five points of a star shape (top first), plus the center point."""
    points = []
    for i in range(5):
        angle = math.radians(-90 + i * 72)
        points.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    return points


def _sparkle(x, y, r):
    """A small four-pointed star as an SVG path."""
    k = r * 0.28
    return (f"M{x:.1f},{y - r:.1f} L{x + k:.1f},{y - k:.1f} L{x + r:.1f},{y:.1f} "
            f"L{x + k:.1f},{y + k:.1f} L{x:.1f},{y + r:.1f} L{x - k:.1f},{y + k:.1f} "
            f"L{x - r:.1f},{y:.1f} L{x - k:.1f},{y - k:.1f} Z")


def _mark(size, color=GOLD):
    """SVG pieces for the constellation mark: 6 stars joined by thin lines."""
    c = size / 2
    outer = _star_shape_points(c, c * 1.05, size * 0.4)
    # Draw the classic star by joining every second point: 0-2-4-1-3-0
    order = [0, 2, 4, 1, 3, 0]
    line = " ".join(f"{outer[i][0]:.1f},{outer[i][1]:.1f}" for i in order)
    stars = [_sparkle(x, y, size * 0.07) for x, y in outer]
    stars.append(_sparkle(c, c * 1.05, size * 0.05))  # small star in the middle
    return (f'<polyline points="{line}" fill="none" stroke="{color}" '
            f'stroke-width="{max(size / 90, 0.8):.2f}" stroke-opacity="0.75"/>'
            + "".join(f'<path d="{d}" fill="{color}"/>' for d in stars))


def constellation_svg(size=64, color=GOLD):
    """Just the constellation mark (used as a placeholder when there's no photo)."""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
            f'viewBox="0 0 {size} {size}">{_mark(size, color)}</svg>')


def logo_svg(size=48):
    """The full logo: constellation mark + the 'Haole' wordmark in DM Serif Display.
    size is the height in pixels. The whole logo is Star Gold."""
    width = size * 3.6
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:.0f}" height="{size}" '
        f'viewBox="0 0 {width:.0f} {size}" role="img" aria-label="{APP_NAME}">'
        + _mark(size)
        + f'<text x="{size * 1.12:.1f}" y="{size * 0.78:.1f}" fill="{GOLD}" '
          f'font-family="DM Serif Display, serif" font-size="{size * 0.92:.1f}">'
          f"{APP_NAME}</text></svg>"
    )


def show_logo(size=48, center=False):
    align = "center" if center else "left"
    st.markdown(f'<div style="text-align:{align}">{logo_svg(size)}</div>',
                unsafe_allow_html=True)


def pills(items):
    """Gold outlined 'pills' for tags (returns HTML)."""
    return " ".join(f'<span class="haole-pill">{html.escape(i)}</span>' for i in items)


def handwritten(text, size="1.6rem"):
    """Show text in Caveat, Star Gold (quotes, titles)."""
    st.markdown(f'<div class="haole-hand" style="font-size:{size}">{html.escape(text)}</div>',
                unsafe_allow_html=True)


def message(text):
    """A warm message: Deep Night box with a gold left border."""
    st.markdown(f'<div class="haole-message">{html.escape(text)}</div>',
                unsafe_allow_html=True)


def inject_css():
    """Load the fonts and style buttons, cards, messages and captions."""
    st.markdown(
        f"""
        <style>
        @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=DM+Mono&family=DM+Serif+Display&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=Noto+Sans:wght@400;600&family=Noto+Sans+SC:wght@400;600&display=swap');

        :root {{
          --gold: {GOLD}; --night: {NIGHT}; --deep: {DEEP_NIGHT};
          --cream: {CREAM}; --muted: {MUTED};
          --body-font: 'DM Sans', 'Noto Sans', 'Noto Sans SC', sans-serif;
        }}

        /* Body text: DM Sans, with Noto fallbacks for Chinese and other scripts */
        .stApp, .stApp p, .stApp li, .stApp label, .stApp input, .stApp textarea,
        .stApp button, .stApp div[data-baseweb="select"], .stMarkdown {{
          font-family: var(--body-font);
          color: var(--cream);
        }}
        .stApp p, .stApp li {{ font-size: 1.08rem; line-height: 1.6; }}

        /* Headings: DM Sans semibold in gold */
        .stApp h1, .stApp h2, .stApp h3, .stApp h4 {{
          font-family: var(--body-font) !important;
          font-weight: 600 !important;
          color: var(--gold) !important;
        }}

        a, a:visited {{ color: var(--gold) !important; }}

        /* Sidebar */
        section[data-testid="stSidebar"] {{ background-color: var(--deep); }}

        /* Buttons: gold with Night text, rounded, soft glow on hover */
        .stButton button, .stDownloadButton button, .stFormSubmitButton button {{
          background-color: var(--gold) !important;
          color: var(--night) !important;
          border: 1px solid var(--gold) !important;
          border-radius: 999px !important;
          font-weight: 600 !important;
          padding: 0.55rem 1.4rem !important;
          transition: box-shadow 0.2s ease;
        }}
        .stButton button p, .stDownloadButton button p, .stFormSubmitButton button p {{
          color: var(--night) !important; font-weight: 600;
        }}
        .stButton button:hover, .stDownloadButton button:hover,
        .stFormSubmitButton button:hover {{
          box-shadow: 0 0 18px {rgba(GOLD, 0.45)};
        }}
        /* "Outline" buttons (secondary): gold outline, used for small links/filters */
        .stButton button[kind="secondary"] {{
          background-color: transparent !important;
          color: var(--gold) !important;
        }}
        .stButton button[kind="secondary"] p {{ color: var(--gold) !important; }}
        /* Text-link buttons (tertiary) */
        .stButton button[kind="tertiary"] {{
          background: none !important; border: none !important;
          box-shadow: none !important; padding: 0 !important;
        }}
        .stButton button[kind="tertiary"] p {{
          color: var(--gold) !important; text-decoration: underline; font-weight: 500;
        }}

        /* Cards and expanders: Deep Night with a thin gold border (30%) */
        div[data-testid="stVerticalBlockBorderWrapper"],
        div[data-testid="stExpander"] details,
        div[data-testid="stForm"] {{
          background-color: var(--deep);
          border: 1px solid {rgba(GOLD, 0.3)} !important;
          border-radius: 14px;
        }}

        /* Inputs */
        .stApp input, .stApp textarea, div[data-baseweb="select"] > div {{
          background-color: var(--deep) !important;
          font-size: 1.08rem !important;
        }}

        /* Captions: Muted Cream */
        div[data-testid="stCaptionContainer"], div[data-testid="stCaptionContainer"] p,
        .haole-muted {{ color: var(--muted) !important; }}

        /* Success messages: Deep Night with a gold left border */
        div[data-testid="stAlert"] {{
          background-color: var(--deep) !important;
          border-left: 4px solid var(--gold) !important;
          border-radius: 10px;
        }}
        div[data-testid="stAlert"] p {{ color: var(--cream) !important; }}
        .haole-message {{
          background: var(--deep); border-left: 4px solid var(--gold);
          border-radius: 10px; padding: 0.9rem 1.1rem; margin: 0.6rem 0;
          color: var(--cream); font-size: 1.08rem;
        }}

        /* Handwritten touches */
        .haole-hand {{
          font-family: 'Caveat', 'Noto Sans SC', cursive; color: var(--gold);
          line-height: 1.25;
        }}

        /* Serif wordmark and small spaced-out mono tagline (from the brand inspiration) */
        .haole-wordmark {{
          font-family: 'DM Serif Display', serif; color: var(--gold); line-height: 1;
        }}
        .haole-mono {{
          font-family: 'DM Mono', monospace; text-transform: uppercase;
          letter-spacing: 0.22em; font-size: 0.8rem;
        }}

        /* Home hero: a Cream circle flanked by thin ring outlines */
        .haole-hero {{ position: relative; height: 440px; overflow: hidden; margin-bottom: 1rem; }}
        .haole-ring {{
          position: absolute; top: 50%; width: 420px; height: 420px; border-radius: 50%;
          border: 3px solid var(--cream); transform: translateY(-50%);
        }}
        .haole-hero-circle {{
          position: absolute; left: 50%; top: 50%; width: 420px; height: 420px;
          max-width: 92vw; max-height: 92vw;
          transform: translate(-50%, -50%); border-radius: 50%; background: var(--cream);
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          text-align: center; padding: 1.5rem;
        }}
        .haole-hero-circle .haole-mono {{
          color: var(--night); font-size: 0.66rem; letter-spacing: 0.16em; max-width: 78%;
        }}
        .haole-hero-circle .haole-wordmark {{ font-size: 6.2rem; margin: 0.4rem 0 0.6rem; }}
        .haole-hero-theme {{
          color: var(--night); font-family: var(--body-font); font-weight: 700;
          letter-spacing: 0.04em; font-size: 1.05rem; line-height: 1.35;
        }}

        /* Tag pills */
        .haole-pill {{
          display: inline-block; border: 1px solid var(--gold); color: var(--gold);
          border-radius: 999px; padding: 0.15rem 0.8rem; margin: 0.15rem 0.2rem 0.15rem 0;
          font-size: 0.95rem;
        }}

        /* Phrase of the day card */
        .haole-phrase {{
          background: var(--deep); border: 1px solid {rgba(GOLD, 0.3)};
          border-radius: 16px; padding: 1.4rem 1.6rem; text-align: center;
        }}
        </style>
        """,
        unsafe_allow_html=True,
    )
