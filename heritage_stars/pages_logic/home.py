"""Home: the landing section with the 'fading constellation' story."""

import plotly.graph_objects as go
import streamlit as st


def _fading_constellation():
    """1st Gen: 5 bright stars, 2nd Gen: 3, 3rd Gen: 1 dim star."""
    generations = [("1st Gen", 5, 1.0), ("2nd Gen", 3, 0.55), ("3rd Gen", 1, 0.2)]
    fig = go.Figure()
    for col, (label, count, brightness) in enumerate(generations):
        x_center = col * 3
        # Spread the stars in a little zig-zag so they look like a constellation
        xs = [x_center + (i - (count - 1) / 2) * 0.5 for i in range(count)]
        ys = [0.35 if i % 2 else -0.15 for i in range(count)]
        fig.add_trace(go.Scatter(
            x=xs, y=ys, mode="lines+markers", hoverinfo="skip", showlegend=False,
            line={"color": f"rgba(245,197,66,{brightness * 0.5})", "width": 1},
            marker={"symbol": "star", "size": 30, "color": f"rgba(245,197,66,{brightness})"},
        ))
        fig.add_annotation(x=x_center, y=-0.9, text=f"<b>{label}</b>", showarrow=False,
                           font={"color": f"rgba(255,255,255,{max(brightness, 0.45)})", "size": 16})
    fig.update_layout(
        height=230, paper_bgcolor="#0b1026", plot_bgcolor="#0b1026",
        margin={"l": 0, "r": 0, "t": 10, "b": 0},
        xaxis={"visible": False, "range": [-1.6, 7.6]},
        yaxis={"visible": False, "range": [-1.2, 0.8]},
    )
    return fig


def render(go_to):
    """go_to(page_name) is a callback from app.py that switches pages."""
    st.title("⭐ Heritage Stars")
    st.markdown("### Learn what you can't learn online, from the people who carry it.")

    st.plotly_chart(_fading_constellation(), width="stretch",
                    config={"displayModeBar": False, "staticPlot": True})
    st.markdown("*In America, culture fades one generation at a time. Let's relight it.*")

    st.write("")
    c1, c2, c3 = st.columns(3)
    c1.button("⭐ Share a Skill", on_click=go_to, args=("Share a Skill",),
              width="stretch", type="primary")
    c2.button("📖 Culture Archive", on_click=go_to, args=("Culture Archive",),
              width="stretch", type="primary")
    c3.button("🤝 Find a Mentor", on_click=go_to, args=("Find a Mentor",),
              width="stretch", type="primary")

    st.write("")
    st.markdown(
        "**How it works:** Seniors share what they know → each skill becomes a **star**. "
        "Recipes, phrases, songs and stories join their culture's cluster. "
        "When a student connects with a mentor, a **gold line** is drawn between them. "
        "Watch it all grow in **The Constellation**."
    )
