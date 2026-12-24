import { importedChainGraph } from "../src/modules/model/ui/helpers/imported-chain-graph";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import type {
  ElementLayout,
  Viewport,
} from "../src/modules/model/domain/entities/diagram";
import type { ElementProperties } from "../src/modules/model/domain/entities/element";
import type { RelationshipProperties } from "../src/modules/model/domain/entities/relationship";
import { ConnectionPolicy } from "../src/modules/model/domain/policies/connection";
import { ElementType } from "../src/modules/model/domain/value-objects/element-type";
import { db } from "../src/modules/model/infrastructure/persistence/drizzle/client";
import {
  diagrams,
  elements,
  models,
  relationships,
} from "../src/modules/model/infrastructure/persistence/drizzle/schemas";
import {
  buildArchEdges,
  buildArchNodes,
  nodesToArchLayouts,
} from "../src/modules/model/ui/helpers/arch-canvas";

const layers = { OAB: "OA", SAB: "SA", LAB: "LA", PAB: "PA" } as const;
type ChainMember = {
  semanticId: string;
  type: string;
  originalType: string;
  name: string;
  parent?: string;
  source?: string;
  target?: string;
  semanticRecord?: Record<string, unknown>;
};
type ReferenceView = {
  chainMembers?: ChainMember[];
  id: string;
  type: keyof typeof layers;
  name: string;
  nodes: Array<
    Omit<ElementLayout, "elementId"> & {
      id: string;
      semanticId: string;
      originalType: string;
      semanticRecord?: Record<string, unknown>;
      type: string;
      name: string;
      parent: string | null;
      hidden?: boolean;
    }
  >;
  edges: Array<{
    route?: { routing: string; points: number[][] };
    id: string;
    semanticId: string;
    originalType: string;
    semanticRecord?: Record<string, unknown>;
    name: string;
    source: string;
    target: string;
    hidden: boolean;
  }>;
};

const nativeEdges = new Map([
  ["FunctionalExchange", "FunctionalExchange"],
  ["ComponentExchange", "ComponentExchange"],
  ["PhysicalLink", "PhysicalLink"],
  ["CommunicationMean", "CommunicationMean"],
  ["PortAllocation", "PortAllocation"],
  ["ComponentPortAllocation", "PortAllocation"],
]);

// These edges depict a chain, category or path, or a sequence between chain
// involvements. Their graphical endpoints need not be semantic endpoints.
const projectedEdges = new Map([
  ["FunctionalChain", "FunctionalChainProjection"],
  ["ExchangeCategory", "ExchangeCategoryProjection"],
  ["PhysicalPath", "PhysicalPathProjection"],
  ["SequenceLink", "SequenceLink"],
]);

