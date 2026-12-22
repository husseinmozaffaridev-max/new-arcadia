import { canEditLayer } from "@/modules/project/domain/services/permissions";
import { getProjectById } from "@/modules/project/presentation/server-actions/get-by-id";
import { modelRepository } from "../infrastructure/persistence/drizzle/repositories";

export async function assertModelEditPermission(
  modelId: string,
): Promise<void> {
  const model = await modelRepository.findModelById(modelId);
  if (!model || model.layer.value === "EPBS")
    throw new Error("Architecture model not found");
  const projectId = Number(model.projectId);
  if (!Number.isSafeInteger(projectId) || projectId < 1)
    throw new Error("Architecture project not found");
  const project = await getProjectById(projectId);
  if (
    !project.success ||
    !canEditLayer(project.data.permissions, model.layer.value)
  ) {
    throw new Error("You do not have edit access to this model layer");
  }
}
