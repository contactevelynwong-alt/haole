"""Feature 4: The Constellation, the picture that ties every feature together."""

import streamlit as st

from core import data, graph


def render():
    st.title("✨ The Constellation")
    st.write(
        "Every piece of cultural knowledge is a **star**. Gold stars are cultures, "
        "seniors circle around them, tiny white stars are recipes, phrases, songs and "
        "stories, and blue stars are students. **Gold lines** are mentorships."
    )

    nodes, edges = graph.build_graph()

    choice = st.selectbox("Show", ["Show all cultures"] + data.all_cultures())
    if choice != "Show all cultures":
        nodes, edges = graph.filter_graph(nodes, edges, choice)

    # Stars added during this session glow (ids are remembered by the other pages)
    new_ids = st.session_state.get("new_star_ids", [])
    st.plotly_chart(graph.draw(nodes, edges, highlight_ids=new_ids),
                    width="stretch", config={"displayModeBar": False})

    stars, links, cultures = graph.metrics(nodes, edges)
    c1, c2, c3 = st.columns(3)
    c1.metric("⭐ Stars", stars)
    c2.metric("🤝 Connections", links)
    c3.metric("📖 Cultures preserved", cultures)

    if new_ids:
        st.caption("Glowing rings mark the stars added during this session.")
