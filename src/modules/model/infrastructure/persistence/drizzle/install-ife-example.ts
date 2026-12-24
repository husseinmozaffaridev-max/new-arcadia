import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import snapshot from "../../../../../../fixtures/entertainment.json";
import { db } from "./client";
import { installedIfeExamples } from "./schemas/installed-ife-example";
import { models } from "./schemas/model";

type FixtureRow = { id: string; project_id?: string; [key: string]: unknown };
const fixture: Record<string, FixtureRow[]> = snapshot;

function relocate(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === "string") return ids.get(value) ?? value;
  if (Array.isArray(value)) return value.map((child) => relocate(child, ids));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        ids.get(key) ?? key,
        relocate(child, ids),
      ]),
    );
  }
  return value;
}

/** Install only into an empty project. The marker is committed with the model. */
export async function installIfeExample(
  projectId: string,
  kind: "shared" | "editable",
) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${"ife:" + projectId}, 0))`,
    );
    const [existing] = await tx
      .select()
      .from(installedIfeExamples)
      .where(eq(installedIfeExamples.projectId, projectId));
    if (existing) {
      if (existing.kind !== kind)
        throw new Error(
          "IFE example already installed with a different access mode",
        );
      return false;
    }

    const [model] = await tx
      .select({ id: models.id })
      .from(models)
      .where(eq(models.projectId, projectId))
      .limit(1);
    if (model)
      throw new Error("The IFE example can only be installed in a new project");

    const ids = new Map(
      Object.values(fixture).flatMap((rows) =>
        rows.map((row) => [row.id, randomUUID()]),
      ),
    );
    for (const [table, rows] of Object.entries(fixture)) {
      const records = rows.map((row) =>
        relocate(
          "project_id" in row ? { ...row, project_id: projectId } : row,
          ids,
        ),
      );
      const relation = sql.identifier(table);
      await tx.execute(sql`INSERT INTO ${relation}
        SELECT * FROM jsonb_populate_recordset(NULL::${relation}, ${JSON.stringify(records)}::jsonb)`);
    }
    await tx.insert(installedIfeExamples).values({ projectId, kind });
    return true;
  });
}
