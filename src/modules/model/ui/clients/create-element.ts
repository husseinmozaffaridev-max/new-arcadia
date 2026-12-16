import { useQueryClient } from "@tanstack/react-query";
import { useServerMutation } from "@/modules/shared/ui/hooks/use-mutation";
import { createElement } from "../../presentation/server-actions/create-element";
import { getElementsByModelIdKey } from "./get-elements-by-model-id";

export function useCreateElement() {
  const queryClient = useQueryClient();
  return useServerMutation({
    mutationFn: createElement,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
      if (variables?.modelId) {
        queryClient.invalidateQueries({
          queryKey: getElementsByModelIdKey(variables.modelId),
        });
      } else {
        queryClient.invalidateQueries({
          queryKey: ["get-elements-by-model-id"],
        });
      }
    },
  });
}
