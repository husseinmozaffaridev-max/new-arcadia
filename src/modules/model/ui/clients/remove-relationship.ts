import { useQueryClient } from "@tanstack/react-query";
import { useServerMutation } from "@/modules/shared/ui/hooks/use-mutation";
import { removeRelationship } from "../../presentation/server-actions/remove-relationship";
import { getRelationshipsByModelIdKey } from "./get-relationships-by-model-id";

export function useRemoveRelationship() {
  const queryClient = useQueryClient();
  return useServerMutation({
    mutationFn: removeRelationship,
    onSuccess: (_data, variables) => {
      if (variables?.modelId) {
        for (const key of [
          ["get-elements-by-model-id", variables.modelId],
          ["get-element-by-id"],
          ["get-element-relations"],
          ["get-diagram-by-id"],
          ["workbench-data"],
        ]) {
          queryClient.invalidateQueries({ queryKey: key });
        }
        queryClient.invalidateQueries({
          queryKey: getRelationshipsByModelIdKey(variables.modelId),
        });
      }
    },
  });
}
