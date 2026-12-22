import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { ElementLayout } from "../src/modules/model/domain/entities/diagram";
import type { ElementProperties } from "../src/modules/model/domain/entities/element";
import type { RelationshipProperties } from "../src/modules/model/domain/entities/relationship";
import { contextFromModeState } from "../src/modules/model/domain/policies/architecture-mode-state";
import { resolveChainGraph } from "../src/modules/model/domain/policies/chain-graph";
import { ConnectionPolicy } from "../src/modules/model/domain/policies/connection";
import {
  scenarioExchangeCandidates,
  scenarioParticipant,
} from "../src/modules/model/domain/policies/scenario-exchange";
import { ElementType } from "../src/modules/model/domain/value-objects/element-type";
import { RelationshipType } from "../src/modules/model/domain/value-objects/relationship-type";
import { db } from "../src/modules/model/infrastructure/persistence/drizzle/client";
import { DrizzleDiagramRepository } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/diagram";
import { DrizzleElementRepository } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/element";
import {
  diagrams,
  elements,
  relationships,
  scenarioLifelines,
  scenarioMessages,
  scenarios,
} from "../src/modules/model/infrastructure/persistence/drizzle/schemas";
import { seedIFEProject } from "../src/modules/model/infrastructure/persistence/drizzle/seed";
import {
  buildArchEdges,
  buildArchNodes,
} from "../src/modules/model/ui/helpers/arch-canvas";
import { filterArchitecture } from "../src/modules/model/ui/helpers/architecture-filters";

const rollback = new Error("Rollback Entertainment test records");
const cases = [
  ["oa", "OAB", "OIS", "OperationalProcess", "CommunicationMean"],
  ["sa", "SAB", "SS", "SystemFunctionalChain", "ComponentExchange"],
  ["la", "LAB", "LS", "LogicalFunctionalChain", "ProvidedInterface"],
  ["pa", "PAB", "PS", "PhysicalFunctionalChain", "PhysicalLink"],
] as const;

const snapshots: {
  type: string;
  name: string;
  nodes: string[];
  edges: string[];
}[] = [];
const snapshotMode = process.argv.includes("--snapshot");

