"""Extract editable Architecture Blank view records from Capella 7.1 Entertainment."""
import argparse
from collections import Counter
import json
import re
from pathlib import Path
import xml.etree.ElementTree as ET

LAYERS = ("OAB", "SAB", "LAB", "PAB")
XMI_TYPE = "{http://www.omg.org/XMI}type"
XSI_TYPE = "{http://www.w3.org/2001/XMLSchema-instance}type"

PREFIX = {"OAB": "Operational", "SAB": "System", "LAB": "Logical", "PAB": "Physical"}
NODES = {"DNode", "DNodeContainer", "DNodeList", "DNodeListElement"}


def kind(element):
    return element.get(XMI_TYPE, element.get(XSI_TYPE, "")).rsplit(":", 1)[-1]


def semantic_record(item):
    return {
        "type": kind(item),
        "role": item.tag,
        "attributes": {k: v for k, v in item.attrib.items() if k not in {XMI_TYPE, XSI_TYPE}},
        **({"text": item.text} if item.text and item.text.strip() else {}),
        "children": [semantic_record(child) for child in item],
    }


def target_id(element):
    target = element.find("target")
    if target is None:
        return None
    href = target.get("href", "")
    return href.rsplit("#", 1)[-1] if href.split("#", 1)[0].endswith(".capella") else None


def native_element(source, prefix, semantic):
    original = kind(source)
    definition = semantic.get(source.get("abstractType", "").lstrip("#")) if original == "Part" else source
    if definition is not None:
        if kind(definition) == "Entity":
            return "OperationalActor" if definition.get("actor") == "true" else "OperationalEntity"
        if kind(definition) in {"SystemComponent", "LogicalComponent", "PhysicalComponent"}:
            if definition.get("actor") == "true":
                return f"{prefix}Actor"
            if prefix == "System":
                return "System"
            return "PhysicalNode" if prefix == "Physical" and definition.get("nature") == "NODE" else f"{prefix}Component"
    if original in {"SystemFunction", "LogicalFunction", "PhysicalFunction", "OperationalActivity", "OperationalProcess"}:
        return original
    if original in {"FunctionInputPort", "FunctionOutputPort", "ComponentPort"} and prefix != "Operational":
        return f"{prefix}{original}"
    if original == "PhysicalPort" and prefix != "Operational":
        return f"{prefix}LinkPort"
    if original == "FunctionalChain" and prefix != "Operational":
        return f"{prefix}FunctionalChain"
    if original == "ExchangeCategory" and prefix == "System":
        return "SystemExchangeCategory"
    if original == "ControlNode" and prefix == "Physical":
        return "PhysicalControlNode"
    if original == "PhysicalPath" and prefix == "Physical":
        return "PhysicalPath"
    if original == "Constraint":
        return f"{prefix}Constraint"
    return f"{prefix}ReferenceElement"


def notation_records(representation, known_ids):
    result = {}

    def walk(item, x, y, parent, hidden):
        identifier = item.get("element")
        bounds = item.find("layoutConstraint")
        if bounds is not None:
            x += int(bounds.get("x", 0))
            y += int(bounds.get("y", 0))
        hidden = hidden or item.get("visible") == "false"
        if identifier in known_ids:
            width = max(0, int(bounds.get("width", -1))) if bounds is not None else 0
            height = max(0, int(bounds.get("height", -1))) if bounds is not None else 0
            result[identifier] = (x, y, width, height, parent, hidden)
            parent = identifier
        for child in item.findall("children") + item.findall("edges"):
            walk(child, x, y, parent, hidden)

    for notation in representation.findall("./ownedAnnotationEntries/data"):
        if kind(notation) == "Diagram":
            walk(notation, 0, 0, None, False)
    return result


