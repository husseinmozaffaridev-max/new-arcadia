"""Compare the saved Capella Entertainment representations with the editable fixture."""
import argparse
from collections import Counter
import json
from pathlib import Path
import xml.etree.ElementTree as ET

LAYERS = ("OAB", "SAB", "LAB", "PAB")
XMI_TYPE = "{http://www.omg.org/XMI}type"
XSI_TYPE = "{http://www.w3.org/2001/XMLSchema-instance}type"


def load_representations(directory):
    aird, = directory.glob("*.aird")
    capella, = directory.glob("*.capella")
    graphics = ET.parse(aird)
    semantics = ET.parse(capella)
    by_uid = {item.get("uid"): item for item in graphics.iter() if item.get("uid")}
    by_id = {item.get("id"): item for item in semantics.iter() if item.get("id")}
    for desc in graphics.iter("ownedRepresentationDescriptors"):
        name = desc.get("name", "")
        layer = next((layer for layer in LAYERS if name.startswith(f"[{layer}]")), None)
        if layer is None:
            continue
        representation = by_uid[desc.attrib["repPath"].rsplit("#", 1)[-1]]
        views = []
        for element in representation.iter():
            kind = element.get(XMI_TYPE, element.get(XSI_TYPE, "")).rsplit(":", 1)[-1]
            if kind not in {"DNode", "DNodeContainer", "DNodeList", "DNodeListElement", "DEdge"}:
                continue
            target = element.find("target")
            if target is None:
                continue
            href = target.get("href", "")
            if not href.split("#", 1)[0].endswith(".capella"):
                continue
            identifier = href.rsplit("#", 1)[-1]
            if identifier not in by_id:
                raise ValueError(f"{name} has a missing semantic target: {identifier}")
            views.append((kind, element.get("name") or by_id[identifier].get("name", "")))
        yield layer, name, [label for kind, label in views if kind != "DEdge"], [
            label for kind, label in views if kind == "DEdge"
        ]


def signatures(labels):
    return Counter(" ".join(label.casefold().split()) for label in labels)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("snapshot", type=Path)
    args = parser.parse_args()
    reference = list(load_representations(args.reference))
    if Counter(row[0] for row in reference) != {"OAB": 2, "SAB": 3, "LAB": 6, "PAB": 9}:
        raise ValueError("The reference does not contain the Capella 7.1 Entertainment Architecture Blank inventory")
    fixture = json.loads(args.snapshot.read_text(encoding="utf-8-sig"))
    print("| Capella representation | Saved nodes / edges | Fixture nodes / edges | Matching node / edge labels | Result |")
    print("| --- | ---: | ---: | ---: | --- |")
    failures = 0
    for layer, name, nodes, edges in reference:
        candidates = [view for view in fixture if view["type"] == layer]
        exact = next((view for view in candidates if view["name"].removeprefix(f"[{layer}]").strip() == name.removeprefix(f"[{layer}]").strip()), None)
        candidate = exact or (candidates[0] if candidates else None)
        if candidate is None:
            print(f"| {name} | {len(nodes)} / {len(edges)} | — | — | Missing layer |")
            failures += 1
            continue
        node_match = (signatures(nodes) & signatures(candidate["nodes"])).total()
        edge_match = (signatures(edges) & signatures(candidate["edges"])).total()
        matches = (exact is not None and signatures(nodes) == signatures(candidate["nodes"])
                   and signatures(edges) == signatures(candidate["edges"]))
        status = "Inventory matches" if matches else ("Inventory differs" if exact else "Reference view missing")
        failures += not matches
        print(f"| {name} | {len(nodes)} / {len(edges)} | {len(candidate['nodes'])} / {len(candidate['edges'])} | {node_match} / {edge_match} | {status} |")
    print(f"\n{len(reference) - failures}/{len(reference)} exact saved inventories. Layer fixtures are used for diagnostics where the named view is absent.")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