async function verify() {
  await db
    .transaction(async (tx) => {
      const { models } = await seedIFEProject({ projectId: randomUUID() }, tx);
      for (const [
        layer,
        diagramType,
        scenarioType,
        chainType,
        expected,
      ] of cases) {
        const modelId = models[layer];
        const rows = await tx
          .select()
          .from(elements)
          .where(eq(elements.modelId, modelId));
        const exchanges = await tx
          .select()
          .from(relationships)
          .where(eq(relationships.modelId, modelId));
        const view = (
          await tx.select().from(diagrams).where(eq(diagrams.modelId, modelId))
        ).find((row) => row.type === diagramType);
        assert(view);
        const canvas = rows.map((row) => ({
          ...row,
          properties: row.properties as ElementProperties,
          type: ElementType.from(row.type).value,
          status: "DRAFT" as const,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }));
        const layouts = (view.elementLayouts as ElementLayout[]).slice();
        if (snapshotMode) {
          const nodes = buildArchNodes(
            canvas,
            layouts,
            modelId,
            diagramType,
            exchanges,
          );
          const edges = buildArchEdges(
            exchanges.map((edge) => ({
              ...edge,
              properties: edge.properties as RelationshipProperties,
            })),
            new Set(nodes.map((node) => node.id)),
            modelId,
            diagramType,
            canvas,
          );
          snapshots.push({
            type: diagramType,
            name: view.name,
            nodes: nodes.map((node) => node.data.name),
            edges: edges.map((edge) => edge.data?.name ?? ""),
          });
          continue;
        }
        const flow = exchanges
          .filter((exchange) => exchange.type === "FunctionalExchange")
          .slice(0, 2);
        assert(flow[0]);
        const first = flow[0];
        const represented = (id: string) => {
          const element = canvas.find((candidate) => candidate.id === id);
          return (
            (element && ElementType.from(element.type).isPort()
              ? element.parentId
              : id) ?? id
          );
        };
        const prefix = chainType.replace(/FunctionalChain$|Process$/, "");
        const mode = { id: randomUUID(), type: `${prefix}Mode` };
        const modeContext = contextFromModeState(
          mode.id,
          [
            ...canvas.map((element) =>
              [
                represented(first.sourceElementId),
                represented(first.targetElementId),
              ].includes(element.id)
                ? {
                    ...element,
                    properties: {
                      ...element.properties,
                      availableInModes: [mode.id],
                    },
                  }
                : element,
            ),
            mode,
          ],
          exchanges,
        );
        assert(modeContext.relationshipIds.includes(first.id));
        const source = canvas.find(
          (element) => element.id === represented(first.sourceElementId),
        );
        assert(source);
        ConnectionPolicy.assertAllowed(
          ElementType.from(`${prefix}Constraint`),
          ElementType.from(source.type),
          RelationshipType.from("ConstraintLink"),
        );

        const [scenario] = await tx
          .insert(scenarios)
          .values({ modelId, scenarioType, name: "Entertainment check" })
          .returning();
        const lifelines = await tx
          .insert(scenarioLifelines)
          .values(
            [first.sourceElementId, first.targetElementId].map(
              (id, columnIndex) => ({
                scenarioId: scenario.id,
                representedElementType: "Function",
                representedElementExternalId: represented(id),
                name: `Participant ${columnIndex + 1}`,
                columnIndex,
              }),
            ),
          )
          .returning();
        assert(
          scenarioExchangeCandidates(
            scenarioParticipant(lifelines[0]) ?? "",
            scenarioParticipant(lifelines[1]) ?? "",
            canvas,
            exchanges,
          ).some((candidate) => candidate.id === first.id),
        );
        const [message] = await tx
          .insert(scenarioMessages)
          .values({
            scenarioId: scenario.id,
            name: "Message with an independent name",
            sourceLifelineId: lifelines[0].id,
            targetLifelineId: lifelines[1].id,
            executionOrder: 0,
            exchangeRelationshipId: first.id,
          })
          .returning();
        assert.equal(message.exchangeRelationshipId, first.id);

        const graphId = randomUUID();
        const branchNodes = flow.map((row, index) => ({
          id: `flow-${index}`,
          kind: "exchange" as const,
          referenceId: row.id,
        }));
        const context = resolveChainGraph(
          graphId,
          [
            ...canvas.map(({ id, type, parentId }) => ({ id, type, parentId })),
            {
              id: graphId,
              type: chainType,
              properties: {
                chainGraph: {
                  nodes: [
                    { id: "split", kind: "control", control: "AND" },
                    ...branchNodes,
                  ],
                  sequenceLinks: branchNodes.map((node) => ({
                    sourceId: "split",
                    targetId: node.id,
                  })),
                },
              },
            },
          ],
          exchanges,
        );
        assert.deepEqual(
          context?.relationshipIds,
          flow.map((row) => row.id),
        );

        if (layer === "pa") {
          const definition = canvas.find(
            (element) =>
              element.type === "PhysicalComponent" &&
              element.name === "Streaming Server Software",
          );
          assert(definition);
          const hosts = canvas
            .filter((element) => element.type === "PhysicalNode")
            .slice(0, 2);
          for (const [index, host] of hosts.entries()) {
            const [part] = await tx
              .insert(elements)
              .values({
                modelId,
                layer: "PA",
                type: "PhysicalPart",
                name: `Streaming Server Part ${index + 1}`,
                properties: {
                  status: "DRAFT",
                  partDefinitionId: definition.id,
                },
              })
              .returning();
            const [deployment] = await tx
              .insert(relationships)
              .values({
                modelId,
                type: "DeploymentLink",
                name: part.name,
                sourceElementId: part.id,
                targetElementId: host.id,
              })
              .returning();
            canvas.push({
              ...part,
              properties: part.properties as ElementProperties,
              type: "PhysicalPart",
              status: "DRAFT",
              createdAt: part.createdAt.toISOString(),
              updatedAt: part.updatedAt.toISOString(),
            });
            exchanges.push(deployment);
            layouts.push({
              elementId: part.id,
              position: { x: 0, y: 0 },
              size: { width: 140, height: 65 },
            });
          }
        }
        if (layer === "pa") {
          const definition = canvas.find(
            (element) =>
              element.type === "PhysicalComponent" &&
              element.name === "Streaming Server Software",
          );
          const parts = canvas.filter(
            (element) => element.type === "PhysicalPart",
          );
          assert(definition && parts.length === 2);
          const repository = new DrizzleElementRepository(tx);
          const port = await repository.createElement({
            modelId,
            layer: "PA",
            name: "Verification output port",
            parentId: definition.id,
            type: "PhysicalComponentPort",
          });
          await repository.updateElement({
            id: port.id,
            name: port.name,
            description: "Updated definition",
            properties: { status: "DRAFT", portDirection: "OUT" },
          });
          for (const part of parts) {
            const inherited = (
              await repository.findChildElements({ parentId: part.id })
            ).find(
              (element) => element.properties.definitionPortId === port.id,
            );
            assert.equal(inherited?.description, "Updated definition");
            assert.equal(inherited?.properties.portDirection, "OUT");
          }
          await repository.removeElement({ id: port.id });
          for (const part of parts) {
            assert(
              !(await repository.findChildElements({ parentId: part.id })).some(
                (element) => element.properties.definitionPortId === port.id,
              ),
            );
          }
        }
        const nodes = buildArchNodes(
          canvas,
          layouts,
          modelId,
          diagramType,
          exchanges,
        );
        const edges = buildArchEdges(
          exchanges.map((exchange) => ({
            ...exchange,
            properties: exchange.properties as RelationshipProperties,
          })),
          new Set(nodes.map((node) => node.id)),
          modelId,
          diagramType,
          canvas,
        );
        assert(
          nodes.some((node) => node.type === "function-node" && node.parentId),
        );
        assert(edges.some((edge) => edge.data?.relationshipType === expected));
        const repository = new DrizzleDiagramRepository(tx);
        const filters = ["hide-functions"];
        await repository.updateLayout({
          id: view.id,
          viewport: { x: 0, y: 0, zoom: 1, architectureFilters: filters },
        });
        const reloaded = await repository.findById({ id: view.id });
        assert.deepEqual(reloaded?.viewport.architectureFilters, filters);
        const filtered = filterArchitecture(nodes, edges, filters, new Set());
        assert(
          filtered.nodes.some(
            (node) => node.hidden && node.type === "function-node",
          ),
        );
        assert.equal(
          reloaded?.elementLayouts.length,
          view.elementLayouts.length,
        );

        if (layer === "pa") {
          assert.equal(
            new Set(
              nodes
                .filter((node) => node.data.elementType === "PhysicalPart")
                .map((node) => node.parentId),
            ).size,
            2,
          );
        }
        await tx.delete(relationships).where(eq(relationships.id, first.id));
        const [afterDelete] = await tx
          .select()
          .from(scenarioMessages)
          .where(eq(scenarioMessages.id, message.id));
        assert.equal(afterDelete?.exchangeRelationshipId, null);
        console.log(
          `${diagramType}: ${nodes.length} displayed nodes, ${edges.length} relationships. Graph and scenario reference passed.`,
        );
      }
      throw rollback;
    })
    .catch((error) => {
      if (error !== rollback) throw error;
    });
  if (snapshotMode) console.log(JSON.stringify(snapshots));
  else console.log("Entertainment checks passed. Test records rolled back.");
}
verify().then(
  () => process.exit(0),
  (error) => {
    console.error(
      error instanceof Error
        ? error.message
        : "Entertainment verification failed",
    );
    process.exit(1);
  },
);
