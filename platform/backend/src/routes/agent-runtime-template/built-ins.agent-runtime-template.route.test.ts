import { PopularAgentIdSchema } from "@archestra/shared";
import OrganizationModel from "@/models/organization";
import { describe, expect, test } from "@/test";
import { useTemplateRouteTestApp } from "./runtime-template.test-data";

describe("GET /api/agent-runtime-templates/built-ins", () => {
  const ctx = useTemplateRouteTestApp();
  test("offers a team-limited built-in runtime to members of that team or a child team, and to runtime managers", async ({
    makeTeam,
    makeTeamMember,
  }) => {
    const parent = await makeTeam(ctx.organizationId, ctx.admin.id);
    const child = await makeTeam(ctx.organizationId, ctx.admin.id, {
      parentId: parent.id,
    });
    await makeTeamMember(child.id, ctx.member.id);
    await OrganizationModel.patch(ctx.organizationId, {
      popularAgentOverrides: { codex: { teamIds: [parent.id] } },
    });
    const offeredTo = async (caller: typeof ctx.caller) => {
      ctx.caller = caller;
      const response = await ctx.app.inject({
        url: "/api/agent-runtime-templates/built-ins",
      });
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as string[];
    };
    const everyBuiltIn = PopularAgentIdSchema.options;
    expect(await offeredTo(ctx.viewer)).toEqual(
      everyBuiltIn.filter((id) => id !== "codex"),
    );
    expect(await offeredTo(ctx.member)).toEqual(everyBuiltIn);
    expect(await offeredTo(ctx.admin)).toEqual(everyBuiltIn);
  });
});
