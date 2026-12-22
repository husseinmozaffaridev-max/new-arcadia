import {
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { scenarioLifelines } from "./lifeline";
import { relationships } from "./relationship";
import { scenarios } from "./scenario";

export const scenarioMessages = pgTable("scenario_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  scenarioId: uuid("scenario_id")
    .references(() => scenarios.id, { onDelete: "cascade" })
    .notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  kind: varchar("kind", { length: 20 }).notNull().default("CALL"),
  sourceLifelineId: uuid("source_lifeline_id")
    .references(() => scenarioLifelines.id, { onDelete: "cascade" })
    .notNull(),
  targetLifelineId: uuid("target_lifeline_id")
    .references(() => scenarioLifelines.id, { onDelete: "cascade" })
    .notNull(),
  executionOrder: integer("execution_order").notNull(),
  exchangeRelationshipId: uuid("exchange_relationship_id").references(
    () => relationships.id,
    { onDelete: "set null" },
  ),
  exchangedItemId: varchar("exchanged_item_id", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
