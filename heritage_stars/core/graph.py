"""
Builds the constellation: nodes (stars) and edges (lines) from session_state,
then draws them with Plotly.

PRIVACY: the sky shows cultures, skills and archive entries, never people.
Each student learning a skill appears as a small, unnamed "learner" star.

Layout idea:
  * Each culture gets a fixed "center" in the sky (CULTURE_CENTERS).
  * Its skills sit on an inner ring, its archive entries on an outer ring.
  * Learner stars sit just outside the skill they are learning.
"""

import math
import random

import plotly.graph_objects as go

from core import data
from core.branding import CREAM, DEEP_NIGHT, GOLD, MUTED, NIGHT, rgba

# Fixed positions for each culture cluster (x, y). New cultures get a slot
# from EXTRA_CENTERS automatically.
CULTURE_CENTERS = {
    "Cantonese": (-7, 4.5),
    "Mexican": (7, 4.5),
    "Filipino": (7, -4.5),
    "Japanese": (-7, -4.5),
}
EXTRA_CENTERS = [(0, 0), (0, 9), (0, -9), (-14, 0), (14, 0)]

# How each node type looks. Edit sizes here (colors come from branding.py).
NODE_STYLE = {
    "culture": {"color": GOLD, "size": 34},
    "skill": {"color": GOLD, "size": 15},
    "skill_at_risk": {"color": rgba(MUTED, 0.4), "size": 15},
    "archive": {"color": GOLD, "size": 9},
    "learner": {"color": GOLD, "size": 8},
}
EDGE_STYLE = {
    "culture-skill": {"color": rgba(GOLD, 0.35), "width": 1.2},
    "culture-archive": {"color": rgba(GOLD, 0.18), "width": 1},
    "skill-learner": {"color": GOLD, "width": 2.5},  # a gold line = someone is learning
}


def _culture_centers(cultures):
    centers, extras = {}, iter(EXTRA_CENTERS)
    for culture in cultures:
        centers[culture] = CULTURE_CENTERS.get(culture) or next(extras, (0, 0))
    return centers


def _ring(center, index, count, radius, rng, start_deg=0, span_deg=360):
    """Position #index of count, spread over an arc of a circle, with jitter.
    By default the arc is the full circle."""
    step = span_deg / max(count, 1)
    angle = math.radians(start_deg + step * index) + rng.uniform(-0.12, 0.12)
    r = radius + rng.uniform(-0.2, 0.2)
    return center[0] + r * math.cos(angle), center[1] + r * math.sin(angle)


def _skills_by_culture():
    """{culture: [skill, ...]} from every senior's skills (no duplicates)."""
    result = {}
    for senior in data.seniors():
        skills = result.setdefault(senior["culture"], [])
        for skill in senior["skills"]:
            if skill.lower() not in [s.lower() for s in skills]:
                skills.append(skill)
    return result


def build_graph():
    """Return (nodes, edges).

    nodes: dict id -> {"id", "label", "type", "culture", "x", "y", "hover"}
    edges: list of {"source", "target", "kind"}
    """
    rng = random.Random(42)  # fixed seed so stars don't jump between reruns
    centers = _culture_centers(data.all_cultures())
    skills = _skills_by_culture()
    nodes, edges = {}, []

    for culture, center in centers.items():
        # 1) The culture's center star
        cid = f"C:{culture}"
        nodes[cid] = {"id": cid, "label": culture, "type": "culture", "culture": culture,
                      "x": center[0], "y": center[1],
                      "hover": f"<b>{culture}</b><br>Click to open this constellation"}

        # 2) Skills on an inner ring (leave the top open for the culture's name)
        group = skills.get(culture, [])
        for i, skill in enumerate(group):
            sid = f"K:{culture}:{skill.lower()}"
            x, y = _ring(center, i + 0.5, len(group), 2.0, rng, start_deg=155, span_deg=230)
            at_risk = data.skill_is_at_risk(culture, skill)
            nodes[sid] = {"id": sid, "label": skill, "culture": culture, "x": x, "y": y,
                          "type": "skill_at_risk" if at_risk else "skill",
                          "hover": f"<b>{skill}</b><br>"
                                   + ("No one is learning this yet" if at_risk else "Being passed down")}
            edges.append({"source": cid, "target": sid, "kind": "culture-skill"})

        # 3) Archive entries on an outer ring
        entries = [a for a in data.archive() if a["culture"] == culture]
        for i, a in enumerate(entries):
            x, y = _ring(center, i, len(entries), 3.3, rng, start_deg=20)
            nodes[a["id"]] = {"id": a["id"], "label": a["title"], "type": "archive",
                              "culture": culture, "x": x, "y": y,
                              "hover": f"<b>{a['title']}</b><br>{a['type']}"}
            edges.append({"source": cid, "target": a["id"], "kind": "culture-archive"})

    # 4) One small learner star per connection, just outside its skill
    for n, conn in enumerate(data.connections()):
        senior = data.find_person(conn["senior_id"])
        if not senior:
            continue
        sid = f"K:{senior['culture']}:{conn['skill'].lower()}"
        if sid not in nodes:
            continue  # skill not in the sky (e.g. only a language); skip quietly
        skill_node = nodes[sid]
        cx, cy = centers[senior["culture"]]
        angle = math.atan2(skill_node["y"] - cy, skill_node["x"] - cx) + rng.uniform(-0.5, 0.5)
        lid = f"L:{n}"
        nodes[lid] = {"id": lid, "label": "", "type": "learner", "culture": senior["culture"],
                      "x": skill_node["x"] + 0.9 * math.cos(angle),
                      "y": skill_node["y"] + 0.9 * math.sin(angle),
                      "hover": f"A learner<br>{conn['skill']}"}
        edges.append({"source": sid, "target": lid, "kind": "skill-learner"})

    return nodes, edges


