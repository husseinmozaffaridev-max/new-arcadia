import { useQueryClient } from "@tanstack/react-query";
import { useServerMutation } from "@/modules/shared/ui/hooks/use-mutation";
import { updateElement } from "../../presentation/server-actions/update-element";

export function useUpdateElement() {
  const queryClient = useQueryClient();
  return useServerMutation({
    mutationFn: updateElement,
    onSuccess: ({ data }) => {
      queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
      queryClient.invalidateQueries({ queryKey: ["get-elements-by-model-id"] });
      if (data.properties.capellaSemanticId) {
        queryClient.invalidateQueries({ queryKey: ["get-element-by-id"] });
        queryClient.invalidateQueries({
          queryKey: ["get-relationships-by-model-id", data.modelId],
        });
        queryClient.invalidateQueries({ queryKey: ["get-element-relations"] });
      }
    },
  });
}
