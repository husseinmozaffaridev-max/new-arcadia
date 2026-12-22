"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useServerMutation } from "@/modules/shared/ui/hooks/use-mutation";
import {
  contextFromModeState,
  isArchitectureModeOrState,
} from "../../domain/policies/architecture-mode-state";
import { ConnectionPolicy } from "../../domain/policies/connection";
import {
  isExchangePathType,
  isPathExchange,
  resolveExchangePath,
} from "../../domain/policies/exchange-path";
import {
  scenarioExchangeCandidates,
  scenarioParticipant,
} from "../../domain/policies/scenario-exchange";
import { bindScenarioExchange } from "../../presentation/server-actions/bind-scenario-exchange";
import { createBehaviorPart } from "../../presentation/server-actions/create-behavior-part";
import { generateArchitectureInterface } from "../../presentation/server-actions/generate-architecture-interface";
import { useGetLifelinesByScenarioId } from "../clients/get-lifelines-by-scenario-id";
import {
  getMessagesByScenarioIdKey,
  useGetMessagesByScenarioId,
} from "../clients/get-messages-by-scenario-id";
import { useGetScenariosByModelId } from "../clients/get-scenarios-by-model-id";
import { useRemoveRelationship } from "../clients/remove-relationship";
import { useUpdateElement } from "../clients/update-element";
import { useUpdateRelationship } from "../clients/update-relationship";
import type { ChainOverlay } from "../helpers/chain-overlay";
import { getDiagramPalette } from "../helpers/diagram";
import { getElementTypeInfo } from "../helpers/element";
import type { Element } from "../types/element";
import type {
  Relationship,
  RelationshipTypeValue,
} from "../types/relationship";

import { ChainGraphEditor } from "./chain-graph-editor";
import { ExchangeItemPayloadEditor } from "./exchange-item-payload-editor";

type Props = {
  diagramType: string;
  modelId: string;
  elements: Element[];
  relationships: Relationship[];
  onShowChain: (overlay: ChainOverlay) => void;
  insertContext: (elementIds: string[], relationshipIds?: string[]) => void;
  removeFromView: (elementId: string) => void;
  displayedElementIds: ReadonlySet<string>;
  createRelationship: (payload: {
    name: string;
    type: RelationshipTypeValue;
    sourceElementId: string;
    targetElementId: string;
  }) => void;
  synchronized: boolean;
  onSynchronizationChange: (enabled: boolean) => void;
};

function supportedItems(elements: Element[]) {
  return elements.filter((element) => element.type.endsWith("ExchangeItem"));
}

const field = "w-full rounded border bg-background px-2 py-1";
const button = "rounded border px-2 py-1 hover:bg-muted disabled:opacity-50";

