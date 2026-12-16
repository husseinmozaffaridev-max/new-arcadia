import { useQueryClient } from "@tanstack/react-query";
import { useServerMutation } from "@/modules/shared/ui/hooks/use-mutation";
import { connectElements } from "../../presentation/server-actions/connect-elements";
import { getRelationshipsByModelIdKey } from "./get-relationships-by-model-id";

export function useConnectElements() {
  const queryClient = useQueryClient();
  return useServerMutation({
    mutationFn: connectElements,
    onSuccess: (_data, variables) => {
      if (variables?.modelId) {
        queryClient.invalidateQueries({
          queryKey: getRelationshipsByModelIdKey(variables.modelId),
        });
      }
    },
  });
}
