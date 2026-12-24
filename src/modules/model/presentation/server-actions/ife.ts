"use server";

import { updateTag } from "next/cache";
import { withAuth } from "@/modules/auth/presentation/with-auth";
import { getProjectById } from "@/modules/project/presentation/server-actions/get-by-id";
import { installIfeExample } from "../../infrastructure/persistence/drizzle/install-ife-example";

export const seedIFE = withAuth(async (projectId: string): Promise<boolean> => {
  const id = Number(projectId);
  if (!Number.isSafeInteger(id) || id < 1 || String(id) !== projectId) {
    throw new Error("Invalid project ID");
  }

  const project = await getProjectById(id);
  if (
    !project.success ||
    !project.data.permissions.includes("editOA") ||
    !project.data.permissions.includes("editSA") ||
    !project.data.permissions.includes("editLA") ||
    !project.data.permissions.includes("editPA")
  ) {
    throw new Error(
      "Installing the example requires edit access to all four layers",
    );
  }

  await installIfeExample(projectId, "editable");
  updateTag(`get-models-by-project-id-${projectId}`);
  updateTag(`workbench-data-${projectId}`);
  return true;
});
