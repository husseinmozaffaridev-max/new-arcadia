import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import type { ElementNodeData } from "../../stores/arch-canvas";

export function DeploymentOccurrenceNode({
  data,
}: NodeProps<Node<ElementNodeData>>) {
  return (
    <div
      title={data.name}
      className="flex h-full flex-col justify-center rounded border border-violet-500 bg-card px-2 text-xs"
    >
      <span className="truncate font-medium">{data.name}</span>
      <span className="text-[10px] text-muted-foreground">
        Deployed instance
      </span>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
