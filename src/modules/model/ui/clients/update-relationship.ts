import { useQueryClient } from "@tanstack/react-query";
import { useServerMutation } from "@/modules/shared/ui/hooks/use-mutation";
import { updateRelationship } from "../../presentation/server-actions/update-relationship";
import { getRelationshipsByModelIdKey } from "./get-relationships-by-model-id";

export function useUpdateRelationship() {
  const queryClient = useQueryClient();
  return useServerMutation({
    mutationFn: updateRelationship,
    onSuccess: (_data, variables) => {
      if (variables?.modelId) {
        queryClient.invalidateQueries({
          queryKey: getRelationshipsByModelIdKey(variables.modelId),
        });
      }
    },
  });
}