function verifyCanvas(
  view: ReferenceView,
  saved: typeof diagrams.$inferSelect,
  elementRows: (typeof elements.$inferSelect)[],
  relationshipRows: (typeof relationships.$inferSelect)[],
) {
  assert.equal(saved.name, view.name, `${view.name}: diagram name`);
  assert.equal(saved.type, view.type, `${view.name}: diagram type`);
  const layouts = saved.elementLayouts as ElementLayout[];
  assert.equal(layouts.length, view.nodes.length, `${view.name}: layout count`);
  const layoutById = new Map(
    layouts.map((layout) => [layout.elementId, layout]),
  );
  const laidOut = new Set(layouts.map((layout) => layout.elementId));
  const canvasElements = elementRows
    .filter((element) => laidOut.has(element.id))
    .map((row) => ({
      ...row,
      type: ElementType.from(row.type).value,
      properties: row.properties as ElementProperties,
      status: "DRAFT" as const,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  const viewport = saved.viewport as Viewport;
  assert.equal(
    (viewport as Viewport & { capellaRepresentationId?: string })
      .capellaRepresentationId,
    view.id,
    `${view.name}: representation identity`,
  );
  const canvasRelationships = relationshipRows.map((row) => ({
    ...row,
    properties: row.properties as RelationshipProperties,
  }));
  const nodes = buildArchNodes(
    canvasElements,
    layouts,
    saved.modelId,
    view.type,
    canvasRelationships,
  );
  const renderedLayouts = new Map(
    nodesToArchLayouts(nodes).map((layout) => [layout.elementId, layout]),
  );
  const edges = buildArchEdges(
    canvasRelationships,
    new Set(nodes.map((node) => node.id)),
    saved.modelId,
    view.type,
    canvasElements,
    viewport.visibleRelationshipIds,
  );
  assert.equal(nodes.length, view.nodes.length, `${view.name}: node count`);
  assert.equal(edges.length, view.edges.length, `${view.name}: edge count`);
  const occurrences = new Map(
    canvasElements.map((row) => [row.id, row.properties.capellaGraphicalId]),
  );
  const elementById = new Map(canvasElements.map((row) => [row.id, row]));
  const expectedNodes = new Map(view.nodes.map((node) => [node.id, node]));
  const expectedEdges = new Map(view.edges.map((edge) => [edge.id, edge]));
  const edgeProperties = new Map(
    relationshipRows.map((row) => [
      row.id,
      row.properties as RelationshipProperties,
    ]),
  );
  const relationshipById = new Map(
    relationshipRows.map((row) => [row.id, row]),
  );
  for (const node of nodes) {
    const expected = expectedNodes.get(String(occurrences.get(node.id)));
    assert(expected, `${view.name}: node identity`);
    expectedNodes.delete(expected.id);
    const properties = elementById.get(node.id)?.properties;
    assert.equal(properties?.capellaSemanticId, expected.semanticId);
    assert.equal(properties?.capellaType, expected.originalType);
    assert.equal(elementById.get(node.id)?.type, expected.type);
    assert.deepEqual(properties?.capellaRecord, expected.semanticRecord);
    const layout = layoutById.get(node.id);
    assert.deepEqual(layout?.position, expected.position);
    assert.deepEqual(layout?.size, expected.size);
    const rendered = renderedLayouts.get(node.id);
    assert.deepEqual(
      rendered?.position,
      expected.position,
      `${view.name}: canvas node position`,
    );
    assert.deepEqual(
      rendered?.size,
      expected.size,
      `${view.name}: canvas node size`,
    );
    assert.equal(node.data.name, expected.name);
    assert.equal(
      node.parentId ? occurrences.get(node.parentId) : null,
      expected.parent,
    );
    assert.equal(Boolean(node.hidden), Boolean(expected.hidden));
  }
  for (const edge of edges) {
    const properties = edgeProperties.get(edge.id);
    const expected = expectedEdges.get(String(properties?.capellaGraphicalId));
    assert(expected, `${view.name}: edge identity`);
    expectedEdges.delete(expected.id);
    assert.equal(properties?.capellaSemanticId, expected.semanticId);
    assert.equal(properties?.capellaType, expected.originalType);
    assert.equal(edge.data?.name, expected.name);
    assert.equal(edge.data?.capellaType, expected.originalType);
    assert.deepEqual(properties?.capellaRecord, expected.semanticRecord);
    if (expected.route)
      assert.deepEqual(properties?.capellaRoute, expected.route);
    if (expected.semanticRecord) {
      assert.equal(
        edge.data?.relationshipType,
        nativeEdges.get(expected.originalType) ??
          projectedEdges.get(expected.originalType),
      );
    }
    assert.equal(occurrences.get(edge.source), expected.source);
    assert.equal(occurrences.get(edge.target), expected.target);
    assert.equal(Boolean(edge.hidden), expected.hidden);
  }
  console.log(
    `${view.name} | ${nodes.length} nodes | ${edges.length} edges | verified`,
  );
  return {
    fallbackNodes: nodes.filter((node) =>
      node.data.elementType.endsWith("ReferenceElement"),
    ).length,
    fallbackEdges: edges.filter(
      (edge) => relationshipById.get(edge.id)?.type === "CapellaReferenceLink",
    ).length,
  };
}

async function main() {
  const [file, projectId, mode] = process.argv.slice(2);
  if (!file || !projectId || !["--verify", "--apply"].includes(mode)) {
    throw new Error(
      "Usage: import-entertainment-representations <reference.json> <project-id> --verify|--apply",
    );
  }
  const views: ReferenceView[] = JSON.parse(await readFile(file, "utf8"));
  if (
    views.length !== 20 ||
    new Set(views.map((view) => view.id)).size !== 20
  ) {
    throw new Error("Expected 20 distinct reference views");
  }
  const verify = mode === "--verify";
  const rollback = new Error("Rollback verification");
  await db
    .transaction(async (tx) => {
      const projectModels = await tx
        .select()
        .from(models)
        .where(eq(models.projectId, projectId))
        .for("update");
      let imported = 0;
      let verified = 0;
      let skipped = 0;
      let fallbackNodes = 0;
      let fallbackEdges = 0;
      for (const [type, layer] of Object.entries(layers)) {
        const matching = projectModels.filter((model) => model.layer === layer);
        if (matching.length !== 1)
          throw new Error(
            `Expected one ${layer} model in project ${projectId}`,
          );
        const modelId = matching[0].id;
        const previousViews = await tx
          .select()
          .from(diagrams)
          .where(eq(diagrams.modelId, modelId));
        for (const view of views.filter((item) => item.type === type)) {
          const previous = previousViews.find((row) => row.name === view.name);
          if (previous) {
            if (
              (previous.viewport as { capellaRepresentationId?: string })
                .capellaRepresentationId !== view.id
            ) {
              throw new Error(
                `The project already contains a different diagram named ${view.name}`,
              );
            }
            if (!verify) {
              const routes = view.edges
                .filter((edge) => edge.route)
                .map((edge) => ({ id: edge.id, route: edge.route }));
              if (routes.length)
                await tx.execute(sql`
                UPDATE relationships r SET properties = r.properties || jsonb_build_object('capellaRoute', e.route)
                FROM jsonb_to_recordset(${JSON.stringify(routes)}::jsonb) AS e(id text,route jsonb)
                WHERE r.model_id = ${modelId} AND r.properties->>'capellaRepresentationId' = ${view.id}
                  AND r.properties->>'capellaGraphicalId' = e.id AND r.properties->'capellaRoute' IS DISTINCT FROM e.route
              `);
              for (const [table, items] of [
                [elements, view.nodes],
                [relationships, view.edges],
              ] as const) {
                const records = items
                  .filter((item) => item.semanticRecord)
                  .map((item) => ({
                    id: item.id,
                    record: item.semanticRecord,
                  }));
                if (records.length)
                  await tx.execute(sql`
                  UPDATE ${table} AS occurrence
                  SET properties = occurrence.properties || jsonb_build_object('capellaRecord', entry.record)
                  FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS entry(id text, record jsonb)
                  WHERE occurrence.model_id = ${modelId}
                    AND occurrence.properties->>'capellaRepresentationId' = ${view.id}
                    AND occurrence.properties->>'capellaGraphicalId' = entry.id
                    AND occurrence.properties->'capellaRecord' IS DISTINCT FROM entry.record
                `);
              }
            }
            const counts = verifyCanvas(
              view,
              previous,
              await tx
                .select()
                .from(elements)
                .where(eq(elements.modelId, modelId)),
              await tx
                .select()
                .from(relationships)
                .where(eq(relationships.modelId, modelId)),
            );
            fallbackNodes += counts.fallbackNodes;
            fallbackEdges += counts.fallbackEdges;
            verified++;
            skipped++;
            continue;
          }

          // A graphical occurrence has its own identity within a view.
          const idByOccurrence = new Map(
            view.nodes.map((node) => [node.id, randomUUID()]),
          );
          const nodeById = new Map(view.nodes.map((node) => [node.id, node]));
          const nodeRows = view.nodes.map((node) => {
            const elementType = ElementType.from(node.type);
            if (elementType.layer.value !== layer)
              throw new Error(`Unexpected type in ${view.name}`);
            return {
              id: idByOccurrence.get(node.id),
              modelId,
              layer,
              name: node.name,
              type: node.type,
              parentId: node.parent
                ? (idByOccurrence.get(node.parent) ?? null)
                : null,
              properties: {
                status: "DRAFT",
                capellaSemanticId: node.semanticId,
                capellaGraphicalId: node.id,
                ...(node.semanticRecord && {
                  capellaRecord: node.semanticRecord,
                }),
                capellaType: node.originalType,
                capellaRepresentationId: view.id,
              },
            };
          });
          const edgeRows = view.edges.map((edge) => {
            const source = nodeById.get(edge.source);
            const target = nodeById.get(edge.target);
            if (!source || !target)
              throw new Error(`Unknown endpoint in ${view.name}`);
            const mapped = nativeEdges.get(edge.originalType);
            const type =
              mapped &&
              ConnectionPolicy.getAllowedTypes(source.type, target.type).some(
                (allowed) => allowed.value === mapped,
              )
                ? mapped
                : (projectedEdges.get(edge.originalType) ??
                  "CapellaReferenceLink");
            return {
              id: randomUUID(),
              modelId,
              name: edge.name,
              type,
              sourceElementId: idByOccurrence.get(source.id) as string,
              targetElementId: idByOccurrence.get(target.id) as string,
              properties: {
                capellaSemanticId: edge.semanticId,
                capellaGraphicalId: edge.id,
                ...(edge.semanticRecord && {
                  capellaRecord: edge.semanticRecord,
                }),
                ...(edge.route && { capellaRoute: edge.route }),
                capellaType: edge.originalType,
                capellaRepresentationId: view.id,
                capellaHidden: edge.hidden,
              },
            };
          });
          const savedNodes = nodeRows.length
            ? await tx.insert(elements).values(nodeRows).returning()
            : [];
          const savedEdges = edgeRows.length
            ? await tx.insert(relationships).values(edgeRows).returning()
            : [];
          const viewport: Viewport & { capellaRepresentationId: string } = {
            x: 0,
            y: 0,
            zoom: 1,
            visibleRelationshipIds: edgeRows.map((edge) => edge.id),
            capellaRepresentationId: view.id,
          };
          const [savedView] = await tx
            .insert(diagrams)
            .values({
              modelId,
              type,
              name: view.name,
              viewport,
              description: "Imported from the Capella 7.1 Entertainment sample",
              elementLayouts: view.nodes.map((node) => ({
                elementId: idByOccurrence.get(node.id),
                position: node.position,
                size: node.size,
                hidden: node.hidden,
              })),
            })
            .returning();
          const counts = verifyCanvas(view, savedView, savedNodes, savedEdges);
          fallbackNodes += counts.fallbackNodes;
          fallbackEdges += counts.fallbackEdges;
          verified++;
          imported++;
        }
        const members =
          views.find((view) => view.type === type && view.chainMembers)
            ?.chainMembers ?? [];
        if (members.length) {
          const known = new Map<string, string>();
          for (const table of [elements, relationships] as const) {
            const rows = await tx
              .select({
                id: table.id,
                semantic: sql<string>`${table.properties}->>'capellaSemanticId'`,
              })
              .from(table)
              .where(eq(table.modelId, modelId))
              .orderBy(table.id);
            for (const row of rows)
              if (row.semantic)
                known.set(
                  (table === elements ? "node:" : "edge:") + row.semantic,
                  row.id,
                );
          }
          const nodeId = (semantic: string) => {
            const id = known.get("node:" + semantic);
            assert(id, `Missing chain dependency ${semantic}`);
            return id;
          };
          for (const member of members) {
            const edge = member.originalType === "FunctionalExchange";
            const key = (edge ? "edge:" : "node:") + member.semanticId;
            if (known.has(key)) continue;
            assert(!verify, `Missing semantic chain member: ${member.name}`);
            const row = {
              id: randomUUID(),
              modelId,
              name: member.name,
              type: member.type,
              properties: {
                status: "DRAFT",
                capellaSemanticId: member.semanticId,
                capellaType: member.originalType,
                capellaRecord: member.semanticRecord,
              },
            };
            if (edge) {
              assert(member.source && member.target);
              await tx
                .insert(relationships)
                .values({
                  ...row,
                  sourceElementId: nodeId(member.source),
                  targetElementId: nodeId(member.target),
                });
            } else {
              assert.equal(ElementType.from(member.type).layer.value, layer);
              await tx
                .insert(elements)
                .values({
                  ...row,
                  layer,
                  parentId: member.parent ? nodeId(member.parent) : null,
                });
            }
            known.set(key, row.id);
          }
          const readOccurrences = async (
            table: typeof elements | typeof relationships,
          ) =>
            tx
              .select({
                id: table.id,
                properties: sql<Record<string, unknown>>`${table.properties}`,
              })
              .from(table)
              .where(eq(table.modelId, modelId))
              .orderBy(table.id);
          const modelNodes = await readOccurrences(elements);
          const modelEdges = await readOccurrences(relationships);
          for (const chain of modelNodes.filter(
            (row) => row.properties.capellaType === "FunctionalChain",
          )) {
            if (chain.properties.chainGraph) continue;
            const graph = importedChainGraph(chain, modelNodes, modelEdges);
            assert(
              graph && !verify,
              `Missing editable graph on imported chain ${chain.id}`,
            );
            await tx
              .update(elements)
              .set({
                properties: sql`${elements.properties} || jsonb_build_object('chainGraph', ${JSON.stringify(graph)}::jsonb)`,
              })
              .where(eq(elements.id, chain.id));
          }
        }
      }
      console.log(
        JSON.stringify({
          imported,
          verified,
          skipped,
          fallbackNodes,
          fallbackEdges,
          persistence: verify ? "rollback" : "saved",
        }),
      );
      if (verify) throw rollback;
    })
    .catch((error) => {
      if (error !== rollback) throw error;
    });
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(
      error instanceof Error ? error.message || error.name : "Import failed",
    );
    if (error instanceof AggregateError)
      console.error(error.errors.map((cause) => cause.code ?? cause.message));
    process.exit(1);
  },
);