function Picker({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ id: string; name: string }>;
}) {
  return (
    <label className="block space-y-1">
      <span>{label}</span>
      <select
        className={field}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ArchitectureTools({
  diagramType,
  modelId,
  elements,
  relationships,
  insertContext,
  onShowChain,
  removeFromView,
  displayedElementIds,
  createRelationship,
  synchronized,
  onSynchronizationChange,
}: Props) {
  const [tool, setTool] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [memberId, setMemberId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const operational = diagramType === "OAB";
  const physical = diagramType === "PAB";
  const scenarios = useGetScenariosByModelId(
    tool === "scenario" ? modelId : undefined,
  );
  const lifelines = useGetLifelinesByScenarioId(
    tool === "scenario" ? selectedId : undefined,
  );
  const messages = useGetMessagesByScenarioId(
    tool === "scenario" ? selectedId : undefined,
  );
  const updateRelationship = useUpdateRelationship();
  const updateElement = useUpdateElement();
  const removeRelationship = useRemoveRelationship();
  const element = elements.find((candidate) => candidate.id === selectedId);
  const componentExchange = relationships.find(
    (relationship) =>
      relationship.id === selectedId &&
      relationship.type === "ComponentExchange",
  );
  const selectedExchange = relationships.find(
    (relationship) => relationship.id === selectedId,
  );
  const items = supportedItems(elements);
  const contract = elements.find(
    (candidate) =>
      candidate.id === ownerId && candidate.type.endsWith("Interface"),
  );
  const allocatedIds =
    componentExchange?.properties?.allocatedFunctionalExchangeIds ?? [];
  const conveyedIds = new Set([
    ...(componentExchange?.properties?.conveyedExchangeItemIds ?? []),
    ...relationships
      .filter((relationship) => allocatedIds.includes(relationship.id))
      .flatMap(
        (relationship) =>
          relationship.properties?.conveyedExchangeItemIds ?? [],
      ),
  ]);
  const placementsFor = (id: string) => {
    const endpoint = elements.find((candidate) => candidate.id === id);
    const owner =
      endpoint && getElementTypeInfo(endpoint.type).category === "port"
        ? endpoint.parentId
        : endpoint?.id;
    return relationships
      .filter(
        (relationship) =>
          relationship.type === "DeploymentLink" &&
          relationship.sourceElementId === owner,
      )
      .map((relationship) => ({
        id: relationship.id,
        name:
          elements.find(
            (candidate) => candidate.id === relationship.targetElementId,
          )?.name ?? relationship.name,
      }));
  };
  const path = element?.properties?.exchangePath ?? [];
  const pathLabel = operational ? "Operational Process" : "Functional Chain";
  const palette = getDiagramPalette(diagramType);
  const supported = elements.filter((candidate) =>
    palette.elementTypes.includes(candidate.type),
  );
  const owner = elements.find((candidate) => candidate.id === ownerId);
  const managedType = tool === "deployment" ? "DeploymentLink" : "Allocation";
  const managedSources = owner
    ? supported.filter((candidate) => {
        if (candidate.id === owner.id) return false;
        if (tool === "role" && candidate.type !== "OperationalRole")
          return false;
        if (
          tool === "allocation" &&
          getElementTypeInfo(candidate.type).category !== "function"
        )
          return false;
        return ConnectionPolicy.getAllowedTypes(
          candidate.type,
          owner.type,
        ).some((type) => type.value === managedType);
      })
    : [];
  const allocations = relationships.filter(
    (relationship) =>
      relationship.type === managedType &&
      relationship.targetElementId === ownerId,
  );
  const pathOptions = relationships
    .filter((relationship) => isPathExchange(relationship.type, operational))
    .filter((relationship) =>
      resolveExchangePath(
        [...path, relationship.id],
        elements,
        relationships,
        operational,
      ),
    );

  const savePath = (exchangePath: string[]) => {
    if (!element) return;
    updateElement.mutate(
      {
        id: element.id,
        name: element.name,
        description: element.description,
        properties: { status: element.status, exchangePath },
      },
      { onError: ({ message }) => toast.error(message) },
    );
    setMemberId("");
  };

  const saveItems = (ids: string[]) => {
    if (tool === "items" && selectedExchange) {
      updateRelationship.mutate(
        {
          id: selectedExchange.id,
          modelId,
          properties: { conveyedExchangeItemIds: ids },
        },
        { onError: ({ message }) => toast.error(message) },
      );
    } else if (contract) {
      updateElement.mutate(
        {
          id: contract.id,
          name: contract.name,
          description: contract.description,
          properties: { status: contract.status, exchangeItemIds: ids },
        },
        { onError: ({ message }) => toast.error(message) },
      );
    }
  };

  const queryClient = useQueryClient();
  const createPart = useServerMutation({
    mutationFn: createBehaviorPart,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["get-elements-by-model-id", modelId],
      });
      queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
    },
  });
  const generateInterface = useServerMutation({
    mutationFn: generateArchitectureInterface,
    onSuccess: ({ data }) => {
      queryClient.invalidateQueries({
        queryKey: ["get-elements-by-model-id", modelId],
      });
      queryClient.invalidateQueries({
        queryKey: ["get-relationships-by-model-id", modelId],
      });
      queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
      setOwnerId(data);
    },
  });
  const bindExchange = useServerMutation({
    mutationFn: bindScenarioExchange,
    onSuccess: (_data, input) => {
      if (input)
        queryClient.invalidateQueries({
          queryKey: getMessagesByScenarioIdKey(input.scenarioId),
        });
    },
  });
  const scenarioParticipants = new Map(
    (lifelines.data ?? []).map((lifeline) => [
      lifeline.id,
      scenarioParticipant(lifeline),
    ]),
  );
  const selectedMessage = (messages.data ?? []).find(
    (message) => message.id === ownerId,
  );
  const sourceParticipant =
    selectedMessage &&
    scenarioParticipants.get(selectedMessage.sourceLifelineId);
  const targetParticipant =
    selectedMessage &&
    scenarioParticipants.get(selectedMessage.targetLifelineId);
  const messageExchanges =
    sourceParticipant && targetParticipant
      ? scenarioExchangeCandidates(
          sourceParticipant,
          targetParticipant,
          elements,
          relationships,
        )
      : [];
  const insertScenario = () => {
    const ids = new Set(
      (messages.data ?? []).map((message) => message.exchangeRelationshipId),
    );
    const linked = relationships.filter((relationship) =>
      ids.has(relationship.id),
    );
    insertContext(
      [
        ...[...scenarioParticipants.values()].filter(
          (id): id is string => id !== null,
        ),
        ...linked.flatMap((relationship) => [
          relationship.sourceElementId,
          relationship.targetElementId,
        ]),
      ],
      linked.map((relationship) => relationship.id),
    );
  };

  return (
    <div className="space-y-2 border-b pb-2">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={synchronized}
          onChange={(event) => onSynchronizationChange(event.target.checked)}
        />
        Synchronize relationships
      </label>
      <Picker
        label="Architecture tools"
        value={tool}
        onChange={(value) => {
          setTool(value);
          setSelectedId("");
          setMemberId("");
          setOwnerId("");
        }}
        options={[
          { id: "insert", name: "Insert or remove existing elements" },
          {
            id: "allocation",
            name: operational
              ? "Manage Activity Allocation"
              : "Manage Function Allocation",
          },
          ...(operational
            ? [{ id: "role", name: "Manage Role Allocation" }]
            : []),
          { id: "path", name: pathLabel },
          { id: "scenario", name: "Elements from Scenario" },
          {
            id: "mode",
            name: operational
              ? "Activities from Mode or State"
              : "Functions from Mode or State",
          },
          ...(operational
            ? []
            : [
                { id: "exchange", name: "Allocate Functional Exchanges" },
                { id: "items", name: "Exchange Items" },
                { id: "interface", name: "Interface from Exchanges" },
              ]),
          ...(physical
            ? [
                { id: "deployment", name: "Manage Deployment" },
                { id: "part", name: "Create physical part" },
              ]
            : []),
        ]}
      />
      {tool === "mode" && (
        <>
          <Picker
            label="Mode or state"
            value={ownerId}
            onChange={(id) => {
              setOwnerId(id);
              setMemberId("");
            }}
            options={elements.filter((candidate) =>
              isArchitectureModeOrState(candidate.type),
            )}
          />
          <Picker
            label={operational ? "Activity" : "Function"}
            value={memberId}
            onChange={setMemberId}
            options={supported.filter(
              (candidate) =>
                getElementTypeInfo(candidate.type).category === "function",
            )}
          />
          {ownerId &&
            memberId &&
            (() => {
              const member = elements.find(
                (candidate) => candidate.id === memberId,
              );
              if (!member) return null;
              const modes = member.properties?.availableInModes ?? [];
              const assigned = modes.includes(ownerId);
              return (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={assigned}
                    disabled={updateElement.isPending}
                    onChange={(event) =>
                      updateElement.mutate(
                        {
                          id: member.id,
                          name: member.name,
                          description: member.description,
                          properties: {
                            status: member.status,
                            availableInModes: event.target.checked
                              ? [...modes, ownerId]
                              : modes.filter((id) => id !== ownerId),
                          },
                        },
                        { onError: ({ message }) => toast.error(message) },
                      )
                    }
                  />
                  Available in this mode or state
                </label>
              );
            })()}
          <button
            type="button"
            className={button}
            disabled={!ownerId}
            onClick={() => {
              const context = contextFromModeState(
                ownerId,
                elements,
                relationships,
              );
              insertContext(context.elementIds, context.relationshipIds);
            }}
          >
            Insert available behavior
          </button>
        </>
      )}
      {tool === "part" && (
        <>
          <Picker
            label="Physical definition"
            value={selectedId}
            onChange={setSelectedId}
            options={elements.filter((element) =>
              ["PhysicalComponent", "PhysicalNode", "PhysicalActor"].includes(
                element.type,
              ),
            )}
          />
          <button
            type="button"
            className={button}
            disabled={!selectedId || createPart.isPending}
            onClick={() =>
              createPart.mutate(
                { modelId, definitionId: selectedId },
                { onError: ({ message }) => toast.error(message) },
              )
            }
          >
            Create part
          </button>
        </>
      )}
      {tool === "insert" && (
        <>
          <Picker
            label="Model element"
            value={selectedId}
            onChange={setSelectedId}
            options={supported}
          />
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className={button}
              disabled={!selectedId || displayedElementIds.has(selectedId)}
              onClick={() => insertContext([selectedId])}
            >
              Insert
            </button>
            <button
              type="button"
              className={button}
              disabled={!displayedElementIds.has(selectedId)}
              onClick={() => removeFromView(selectedId)}
            >
              Remove from view
            </button>
          </div>
        </>
      )}
      {(tool === "allocation" || tool === "role" || tool === "deployment") && (
        <>
          <Picker
            label={tool === "deployment" ? "Host node" : "Owner"}
            value={ownerId}
            onChange={(id) => {
              setOwnerId(id);
              setMemberId("");
            }}
            options={supported.filter((candidate) =>
              tool === "deployment"
                ? candidate.type === "PhysicalNode" ||
                  candidate.type === "PhysicalNodePart"
                : ["entity", "actor", "component", "system"].includes(
                    getElementTypeInfo(candidate.type).category,
                  ),
            )}
          />
          <Picker
            label="Available element"
            value={memberId}
            onChange={setMemberId}
            options={managedSources.filter(
              (candidate) =>
                !allocations.some(
                  (relationship) =>
                    relationship.sourceElementId === candidate.id,
                ),
            )}
          />
          <button
            type="button"
            className={button}
            disabled={!ownerId || !memberId}
            onClick={() => {
              createRelationship({
                name: managedType,
                type: managedType,
                sourceElementId: memberId,
                targetElementId: ownerId,
              });
              setMemberId("");
            }}
          >
            Add
          </button>
          {allocations.map((relationship) => (
            <div
              className="flex items-center justify-between gap-2"
              key={relationship.id}
            >
              <span>
                {
                  elements.find(
                    (candidate) =>
                      candidate.id === relationship.sourceElementId,
                  )?.name
                }
              </span>
              <button
                type="button"
                className={button}
                disabled={removeRelationship.isPending}
                onClick={() =>
                  removeRelationship.mutate(
                    { modelId, relationshipId: relationship.id },
                    { onError: ({ message }) => toast.error(message) },
                  )
                }
              >
                Remove
              </button>
            </div>
          ))}
        </>
      )}
      {tool === "exchange" && (
        <>
          <Picker
            label="Component Exchange"
            value={selectedId}
            onChange={setSelectedId}
            options={relationships.filter(
              (relationship) => relationship.type === "ComponentExchange",
            )}
          />
          {componentExchange &&
            relationships
              .filter(
                (relationship) => relationship.type === "FunctionalExchange",
              )
              .map((relationship) => {
                const allocated =
                  componentExchange.properties
                    ?.allocatedFunctionalExchangeIds ?? [];
                return (
                  <label className="flex gap-2" key={relationship.id}>
                    <input
                      type="checkbox"
                      checked={allocated.includes(relationship.id)}
                      disabled={updateRelationship.isPending}
                      onChange={(event) =>
                        updateRelationship.mutate(
                          {
                            id: componentExchange.id,
                            modelId,
                            properties: {
                              allocatedFunctionalExchangeIds: event.target
                                .checked
                                ? [...allocated, relationship.id]
                                : allocated.filter(
                                    (id) => id !== relationship.id,
                                  ),
                            },
                          },
                          { onError: ({ message }) => toast.error(message) },
                        )
                      }
                    />
                    {relationship.name}
                  </label>
                );
              })}
        </>
      )}
      {tool === "exchange" &&
        physical &&
        componentExchange &&
        (["source", "target"] as const).map((side) => {
          const key =
            side === "source" ? "sourceDeploymentId" : "targetDeploymentId";
          const placements = placementsFor(
            side === "source"
              ? componentExchange.sourceElementId
              : componentExchange.targetElementId,
          );
          if (!placements.length) return null;
          return (
            <Picker
              key={side}
              label={
                side === "source" ? "Source deployment" : "Target deployment"
              }
              value={componentExchange.properties?.[key] ?? ""}
              onChange={(value) =>
                updateRelationship.mutate(
                  {
                    id: componentExchange.id,
                    modelId,
                    properties: { [key]: value || null },
                  },
                  { onError: ({ message }) => toast.error(message) },
                )
              }
              options={placements}
            />
          );
        })}
      {tool === "items" && (
        <>
          <Picker
            label="Exchange item"
            value={ownerId}
            onChange={setOwnerId}
            options={items}
          />
          {owner && <ExchangeItemPayloadEditor key={owner.id} item={owner} />}
          <Picker
            label="Exchange"
            value={selectedId}
            onChange={setSelectedId}
            options={relationships.filter(
              (relationship) =>
                relationship.type === "ComponentExchange" ||
                relationship.type === "FunctionalExchange",
            )}
          />
          {selectedExchange &&
            items.map((item) => {
              const current =
                selectedExchange.properties?.conveyedExchangeItemIds ?? [];
              return (
                <label className="flex gap-2" key={item.id}>
                  <input
                    type="checkbox"
                    checked={current.includes(item.id)}
                    disabled={updateRelationship.isPending}
                    onChange={(event) =>
                      saveItems(
                        event.target.checked
                          ? [...current, item.id]
                          : current.filter((id) => id !== item.id),
                      )
                    }
                  />
                  {item.name}
                </label>
              );
            })}
        </>
      )}
      {tool === "interface" && (
        <>
          <Picker
            label="Interface"
            value={ownerId}
            onChange={setOwnerId}
            options={supported.filter((candidate) =>
              candidate.type.endsWith("Interface"),
            )}
          />
          <Picker
            label="Component Exchange"
            value={selectedId}
            onChange={setSelectedId}
            options={relationships.filter(
              (relationship) => relationship.type === "ComponentExchange",
            )}
          />
          <button
            type="button"
            className={button}
            disabled={!contract || !conveyedIds.size || updateElement.isPending}
            onClick={() =>
              saveItems([
                ...new Set([
                  ...(contract?.properties?.exchangeItemIds ?? []),
                  ...conveyedIds,
                ]),
              ])
            }
          >
            Import conveyed items
          </button>
          {contract &&
            items.map((item) => {
              const current = contract.properties?.exchangeItemIds ?? [];
              return (
                <label className="flex gap-2" key={item.id}>
                  <input
                    type="checkbox"
                    checked={current.includes(item.id)}
                    disabled={updateElement.isPending}
                    onChange={(event) =>
                      saveItems(
                        event.target.checked
                          ? [...current, item.id]
                          : current.filter((id) => id !== item.id),
                      )
                    }
                  />
                  {item.name}
                </label>
              );
            })}
          <button
            type="button"
            className={button}
            disabled={!componentExchange || generateInterface.isPending}
            onClick={() => {
              if (componentExchange)
                generateInterface.mutate(
                  { modelId, exchangeId: componentExchange.id },
                  { onError: ({ message }) => toast.error(message) },
                );
            }}
          >
            Generate interface from exchange
          </button>
        </>
      )}
      {tool === "path" && (
        <>
          <Picker
            label={pathLabel}
            value={selectedId}
            onChange={(value) => {
              setSelectedId(value);
              setMemberId("");
            }}
            options={supported.filter((candidate) =>
              isExchangePathType(candidate.type),
            )}
          />
          {element && (
            <>
              <ol className="list-decimal ps-5">
                {path.map((id, index) => (
                  <li key={`${index}-${id}`}>
                    {relationships.find(
                      (relationship) => relationship.id === id,
                    )?.name ?? "Missing exchange"}
                  </li>
                ))}
              </ol>
              <Picker
                label="Next exchange"
                value={memberId}
                onChange={setMemberId}
                options={pathOptions}
              />
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  className={button}
                  disabled={!memberId || updateElement.isPending}
                  onClick={() => savePath([...path, memberId])}
                >
                  Append
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={!path.length || updateElement.isPending}
                  onClick={() => savePath(path.slice(0, -1))}
                >
                  Remove last
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={!path.length}
                  onClick={() => {
                    const context = resolveExchangePath(
                      path,
                      elements,
                      relationships,
                      operational,
                    );
                    if (context)
                      insertContext(
                        context.elementIds,
                        context.relationshipIds,
                      );
                    else
                      toast.error(
                        "The path contains a missing or disconnected exchange",
                      );
                  }}
                >
                  Show path
                </button>
              </div>
              <ChainGraphEditor
                key={element.id}
                chain={element}
                elements={elements}
                relationships={relationships}
                onShow={insertContext}
                onShowOverlay={onShowChain}
              />
            </>
          )}
        </>
      )}
      {tool === "scenario" && (
        <>
          <Picker
            label="Scenario"
            value={selectedId}
            onChange={(id) => {
              setSelectedId(id);
              setOwnerId("");
            }}
            options={scenarios.data ?? []}
          />
          <Picker
            label="Scenario message"
            value={ownerId}
            onChange={setOwnerId}
            options={messages.data ?? []}
          />
          {selectedMessage && (
            <Picker
              label="Referenced exchange"
              value={selectedMessage.exchangeRelationshipId ?? ""}
              options={messageExchanges}
              onChange={(id) =>
                bindExchange.mutate(
                  {
                    modelId,
                    scenarioId: selectedId,
                    messageId: selectedMessage.id,
                    relationshipId: id || null,
                  },
                  { onError: ({ message }) => toast.error(message) },
                )
              }
            />
          )}
          <button
            type="button"
            className={button}
            disabled={!selectedId || !lifelines.data || !messages.data}
            onClick={insertScenario}
          >
            Insert scenario elements
          </button>
        </>
      )}
    </div>
  );
}
