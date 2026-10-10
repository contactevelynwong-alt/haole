# Haole

**Generations connected. Stories preserved.**

Seniors and families share languages, recipes, and traditions. Students learn
them in person, before they're lost.

Hackathon theme: **Crafting Constellations.** Every piece of cultural knowledge
is a star. Each culture is a constellation in the sky:

| What happens | What you see in the sky |
|---|---|
| A senior shares a skill | A new skill star joins their culture (a new culture starts a new constellation) |
| Someone adds a recipe, phrase, song, or story | A small gold star joins that culture |
| A session is confirmed | A gold line is drawn from that skill to a small, unnamed learner star |
| A skill nobody was learning gets its first student | The faded star turns full gold: "A fading star shines again." |

## Features

- **Home**: a minimal hero, "I want to teach" / "I want to learn", and a phrase of the day.
- **Share a Skill**: tell your story in your own words. Skills are tagged by AI
  (Claude) or by an offline keyword list. You can add photos, add a new culture,
  and choose whether your name is shown.
- **Find a Mentor**: mentors sorted by best fit, with no scores shown. Cards show
  first name and last initial, general area and general availability, and a
  short handwritten-style quote. Then "Request a session".
- **My Sessions**: students see their requests. Seniors (or family) accept, or
  suggest another time. Confirming a session creates a shareable **Story Card**
  (a 1080x1920 PNG).
- **Constellation & Archive**: the whole sky. Click a culture's star (or its
  button) to open its photo-first archive of recipes, phrases, songs, stories
  and skills.

### Privacy
- Names are always shown as first name + last initial (e.g. "Lily W."), or as
  "a community member" if the person chooses.
- Ages, addresses, exact neighborhoods, phone numbers and emails are never shown.
- What a student wants to learn is used only for their own matching.
- The constellation shows cultures and skills, never people's names.
- Sessions are always in public places (senior center, library, community center, school).

## Install

```bash
cd heritage_stars
pip install -r requirements.txt
```

## Optional: AI skill tagging

The app works fully offline. To let Claude tag skills:

```bash
export ANTHROPIC_API_KEY="your-key"
export ANTHROPIC_MODEL="claude-sonnet-5-5"   # optional, this is the default
```

On Streamlit Cloud, add `ANTHROPIC_API_KEY = "your-key"` under **Settings → Secrets**.

## Run

```bash
streamlit run app.py
```

Then open http://localhost:8501. Refreshing the browser resets everything to the sample data.

## Demo click path

1. **Home**: read the phrase of the day aloud. Click **I want to teach**.
2. **Share a Skill**: click **Try an example**, then add a photo under "Add photos".
   Click **Add my star**. You'll see gold tag pills and "A new star joins the sky."
3. **Find a Mentor**: Maya is selected. On **Lily W. · Cantonese**, click
   **Request a session**, keep the suggested day, time and place, and click **Send request**.
4. **My Sessions**: switch to **I'm a senior or family**. Lily W. is already
   selected. Click **Accept**. You'll see "Two generations, one story", then
   "A fading star shines again." The **Story Card** appears with a download button.
5. **Constellation & Archive**: click the **Cantonese** star (or the Cantonese
   button). Cards with photos come first (Grace's skills, with the photo you added),
   then everything else, newest first. Click **Back to sky**.

## How the code is organized

```
app.py                  entry point: styles, data, sidebar navigation
pages_logic/
  home.py               hero, two buttons, phrase of the day
  share_skill.py        Share a Skill (tagging, photos, new culture)
  find_mentor.py        mentor cards + "Request a session"
  my_sessions.py        student / senior views, accept or suggest a time
  constellation.py      sky view + culture view with its archive
  common.py             story card preview/download, archive cards
core/
  branding.py           colors, logo (SVG), fonts, all CSS
  data.py               loads CSVs into st.session_state; privacy helpers; sessions
  tagging.py            extract_skills(): Claude API or keyword fallback
  matching.py           best-fit sorting (skills, availability, neighborhood)
  graph.py              builds and draws the constellation (Plotly)
  share_card.py         makes the Story Card PNG (Pillow)
  phrases.py            phrase-of-the-day list
data/                   sample seniors, students, archive, connections (CSV)
assets/fonts/           Caveat, DM Sans, DM Serif Display, DM Mono, Noto Sans SC (for the Story Card)
.streamlit/config.toml  theme colors
```

### Brand
| Name | Hex | Used for |
|---|---|---|
| Star Gold | `#F2B53A` | logo, headings, buttons, highlights, stars |
| Night | `#14101F` | main background |
| Deep Night | `#1F1A2E` | cards, sidebar, inputs |
| Cream | `#FAF3E6` | body text |
| Muted Cream | `#B8B0A2` | captions, faded "at risk" stars |

Fonts: DM Serif Display (wordmark), DM Sans (headings and text), Caveat
(handwritten touches), DM Mono (small tagline), Noto Sans / Noto Sans SC
(Chinese and other scripts).

### Common tweaks
- **Add a phrase of the day**: add a line to `PHRASES` in `core/phrases.py`.
- **Add a tagging keyword**: add a line to `SKILL_KEYWORDS` in `core/tagging.py`.
- **Change the warm messages**: search for `branding.message(` in `pages_logic/`.
- **Change colors or fonts**: everything is in `core/branding.py`.
