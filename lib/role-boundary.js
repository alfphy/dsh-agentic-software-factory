// src/host/role-boundary.ts
const name = "dsh-agentic-software-factory-role-boundary";
const inject = ["tools", "agentPresets"];
function apply(ctx, config) {
	ctx.on("agent/created", ({ agent }) => {
		if (ctx.agentPresets.composedPreset(agent.ctx) !== config.presetId) return;
		const present = config.allow.filter((toolName) => ctx.tools.get(toolName, agent) !== void 0);
		agent.ctx.tools.restrict({ allow: present });
	});
}
export { apply, inject, name };
