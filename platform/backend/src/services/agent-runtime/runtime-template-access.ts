import { canUseAgentRuntime } from "@archestra/shared";
import { userHasPermission } from "@/auth/utils";
import TeamModel from "@/models/team";

/**
 * Decides which Agent Runtimes a person is offered. A runtime limited to
 * teams is offered to their members and to the people who manage the runtime
 * list, so an admin can try a runtime before opening it to everyone.
 */
export async function getAgentRuntimeAccess(params: {
  userId: string;
  organizationId: string;
}): Promise<(teamIds: readonly string[] | null | undefined) => boolean> {
  const [managesRuntimes, userTeamIds] = await Promise.all([
    userHasPermission(
      params.userId,
      params.organizationId,
      "organizationSettings",
      "update",
    ),
    TeamModel.getUserTeamIds(params.userId),
  ]);
  return (teamIds) =>
    canUseAgentRuntime({ teamIds, userTeamIds, managesRuntimes });
}
