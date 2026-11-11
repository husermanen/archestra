import { PopularAgentIdSchema, RouteId } from "@archestra/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { userHasPermission } from "@/auth/utils";
import AgentRuntimeTemplateModel from "@/models/agent-runtime-template";
import OrganizationModel from "@/models/organization";
import { assertAgentRuntimeTiersExist } from "@/services/agent-runtime/agent-config-validation";
import { getAgentRuntimeAccess } from "@/services/agent-runtime/runtime-template-access";
import { ApiError, constructResponseSchema } from "@/types";
import {
  AgentRuntimeTemplateSchema,
  AgentRuntimeTemplateSummarySchema,
  RuntimeTemplateEditorSettingsSchema,
  SaveRuntimeTemplateSettingsSchema,
} from "@/types/agent-runtime-template";

const agentRuntimeTemplateRoutes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get(
    "/api/agent-runtime-templates",
    {
      schema: {
        operationId: RouteId.ListAgentRuntimeTemplates,
        description:
          "List the custom runtime choices offered to the caller, without environment values or runtime configuration. A runtime limited to teams is listed only for members of those teams and for people who can update organization settings.",
        tags: ["Agents"],
        response: constructResponseSchema(
          z.array(AgentRuntimeTemplateSummarySchema),
        ),
      },
    },
    async ({ organizationId, user }, reply) => {
      const [settings, canUse] = await Promise.all([
        AgentRuntimeTemplateModel.getSettings(organizationId),
        getAgentRuntimeAccess({ userId: user.id, organizationId }),
      ]);
      return reply.send(
        settings.templates
          .filter((template) => canUse(template.teamIds))
          .map(({ runtime, ...template }) => ({
            ...template,
            image: runtime.image,
          })),
      );
    },
  );

  fastify.get(
    "/api/agent-runtime-templates/built-ins",
    {
      schema: {
        operationId: RouteId.ListOfferedBuiltInAgentRuntimes,
        description:
          "List the built-in runtimes whose team limit lets the caller choose them. Runtimes the organization removed from its list are still included; the organization's runtime order decides those.",
        tags: ["Agents"],
        response: constructResponseSchema(z.array(PopularAgentIdSchema)),
      },
    },
    async ({ organizationId, user }, reply) => {
      const [organization, canUse] = await Promise.all([
        OrganizationModel.getById(organizationId),
        getAgentRuntimeAccess({ userId: user.id, organizationId }),
      ]);
      return reply.send(
        PopularAgentIdSchema.options.filter((id) =>
          canUse(organization?.popularAgentOverrides?.[id]?.teamIds),
        ),
      );
    },
  );

  fastify.get(
    "/api/agent-runtime-templates/settings",
    {
      schema: {
        operationId: RouteId.GetRuntimeTemplateSettings,
        description: "Read editable runtime template settings.",
        tags: ["Organization"],
        response: constructResponseSchema(RuntimeTemplateEditorSettingsSchema),
      },
    },
    async ({ organizationId }, reply) =>
      reply.send(await AgentRuntimeTemplateModel.getSettings(organizationId)),
  );

  fastify.put(
    "/api/agent-runtime-templates/settings",
    {
      schema: {
        operationId: RouteId.SaveRuntimeTemplateSettings,
        description:
          "Save custom templates, the combined runtime order, and the teams each runtime is limited to. Existing agents retain their runtime configuration. The revision prevents overwriting concurrent edits.",
        tags: ["Organization"],
        body: SaveRuntimeTemplateSettingsSchema,
        response: constructResponseSchema(RuntimeTemplateEditorSettingsSchema),
      },
    },
    async ({ organizationId, body }, reply) => {
      for (const template of body.templates) {
        await assertAgentRuntimeTiersExist({
          runtime: template.runtime,
          organizationId,
        });
      }
      return reply.send(
        await AgentRuntimeTemplateModel.saveSettings({
          organizationId,
          settings: body,
          popularAgentOverrides: body.popularAgentOverrides,
        }),
      );
    },
  );

  fastify.get(
    "/api/agent-runtime-templates/:id",
    {
      schema: {
        operationId: RouteId.GetAgentRuntimeTemplate,
        description:
          "Read a template's starting configuration when creating or editing an agent.",
        tags: ["Agents"],
        params: z.object({ id: z.string().uuid() }),
        response: constructResponseSchema(AgentRuntimeTemplateSchema),
      },
    },
    async ({ organizationId, user, params }, reply) => {
      const allowed = await Promise.all([
        userHasPermission(user.id, organizationId, "agent", "create"),
        userHasPermission(user.id, organizationId, "agent", "update"),
        userHasPermission(
          user.id,
          organizationId,
          "organizationSettings",
          "update",
        ),
      ]);
      if (
        !allowed.some(Boolean) ||
        !(await userHasPermission(
          user.id,
          organizationId,
          "agent",
          "configure-runtime",
        ))
      )
        throw new ApiError(
          403,
          "Permission to configure runtime and create or update agents is required",
        );
      const settings =
        await AgentRuntimeTemplateModel.getSettings(organizationId);
      const template = settings.templates.find((item) => item.id === params.id);
      const canUse = await getAgentRuntimeAccess({
        userId: user.id,
        organizationId,
      });
      if (!template || template.hidden || !canUse(template.teamIds))
        throw new ApiError(404, "Runtime template not found");
      return reply.send(template);
    },
  );
};

export default agentRuntimeTemplateRoutes;
