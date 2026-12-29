// src/host/planner-role.ts
const name = "dsh-agentic-software-factory-planner-role";
const inject = ["tools"];
function apply(ctx) {
	const dispose = ctx.tools.restrict({ allow: [] });
	ctx.effect(() => dispose, "dsh-agentic-software-factory/planner-role");
}
export { apply, inject, name };