def extract(directory):
    aird, = directory.glob("*.aird")
    capella, = directory.glob("*.capella")
    graphics = ET.parse(aird)
    semantics = ET.parse(capella)
    by_uid = {item.get("uid"): item for item in graphics.iter() if item.get("uid")}
    by_id = {item.get("id"): item for item in semantics.iter() if item.get("id")}
    result = []
    for desc in graphics.iter("ownedRepresentationDescriptors"):
        name = desc.get("name", "")
        layer = next((layer for layer in LAYERS if name.startswith(f"[{layer}]")), None)
        if layer is None:
            continue
        view_id = desc.attrib["repPath"].rsplit("#", 1)[-1]
        representation = by_uid[view_id]
        visuals = [item for item in representation.iter()
                   if kind(item) in NODES | {"DEdge"} and target_id(item) in by_id]
        notation = notation_records(representation, {item.get("uid") for item in visuals})
        routes = {}
        for edge in representation.findall("./ownedAnnotationEntries/data/edges"):
            bends = edge.find("bendpoints")
            style = next((s for s in edge.findall("styles") if kind(s) == "ConnectorStyle"), None)
            if bends is not None and kind(bends) == "RelativeBendpoints":
                points = [[int(v) for v in re.findall(r"-?\d+", group)]
                          for group in re.findall(r"\[([^\]]+)\]", bends.get("points", ""))]
                if any(len(point) != 4 for point in points):
                    raise ValueError(f"Invalid relative bendpoints in {name}")
                routes[edge.get("element")] = {
                    "routing": style.get("routing", "Manual") if style is not None else "Manual",
                    "points": points,
                }
        nodes, edges = [], []
        for visual in visuals:
            uid = visual.attrib["uid"]
            semantic_id = target_id(visual)
            source = by_id[semantic_id]
            original_type = kind(source)
            details = {}
            if original_type in {"ControlNode", "SequenceLink", "FunctionalChain", "PhysicalPath",
                                 "ExchangeCategory", "PortAllocation", "ComponentPortAllocation"}:
                # Preserve semantic endpoints, membership order and control kinds separately
                # from the endpoints and containment of this graphical occurrence.
                details = {"semanticRecord": semantic_record(source)}
            label = visual.get("name") or source.get("name", "")
            if kind(visual) == "DEdge":
                edges.append({**details, **({"route": routes[uid]} if uid in routes else {}), "id": uid, "semanticId": semantic_id, "originalType": original_type,
                              "name": label, "source": visual.attrib["sourceNode"], "target": visual.attrib["targetNode"],
                              "hidden": notation.get(uid, (0, 0, 0, 0, None, False))[5]})
                continue
            type_name = native_element(source, PREFIX[layer], by_id)
            small = type_name.endswith("Port")
            x, y, width, height, parent, hidden = notation.get(uid, (0, 0, 0, 0, None, False))
            if uid not in notation:
                x = (len(nodes) % 8) * 210
                y = (len(nodes) // 8) * 100
            nodes.append({**details, "id": uid, "semanticId": semantic_id, "originalType": original_type,
                          "type": type_name, "name": label, "parent": parent,
                          "position": {"x": x, "y": y}, "size": {"width": width or (14 if small else 160),
                                                                "height": height or (14 if small else 52)},
                          "hidden": hidden})
        node_ids = {node["id"] for node in nodes}
        if any(edge["source"] not in node_ids or edge["target"] not in node_ids for edge in edges):
            raise ValueError(f"{name} has an unresolved visual endpoint")
        result.append({"id": view_id, "name": name, "type": layer, "nodes": nodes, "edges": edges})
    parent_of = {child: parent for parent in semantics.iter() for child in parent}
    for layer in LAYERS:
        diagrams = [v for v in result if v["type"] == layer]
        seen = set()
        members = []

        def include(identifier):
            if identifier in seen:
                return
            seen.add(identifier)
            item = by_id[identifier]
            original = kind(item)
            record = {"semanticId": identifier, "originalType": original, "name": item.get("name", "")}
            if original == "FunctionalExchange":
                for end in ("source", "target"):
                    record[end] = item.attrib[end].lstrip("#")
                    include(record[end])
                record["type"] = original
            else:
                record["type"] = native_element(item, PREFIX[layer], by_id)
                if original in {"FunctionInputPort", "FunctionOutputPort"}:
                    record["parent"] = parent_of[item].attrib["id"]
                    include(record["parent"])
                if original == "FunctionalChain":
                    record["semanticRecord"] = semantic_record(item)
                    for child in item:
                        if child.get("involved"):
                            include(child.attrib["involved"].lstrip("#"))
            members.append(record)

        for view in diagrams:
            for occurrence in view["nodes"] + view["edges"]:
                if occurrence["originalType"] == "FunctionalChain":
                    include(occurrence["semanticId"])
        diagrams[0]["chainMembers"] = members
    if Counter(view["type"] for view in result) != {"OAB": 2, "SAB": 3, "LAB": 6, "PAB": 9}:
        raise ValueError("Expected the 20 Capella 7.1 Entertainment Architecture Blank views")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(extract(args.reference), ensure_ascii=False), encoding="utf-8")

