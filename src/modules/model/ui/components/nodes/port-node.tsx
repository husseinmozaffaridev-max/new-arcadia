import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { memo } from "react";
import type { ElementNodeData } from "../../stores/canvas";
import { useCanEditActiveLayer } from "../../stores/workbench";

export const PortNode = memo(function PortNode({
  data,
  selected,
}: NodeProps<Node<ElementNodeData>>) {
  const canEdit = useCanEditActiveLayer();
  const output = data.elementType.endsWith("OutputPort");
  const input = data.elementType.endsWith("InputPort");
  const physical = data.elementType.endsWith("LinkPort");
  return (
    <div
      title={data.name}
      className={`size-3.5 border border-foreground ${physical ? "bg-blue-300" : "bg-card"} ${selected ? "ring-2 ring-primary" : ""}`}
    >
      <Handle
        type="source"
        position={output || physical ? Position.Right : Position.Left}
        isConnectable={canEdit && !data.deploymentOccurrenceId}
        isConnectableStart={!input}
        isConnectableEnd
        className="!inset-0 !size-full !translate-x-0 !translate-y-0 !rounded-none !border-0 !bg-transparent"
      />
    </div>
  );
});
