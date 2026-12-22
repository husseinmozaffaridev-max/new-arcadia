import { useState } from "react";
import { toast } from "sonner";
import {
  EXCHANGE_ITEM_DIRECTIONS,
  EXCHANGE_MECHANISMS,
  type ExchangeItemPayload,
  isExchangeDataType,
  isExchangeItemPayload,
} from "../../domain/policies/exchange-item-payload";
import { useClassElementsByModelId } from "../clients/get-class-elements-by-model-id";
import { useUpdateElement } from "../clients/update-element";
import type { Element } from "../types/element";

const field = "w-full rounded border bg-background px-2 py-1";
const button = "rounded border px-2 py-1 hover:bg-muted disabled:opacity-50";

export function ExchangeItemPayloadEditor({ item }: { item: Element }) {
  const update = useUpdateElement();
  const classElements = useClassElementsByModelId(item.modelId);
  const dataTypes = (classElements.data ?? []).filter((element) =>
    isExchangeDataType(element.elementType),
  );
  const [payload, setPayload] = useState<ExchangeItemPayload>(
    item.properties?.exchangeItemPayload ?? {
      mechanism: "FLOW",
      elements: [],
    },
  );
  const patch = (
    id: string,
    value: Partial<ExchangeItemPayload["elements"][number]>,
  ) =>
    setPayload({
      ...payload,
      elements: payload.elements.map((element) =>
        element.id === id ? { ...element, ...value } : element,
      ),
    });
  return (
    <details className="space-y-2 border-t pt-2">
      <summary>Typed payload</summary>
      <label className="block">
        Mechanism
        <select
          className={field}
          value={payload.mechanism}
          onChange={(event) => {
            const mechanism = EXCHANGE_MECHANISMS.find(
              (entry) => entry === event.target.value,
            );
            if (mechanism) setPayload({ ...payload, mechanism });
          }}
        >
          {EXCHANGE_MECHANISMS.map((mechanism) => (
            <option key={mechanism}>{mechanism}</option>
          ))}
        </select>
      </label>
      {payload.elements.map((element) => (
        <fieldset key={element.id} className="space-y-1 rounded border p-2">
          <label className="block">
            Field name
            <input
              className={field}
              value={element.name}
              onChange={(event) =>
                patch(element.id, { name: event.target.value })
              }
            />
          </label>
          <label className="block">
            Data type
            <select
              className={field}
              value={element.typeId}
              onChange={(event) =>
                patch(element.id, { typeId: event.target.value })
              }
            >
              <option value="">Select</option>
              {dataTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Direction
            <select
              className={field}
              value={element.direction}
              onChange={(event) => {
                const direction = EXCHANGE_ITEM_DIRECTIONS.find(
                  (entry) => entry === event.target.value,
                );
                if (direction) patch(element.id, { direction });
              }}
            >
              {EXCHANGE_ITEM_DIRECTIONS.map((direction) => (
                <option key={direction}>{direction}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Minimum
            <input
              className={field}
              type="number"
              min="0"
              value={element.lower}
              onChange={(event) =>
                patch(element.id, { lower: Number(event.target.value) })
              }
            />
          </label>
          <label className="block">
            Maximum
            <input
              className={field}
              value={element.upper}
              onChange={(event) =>
                patch(element.id, {
                  upper:
                    event.target.value === "*"
                      ? "*"
                      : Number(event.target.value),
                })
              }
            />
          </label>
          <button
            type="button"
            className={button}
            onClick={() =>
              setPayload({
                ...payload,
                elements: payload.elements.filter(
                  (candidate) => candidate.id !== element.id,
                ),
              })
            }
          >
            Remove field
          </button>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={button}
          onClick={() =>
            setPayload({
              ...payload,
              elements: [
                ...payload.elements,
                {
                  id: crypto.randomUUID(),
                  name: "",
                  typeId: "",
                  direction: "IN",
                  lower: 1,
                  upper: 1,
                },
              ],
            })
          }
        >
          Add field
        </button>
        <button
          type="button"
          className={button}
          disabled={update.isPending}
          onClick={() => {
            if (
              !isExchangeItemPayload(
                payload,
                new Set(dataTypes.map((type) => type.id)),
              )
            )
              return toast.error(
                "Check fields, data types, and multiplicities",
              );
            update.mutate(
              {
                id: item.id,
                name: item.name,
                description: item.description,
                properties: {
                  status: item.status,
                  exchangeItemPayload: payload,
                },
              },
              { onError: ({ message }) => toast.error(message) },
            );
          }}
        >
          Save payload
        </button>
      </div>
    </details>
  );
}
