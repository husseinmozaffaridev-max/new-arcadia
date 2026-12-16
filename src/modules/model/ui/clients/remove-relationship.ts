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
        queryClient.invalidateQueries({
          queryKey: getRelationshipsByModelIdKey(variables.modelId),
        });
      }
    },
  });
}