def filter_graph(nodes, edges, culture):
    """Keep only one culture's cluster."""
    keep = {nid for nid, n in nodes.items() if n["culture"] == culture}
    nodes = {nid: n for nid, n in nodes.items() if nid in keep}
    edges = [e for e in edges if e["source"] in keep and e["target"] in keep]
    return nodes, edges


def draw(nodes, edges, height=640, show_labels=True):
    """Turn nodes + edges into a Plotly night-sky figure.
    Each point carries its node id in customdata, so clicks can be read back."""
    fig = go.Figure()

    # Faint background stars for atmosphere (fixed seed)
    rng = random.Random(7)
    if nodes:
        xs = [n["x"] for n in nodes.values()]
        ys = [n["y"] for n in nodes.values()]
        x0, x1, y0, y1 = min(xs) - 2, max(xs) + 2, min(ys) - 2, max(ys) + 2
    else:
        x0, x1, y0, y1 = -8, 8, -6, 6
    fig.add_trace(go.Scatter(
        x=[rng.uniform(x0, x1) for _ in range(260)],
        y=[rng.uniform(y0, y1) for _ in range(260)],
        mode="markers", hoverinfo="skip", showlegend=False,
        marker={"size": [rng.choice([1, 1.5, 2, 2.5]) for _ in range(260)],
                "color": rgba(CREAM, 0.15)},
    ))

    # Edges: one trace per kind so each kind has its own color/width
    for kind, style in EDGE_STYLE.items():
        ex, ey = [], []
        for e in edges:
            if e["kind"] != kind:
                continue
            a, b = nodes[e["source"]], nodes[e["target"]]
            ex += [a["x"], b["x"], None]
            ey += [a["y"], b["y"], None]
        if ex:
            fig.add_trace(go.Scatter(
                x=ex, y=ey, mode="lines", hoverinfo="skip", showlegend=False,
                line={"color": style["color"], "width": style["width"]},
            ))

    # Nodes: one trace per type
    for ntype, style in NODE_STYLE.items():
        group = [n for n in nodes.values() if n["type"] == ntype]
        if not group:
            continue
        fig.add_trace(go.Scatter(
            x=[n["x"] for n in group], y=[n["y"] for n in group],
            mode="markers",
            customdata=[n["id"] for n in group],
            hovertext=[n["hover"] for n in group], hoverinfo="text",
            showlegend=False,
            marker={"symbol": "star", "size": style["size"], "color": style["color"],
                    "line": {"width": 0}},
        ))

    # Culture names, on a Night background so they stay readable
    if show_labels:
        for n in nodes.values():
            if n["type"] == "culture":
                fig.add_annotation(x=n["x"], y=n["y"], text=n["label"], showarrow=False,
                                   yshift=30, bgcolor=NIGHT, borderpad=3,
                                   font={"color": GOLD, "size": 16, "family": "DM Sans, sans-serif"})

    fig.update_layout(
        height=height,
        paper_bgcolor=NIGHT, plot_bgcolor=NIGHT,
        margin={"l": 10, "r": 10, "t": 10, "b": 10},
        xaxis={"visible": False}, yaxis={"visible": False, "scaleanchor": "x"},
        hoverlabel={"bgcolor": DEEP_NIGHT, "bordercolor": GOLD,
                    "font": {"color": CREAM, "family": "DM Sans, sans-serif"}},
        dragmode=False, clickmode="event+select",
    )
    return fig
