"use server";
import { updateTag } from "next/cache";
import { withAuth } from "@/modules/auth/presentation/with-auth";
import {
  reconnectPort,
  type ReconnectPortInput,
} from "../../infrastructure/persistence/drizzle/repositories/reconnect-port";
import { assertModelEditPermission } from "../assert-model-edit-permission";

export const reconnectArchitecturePort = withAuth(
  async (input: ReconnectPortInput) => {
    await assertModelEditPermission(input.modelId);
    await reconnectPort(input);
    updateTag(`get-relationships-by-model-id-${input.modelId}`);
    return true;
  },
);
