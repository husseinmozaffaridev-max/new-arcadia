import { describe, expect, it } from "vitest";
import fixture from "../../../../../fixtures/entertainment.json";
import type { Element } from "../types/element";
import { explorerActivities } from "./explorer-activities";

const activities = fixture.elements
  .filter((row) => row.type === "OperationalActivity")
  .map(
    (row): Element => ({
      id: row.id,
      modelId: row.model_id,
      type: "OperationalActivity",
      name: row.name,
      parentId: row.parent_id,
      status: "DRAFT",
      properties: {
        status: "DRAFT",
        capellaType: row.properties.capellaType,
        capellaSemanticId: row.properties.capellaSemanticId,
        capellaGraphicalId: row.properties.capellaGraphicalId,
      },
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }),
  );

describe("operational activities in the Explorer", () => {
  it("uses one entry per Entertainment activity and keeps the model hierarchy", () => {
    const displayed = explorerActivities(activities);
    const activity = (name: string) => {
      const entries = displayed.filter((element) => element.name === name);
      expect(entries).toHaveLength(1);
      return entries[0];
    };

    expect(activities).toHaveLength(40);
    expect(displayed).toHaveLength(24);
    expect(activity("Listen to Audio").parentId).toBe(
      activity("Use Entertainment Services").id,
    );
    expect(activity("Make Audio Announcement").parentId).toBeNull();
    expect(activity("Broadcast Audio/Video Information")).toBeDefined();
  });

  it("retains distinct activities with the same name", () => {
    const sample = activities.find(
      (element) => element.name === "Listen to Audio",
    );
    if (!sample) throw new Error("Missing Listen to Audio in IFE fixture");
    const displayed = explorerActivities([
      ...activities,
      { ...sample, id: "local", properties: undefined },
      {
        ...sample,
        id: "another-model",
        modelId: "another-model",
      },
    ]);

    expect(
      displayed.filter((element) => element.name === "Listen to Audio"),
    ).toHaveLength(3);
  });
});
