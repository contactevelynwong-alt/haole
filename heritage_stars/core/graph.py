"""
Builds the constellation: nodes (stars) and edges (lines) from session_state,
then draws them with Plotly.

Layout idea:
  * Each culture gets a fixed "center" in the sky (CULTURE_CENTERS).
  * The culture node sits at the center; its seniors and archive entries
    are placed on circles around it, with a little random jitter.
  * Students float between clusters: at the average position of the seniors
    they are connected to (or near their own culture's archive entries).
"""

import math
import random

import plotly.graph_objects as go

from core import data

# Fixed positions for each culture cluster (x, y). New cultures get a slot
# from EXTRA_CENTERS automatically.
CULTURE_CENTERS = {
    "Cantonese": (-7, 4.5),
    "Mexican": (7, 4.5),
    "Filipino": (7, -4.5),
    "Japanese": (-7, -4.5),
}
EXTRA_CENTERS = [(0, 9), (0, -9), (-14, 0), (14, 0), (0, 0)]

# How each node type looks. Edit colors/sizes here.
NODE_STYLE = {
    "culture": {"color": "#f5c542", "size": 34, "symbol": "star"},
    "senior": {"color": "#ffe9a8", "size": 20, "symbol": "star"},
    "student": {"color": "#6fb7ff", "size": 15, "symbol": "star"},
    "archive": {"color": "#ffffff", "size": 9, "symbol": "star"},
}
EDGE_STYLE = {
    "culture-senior": {"color": "rgba(245,197,66,0.35)", "width": 1.5},
    "culture-archive": {"color": "rgba(255,255,255,0.15)", "width": 1},
    "senior-archive": {"color": "rgba(255,255,255,0.35)", "width": 1},
    "student-archive": {"color": "rgba(111,183,255,0.5)", "width": 1.2},
    "mentorship": {"color": "#f5c542", "width": 3.5},  # the highlighted gold line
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
    angle = math.radians(start_deg + step * index) + rng.uniform(-0.15, 0.15)
    r = radius + rng.uniform(-0.25, 0.25)
    return center[0] + r * math.cos(angle), center[1] + r * math.sin(angle)


def build_graph():
    """Return (nodes, edges).

    nodes: dict id -> {"id", "label", "type", "culture", "x", "y", "hover"}
    edges: list of {"source", "target", "kind"}
    """
    rng = random.Random(42)  # fixed seed so stars don't jump between reruns
    seniors, students = data.seniors(), data.students()
    archive, connections = data.archive(), data.connections()

    centers = _culture_centers(data.all_cultures())
    nodes, edges = {}, []

    # 1) Culture stars at the center of each cluster
    for culture, (x, y) in centers.items():
        nodes[f"C:{culture}"] = {
            "id": f"C:{culture}", "label": culture, "type": "culture",
            "culture": culture, "x": x, "y": y,
            "hover": f"<b>{culture}</b><br>Culture constellation",
        }

    # 2) Seniors on an inner ring around their culture
    for culture, center in centers.items():
        group = [s for s in seniors if s["culture"] == culture]
        for i, s in enumerate(group):
            # Leave the top of the circle empty so the culture label stays readable
            x, y = _ring(center, i + 0.5, len(group), 1.9, rng, start_deg=140, span_deg=260)
            nodes[s["id"]] = {
                "id": s["id"], "label": s["name"], "type": "senior",
                "culture": culture, "x": x, "y": y,
                "hover": f"<b>{s['name']}</b> (Senior)<br>{', '.join(s['skills'])}",
            }
            edges.append({"source": f"C:{culture}", "target": s["id"], "kind": "culture-senior"})

    # 3) Archive entries on an outer ring around their culture
    for culture, center in centers.items():
        group = [a for a in archive if a["culture"] == culture]
        for i, a in enumerate(group):
            x, y = _ring(center, i + 0.5, len(group), 3.4, rng)
            nodes[a["id"]] = {
                "id": a["id"], "label": a["title"], "type": "archive",
                "culture": culture, "x": x, "y": y,
                "hover": f"<b>{a['title']}</b><br>{a['type']} · shared by {data.person_name(a['shared_by'])}",
            }
            edges.append({"source": f"C:{culture}", "target": a["id"], "kind": "culture-archive"})

    # 4) Students: between the seniors they're connected to
    for st_ in students:
        linked = [c["senior_id"] for c in connections
                  if c["student_id"] == st_["id"] and c["senior_id"] in nodes]
        if linked:
            xs = [nodes[sid]["x"] for sid in linked]
            ys = [nodes[sid]["y"] for sid in linked]
            # Pull the student toward the middle of the sky so the line is visible
            x = sum(xs) / len(xs) * 0.5 + rng.uniform(-0.4, 0.4)
            y = sum(ys) / len(ys) * 0.5 + rng.uniform(-0.4, 0.4)
            culture = nodes[linked[0]]["culture"]
        else:
            # Not connected yet: wait quietly near the middle of the sky
            x, y = rng.uniform(-1.5, 1.5), rng.uniform(-1.2, 1.2)
            culture = ""
        nodes[st_["id"]] = {
            "id": st_["id"], "label": st_["name"], "type": "student",
            "culture": culture, "x": x, "y": y,
            "hover": f"<b>{st_['name']}</b> (Student)<br>Wants to learn: {', '.join(st_['wants_to_learn'])}",
        }

    # 5) Edges for who shared what, and mentorship lines
    for a in archive:
        if a["shared_by"] in nodes:
            kind = "student-archive" if nodes[a["shared_by"]]["type"] == "student" else "senior-archive"
            edges.append({"source": a["shared_by"], "target": a["id"], "kind": kind})
        if a.get("linked_senior_id") in nodes:
            edges.append({"source": a["linked_senior_id"], "target": a["id"], "kind": "senior-archive"})

    for c in connections:
        if c["student_id"] in nodes and c["senior_id"] in nodes:
            edges.append({"source": c["student_id"], "target": c["senior_id"], "kind": "mentorship"})

    return nodes, edges


def filter_graph(nodes, edges, culture):
    """Keep only one culture's cluster (plus students connected to it)."""
    keep = {nid for nid, n in nodes.items() if n["culture"] == culture}
    # Include students whose mentors are in this culture
    for e in edges:
        if e["kind"] == "mentorship" and e["target"] in keep:
            keep.add(e["source"])
    nodes = {nid: n for nid, n in nodes.items() if nid in keep}
    edges = [e for e in edges if e["source"] in keep and e["target"] in keep]
    return nodes, edges


def draw(nodes, edges, highlight_ids=(), height=700):
    """Turn nodes + edges into a Plotly night-sky figure.
    highlight_ids: node ids to draw with a glowing ring (e.g. newest stars)."""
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
        x=[rng.uniform(x0, x1) for _ in range(250)],
        y=[rng.uniform(y0, y1) for _ in range(250)],
        mode="markers", hoverinfo="skip", showlegend=False,
        marker={"size": [rng.choice([1, 1.5, 2, 2.5]) for _ in range(250)],
                "color": "rgba(255,255,255,0.35)"},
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

    # Glow ring behind highlighted (newest) stars
    glow = [nodes[i] for i in highlight_ids if i in nodes]
    if glow:
        fig.add_trace(go.Scatter(
            x=[n["x"] for n in glow], y=[n["y"] for n in glow],
            mode="markers", hoverinfo="skip", showlegend=False,
            marker={"size": 44, "color": "rgba(245,197,66,0.25)",
                    "line": {"color": "#f5c542", "width": 2}},
        ))

    # Nodes: one trace per type (this also builds the legend)
    legend_names = {"culture": "Culture", "senior": "Senior",
                    "student": "Student", "archive": "Archive entry"}
    for ntype, style in NODE_STYLE.items():
        group = [n for n in nodes.values() if n["type"] == ntype]
        if not group:
            continue
        show_text = ntype in ("culture", "senior", "student")
        fig.add_trace(go.Scatter(
            x=[n["x"] for n in group], y=[n["y"] for n in group],
            mode="markers+text" if show_text else "markers",
            text=[n["label"] for n in group] if show_text else None,
            textposition="top center" if ntype == "culture" else "bottom center",
            textfont={"color": style["color"], "size": 14 if ntype == "culture" else 11},
            hovertext=[n["hover"] for n in group], hoverinfo="text",
            name=legend_names[ntype],
            marker={"symbol": style["symbol"], "size": style["size"], "color": style["color"],
                    "line": {"color": "rgba(255,255,255,0.6)", "width": 0.5}},
        ))

    fig.update_layout(
        height=height,
        paper_bgcolor="#0b1026", plot_bgcolor="#0b1026",
        margin={"l": 10, "r": 10, "t": 10, "b": 10},
        xaxis={"visible": False}, yaxis={"visible": False, "scaleanchor": "x"},
        legend={"font": {"color": "white"}, "orientation": "h", "y": -0.02},
        hoverlabel={"bgcolor": "#1a2245", "font": {"color": "white"}},
        dragmode="pan",
    )
    return fig


def metrics(nodes, edges):
    """(stars, student-senior connections, cultures preserved)."""
    stars = len(nodes)
    links = sum(1 for e in edges if e["kind"] == "mentorship")
    cultures = sum(1 for n in nodes.values() if n["type"] == "culture")
    return stars, links, cultures
