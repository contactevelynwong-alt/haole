# ⭐ Heritage Stars

**Learn what you can't learn online, from the people who carry it.**

In America, culture fades one generation at a time. Grandparents speak the
language and know the recipes, but grandchildren often don't. Heritage Stars
connects generations so that knowledge gets passed down.

Hackathon theme: **Crafting Constellations.** Every piece of cultural knowledge
is a **star**, and the app connects stars into constellations:

| Action | What happens in the sky |
|---|---|
| A senior shares a skill | A new senior star joins their culture's cluster |
| Anyone adds a recipe, phrase, song, or story | A small white star joins that culture (linked to whoever shared it) |
| A student connects with a mentor | A **gold line** is drawn between the student and the senior |
| A student adds what they learned | A new star appears, linked to **both** the student and the senior |

## Install

```bash
cd heritage_stars
pip install -r requirements.txt
```

## Optional: AI skill tagging

The app works fully **offline**: skill tags come from a keyword dictionary in
`core/tagging.py`. To use Claude for tagging instead:

```bash
export ANTHROPIC_API_KEY="your-key"
export ANTHROPIC_MODEL="claude-sonnet-5-5"   # optional, this is the default
```

The Share a Skill page shows a small caption saying whether AI or the keyword
fallback was used. If the API call fails for any reason, the app falls back to
keywords on its own.

## Run

```bash
streamlit run app.py
```

Then open http://localhost:8501.

## Demo click path (about 3 minutes)

1. **Home**: the "fading constellation" (1st Gen has 5 stars, 3rd Gen has 1 dim star).
   Click **⭐ Share a Skill**.
2. **Share a Skill**: click **✨ Try an example**. It fills in Grace Lau, Richmond,
   Cantonese, Sat AM / Sun PM, and the Guangzhou story. Click **⭐ Add my star**.
   You'll see the tags *Cantonese, Dumpling making, Erhu*, balloons, and
   "You just added a new star to the Cantonese constellation!"
3. **Culture Archive**: in Browse, set Culture = **Cantonese** (dumplings, two
   phrases, the erhu song). Open **Add to the Archive**: Type = Phrase,
   Title = `Jo san (早晨) - Good morning`, Culture = Cantonese, Content =
   `Good morning! Say it to your grandma.`, Shared by = Lily Wong. Click
   **Add to the Archive**, then see the new card at the top of Browse.
4. **Find a Mentor**: Maya is preselected (Richmond, wants Cantonese + family
   recipes). Her top matches include Grace Lau (the star you just added) and
   Lily Wong. Open **Learn before you meet**, then click **🤝 Connect with Lily Wong**.
   Optionally fill in **Add what you learned to the Archive**; that entry is
   linked to both Maya and Lily.
5. **The Constellation**: Maya's blue star now has a **gold line** to Lily, and
   the new stars have glowing rings. Pick "Cantonese" in the filter to zoom in.
   The metrics count stars, connections, and cultures.

## How the code is organized

```
app.py                  entry point: loads data, sidebar navigation, calls a page
pages_logic/
  home.py               landing section + fading-constellation visual
  share_skill.py        Feature 1: Share a Skill
  archive.py            Feature 2: Culture Archive (Browse / Add)
  find_mentor.py        Feature 3: Find a Mentor + Connect
  constellation.py      Feature 4: The Constellation
core/
  data.py               loads CSVs into st.session_state; add_* helper functions
  tagging.py            extract_skills(): Claude API or keyword fallback
  matching.py           mentor score (70% skills, 20% availability, 10% neighborhood)
  graph.py              builds stars + lines and draws them with Plotly
data/                   sample seniors, students, archive, connections (CSV)
.streamlit/config.toml  dark night-sky theme
```

### Common tweaks

- **Add a keyword for tagging:** add a line to `SKILL_KEYWORDS` in `core/tagging.py`.
- **Teach matching a new synonym:** edit `SYNONYMS` in `core/matching.py`.
- **Mark two neighborhoods as nearby:** edit `NEARBY` in `core/matching.py`.
- **Move a culture cluster or change star colors:** edit `CULTURE_CENTERS` /
  `NODE_STYLE` in `core/graph.py`.
- **Change the sample data:** edit the CSVs in `data/`. List fields are
  separated by semicolons, e.g. `Sat AM;Sun PM`.

New entries live in `st.session_state` only. Refreshing the browser resets the
demo back to the sample data, which makes it easy to run the demo again.
