import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const installedIfeExamples = pgTable("installed_ife_examples", {
  projectId: text("project_id").primaryKey(),
  kind: text("kind").$type<"shared" | "editable">().notNull(),
  installedAt: timestamp("installed_at").defaultNow().notNull(),
});
