import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { access, chmod, link, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
// node_modules/zod/v4/core/util.js
function getEnumValues(entries) {
	const numericValues = Object.values(entries).filter((v) => typeof v === "number");
	return Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
}
function joinValues(array, separator = "|") {
	return array.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
	if (typeof value === "bigint") return value.toString();
	return value;
}
var Cached = class {
	constructor(getter) {
		this._getter = getter;
		this._value = void 0;
	}
	get value() {
		const getter = this._getter;
		if (getter !== void 0) {
			this._value = getter();
			this._getter = void 0;
		}
		return this._value;
	}
};
function cached(getter) {
	return new Cached(getter);
}
function nullish(input) {
	return input === null || input === void 0;
}
function cleanRegex(source) {
	const start = source.startsWith("^") ? 1 : 0;
	const end = source.endsWith("$") ? source.length - 1 : source.length;
	return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
	const ratio = val / step;
	const roundedRatio = Math.round(ratio);
	const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
	if (Math.abs(ratio - roundedRatio) < tolerance) return 0;
	return ratio - roundedRatio;
}
function assignProp(target, prop, value) {
	Object.defineProperty(target, prop, {
		value,
		writable: true,
		enumerable: true,
		configurable: true
	});
}
/**
* Whichever object a def's `shape` currently answers from: the one the caller passed until the first read, the frozen copy after it.
*
* Its keys and descriptors read without invoking anything, which is what lets a discriminated union check its discriminator, and the cycle walk read a shape, without resolving a getter that references the schema being constructed. A def that answers `shape` from an accessor of its own has none.
*/
function rawShape(def) {
	const desc = Object.getOwnPropertyDescriptor(def, "shape");
	return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
	return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
	Object.defineProperty(target, key, {
		get() {
			const value = getter();
			assignProp(this, key, value);
			return value;
		},
		enumerable: true,
		configurable: true
	});
}
function putProp(target, key, value) {
	if (key in target) assignProp(target, key, value);
	else target[key] = value;
}
/**
* Copies `keys` of `source`'s shape onto `target`, each value passed through `wrap`.
*
* A key the source has resolved is copied through now, so the derived shape states it outright and nothing has to resolve it to learn what it holds. A key the source still defers stays deferred, and reads back through the source's own `shape`, so it resolves once and both shapes get that one schema.
*/
function mirrorShape(target, source, keys, wrap) {
	const raw = sourceShape(source);
	for (const key of keys) {
		const desc = Object.getOwnPropertyDescriptor(raw, key);
		if (!desc.enumerable) continue;
		if (desc.get) deferProp(target, key, () => {
			const value = source._zod.def.shape[key];
			return wrap ? wrap(value, key) : value;
		});
		else putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
	}
}
function mirrorProps(target, source) {
	for (const key of Reflect.ownKeys(source)) {
		const desc = Object.getOwnPropertyDescriptor(source, key);
		if (!desc.enumerable) continue;
		if (desc.get) deferProp(target, key, () => source[key]);
		else putProp(target, key, desc.value);
	}
}
function mergeDefs(...defs) {
	const mergedDescriptors = {};
	for (const def of defs) {
		const descriptors = Object.getOwnPropertyDescriptors(def);
		Object.assign(mergedDescriptors, descriptors);
	}
	return Object.defineProperties({}, mergedDescriptors);
}
function esc(str) {
	return JSON.stringify(str);
}
function slugify(input) {
	return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
const captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {};
function isObject(data) {
	return typeof data === "object" && data !== null && !Array.isArray(data);
}
const allowsEval = /* @__PURE__*/ cached(() => {
	if (globalConfig.jitless) return false;
	if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) return false;
	try {
		new Function("");
		return true;
	} catch (_) {
		return false;
	}
});
function isPlainObject(o) {
	if (isObject(o) === false) return false;
	const ctor = o.constructor;
	if (ctor === void 0) return true;
	if (typeof ctor !== "function") return true;
	const prot = ctor.prototype;
	if (isObject(prot) === false) return false;
	if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) return false;
	return true;
}
function shallowClone(o) {
	if (isPlainObject(o)) return { ...o };
	if (Array.isArray(o)) return [...o];
	if (o instanceof Map) return new Map(o);
	if (o instanceof Set) return new Set(o);
	return o;
}
const propertyKeyTypes = /* @__PURE__*/ new Set([
	"string",
	"number",
	"symbol"
]);
function escapeRegex(str) {
	return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
	const cl = new inst._zod.constr(def ?? inst._zod.def);
	if (!def || params?.parent) cl._zod.parent = inst;
	return cl;
}
function normalizeParams(_params) {
	const params = _params;
	if (!params) return {};
	if (typeof params === "string") return { error: () => params };
	if (params?.message !== void 0) {
		if (params?.error !== void 0) throw new Error("Cannot specify both `message` and `error` params");
		params.error = params.message;
	}
	delete params.message;
	if (typeof params.error === "string") return {
		...params,
		error: () => params.error
	};
	return params;
}
function stringifyPrimitive(value) {
	if (typeof value === "bigint") return value.toString() + "n";
	if (typeof value === "string") return `"${value}"`;
	return `${value}`;
}
function optionalKeys(shape) {
	return Object.keys(shape).filter((k) => {
		return shape[k]._zod.optin !== void 0 && shape[k]._zod.optout === "optional";
	});
}
const NUMBER_FORMAT_RANGES = /*@__PURE__*/ (() => ({
	safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
	int32: [-2147483648, 2147483647],
	uint32: [0, 4294967295],
	float32: [-34028234663852886e22, 34028234663852886e22],
	float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
const BIGINT_FORMAT_RANGES = {
	int64: [/* @__PURE__*/ BigInt("-9223372036854775808"), /* @__PURE__*/ BigInt("9223372036854775807")],
	uint64: [/* @__PURE__*/ BigInt(0), /* @__PURE__*/ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
	const currDef = schema._zod.def;
	const checks = currDef.checks;
	if (checks && checks.length > 0) throw new Error(".pick() cannot be used on object schemas containing refinements");
	const newShape = {};
	mirrorShape(newShape, schema, maskedKeys(schema, mask));
	return clone(schema, mergeDefs(currDef, {
		shape: newShape,
		checks: []
	}));
}
function maskedKeys(schema, mask) {
	const raw = sourceShape(schema);
	const keys = [];
	for (const key of Reflect.ownKeys(mask)) {
		if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) throw new Error(`Unrecognized key: "${String(key)}"`);
		if (mask[key]) keys.push(key);
	}
	return keys;
}
function omit(schema, mask) {
	const currDef = schema._zod.def;
	const checks = currDef.checks;
	if (checks && checks.length > 0) throw new Error(".omit() cannot be used on object schemas containing refinements");
	const omitted = new Set(maskedKeys(schema, mask));
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
	return clone(schema, mergeDefs(currDef, {
		shape: newShape,
		checks: []
	}));
}
function extend(schema, shape) {
	if (!isPlainObject(shape)) throw new Error("Invalid input to extend: expected a plain object");
	const checks = schema._zod.def.checks;
	if (checks && checks.length > 0) {
		const existingShape = sourceShape(schema);
		for (const key of Reflect.ownKeys(shape)) if (Object.getOwnPropertyDescriptor(existingShape, key) !== void 0) throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
	}
	return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
	mirrorProps(newShape, shape);
	return newShape;
}
function safeExtend(schema, shape) {
	if (!isPlainObject(shape)) throw new Error("Invalid input to safeExtend: expected a plain object");
	return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
	if (!b?._zod?.def) throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
	if (a._zod.def.checks?.length) throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
	const newShape = {};
	mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
	mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
	return clone(a, mergeDefs(a._zod.def, {
		shape: newShape,
		get catchall() {
			return b._zod.def.catchall;
		},
		checks: b._zod.def.checks ?? []
	}));
}
function partial(Class, schema, mask, name = "partial") {
	const checks = schema._zod.def.checks;
	if (checks && checks.length > 0) throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
	const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class && ((value, key) => selected && !selected.has(key) ? value : new Class({
		type: "optional",
		innerType: value
	})));
	return clone(schema, mergeDefs(schema._zod.def, {
		shape: newShape,
		checks: []
	}));
}
function required(Class, schema, mask) {
	const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => selected && !selected.has(key) ? value : new Class({
		type: "nonoptional",
		innerType: value
	}));
	return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x, startIndex = 0) {
	if (x.aborted === true) return true;
	for (let i = startIndex; i < x.issues.length; i++) if (x.issues[i]?.continue !== true) return true;
	return false;
}
function explicitlyAborted(x, startIndex = 0) {
	if (x.aborted === true) return true;
	for (let i = startIndex; i < x.issues.length; i++) if (x.issues[i]?.continue === false) return true;
	return false;
}
function prefixIssues(path, issues) {
	return issues.map((iss) => {
		var _a;
		(_a = iss).path ?? (_a.path = []);
		iss.path.unshift(path);
		return iss;
	});
}
function unwrapMessage(message) {
	return typeof message === "string" ? message : message?.message;
}
/** The leading size checks of `defChecks` that set an upper bound, each paired with it. */
function sizeCaps(defChecks) {
	const caps = [];
	for (const ch of defChecks ?? []) {
		const d = ch._zod.def;
		if (!/_(length|size)$|_equals$/.test(d.check)) break;
		const max = d.maximum ?? d.length ?? d.size;
		if (max >= 0) caps.push([max, ch]);
	}
	return caps;
}
function attachSchema(issues, start, inst) {
	var _a;
	for (let i = start; i < issues.length; i++) (_a = issues[i]).schema ?? (_a.schema = inst);
}
function finalizeIssue(iss, ctx, config) {
	var _a;
	const traits = iss.inst?._zod?.traits;
	if (traits?.has("$ZodType")) {
		if (traits.has("$ZodCheck")) (_a = iss).schema ?? (_a.schema = iss.inst);
		else iss.schema = iss.inst;
	}
	const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : void 0;
	const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config.customError?.(iss)) ?? unwrapMessage(config.localeError?.(iss)) ?? "Invalid input";
	const full = {};
	for (const k of Object.keys(iss)) {
		if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__") continue;
		full[k] = iss[k];
	}
	full.path ?? (full.path = []);
	full.message = message;
	if (ctx?.reportInput) full.input = iss.input;
	return full;
}
const highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str) {
	const units = str.length;
	if (!highSurrogate.test(str)) return units;
	let count = units;
	for (let i = 0; i < units - 1; i++) if ((str.charCodeAt(i) & 64512) === 55296 && (str.charCodeAt(i + 1) & 64512) === 56320) {
		count--;
		i++;
	}
	return count;
}
function getLengthableOrigin(input) {
	if (Array.isArray(input)) return "array";
	if (typeof input === "string") return "string";
	return "unknown";
}
function parsedType(data) {
	const t = typeof data;
	switch (t) {
		case "number": return Number.isNaN(data) ? "nan" : "number";
		case "object": {
			if (data === null) return "null";
			if (Array.isArray(data)) return "array";
			const obj = data;
			if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) return obj.constructor.name;
		}
	}
	return t;
}
function issue(...args) {
	const [iss, input, inst] = args;
	if (typeof iss === "string") return {
		message: iss,
		code: "custom",
		input,
		inst
	};
	return { ...iss };
}
/**
* Installs a trait's members on its prototype. Each value builds that member for the instance on first read; the built value shadows the accessor as an own property, so a detached `const { parse } = schema` keeps working.
*
* Call this from a `proto` initializer, which runs once per prototype — never per instance.
*/
function members(proto, table) {
	for (const key in table) {
		const desc = Object.getOwnPropertyDescriptor(table, key);
		if (desc.get) Object.defineProperty(proto, key, {
			...desc,
			enumerable: false
		});
		else defineBound(proto, key, desc.value);
	}
}
/** Shadows a prototype member with an own value, so a getter that builds from the instance runs once. */
function own(inst, key, value, enumerable = true) {
	Object.defineProperty(inst, key, {
		configurable: true,
		writable: true,
		enumerable,
		value
	});
	return value;
}
/** Like {@link own}, for a member that was never an own data property and has to stay out of `Object.keys`. */
function hide(inst, key, value) {
	return own(inst, key, value, false);
}
/** Adds members a table derives from the instance: each builds on first read and shadows as own data, and assignment shadows the same way, as when these were own properties. */
/* @__NO_SIDE_EFFECTS__ */
function derived(computes, table) {
	for (const key in computes) {
		const compute = computes[key];
		Object.defineProperty(table, key, {
			configurable: true,
			enumerable: true,
			get() {
				return own(this, key, compute(this));
			},
			set(value) {
				own(this, key, value);
			}
		});
	}
	return table;
}
function defineBound(proto, key, fn) {
	Object.defineProperty(proto, key, {
		configurable: true,
		get() {
			return this == null ? fn : own(this, key, fn.bind(this));
		},
		set(value) {
			own(this, key, value);
		}
	});
}
/** Returns the prototype to install on, or `undefined` if this group is already installed on it. */
function claim(inst, sentinel) {
	const proto = Object.getPrototypeOf(inst);
	return sentinel in proto ? void 0 : proto;
}
let installing;
let broke = false;
const breaker = {
	configurable: true,
	get() {
		broke = true;
	}
};
/**
* Installs a lazily-derived internal on the `_zod` prototype of `inst`'s
* constructor, computed from the internals object itself and cached there on
* first read. One accessor per constructor rather than one per instance.
*/
function defineLazyInternal(inst, key, compute) {
	const proto = Object.getPrototypeOf(inst._zod);
	if (key in proto && installing !== inst._zod) {
		installing = void 0;
		return;
	}
	installing = inst._zod;
	Object.defineProperty(proto, key, {
		configurable: true,
		get() {
			Object.defineProperty(this, key, breaker);
			const outer = broke;
			broke = false;
			try {
				const value = compute(this);
				if (broke) delete this[key];
				else Object.defineProperty(this, key, {
					configurable: true,
					writable: true,
					value
				});
				broke = broke || outer;
				return value;
			} catch (err) {
				delete this[key];
				broke = broke || outer;
				throw err;
			}
		},
		set(value) {
			Object.defineProperty(this, key, {
				configurable: true,
				writable: true,
				value
			});
		}
	});
}
/**
* Installs `key` on `inst`'s prototype, computed by `make` on first read and cached there as an own
* data property. One accessor per constructor rather than one per instance, because an own accessor
* puts every instance after the first into v8 dictionary mode. The key doubles as the sentinel.
*/
function installLazyProp(inst, key, make, enumerable) {
	const proto = claim(inst, key);
	if (!proto) return;
	Object.defineProperty(proto, key, {
		configurable: true,
		get() {
			const desc = {
				configurable: true,
				writable: true,
				enumerable,
				value: void 0
			};
			Object.defineProperty(this, key, desc);
			desc.value = make(this);
			Object.defineProperty(this, key, desc);
			return desc.value;
		},
		set(value) {
			Object.defineProperty(this, key, {
				configurable: true,
				writable: true,
				enumerable,
				value
			});
		}
	});
}
/** Marks the thunk `_catch` synthesises for a constant catch value. `Function.length` cannot tell that thunk from a user callback — rest and defaulted parameters both report arity 0 — and a user callback reads `ctx.error`, whose issues only finalize correctly against the caller's per-parse error map. Provenance can say what arity cannot. A plain string key rather than `Symbol.for`, whose call at module scope no bundler can prove pure — the same shape that anchored `urlCanParse` into every build. */
const CONSTANT_CATCH = "~constantCatch";
/** Wraps a constant catch value in a thunk tagged with {@link CONSTANT_CATCH}. */
function constantCatch(value) {
	const fn = () => value;
	fn[CONSTANT_CATCH] = true;
	return fn;
}
// node_modules/zod/v4/core/core.js
var _a$1;
const _zodDesc = {
	value: void 0,
	enumerable: false
};
let _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
	const E = _E;
	if (E) {
		const saved = E.stackTraceLimit;
		if (typeof saved === "number") {
			try {
				E.stackTraceLimit = 0;
			} catch {
				_E = null;
				return new Definition();
			}
			try {
				return new Definition();
			} finally {
				E.stackTraceLimit = saved;
			}
		}
	}
	return new Definition();
}
/* @__NO_SIDE_EFFECTS__ */
function $constructor(name, initializer, proto, params) {
	const zodProto = {};
	function Internals(def) {
		this.def = def;
		this.constr = _;
		this.traits = /* @__PURE__ */ new Set();
	}
	Internals.prototype = zodProto;
	const protoMembers = proto;
	const initialized = protoMembers && /* @__PURE__ */ new WeakSet();
	function init(inst, def) {
		if (!inst._zod) {
			_zodDesc.value = new Internals(def);
			try {
				Object.defineProperty(inst, "_zod", _zodDesc);
			} finally {
				_zodDesc.value = void 0;
			}
		} else if (inst._zod.traits.has(name)) return;
		inst._zod.traits.add(name);
		initializer(inst, def);
		if (initialized) {
			const own = Object.getPrototypeOf(inst);
			const ctorProto = inst._zod.constr.prototype;
			let up = own;
			while (up && up !== ctorProto) up = Object.getPrototypeOf(up);
			const target = up ?? own;
			if (!initialized.has(target)) {
				initialized.add(target);
				members(target, protoMembers);
			}
		}
		const proto = _.prototype;
		for (const k in proto) {
			if (!Object.prototype.hasOwnProperty.call(proto, k)) continue;
			if (!(k in inst)) inst[k] = proto[k].bind(inst);
		}
	}
	const Parent = params?.Parent ?? Object;
	class Definition extends Parent {}
	Object.defineProperty(Definition, "name", { value: name });
	function _(def) {
		const inst = params?.Parent ? newError(Definition) : this;
		init(inst, def);
		const deferred = inst._zod.deferred;
		if (deferred) {
			for (const fn of deferred) fn();
			inst._zod.deferred = void 0;
		}
		const pp = globalThis.__zod_globalConfig?.postProcessor;
		if (pp) pp(inst);
		return inst;
	}
	Object.defineProperty(_, "init", { value: init });
	Object.defineProperty(_, Symbol.hasInstance, { value: (inst) => {
		if (params?.Parent && inst instanceof params.Parent) return true;
		return inst?._zod?.traits?.has(name);
	} });
	Object.defineProperty(_, "name", { value: name });
	return _;
}
var $ZodAsyncError = class extends Error {
	constructor() {
		super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
	}
};
var $ZodEncodeError = class extends Error {
	constructor(name) {
		super(`Encountered unidirectional transform during encode: ${name}`);
		this.name = "ZodEncodeError";
	}
};
(_a$1 = globalThis).__zod_globalConfig ?? (_a$1.__zod_globalConfig = {});
const globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
	if (newConfig) Object.assign(globalConfig, newConfig);
	return globalConfig;
}
// node_modules/zod/v4/core/errors.js
function _getMessage() {
	const internals = this._zod;
	internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
	return internals.message;
}
function _setMessage(value) {
	this._zod.message = value;
}
const _messageDesc = {
	get: _getMessage,
	set: _setMessage,
	enumerable: true,
	configurable: true
};
const _issuesDesc = {
	value: void 0,
	enumerable: false
};
const _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
const initializer$1 = (inst, def) => {
	inst.name = "$ZodError";
	_issuesDesc.value = def;
	Object.defineProperty(inst, "issues", _issuesDesc);
	_issuesDesc.value = void 0;
	Object.defineProperty(inst, "message", _messageDesc);
	const proto = Object.getPrototypeOf(inst);
	if (!_installedToString.has(proto)) {
		_installedToString.add(proto);
		Object.defineProperty(proto, "toString", {
			configurable: true,
			enumerable: false,
			get() {
				const value = () => this.message;
				Object.defineProperty(this, "toString", {
					value,
					configurable: true,
					writable: true
				});
				return value;
			},
			set(value) {
				Object.defineProperty(this, "toString", {
					value,
					configurable: true,
					writable: true
				});
			}
		});
	}
};
const $ZodError = /* @__PURE__ */ $constructor("$ZodError", initializer$1);
/** Get-or-create `obj[key]` as an own data property. A path segment naming an inherited member
* ("toString", "constructor") would otherwise read through to the prototype, and assigning
* "__proto__" would hit the setter instead of creating a key. */
function node(obj, key, make) {
	if (!Object.prototype.hasOwnProperty.call(obj, key)) {
		if (key === "__proto__") Object.defineProperty(obj, key, {
			value: make(),
			writable: true,
			enumerable: true,
			configurable: true
		});
		else obj[key] = make();
	}
	return obj[key];
}
function flattenError(error, mapper = (issue) => issue.message) {
	const fieldErrors = {};
	const formErrors = [];
	for (const sub of error.issues) if (sub.path.length > 0) node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
	else formErrors.push(mapper(sub));
	return {
		formErrors,
		fieldErrors
	};
}
function formatError(error, mapper = (issue) => issue.message) {
	const fieldErrors = { _errors: [] };
	const processError = (error, path = []) => {
		for (const issue of error.issues) if (issue.code === "invalid_union" && issue.errors.length) issue.errors.map((issues) => processError({ issues }, [...path, ...issue.path]));
		else if (issue.code === "invalid_key") processError({ issues: issue.issues }, [...path, ...issue.path]);
		else if (issue.code === "invalid_element") processError({ issues: issue.issues }, [...path, ...issue.path]);
		else {
			const fullpath = [...path, ...issue.path];
			if (fullpath.length === 0) fieldErrors._errors.push(mapper(issue));
			else {
				let curr = fieldErrors;
				let i = 0;
				while (i < fullpath.length) {
					const el = fullpath[i];
					const terminal = i === fullpath.length - 1;
					if (el === "_errors") {
						if (terminal) curr._errors.push(mapper(issue));
						i++;
						continue;
					}
					if (!Object.prototype.hasOwnProperty.call(curr, el)) Object.defineProperty(curr, el, {
						value: { _errors: [] },
						enumerable: true,
						writable: true,
						configurable: true
					});
					const node = curr[el];
					if (terminal) node._errors.push(mapper(issue));
					curr = node;
					i++;
				}
			}
		}
	};
	processError(error);
	return fieldErrors;
}
// node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
	return {
		callee: params?.callee ?? callee,
		Err: params?.Err
	};
}
const _parse = (_Err) => {
	const fn = (schema, value, _ctx, _params) => {
		const ctx = _ctx ? {
			..._ctx,
			async: false
		} : { async: false };
		const result = schema._zod.run({
			value,
			issues: []
		}, ctx);
		if (result instanceof Promise) throw new $ZodAsyncError();
		if (result.issues.length) {
			const e = new ((_params?.Err) ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
			captureStackTrace(e, _params?.callee ?? fn);
			throw e;
		}
		return result.value;
	};
	return fn;
};
const _parseAsync = (_Err) => {
	const fn = async (schema, value, _ctx, params) => {
		const ctx = _ctx ? {
			..._ctx,
			async: true
		} : { async: true };
		let result = schema._zod.run({
			value,
			issues: []
		}, ctx);
		if (result instanceof Promise) result = await result;
		if (result.issues.length) {
			const e = new ((params?.Err) ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
			captureStackTrace(e, params?.callee ?? fn);
			throw e;
		}
		return result.value;
	};
	return fn;
};
const _safeParse = (_Err) => (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		async: false
	} : { async: false };
	const result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) throw new $ZodAsyncError();
	return result.issues.length ? failure$1(_Err, result.issues, ctx) : {
		success: true,
		data: result.value
	};
};
function failure$1(Err, issues, ctx) {
	let error;
	return {
		success: false,
		get error() {
			if (!error) {
				error = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
				issues = void 0;
				ctx = void 0;
			}
			return error;
		},
		set error(e) {
			error = e;
			issues = void 0;
			ctx = void 0;
		}
	};
}
const _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		async: true
	} : { async: true };
	let result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) result = await result;
	return result.issues.length ? failure$1(_Err, result.issues, ctx) : {
		success: true,
		data: result.value
	};
};
const COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
const COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
const validate = ((schema, value, _ctx) => {
	const validator = schema._zod.bag.validator;
	if (validator !== void 0) {
		if (validator(value) !== COMPILE_INVALID) return true;
		if (validator.definite === true && _ctx === void 0) return false;
	}
	return validateFallback(schema, value, _ctx);
});
function validateFallback(schema, value, _ctx) {
	const ctx = _ctx ? {
		..._ctx,
		async: false,
		abortEarly: true
	} : {
		async: false,
		abortEarly: true
	};
	const fallbackRun = schema._zod.bag.fallbackRun;
	let result;
	if (fallbackRun) {
		ctx[COMPILE_FALLBACK] = true;
		result = fallbackRun({
			value,
			issues: []
		}, ctx);
	} else result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) throw new $ZodAsyncError();
	return result.issues.length === 0;
}
const validateAsync$1 = async (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		async: true,
		abortEarly: true
	} : {
		async: true,
		abortEarly: true
	};
	let result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) result = await result;
	return result.issues.length === 0;
};
const _encode = (_Err) => {
	const parse = _parse(_Err);
	const fn = (schema, value, _ctx, _params) => {
		const ctx = _ctx ? {
			..._ctx,
			direction: "backward"
		} : { direction: "backward" };
		return parse(schema, value, ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _decode = (_Err) => {
	const parse = _parse(_Err);
	const fn = (schema, value, _ctx, _params) => {
		return parse(schema, value, _ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _encodeAsync = (_Err) => {
	const parseAsync = _parseAsync(_Err);
	const fn = async (schema, value, _ctx, _params) => {
		const ctx = _ctx ? {
			..._ctx,
			direction: "backward"
		} : { direction: "backward" };
		return await parseAsync(schema, value, ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _decodeAsync = (_Err) => {
	const parseAsync = _parseAsync(_Err);
	const fn = async (schema, value, _ctx, _params) => {
		return await parseAsync(schema, value, _ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _safeEncode = (_Err) => (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		direction: "backward"
	} : { direction: "backward" };
	return _safeParse(_Err)(schema, value, ctx);
};
const _safeDecode = (_Err) => (schema, value, _ctx) => {
	return _safeParse(_Err)(schema, value, _ctx);
};
const _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		direction: "backward"
	} : { direction: "backward" };
	return _safeParseAsync(_Err)(schema, value, ctx);
};
const _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
	return _safeParseAsync(_Err)(schema, value, _ctx);
};
// node_modules/zod/v4/core/regexes.js
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link cuid2} instead.
* See https://github.com/paralleldrive/cuid.
*/
const cuid = /^[cC][0-9a-z]{6,}$/;
const cuid2 = /^[0-9a-z]+$/;
const ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
const xid = /^[0-9a-vA-V]{20}$/;
const ksuid = /^[A-Za-z0-9]{27}$/;
const nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
	return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
/** ISO 8601-1 duration regex. Does not support the 8601-2 extensions like negative durations or fractional/negative components. */
const duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
/** A regex for any UUID-like identifier: 8-4-4-4-12 hex pattern */
const guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
/** Returns a regex for validating an RFC 9562/4122 UUID.
*
* @param version Optionally specify a version 1-8. If no version is specified, all versions are supported. */
const uuid = (version) => {
	if (!version) return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
	return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
/** Practical email validation */
const email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
const _emoji$1 = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
	return new RegExp(_emoji$1, "u");
}
const ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
const ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
const cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
const cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
const base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
const base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
const httpProtocol = /^https?$/;
const e164 = /^\+[1-9]\d{6,14}$/;
const dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
/** Anchors a pattern source. The interpolation lives here rather than at the call site because
* esbuild will not drop a `@__PURE__` call whose own argument interpolates a variable, but it
* will drop `anchor(dateSource)`. Keeping it inline pinned `date` into every bundle. */
function anchor(source) {
	return new RegExp(`^${source}$`);
}
const date = /*@__PURE__*/ anchor(dateSource);
function timeSource(args) {
	const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
	return typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
}
function time(args) {
	return new RegExp(`^${timeSource(args)}$`);
}
function datetime$1(args) {
	const opts = ["Z"];
	if (args.offset) opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
	const qualified = `${timeSource({
		precision: args.precision,
		seconds: true
	})}(?:${opts.join("|")})`;
	const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
	return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
const anyString = /^[\s\S]{0,}$/;
const integer = /^-?\d+$/;
const number$1 = /^-?\d+(?:\.\d+)?$/;
const boolean$1 = /^(?:true|false)$/i;
const lowercase = /^[^A-Z]*$/;
const uppercase = /^[^a-z]*$/;
// node_modules/zod/v4/core/checks.js
const $ZodCheck = /*@__PURE__*/ $constructor("$ZodCheck", (inst, def) => {
	var _a;
	inst._zod ?? (inst._zod = {});
	inst._zod.def = def;
	(_a = inst._zod).onattach ?? (_a.onattach = []);
});
/** Default `when` for length-based checks: run only on non-nullish values with a `length`. */
const _whenHasLength = (payload) => {
	const val = payload.value;
	return !nullish(val) && val.length !== void 0;
};
const numericOriginMap = {
	number: "number",
	bigint: "bigint",
	object: "date"
};
const $ZodCheckLessThan = /*@__PURE__*/ $constructor("$ZodCheckLessThan", (inst, def) => {
	$ZodCheck.init(inst, def);
	const origin = numericOriginMap[typeof def.value];
	inst._zod.check = (payload) => {
		if (def.inclusive ? payload.value <= def.value : payload.value < def.value) return;
		payload.issues.push({
			origin: numericOriginMap[typeof payload.value] ?? origin,
			code: "too_big",
			maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
			input: payload.value,
			inclusive: def.inclusive,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckGreaterThan = /*@__PURE__*/ $constructor("$ZodCheckGreaterThan", (inst, def) => {
	$ZodCheck.init(inst, def);
	const origin = numericOriginMap[typeof def.value];
	inst._zod.check = (payload) => {
		if (def.inclusive ? payload.value >= def.value : payload.value > def.value) return;
		payload.issues.push({
			origin: numericOriginMap[typeof payload.value] ?? origin,
			code: "too_small",
			minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
			input: payload.value,
			inclusive: def.inclusive,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckMultipleOf = /*@__PURE__*/ $constructor("$ZodCheckMultipleOf", (inst, def) => {
	$ZodCheck.init(inst, def);
	inst._zod.check = (payload) => {
		if (typeof payload.value !== typeof def.value) throw new Error("Cannot mix number and bigint in multiple_of check.");
		if (typeof payload.value === "bigint" ? def.value !== BigInt(0) && payload.value % def.value === BigInt(0) : floatSafeRemainder(payload.value, def.value) === 0) return;
		payload.issues.push({
			origin: typeof payload.value,
			code: "not_multiple_of",
			divisor: def.value,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckNumberFormat = /*@__PURE__*/ $constructor("$ZodCheckNumberFormat", (inst, def) => {
	$ZodCheck.init(inst, def);
	def.format = def.format || "float64";
	const isInt = def.format?.includes("int");
	const origin = isInt ? "int" : "number";
	const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
	inst._zod.check = (payload) => {
		const input = payload.value;
		if (isInt) {
			if (!Number.isInteger(input)) {
				payload.issues.push({
					expected: origin,
					format: def.format,
					code: "invalid_type",
					continue: false,
					input,
					inst
				});
				return;
			}
			if (!Number.isSafeInteger(input)) {
				if (input > 0) payload.issues.push({
					input,
					code: "too_big",
					maximum: Number.MAX_SAFE_INTEGER,
					note: "Integers must be within the safe integer range.",
					inst,
					origin,
					inclusive: true,
					continue: !def.abort
				});
				else payload.issues.push({
					input,
					code: "too_small",
					minimum: Number.MIN_SAFE_INTEGER,
					note: "Integers must be within the safe integer range.",
					inst,
					origin,
					inclusive: true,
					continue: !def.abort
				});
				return;
			}
		}
		if (input < minimum) payload.issues.push({
			origin: "number",
			input,
			code: "too_small",
			minimum,
			inclusive: true,
			inst,
			continue: !def.abort
		});
		if (input > maximum) payload.issues.push({
			origin: "number",
			input,
			code: "too_big",
			maximum,
			inclusive: true,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckMaxLength = /*@__PURE__*/ $constructor("$ZodCheckMaxLength", (inst, def) => {
	var _a;
	$ZodCheck.init(inst, def);
	(_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
	inst._zod.check = (payload) => {
		const input = payload.value;
		const units = input.length;
		if ((typeof input === "string" && units > def.maximum ? codePointLength(input) : units) <= def.maximum) return;
		const origin = getLengthableOrigin(input);
		payload.issues.push({
			origin,
			code: "too_big",
			maximum: def.maximum,
			inclusive: true,
			input,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckMinLength = /*@__PURE__*/ $constructor("$ZodCheckMinLength", (inst, def) => {
	var _a;
	$ZodCheck.init(inst, def);
	(_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
	inst._zod.check = (payload) => {
		const input = payload.value;
		const units = input.length;
		if ((typeof input === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input) : units) >= def.minimum) return;
		const origin = getLengthableOrigin(input);
		payload.issues.push({
			origin,
			code: "too_small",
			minimum: def.minimum,
			inclusive: true,
			input,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckLengthEquals = /*@__PURE__*/ $constructor("$ZodCheckLengthEquals", (inst, def) => {
	var _a;
	$ZodCheck.init(inst, def);
	(_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
	inst._zod.check = (payload) => {
		const input = payload.value;
		const units = input.length;
		const length = typeof input === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input) : units;
		if (length === def.length) return;
		const origin = getLengthableOrigin(input);
		const tooBig = length > def.length;
		payload.issues.push({
			origin,
			...tooBig ? {
				code: "too_big",
				maximum: def.length
			} : {
				code: "too_small",
				minimum: def.length
			},
			inclusive: true,
			exact: true,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckStringFormat = /*@__PURE__*/ $constructor("$ZodCheckStringFormat", (inst, def) => {
	var _a, _b;
	$ZodCheck.init(inst, def);
	if (def.pattern) (_a = inst._zod).check ?? (_a.check = (payload) => {
		def.pattern.lastIndex = 0;
		if (def.pattern.test(payload.value)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: def.format,
			input: payload.value,
			...def.pattern ? { pattern: def.pattern.toString() } : {},
			inst,
			continue: !def.abort
		});
	});
	else (_b = inst._zod).check ?? (_b.check = () => {});
});
const $ZodCheckRegex = /*@__PURE__*/ $constructor("$ZodCheckRegex", (inst, def) => {
	$ZodCheckStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		def.pattern.lastIndex = 0;
		if (def.pattern.test(payload.value)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "regex",
			input: payload.value,
			pattern: def.pattern.toString(),
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckLowerCase = /*@__PURE__*/ $constructor("$ZodCheckLowerCase", (inst, def) => {
	def.pattern ?? (def.pattern = lowercase);
	$ZodCheckStringFormat.init(inst, def);
});
const $ZodCheckUpperCase = /*@__PURE__*/ $constructor("$ZodCheckUpperCase", (inst, def) => {
	def.pattern ?? (def.pattern = uppercase);
	$ZodCheckStringFormat.init(inst, def);
});
const $ZodCheckIncludes = /*@__PURE__*/ $constructor("$ZodCheckIncludes", (inst, def) => {
	$ZodCheck.init(inst, def);
	const escapedRegex = escapeRegex(def.includes);
	def.pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
	inst._zod.check = (payload) => {
		if (payload.value.includes(def.includes, def.position)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "includes",
			includes: def.includes,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckStartsWith = /*@__PURE__*/ $constructor("$ZodCheckStartsWith", (inst, def) => {
	$ZodCheck.init(inst, def);
	const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
	def.pattern ?? (def.pattern = pattern);
	inst._zod.check = (payload) => {
		if (payload.value.startsWith(def.prefix)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "starts_with",
			prefix: def.prefix,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckEndsWith = /*@__PURE__*/ $constructor("$ZodCheckEndsWith", (inst, def) => {
	$ZodCheck.init(inst, def);
	const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
	def.pattern ?? (def.pattern = pattern);
	inst._zod.check = (payload) => {
		if (payload.value.endsWith(def.suffix)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "ends_with",
			suffix: def.suffix,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckOverwrite = /*@__PURE__*/ $constructor("$ZodCheckOverwrite", (inst, def) => {
	$ZodCheck.init(inst, def);
	inst._zod.check = (payload) => {
		payload.value = def.tx(payload.value);
	};
});
// node_modules/zod/v4/core/doc.js
var Doc = class {
	constructor(args = [], closed = {}) {
		this.content = [];
		this.indent = 0;
		this.args = args;
		this.closed = closed;
	}
	indented(fn) {
		this.indent += 1;
		try {
			fn(this);
		} finally {
			this.indent -= 1;
		}
	}
	write(arg) {
		if (typeof arg === "function") {
			arg(this, { execution: "sync" });
			arg(this, { execution: "async" });
			return;
		}
		const lines = arg.split("\n").filter((x) => x);
		const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
		const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
		for (const line of dedented) this.content.push(line);
	}
	compile() {
		const F = Function;
		const content = this?.content ?? [``];
		return new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {\n${content.join("\n")}\n};`)(...Object.values(this.closed));
	}
};
// node_modules/zod/v4/core/versions.js
const version = {
	major: 4,
	minor: 6,
	patch: 6
};
// node_modules/zod/v4/core/schemas.js
const $ZodType = /*@__PURE__*/ $constructor("$ZodType", (inst, def) => {
	var _a;
	inst ?? (inst = {});
	inst._zod.def = def;
	inst._zod.bag = inst._zod.bag || {};
	inst._zod.version = version;
	const defChecks = inst._zod.def.checks;
	const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
	for (const ch of checks) for (const fn of ch._zod.onattach) fn(inst);
	if (checks.length === 0) {
		(_a = inst._zod).deferred ?? (_a.deferred = []);
		inst._zod.deferred?.push(() => {
			inst._zod.run = inst._zod.parse;
		});
	} else {
		const runChecks = (payload, checks, ctx) => {
			if (payload.memo) return payload;
			let isAborted = aborted(payload);
			let asyncResult;
			for (const ch of checks) {
				if (ch._zod.def.when) {
					if (explicitlyAborted(payload)) continue;
					if (!ch._zod.def.when(payload)) continue;
				} else if (isAborted) continue;
				const currLen = payload.issues.length;
				const _ = ch._zod.check(payload);
				if (_ instanceof Promise && ctx?.async === false) throw new $ZodAsyncError();
				if (asyncResult || _ instanceof Promise) asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
					await _;
					if (payload.issues.length === currLen) return;
					attachSchema(payload.issues, currLen, inst);
					if (!isAborted) isAborted = aborted(payload, currLen);
				});
				else {
					if (payload.issues.length === currLen) continue;
					attachSchema(payload.issues, currLen, inst);
					if (!isAborted) isAborted = aborted(payload, currLen);
				}
			}
			if (asyncResult) return asyncResult.then(() => {
				return payload;
			});
			return payload;
		};
		const handleCanaryResult = (canary, payload, ctx) => {
			if (aborted(canary)) {
				canary.aborted = true;
				return canary;
			}
			const checkResult = runChecks(payload, checks, ctx);
			if (checkResult instanceof Promise) {
				if (ctx.async === false) throw new $ZodAsyncError();
				return checkResult.then((checkResult) => inst._zod.parse(checkResult, ctx));
			}
			return inst._zod.parse(checkResult, ctx);
		};
		inst._zod.run = (payload, ctx) => {
			if (ctx.skipChecks) return inst._zod.parse(payload, ctx);
			if (ctx.direction === "backward") {
				const canary = inst._zod.parse({
					value: payload.value,
					issues: []
				}, {
					...ctx,
					skipChecks: true
				});
				if (canary instanceof Promise) return canary.then((canary) => {
					return handleCanaryResult(canary, payload, ctx);
				});
				return handleCanaryResult(canary, payload, ctx);
			}
			const result = inst._zod.parse(payload, ctx);
			if (result instanceof Promise) {
				if (ctx.async === false) throw new $ZodAsyncError();
				return result.then((result) => runChecks(result, checks, ctx));
			}
			return runChecks(result, checks, ctx);
		};
	}
}, {
	get "~standard"() {
		return hide(this, "~standard", standardProps(this));
	},
	set "~standard"(value) {
		own(this, "~standard", value);
	}
});
/** The Standard Schema surface for `inst`. Shared so wrappers can extend it without forcing it. */
const toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync(inst, value) {
	const ctx = { async: true };
	return toStandardResult(await inst._zod.run({
		value,
		issues: []
	}, ctx), ctx);
}
function standardProps(inst) {
	return {
		validate: (value) => {
			const ctx = { async: false };
			try {
				const r = inst._zod.run({
					value,
					issues: []
				}, ctx);
				if (!(r instanceof Promise)) return toStandardResult(r, ctx);
			} catch (_) {}
			return validateAsync(inst, value);
		},
		vendor: "zod",
		version: 1
	};
}
const $ZodString = /*@__PURE__*/ $constructor("$ZodString", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.pattern = def.pattern ?? anyString;
	inst._zod.parse = (payload, _) => {
		if (def.coerce) try {
			payload.value = String(payload.value);
		} catch (_) {}
		if (typeof payload.value === "string") return payload;
		payload.issues.push({
			expected: "string",
			code: "invalid_type",
			input: payload.value,
			inst
		});
		return payload;
	};
});
const $ZodStringFormat = /*@__PURE__*/ $constructor("$ZodStringFormat", (inst, def) => {
	$ZodCheckStringFormat.init(inst, def);
	$ZodString.init(inst, def);
});
const $ZodGUID = /*@__PURE__*/ $constructor("$ZodGUID", (inst, def) => {
	def.pattern ?? (def.pattern = guid);
	$ZodStringFormat.init(inst, def);
});
const $ZodUUID = /*@__PURE__*/ $constructor("$ZodUUID", (inst, def) => {
	if (def.version) {
		const v = {
			v1: 1,
			v2: 2,
			v3: 3,
			v4: 4,
			v5: 5,
			v6: 6,
			v7: 7,
			v8: 8
		}[def.version];
		if (v === void 0) throw new Error(`Invalid UUID version: "${def.version}"`);
		def.pattern ?? (def.pattern = uuid(v));
	} else def.pattern ?? (def.pattern = uuid());
	$ZodStringFormat.init(inst, def);
});
const $ZodEmail = /*@__PURE__*/ $constructor("$ZodEmail", (inst, def) => {
	def.pattern ?? (def.pattern = email);
	$ZodStringFormat.init(inst, def);
});
function canParseURL(input) {
	try {
		if (typeof URL !== "undefined" && typeof URL.canParse === "function") return URL.canParse(input);
		new URL(input);
		return true;
	} catch {
		return false;
	}
}
function validateURL(trimmed, def) {
	if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) return canParseURL(trimmed) || 2;
	return parseURLObject(trimmed, def);
}
/** Parses a URL while preserving the non-normalizing HTTP guard. */
function parseURLObject(trimmed, def) {
	if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) return 1;
	try {
		if (typeof URL !== "undefined") {
			const URLStatic = URL;
			if (typeof URLStatic.parse === "function") return URLStatic.parse(trimmed) ?? 2;
		}
		return new URL(trimmed);
	} catch {
		return 2;
	}
}
const asciiTabOrNewline = /[\t\n\r]/g;
/** The URL parser deletes every ASCII tab, LF and CR from its input before it parses, so `new URL("https://exa\nmple.com")` reports on `example.com`. Applying the same deletion to the returned value closes the half of that divergence which can move the host; the parser's other rewrite, stripping C0 controls at the edges, cannot. */
function stripTabAndNewline(value) {
	return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url, hostname) {
	hostname.lastIndex = 0;
	return hostname.test(url.hostname);
}
function urlProtocolOk(url, protocol) {
	protocol.lastIndex = 0;
	return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}
const $ZodURL = /*@__PURE__*/ $constructor("$ZodURL", (inst, def) => {
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		try {
			const trimmed = payload.value.trim();
			const url = validateURL(trimmed, def);
			if (url === 1) {
				payload.issues.push({
					code: "invalid_format",
					format: "url",
					note: "Invalid URL format",
					input: payload.value,
					inst,
					continue: !def.abort
				});
				return;
			}
			if (url === 2) {
				payload.issues.push({
					code: "invalid_format",
					format: "url",
					input: payload.value,
					inst,
					continue: !def.abort
				});
				return;
			}
			if (url === true) {
				payload.value = stripTabAndNewline(trimmed);
				return;
			}
			if (def.hostname && !urlHostnameOk(url, def.hostname)) payload.issues.push({
				code: "invalid_format",
				format: "url",
				note: "Invalid hostname",
				pattern: def.hostname.source,
				input: payload.value,
				inst,
				continue: !def.abort
			});
			if (def.protocol && !urlProtocolOk(url, def.protocol)) payload.issues.push({
				code: "invalid_format",
				format: "url",
				note: "Invalid protocol",
				pattern: def.protocol.source,
				input: payload.value,
				inst,
				continue: !def.abort
			});
			payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);
			return;
		} catch (_) {
			payload.issues.push({
				code: "invalid_format",
				format: "url",
				input: payload.value,
				inst,
				continue: !def.abort
			});
		}
	};
});
const $ZodEmoji = /*@__PURE__*/ $constructor("$ZodEmoji", (inst, def) => {
	def.pattern ?? (def.pattern = emoji());
	$ZodStringFormat.init(inst, def);
});
const $ZodNanoID = /*@__PURE__*/ $constructor("$ZodNanoID", (inst, def) => {
	if (def.length !== void 0 && (!Number.isInteger(def.length) || def.length < 1)) throw new Error(`Invalid nanoid length: ${def.length}`);
	def.pattern ?? (def.pattern = def.length === void 0 ? nanoid : nanoidOfLength(def.length));
	$ZodStringFormat.init(inst, def);
});
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link $ZodCUID2} instead.
* See https://github.com/paralleldrive/cuid.
*/
const $ZodCUID = /*@__PURE__*/ $constructor("$ZodCUID", (inst, def) => {
	def.pattern ?? (def.pattern = cuid);
	$ZodStringFormat.init(inst, def);
});
const $ZodCUID2 = /*@__PURE__*/ $constructor("$ZodCUID2", (inst, def) => {
	def.pattern ?? (def.pattern = cuid2);
	$ZodStringFormat.init(inst, def);
});
const $ZodULID = /*@__PURE__*/ $constructor("$ZodULID", (inst, def) => {
	def.pattern ?? (def.pattern = ulid);
	$ZodStringFormat.init(inst, def);
});
const $ZodXID = /*@__PURE__*/ $constructor("$ZodXID", (inst, def) => {
	def.pattern ?? (def.pattern = xid);
	$ZodStringFormat.init(inst, def);
});
const $ZodKSUID = /*@__PURE__*/ $constructor("$ZodKSUID", (inst, def) => {
	def.pattern ?? (def.pattern = ksuid);
	$ZodStringFormat.init(inst, def);
});
const $ZodISODateTime = /*@__PURE__*/ $constructor("$ZodISODateTime", (inst, def) => {
	def.pattern ?? (def.pattern = datetime$1(def));
	$ZodStringFormat.init(inst, def);
});
const $ZodISODate = /*@__PURE__*/ $constructor("$ZodISODate", (inst, def) => {
	def.pattern ?? (def.pattern = date);
	$ZodStringFormat.init(inst, def);
});
const $ZodISOTime = /*@__PURE__*/ $constructor("$ZodISOTime", (inst, def) => {
	def.pattern ?? (def.pattern = time(def));
	$ZodStringFormat.init(inst, def);
});
const $ZodISODuration = /*@__PURE__*/ $constructor("$ZodISODuration", (inst, def) => {
	def.pattern ?? (def.pattern = duration);
	$ZodStringFormat.init(inst, def);
});
const $ZodIPv4 = /*@__PURE__*/ $constructor("$ZodIPv4", (inst, def) => {
	def.pattern ?? (def.pattern = ipv4);
	$ZodStringFormat.init(inst, def);
});
/** An IPv6 address is written with hex digits, colons and dots, and nothing else. The guard is what makes the check below an IPv6 check: `new URL("http://[...]")` parses an authority, not an address, so `@` and `\` re-delimit it and `"::@1\\"` validates against the host `0.0.0.1`. The URL parser also deletes ASCII tab, LF and CR rather than failing, which is how `"::1\n"` validated as `::1`. */
const ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
	if (!ipv6Alphabet.test(value)) return false;
	return canParseURL(`http://[${value}]`);
}
const $ZodIPv6 = /*@__PURE__*/ $constructor("$ZodIPv6", (inst, def) => {
	def.pattern ?? (def.pattern = ipv6);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (!isValidIPv6(payload.value)) payload.issues.push({
			code: "invalid_format",
			format: "ipv6",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCIDRv4 = /*@__PURE__*/ $constructor("$ZodCIDRv4", (inst, def) => {
	def.pattern ?? (def.pattern = cidrv4);
	$ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
	const parts = value.split("/");
	if (parts.length !== 2) return false;
	const [address, prefix] = parts;
	if (!prefix) return false;
	const prefixNum = Number(prefix);
	if (`${prefixNum}` !== prefix) return false;
	if (prefixNum < 0 || prefixNum > 128) return false;
	return isValidIPv6(address);
}
const $ZodCIDRv6 = /*@__PURE__*/ $constructor("$ZodCIDRv6", (inst, def) => {
	def.pattern ?? (def.pattern = cidrv6);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (!isValidCIDRv6(payload.value)) payload.issues.push({
			code: "invalid_format",
			format: "cidrv6",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
function isValidBase64(data) {
	if (data === "") return true;
	if (/\s/.test(data)) return false;
	if (data.length % 4 !== 0) return false;
	try {
		atob(data);
		return true;
	} catch {
		return false;
	}
}
const base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
const $ZodBase64 = /*@__PURE__*/ $constructor("$ZodBase64", (inst, def) => {
	def.pattern ?? (def.pattern = base64Charset);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (isValidBase64(payload.value)) return;
		payload.issues.push({
			code: "invalid_format",
			format: "base64",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
	if (!base64urlCharset.test(data)) return false;
	const base64 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
	return isValidBase64(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
}
const $ZodBase64URL = /*@__PURE__*/ $constructor("$ZodBase64URL", (inst, def) => {
	def.pattern ?? (def.pattern = base64urlCharset);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (isValidBase64URL(payload.value)) return;
		payload.issues.push({
			code: "invalid_format",
			format: "base64url",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodE164 = /*@__PURE__*/ $constructor("$ZodE164", (inst, def) => {
	def.pattern ?? (def.pattern = e164);
	$ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
	try {
		const tokensParts = token.split(".");
		if (tokensParts.length !== 3) return false;
		const [header] = tokensParts;
		if (!header) return false;
		const parsedHeader = JSON.parse(atob(header));
		if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT") return false;
		if (!parsedHeader.alg) return false;
		if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm)) return false;
		return true;
	} catch {
		return false;
	}
}
const $ZodJWT = /*@__PURE__*/ $constructor("$ZodJWT", (inst, def) => {
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (isValidJWT(payload.value, def.alg)) return;
		payload.issues.push({
			code: "invalid_format",
			format: "jwt",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodNumber = /*@__PURE__*/ $constructor("$ZodNumber", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.pattern = number$1;
	inst._zod.parse = (payload, _ctx) => {
		if (def.coerce) try {
			payload.value = Number(payload.value);
		} catch (_) {}
		const input = payload.value;
		if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) return payload;
		const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? String(input) : void 0 : void 0;
		payload.issues.push({
			expected: "number",
			code: "invalid_type",
			input,
			inst,
			...received ? { received } : {}
		});
		return payload;
	};
});
const $ZodNumberFormat = /*@__PURE__*/ $constructor("$ZodNumberFormat", (inst, def) => {
	$ZodCheckNumberFormat.init(inst, def);
	$ZodNumber.init(inst, def);
});
const $ZodBoolean = /*@__PURE__*/ $constructor("$ZodBoolean", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.pattern = boolean$1;
	inst._zod.parse = (payload, _ctx) => {
		if (def.coerce) try {
			payload.value = Boolean(payload.value);
		} catch (_) {}
		const input = payload.value;
		if (typeof input === "boolean") return payload;
		payload.issues.push({
			expected: "boolean",
			code: "invalid_type",
			input,
			inst
		});
		return payload;
	};
});
const $ZodUnknown = /*@__PURE__*/ $constructor("$ZodUnknown", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.parse = (payload) => payload;
});
const $ZodNever = /*@__PURE__*/ $constructor("$ZodNever", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.parse = (payload, _ctx) => {
		payload.issues.push({
			expected: "never",
			code: "invalid_type",
			input: payload.value,
			inst
		});
		return payload;
	};
});
function capSize(inst, size) {
	const caps = sizeCaps(inst._zod.def.checks);
	if (!caps.length) return;
	const cap = Math.min(...caps.map((c) => c[0]));
	const parse = inst._zod.parse;
	inst._zod.parse = (payload, ctx) => {
		const n = size(payload.value);
		if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
			for (const [max, ch] of sizeCaps(inst._zod.def.checks)) if (n > max && ch._zod.def.when(payload)) {
				const start = payload.issues.length;
				ch._zod.check(payload);
				payload.issues[start].continue = false;
				attachSchema(payload.issues, start, inst);
				return payload;
			}
		}
		return parse(payload, ctx);
	};
}
const arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
	if (result.issues.length) final.issues.push(...prefixIssues(index, result.issues));
	final.value[index] = result.value;
}
const $ZodArray = /*@__PURE__*/ $constructor("$ZodArray", (inst, def) => {
	$ZodType.init(inst, def);
	const memo = globalConfig.memoizer;
	memo?.attach(inst);
	inst._zod.parse = (payload, ctx) => {
		const input = payload.value;
		if (!Array.isArray(input)) {
			payload.issues.push({
				expected: "array",
				code: "invalid_type",
				input,
				inst
			});
			return payload;
		}
		payload.value = memo ? memo.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
		const proms = [];
		const abortEarly = ctx?.abortEarly;
		for (let i = 0; i < input.length; i++) {
			const item = input[i];
			const result = def.element._zod.run({
				value: item,
				issues: []
			}, ctx);
			if (result instanceof Promise) proms.push(result.then((result) => handleArrayResult(result, payload, i)));
			else {
				handleArrayResult(result, payload, i);
				if (abortEarly && result.issues.length !== 0 && aborted(result)) break;
			}
		}
		if (proms.length) return Promise.all(proms).then(() => payload);
		return payload;
	};
	capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
	const isPresent = key in input;
	const isOptionalOut = optout === "optional";
	if (!isPresent && isOptionalOut && optin === "optional") return;
	if (result.issues.length) {
		if (optin !== void 0 && isOptionalOut && !isPresent) return;
		final.issues.push(...prefixIssues(key, result.issues));
	}
	if (!isPresent && optin === void 0) {
		if (!result.issues.length) final.issues.push({
			code: "invalid_type",
			expected: "nonoptional",
			input: void 0,
			path: [key]
		});
		return;
	}
	if (result.value === void 0) {
		if (isPresent || optin === "defaulted" && !isOptionalOut) final.value[key] = void 0;
	} else final.value[key] = result.value;
}
const NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
	const keys = Object.keys(def.shape);
	const ownSymbols = Object.getOwnPropertySymbols(def.shape);
	const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
	const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
	for (const k of allKeys) if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
	const okeys = optionalKeys(def.shape);
	return {
		...def,
		allKeys,
		symbolKeys,
		keySet: new Set(keys),
		numKeys: keys.length,
		optionalKeys: new Set(okeys)
	};
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
	const unrecognized = [];
	const keySet = def.keySet;
	const _catchall = def.catchall._zod;
	const t = _catchall.def.type;
	const optin = _catchall.optin;
	const optout = _catchall.optout;
	let seen = 0;
	for (const key in input) {
		if (abortEarly && payload.issues.length !== seen) {
			if (aborted(payload, seen)) break;
			seen = payload.issues.length;
		}
		if (keySet.has(key)) continue;
		if (key === "__proto__") {
			if (t === "never") unrecognized.push(key);
			continue;
		}
		if (t === "never") {
			unrecognized.push(key);
			continue;
		}
		const r = _catchall.run({
			value: input[key],
			issues: []
		}, ctx);
		if (r instanceof Promise) proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
		else handlePropertyResult(r, payload, key, input, optin, optout);
	}
	if (unrecognized.length) payload.issues.push({
		code: "unrecognized_keys",
		keys: unrecognized,
		input,
		inst,
		continue: true
	});
	if (!proms.length) return payload;
	return Promise.all(proms).then(() => {
		return payload;
	});
}
const $ZodObject = /*@__PURE__*/ $constructor("$ZodObject", (inst, def) => {
	$ZodType.init(inst, def);
	const desc = Object.getOwnPropertyDescriptor(def, "shape");
	const sh = desc?.get ? desc.get.raw : def.shape ?? {};
	if (sh) {
		const get = () => {
			const newSh = { ...sh };
			Object.defineProperty(def, "shape", { value: newSh });
			get.raw = newSh;
			return newSh;
		};
		get.raw = sh;
		Object.defineProperty(def, "shape", { get });
	}
	const _normalized = cached(() => normalizeDef(def));
	defineLazyInternal(inst, "propValues", (zod) => {
		const shape = zod.def.shape;
		const propValues = {};
		for (const key in shape) {
			const field = shape[key]._zod;
			if (field.values) {
				if (!Object.prototype.hasOwnProperty.call(propValues, key)) assignProp(propValues, key, /* @__PURE__ */ new Set());
				for (const v of field.values) propValues[key].add(v);
				if (field.optin !== void 0) propValues[key].add(void 0);
			}
		}
		return propValues;
	});
	const isObject$1 = isObject;
	const catchall = def.catchall;
	let value;
	const memo = globalConfig.memoizer;
	memo?.attach(inst);
	inst._zod.parse = (payload, ctx) => {
		value ?? (value = _normalized.value);
		const input = payload.value;
		if (!isObject$1(input)) {
			payload.issues.push({
				expected: "object",
				code: "invalid_type",
				input,
				inst
			});
			return payload;
		}
		payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
		const proms = [];
		const shape = value.shape;
		const abortEarly = ctx?.abortEarly;
		let seen = payload.issues.length;
		for (const key of value.allKeys) {
			if (abortEarly && payload.issues.length !== seen) {
				if (aborted(payload, seen)) break;
				seen = payload.issues.length;
			}
			if (key === "__proto__") continue;
			const el = shape[key];
			const optin = el._zod.optin;
			const optout = el._zod.optout;
			const r = el._zod.run({
				value: input[key],
				issues: []
			}, ctx);
			if (r instanceof Promise) proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
			else handlePropertyResult(r, payload, key, input, optin, optout);
		}
		if (!catchall) return proms.length ? Promise.all(proms).then(() => payload) : payload;
		return handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === true);
	};
});
const $ZodObjectJIT = /*@__PURE__*/ $constructor("$ZodObjectJIT", (inst, def) => {
	$ZodObject.init(inst, def);
	const superParse = inst._zod.parse;
	const _normalized = cached(() => normalizeDef(def));
	const memo = globalConfig.memoizer;
	const generateFastpass = (shape) => {
		const normalized = _normalized.value;
		const syms = normalized.symbolKeys;
		const doc = new Doc(["payload", "ctx"], {
			shape,
			inst,
			memo,
			syms
		});
		const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
		const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
		doc.write(`const input = payload.value;`);
		const ids = Object.create(null);
		let counter = 0;
		for (const key of normalized.allKeys) ids[key] = `key_${counter++}`;
		doc.write(memo ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
		for (const key of normalized.allKeys) {
			if (key === "__proto__") continue;
			const id = ids[key];
			const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
			const isPresent = `${k} in input`;
			const schema = shape[key];
			const optin = schema?._zod?.optin;
			const isOptionalIn = optin !== void 0;
			const isOptionalOut = schema?._zod?.optout === "optional";
			doc.write(`const ${id} = ${parseStr(k)};`);
			if (isOptionalIn && isOptionalOut) {
				const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
				doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
			} else if (!isOptionalIn) doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
			else {
				doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
				if (optin === "defaulted") doc.write(`newResult[${k}] = ${id}.value;`);
				else doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
			}
		}
		doc.write(`payload.value = newResult;`);
		doc.write(`return payload;`);
		return doc.compile();
	};
	let fastpass;
	const isObject$2 = isObject;
	const jit = !globalConfig.jitless;
	const fastEnabled = jit && allowsEval.value;
	const catchall = def.catchall;
	let value;
	inst._zod.parse = (payload, ctx) => {
		value ?? (value = _normalized.value);
		const input = payload.value;
		if (!isObject$2(input)) {
			payload.issues.push({
				expected: "object",
				code: "invalid_type",
				input,
				inst
			});
			return payload;
		}
		if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
			if (!fastpass) fastpass = generateFastpass(def.shape);
			payload = fastpass(payload, ctx);
			if (!catchall) return payload;
			return handleCatchall([], input, payload, ctx, value, inst, ctx?.abortEarly === true);
		}
		return superParse(payload, ctx);
	};
});
function handleUnionResults(results, final, inst, ctx) {
	for (const result of results) if (result.issues.length === 0) {
		final.value = result.value;
		return final;
	}
	const nonaborted = results.filter((r) => !aborted(r));
	if (nonaborted.length === 1) {
		final.value = nonaborted[0].value;
		return nonaborted[0];
	}
	final.issues.push({
		code: "invalid_union",
		input: final.value,
		inst,
		errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
	});
	return final;
}
const $ZodUnion = /*@__PURE__*/ $constructor("$ZodUnion", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== void 0) ? "optional" : void 0);
	defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : void 0);
	defineLazyInternal(inst, "values", (zod) => {
		if (zod.def.options.every((o) => o._zod.values)) return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
	});
	defineLazyInternal(inst, "pattern", (zod) => {
		if (zod.def.options.every((o) => o._zod.pattern)) {
			const patterns = zod.def.options.map((o) => o._zod.pattern);
			return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
		}
	});
	const first = def.options.length === 1 ? def.options[0]._zod.run : null;
	inst._zod.parse = (payload, ctx) => {
		if (first) return first(payload, ctx);
		let async = false;
		const results = [];
		for (const option of def.options) {
			const result = option._zod.run({
				value: payload.value,
				issues: []
			}, ctx);
			if (result instanceof Promise) {
				results.push(result);
				async = true;
			} else {
				if (result.issues.length === 0) return result;
				results.push(result);
			}
		}
		if (!async) return handleUnionResults(results, payload, inst, ctx);
		return Promise.all(results).then((results) => {
			return handleUnionResults(results, payload, inst, ctx);
		});
	};
});
function discriminatorMap(def) {
	const map = /* @__PURE__ */ new Map();
	for (const option of def.options) {
		const values = option._zod.propValues?.[def.discriminator];
		if (!values || values.size === 0) throw new Error(`Invalid discriminated union option at index "${def.options.indexOf(option)}"`);
		for (const value of values) if (map.has(value)) {
			if (value !== void 0) throw new Error(`Duplicate discriminator value "${String(value)}"`);
			map.set(value, null);
		} else map.set(value, option);
	}
	return map;
}
const $ZodDiscriminatedUnion = /*@__PURE__*/ $constructor("$ZodDiscriminatedUnion", (inst, def) => {
	def.inclusive = false;
	$ZodUnion.init(inst, def);
	const _super = inst._zod.parse;
	defineLazyInternal(inst, "propValues", (zod) => {
		const propValues = {};
		let undefinedCount = 0;
		for (const option of zod.def.options) {
			const pv = option._zod.propValues;
			if (!pv || Object.keys(pv).length === 0) throw new Error(`Invalid discriminated union option at index "${zod.def.options.indexOf(option)}"`);
			if (pv[zod.def.discriminator]?.has(void 0)) undefinedCount++;
			for (const [k, v] of Object.entries(pv)) {
				if (!Object.prototype.hasOwnProperty.call(propValues, k)) assignProp(propValues, k, /* @__PURE__ */ new Set());
				for (const val of v) propValues[k].add(val);
			}
		}
		if (!zod.def.unionFallback && undefinedCount > 1) propValues[zod.def.discriminator]?.delete(void 0);
		return propValues;
	});
	def.options.forEach((option, i) => {
		const propShape = rawShape(option._zod.def);
		if (propShape && !Object.prototype.hasOwnProperty.call(propShape, def.discriminator)) throw new Error(`Invalid discriminated union option at index "${i}"`);
	});
	const disc = cached(() => discriminatorMap(def));
	inst._zod.parse = (payload, ctx) => {
		const input = payload.value;
		if (!isObject(input)) {
			payload.issues.push({
				code: "invalid_type",
				expected: "object",
				input,
				inst
			});
			return payload;
		}
		const value = input?.[def.discriminator];
		const opt = disc.value.get(value);
		if (opt && (value !== void 0 || ctx.direction !== "backward")) return opt._zod.run(payload, ctx);
		if (def.unionFallback || ctx.direction === "backward") return _super(payload, ctx);
		payload.issues.push({
			code: "invalid_union",
			errors: [],
			note: "No matching discriminator",
			discriminator: def.discriminator,
			options: Array.from(disc.value.keys()).filter((value) => disc.value.get(value) !== null),
			input,
			path: [def.discriminator],
			inst
		});
		return payload;
	};
});
const $ZodIntersection = /*@__PURE__*/ $constructor("$ZodIntersection", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.parse = (payload, ctx) => {
		const input = payload.value;
		const left = def.left._zod.run({
			value: input,
			issues: []
		}, ctx);
		const right = def.right._zod.run({
			value: input,
			issues: []
		}, ctx);
		if (left instanceof Promise || right instanceof Promise) return Promise.all([left, right]).then(([left, right]) => {
			return handleIntersectionResults(payload, left, right);
		});
		return handleIntersectionResults(payload, left, right);
	};
});
function mergeValues(a, b) {
	if (a === b) return {
		valid: true,
		data: a
	};
	if (a instanceof Date && b instanceof Date && +a === +b) return {
		valid: true,
		data: a
	};
	if (isPlainObject(a) && isPlainObject(b)) {
		const bKeys = Object.keys(b);
		const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
		const newObj = {
			...a,
			...b
		};
		if (Object.prototype.hasOwnProperty.call(newObj, "__proto__")) delete newObj.__proto__;
		for (const key of sharedKeys) {
			if (key === "__proto__") continue;
			const sharedValue = mergeValues(a[key], b[key]);
			if (!sharedValue.valid) return {
				valid: false,
				mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
			};
			newObj[key] = sharedValue.data;
		}
		return {
			valid: true,
			data: newObj
		};
	}
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) return {
			valid: false,
			mergeErrorPath: []
		};
		const newArray = [];
		for (let index = 0; index < a.length; index++) {
			const itemA = a[index];
			const itemB = b[index];
			const sharedValue = mergeValues(itemA, itemB);
			if (!sharedValue.valid) return {
				valid: false,
				mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
			};
			newArray.push(sharedValue.data);
		}
		return {
			valid: true,
			data: newArray
		};
	}
	return {
		valid: false,
		mergeErrorPath: []
	};
}
function handleIntersectionResults(result, left, right) {
	const unrecKeys = /* @__PURE__ */ new Map();
	let unrecIssue;
	const keyIssues = /* @__PURE__ */ new Map();
	const collect = (iss, side) => {
		let keys;
		if (iss.code === "unrecognized_keys" && !iss.path?.length) {
			unrecIssue ?? (unrecIssue = iss);
			keys = iss.keys;
		} else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
			const k = String(iss.path[0]);
			if (!keyIssues.has(k)) keyIssues.set(k, iss);
			keys = [k];
		} else return false;
		for (const k of keys) {
			if (!unrecKeys.has(k)) unrecKeys.set(k, {});
			unrecKeys.get(k)[side] = true;
		}
		return true;
	};
	for (const iss of left.issues) if (!collect(iss, "l")) result.issues.push(iss);
	for (const iss of right.issues) if (!collect(iss, "r")) result.issues.push(iss);
	const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
	if (bothKeys.length) {
		const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
		if (aggregated.length) result.issues.push({
			...unrecIssue,
			keys: aggregated
		});
		for (const k of bothKeys) if (!aggregated.includes(k) && keyIssues.has(k)) result.issues.push(keyIssues.get(k));
	}
	const merged = mergeValues(left.value, right.value);
	if (!merged.valid) {
		if (aborted(result)) return result;
		throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(merged.mergeErrorPath)}`);
	}
	result.value = merged.data;
	return result;
}
const $ZodRecord = /*@__PURE__*/ $constructor("$ZodRecord", (inst, def) => {
	$ZodType.init(inst, def);
	const memo = globalConfig.memoizer;
	memo?.attach(inst);
	inst._zod.parse = (payload, ctx) => {
		const input = payload.value;
		if (!isPlainObject(input)) {
			payload.issues.push({
				expected: "record",
				code: "invalid_type",
				input,
				inst
			});
			return payload;
		}
		const proms = [];
		const values = def.keyType._zod.values;
		if (values && !def.partial) {
			payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
			const recordKeys = /* @__PURE__ */ new Set();
			for (const key of values) if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
				recordKeys.add(typeof key === "number" ? key.toString() : key);
				if (key === "__proto__") continue;
				const keyResult = def.keyType._zod.run({
					value: key,
					issues: []
				}, ctx);
				if (keyResult instanceof Promise) throw new Error("Async schemas not supported in object keys currently");
				if (keyResult.issues.length) {
					payload.issues.push({
						code: "invalid_key",
						origin: "record",
						issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
						input: key,
						path: [key],
						inst
					});
					continue;
				}
				const outKey = keyResult.value;
				if (outKey === "__proto__") continue;
				const result = def.valueType._zod.run({
					value: input[key],
					issues: []
				}, ctx);
				if (result instanceof Promise) proms.push(result.then((result) => {
					if (result.issues.length) payload.issues.push(...prefixIssues(key, result.issues));
					payload.value[outKey] = result.value;
				}));
				else {
					if (result.issues.length) payload.issues.push(...prefixIssues(key, result.issues));
					payload.value[outKey] = result.value;
				}
			}
			let unrecognized;
			for (const key in input) if (!recordKeys.has(key)) {
				if (def.mode === "loose") {
					if (key === "__proto__") continue;
					payload.value[key] = input[key];
				} else {
					unrecognized = unrecognized ?? [];
					unrecognized.push(key);
				}
			}
			if (unrecognized && unrecognized.length > 0) payload.issues.push({
				code: "unrecognized_keys",
				input,
				inst,
				keys: unrecognized,
				continue: true
			});
		} else {
			payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
			let unrecognized;
			for (const key of Reflect.ownKeys(input)) {
				if (key === "__proto__") continue;
				if (!Object.prototype.propertyIsEnumerable.call(input, key)) continue;
				let keyResult = def.keyType._zod.run({
					value: key,
					issues: []
				}, ctx);
				if (keyResult instanceof Promise) throw new Error("Async schemas not supported in object keys currently");
				if (typeof key === "string" && number$1.test(key) && keyResult.issues.length) {
					const retryResult = def.keyType._zod.run({
						value: Number(key),
						issues: []
					}, ctx);
					if (retryResult instanceof Promise) throw new Error("Async schemas not supported in object keys currently");
					if (retryResult.issues.length === 0) keyResult = retryResult;
				}
				if (keyResult.issues.length) {
					if (def.mode === "loose") payload.value[key] = input[key];
					else if (values) {
						unrecognized = unrecognized ?? [];
						unrecognized.push(key);
					} else payload.issues.push({
						code: "invalid_key",
						origin: "record",
						issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
						input: key,
						path: [key],
						inst
					});
					continue;
				}
				const outKey = keyResult.value;
				if (outKey === "__proto__") continue;
				const result = def.valueType._zod.run({
					value: input[key],
					issues: []
				}, ctx);
				if (result instanceof Promise) proms.push(result.then((result) => {
					if (result.issues.length) payload.issues.push(...prefixIssues(key, result.issues));
					payload.value[outKey] = result.value;
				}));
				else {
					if (result.issues.length) payload.issues.push(...prefixIssues(key, result.issues));
					payload.value[outKey] = result.value;
				}
			}
			if (unrecognized && unrecognized.length > 0) payload.issues.push({
				code: "unrecognized_keys",
				input,
				inst,
				keys: unrecognized,
				continue: true
			});
		}
		if (proms.length) return Promise.all(proms).then(() => payload);
		return payload;
	};
});
const $ZodEnum = /*@__PURE__*/ $constructor("$ZodEnum", (inst, def) => {
	$ZodType.init(inst, def);
	const values = getEnumValues(def.entries);
	const valuesSet = new Set(values);
	inst._zod.values = valuesSet;
	defineLazyInternal(inst, "pattern", (zod) => {
		const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
		return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
	});
	inst._zod.parse = (payload, _ctx) => {
		const input = payload.value;
		if (valuesSet.has(input)) return payload;
		payload.issues.push({
			code: "invalid_value",
			values,
			input,
			inst
		});
		return payload;
	};
});
const $ZodLiteral = /*@__PURE__*/ $constructor("$ZodLiteral", (inst, def) => {
	$ZodType.init(inst, def);
	const values = new Set(def.values);
	inst._zod.values = values;
	defineLazyInternal(inst, "pattern", (zod) => {
		const vals = zod.def.values;
		return new RegExp(vals.length ? `^(${vals.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$` : "^[^\\s\\S]$");
	});
	inst._zod.parse = (payload, _ctx) => {
		const input = payload.value;
		if (values.has(input)) return payload;
		payload.issues.push({
			code: "invalid_value",
			values: def.values,
			input,
			inst
		});
		return payload;
	};
});
const $ZodTransform = /*@__PURE__*/ $constructor("$ZodTransform", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.optin = "optional";
	globalConfig.memoizer?.guard(inst);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") throw new $ZodEncodeError(inst.constructor.name);
		const _out = def.transform(payload.value, payload);
		if (ctx.async) return (_out instanceof Promise ? _out : Promise.resolve(_out)).then((output) => {
			payload.value = output;
			return payload;
		});
		if (_out instanceof Promise) throw new $ZodAsyncError();
		payload.value = _out;
		return payload;
	};
});
function handleOptionalResult(payload, result) {
	payload.value = result.issues.length ? void 0 : result.value;
	return payload;
}
const $ZodOptional = /*@__PURE__*/ $constructor("$ZodOptional", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
	inst._zod.optout = "optional";
	defineLazyInternal(inst, "values", (zod) => {
		const values = zod.def.innerType._zod.values;
		return values ? /* @__PURE__ */ new Set([...values, void 0]) : void 0;
	});
	defineLazyInternal(inst, "pattern", (zod) => {
		const pattern = zod.def.innerType._zod.pattern;
		return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : void 0;
	});
	inst._zod.parse = (payload, ctx) => {
		if (payload.value === void 0) {
			if (def.innerType._zod.optin !== "defaulted") return payload;
			const result = def.innerType._zod.run({
				value: payload.value,
				issues: []
			}, ctx);
			if (result instanceof Promise) return result.then((result) => handleOptionalResult(payload, result));
			return handleOptionalResult(payload, result);
		}
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodExactOptional = /*@__PURE__*/ $constructor("$ZodExactOptional", (inst, def) => {
	$ZodOptional.init(inst, def);
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
	inst._zod.parse = (payload, ctx) => {
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodNullable = /*@__PURE__*/ $constructor("$ZodNullable", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
	defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
	defineLazyInternal(inst, "pattern", (zod) => {
		const pattern = zod.def.innerType._zod.pattern;
		return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : void 0;
	});
	defineLazyInternal(inst, "values", (zod) => {
		return zod.def.innerType._zod.values ? /* @__PURE__ */ new Set([...zod.def.innerType._zod.values, null]) : void 0;
	});
	inst._zod.parse = (payload, ctx) => {
		if (payload.value === null) return payload;
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodDefault = /*@__PURE__*/ $constructor("$ZodDefault", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.optin = "defaulted";
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		if (payload.value === void 0) {
			payload.value = def.defaultValue;
			/**
			* $ZodDefault returns the default value immediately in forward direction.
			* It doesn't pass the default value into the validator ("prefault"). There's no reason to pass the default value through validation. The validity of the default is enforced by TypeScript statically. Otherwise, it's the responsibility of the user to ensure the default is valid. In the case of pipes with divergent in/out types, you can specify the default on the `in` schema of your ZodPipe to set a "prefault" for the pipe.   */
			return payload;
		}
		const result = def.innerType._zod.run(payload, ctx);
		if (result instanceof Promise) return result.then((result) => handleDefaultResult(result, def));
		return handleDefaultResult(result, def);
	};
});
function handleDefaultResult(payload, def) {
	if (payload.value === void 0) payload.value = def.defaultValue;
	return payload;
}
const $ZodPrefault = /*@__PURE__*/ $constructor("$ZodPrefault", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.optin = "defaulted";
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		if (payload.value === void 0) payload.value = def.defaultValue;
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodNonOptional = /*@__PURE__*/ $constructor("$ZodNonOptional", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "values", (zod) => {
		const v = zod.def.innerType._zod.values;
		return v ? new Set([...v].filter((x) => x !== void 0)) : void 0;
	});
	inst._zod.parse = (payload, ctx) => {
		const result = def.innerType._zod.run(payload, ctx);
		if (result instanceof Promise) return result.then((result) => handleNonOptionalResult(result, inst));
		return handleNonOptionalResult(result, inst);
	};
});
function handleNonOptionalResult(payload, inst) {
	if (!payload.issues.length && payload.value === void 0) payload.issues.push({
		code: "invalid_type",
		expected: "nonoptional",
		input: payload.value,
		inst
	});
	return payload;
}
function handleCatchResult(payload, result, def, ctx) {
	if (!result.issues.length) {
		payload.value = result.value;
		if (result.memo) payload.memo = true;
		return payload;
	}
	payload.value = def.catchValue({
		...result,
		value: payload.value,
		error: { issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config())) },
		input: payload.value
	});
	return payload;
}
const $ZodCatch = /*@__PURE__*/ $constructor("$ZodCatch", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
	defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		const result = def.innerType._zod.run({
			value: payload.value,
			issues: []
		}, ctx);
		if (result instanceof Promise) return result.then((result) => handleCatchResult(payload, result, def, ctx));
		return handleCatchResult(payload, result, def, ctx);
	};
});
const $ZodPipe = /*@__PURE__*/ $constructor("$ZodPipe", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
	defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
	defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
	defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") {
			const right = def.out._zod.run(payload, ctx);
			if (right instanceof Promise) return right.then((right) => handlePipeResult(right, def.in, ctx));
			return handlePipeResult(right, def.in, ctx);
		}
		const left = def.in._zod.run(payload, ctx);
		if (left instanceof Promise) return left.then((left) => handlePipeResult(left, def.out, ctx));
		return handlePipeResult(left, def.out, ctx);
	};
});
function handlePipeResult(left, next, ctx) {
	if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
		left.aborted = true;
		return left;
	}
	return next._zod.run({
		value: left.value,
		issues: left.issues
	}, ctx);
}
const $ZodReadonly = /*@__PURE__*/ $constructor("$ZodReadonly", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
	defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		const result = def.innerType._zod.run(payload, ctx);
		if (result instanceof Promise) return result.then(handleReadonlyResult);
		return handleReadonlyResult(result);
	};
});
function handleReadonlyResult(payload) {
	if (!payload.memo) payload.value = Object.freeze(payload.value);
	return payload;
}
const $ZodCustom = /*@__PURE__*/ $constructor("$ZodCustom", (inst, def) => {
	$ZodCheck.init(inst, def);
	$ZodType.init(inst, def);
	inst._zod.parse = (payload, _) => {
		return payload;
	};
	inst._zod.check = (payload) => {
		const input = payload.value;
		const r = def.fn(input);
		if (r instanceof Promise) return r.then((r) => handleRefineResult(r, payload, input, inst));
		handleRefineResult(r, payload, input, inst);
	};
});
function handleRefineResult(result, payload, input, inst) {
	if (!result) {
		const _iss = {
			code: "custom",
			input,
			inst,
			path: [...inst._zod.def.path ?? []],
			continue: !inst._zod.def.abort
		};
		if (inst._zod.def.params) _iss.params = inst._zod.def.params;
		payload.issues.push(issue(_iss));
	}
}
// node_modules/zod/v4/core/memoizer.js
var $ZodCyclicError = class extends Error {
	constructor() {
		super(`Cannot parse a reference cycle that closes through a transform`);
		this.name = "ZodCyclicError";
	}
};
/** Keyed off the context object every schema in one parse call already shares. */
const STATE = "~memo";
const NO_ISSUES = [];
function isRef(value) {
	return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
	return issues.map((iss) => iss.path ? {
		...iss,
		path: iss.path.slice()
	} : { ...iss });
}
const recursive = /*@__PURE__*/ new WeakMap();
/** What the walk established, in order of certainty: ordered so the strongest answer among children wins. */
const NONE = 0;
const ASSUMED = 1;
const PROVEN = 2;
/** Whether this schema's subtree contains a cycle, so one parse can re-enter it. */
function isRecursive(inst, stack, resolve) {
	const cached = recursive.get(inst);
	if (cached !== void 0) return cached ? PROVEN : NONE;
	if (stack.has(inst)) return PROVEN;
	stack.add(inst);
	let result = NONE;
	const check = (child) => {
		if (result !== PROVEN && child?._zod) {
			const answer = isRecursive(child, stack, resolve);
			if (answer > result) result = answer;
		}
	};
	const shape = (sh, spread) => {
		let answer = NONE;
		for (const key of Reflect.ownKeys(sh)) {
			const desc = Object.getOwnPropertyDescriptor(sh, key);
			if (spread && !desc.enumerable) continue;
			const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve) : NONE;
			if (child > answer) answer = child;
		}
		return answer;
	};
	const merge = (answer) => {
		if (answer > result) result = answer;
	};
	const def = inst._zod.def;
	switch (def.type) {
		case "object": {
			const raw = rawShape(def);
			merge(raw ? shape(raw, true) : ASSUMED);
			check(def.catchall);
			break;
		}
		case "array":
			check(def.element);
			break;
		case "tuple":
			for (const el of def.items) check(el);
			check(def.rest);
			break;
		case "record":
		case "map":
			check(def.keyType);
			check(def.valueType);
			break;
		case "set":
			check(def.valueType);
			break;
		case "union":
			for (const el of def.options) check(el);
			break;
		case "intersection":
			check(def.left);
			check(def.right);
			break;
		case "optional":
		case "nullable":
		case "default":
		case "prefault":
		case "catch":
		case "readonly":
		case "nonoptional":
		case "promise":
		case "success":
			check(def.innerType);
			break;
		case "pipe":
			check(def.in);
			check(def.out);
			break;
		case "function":
			check(def.input);
			check(def.output);
			break;
		case "lazy": {
			const inner = def._cachedInner ?? (resolve ? inst._zod.innerType : void 0);
			merge(inner ? isRecursive(inner, stack, false) : ASSUMED);
			break;
		}
		case "template_literal":
		case "string":
		case "number":
		case "int":
		case "boolean":
		case "bigint":
		case "symbol":
		case "undefined":
		case "null":
		case "void":
		case "never":
		case "any":
		case "unknown":
		case "date":
		case "nan":
		case "enum":
		case "literal":
		case "file":
		case "transform":
		case "custom": break;
		default: for (const key in def) {
			const desc = Object.getOwnPropertyDescriptor(def, key);
			if (!desc || desc.get) continue;
			const value = desc.value;
			if (!value || typeof value !== "object") continue;
			if (value._zod) check(value);
			else if (Array.isArray(value)) for (const el of value) check(el);
		}
	}
	stack.delete(inst);
	return settle(inst, result);
}
/** An assumed answer must not outlive the resolution that settles it, so only a certain one is cached. */
function settle(inst, answer) {
	if (answer !== ASSUMED) recursive.set(inst, answer === PROVEN);
	return answer;
}
function bucketFor(state, inst) {
	let bucket = state.buckets.get(inst);
	if (!bucket) {
		bucket = /* @__PURE__ */ new WeakMap();
		state.buckets.set(inst, bucket);
	}
	return bucket;
}
let handoff;
const open = [];
const memo = {
	alloc(_inst, payload, empty) {
		const bucket = handoff;
		if (!bucket) return empty;
		handoff = void 0;
		const entry = {
			value: empty,
			issues: null
		};
		bucket.set(payload.value, entry);
		open.push(entry);
		return empty;
	},
	guard(inst) {
		var _a;
		(_a = inst._zod).deferred ?? (_a.deferred = []);
		inst._zod.deferred.push(() => {
			const base = inst._zod.parse;
			const wrapped = (payload, ctx) => {
				if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value)) throw new $ZodCyclicError();
				return base(payload, ctx);
			};
			inst._zod.parse = wrapped;
			if (inst._zod.run === base) inst._zod.run = wrapped;
		});
	},
	attach(inst) {
		var _a;
		let isRecursiveInst;
		let rechecked = false;
		let lastCtx;
		let lastBucket;
		(_a = inst._zod).deferred ?? (_a.deferred = []);
		inst._zod.deferred.push(() => {
			const base = inst._zod.parse;
			const wrapped = (payload, ctx) => {
				if (isRecursiveInst === void 0) {
					const walked = isRecursive(inst, /* @__PURE__ */ new Set(), false);
					if (walked === NONE) {
						inst._zod.parse = base;
						if (inst._zod.run === wrapped) inst._zod.run = base;
						return base(payload, ctx);
					}
					if (walked === PROVEN || rechecked) isRecursiveInst = true;
					else rechecked = true;
				}
				const input = payload.value;
				if (!isRef(input)) return base(payload, ctx);
				let state = ctx[STATE];
				if (!state) {
					state = {
						buckets: /* @__PURE__ */ new WeakMap(),
						backEdges: void 0
					};
					ctx[STATE] = state;
				}
				let bucket;
				if (lastCtx === ctx) bucket = lastBucket;
				else {
					bucket = bucketFor(state, inst);
					lastCtx = ctx;
					lastBucket = bucket;
				}
				const hit = bucket.get(input);
				if (hit) {
					payload.value = hit.value;
					if (hit.issues) {
						if (hit.issues.length) payload.issues.push(...cloneIssues(hit.issues));
					} else {
						payload.memo = true;
						state.backEdges ?? (state.backEdges = /* @__PURE__ */ new WeakSet());
						state.backEdges.add(hit.value);
					}
					return payload;
				}
				handoff = bucket;
				const depth = open.length;
				const result = base(payload, ctx);
				handoff = void 0;
				const entry = open.length > depth ? open.pop() : void 0;
				if (result instanceof Promise) return result.then((r) => {
					if (entry) entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
					return r;
				});
				if (entry) entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
				return result;
			};
			inst._zod.parse = wrapped;
			if (inst._zod.run === base) inst._zod.run = wrapped;
		});
	}
};
/** The memoizer that gives containers cycle support. `zod` installs it by default; `zod/mini` opts in with `config({ memoizer: memoizer() })`. */
function memoizer() {
	return memo;
}
/** Whether this value is a node a back-edge resolved to before it finished. */
function isBackEdge(ctx, value) {
	const backEdges = ctx[STATE]?.backEdges;
	return backEdges !== void 0 && isRef(value) && backEdges.has(value);
}
// node_modules/zod/v4/locales/en.js
const error = () => {
	const Sizable = {
		string: {
			unit: "characters",
			verb: "to have"
		},
		file: {
			unit: "bytes",
			verb: "to have"
		},
		array: {
			unit: "items",
			verb: "to have"
		},
		set: {
			unit: "items",
			verb: "to have"
		},
		map: {
			unit: "entries",
			verb: "to have"
		}
	};
	function getSizing(origin) {
		return Sizable[origin] ?? null;
	}
	const FormatDictionary = {
		regex: "input",
		email: "email address",
		url: "URL",
		emoji: "emoji",
		uuid: "UUID",
		uuidv4: "UUIDv4",
		uuidv6: "UUIDv6",
		nanoid: "nanoid",
		guid: "GUID",
		cuid: "cuid",
		cuid2: "cuid2",
		ulid: "ULID",
		xid: "XID",
		ksuid: "KSUID",
		datetime: "ISO datetime",
		date: "ISO date",
		time: "ISO time",
		duration: "ISO duration",
		ipv4: "IPv4 address",
		ipv6: "IPv6 address",
		mac: "MAC address",
		cidrv4: "IPv4 range",
		cidrv6: "IPv6 range",
		base64: "base64-encoded string",
		base64url: "base64url-encoded string",
		json_string: "JSON string",
		e164: "E.164 number",
		currency_code: "currency code",
		credit_card: "credit card number",
		iban: "IBAN",
		jwt: "JWT",
		template_literal: "input"
	};
	const TypeDictionary = { nan: "NaN" };
	function getTypeName(type, input) {
		if (type === "number" && typeof input === "number" && !Number.isFinite(input)) return String(input);
		return TypeDictionary[type] ?? type;
	}
	return (issue) => {
		switch (issue.code) {
			case "invalid_type": return `Invalid input: expected ${getTypeName(issue.expected)}, received ${getTypeName(parsedType(issue.input), issue.input)}`;
			case "invalid_value":
				if (issue.values.length === 1) return `Invalid input: expected ${stringifyPrimitive(issue.values[0])}`;
				return `Invalid option: expected one of ${joinValues(issue.values, "|")}`;
			case "too_big": {
				const adj = issue.exact ? "exactly " : issue.inclusive ? "<=" : "<";
				const sizing = getSizing(issue.origin);
				if (sizing) return `Too big: expected ${issue.origin ?? "value"} to have ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elements"}`;
				return `Too big: expected ${issue.origin ?? "value"} to be ${adj}${issue.maximum.toString()}`;
			}
			case "too_small": {
				const adj = issue.exact ? "exactly " : issue.inclusive ? ">=" : ">";
				const sizing = getSizing(issue.origin);
				if (sizing) return `Too small: expected ${issue.origin} to have ${adj}${issue.minimum.toString()} ${sizing.unit}`;
				return `Too small: expected ${issue.origin} to be ${adj}${issue.minimum.toString()}`;
			}
			case "invalid_format": {
				const _issue = issue;
				if (_issue.format === "starts_with") return `Invalid string: must start with "${_issue.prefix}"`;
				if (_issue.format === "ends_with") return `Invalid string: must end with "${_issue.suffix}"`;
				if (_issue.format === "includes") return `Invalid string: must include "${_issue.includes}"`;
				if (_issue.format === "regex") return `Invalid string: must match pattern ${_issue.pattern}`;
				return `Invalid ${FormatDictionary[_issue.format] ?? issue.format}`;
			}
			case "not_multiple_of": return `Invalid number: must be a multiple of ${issue.divisor}`;
			case "unrecognized_keys": return `Unrecognized key${issue.keys.length > 1 ? "s" : ""}: ${joinValues(issue.keys, ", ")}`;
			case "invalid_key": return `Invalid key in ${issue.origin}`;
			case "invalid_union":
				if (issue.options && Array.isArray(issue.options) && issue.options.length > 0) return `Invalid discriminator value. Expected ${issue.options.map((o) => `'${o}'`).join(" | ")}`;
				if (issue.inclusive === false) return "Invalid input: more than one option matched";
				return "Invalid input";
			case "invalid_element": return `Invalid value in ${issue.origin}`;
			default: return `Invalid input`;
		}
	};
};
function en_default() {
	return { localeError: error() };
}
// node_modules/zod/v4/core/registries.js
var _a;
var $ZodRegistry = class {
	constructor() {
		this._map = /* @__PURE__ */ new WeakMap();
		this._idmap = /* @__PURE__ */ new Map();
	}
	add(schema, ..._meta) {
		const meta = _meta[0];
		this._map.set(schema, meta);
		if (meta && typeof meta === "object" && "id" in meta) this._idmap.set(meta.id, schema);
		return this;
	}
	clear() {
		this._map = /* @__PURE__ */ new WeakMap();
		this._idmap = /* @__PURE__ */ new Map();
		return this;
	}
	remove(schema) {
		const meta = this._map.get(schema);
		if (meta && typeof meta === "object" && "id" in meta) this._idmap.delete(meta.id);
		this._map.delete(schema);
		return this;
	}
	get(schema) {
		const p = schema._zod.parent;
		if (p) {
			const pm = { ...this.get(p) ?? {} };
			delete pm.id;
			const f = {
				...pm,
				...this._map.get(schema)
			};
			return Object.keys(f).length ? f : void 0;
		}
		return this._map.get(schema);
	}
	has(schema) {
		return this._map.has(schema);
	}
};
function registry() {
	return new $ZodRegistry();
}
(_a = globalThis).__zod_globalRegistry ?? (_a.__zod_globalRegistry = registry());
const globalRegistry = globalThis.__zod_globalRegistry;
// node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
	if (def.checks) def.checks = [...def.checks];
	return def;
}
// @__NO_SIDE_EFFECTS__
function _string(Class, params) {
	return new Class(snapshotChecks({
		type: "string",
		...normalizeParams(params)
	}));
}
// @__NO_SIDE_EFFECTS__
function _email(Class, params) {
	return new Class({
		type: "string",
		format: "email",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _guid(Class, params) {
	return new Class({
		type: "string",
		format: "guid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuid(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuidv4(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		version: "v4",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuidv6(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		version: "v6",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuidv7(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		version: "v7",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _url(Class, params) {
	return new Class({
		type: "string",
		format: "url",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _emoji(Class, params) {
	return new Class({
		type: "string",
		format: "emoji",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _nanoid(Class, params) {
	return new Class({
		type: "string",
		format: "nanoid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link _cuid2} instead.
* See https://github.com/paralleldrive/cuid.
*/
// @__NO_SIDE_EFFECTS__
function _cuid(Class, params) {
	return new Class({
		type: "string",
		format: "cuid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _cuid2(Class, params) {
	return new Class({
		type: "string",
		format: "cuid2",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ulid(Class, params) {
	return new Class({
		type: "string",
		format: "ulid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _xid(Class, params) {
	return new Class({
		type: "string",
		format: "xid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ksuid(Class, params) {
	return new Class({
		type: "string",
		format: "ksuid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ipv4(Class, params) {
	return new Class({
		type: "string",
		format: "ipv4",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ipv6(Class, params) {
	return new Class({
		type: "string",
		format: "ipv6",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _cidrv4(Class, params) {
	return new Class({
		type: "string",
		format: "cidrv4",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _cidrv6(Class, params) {
	return new Class({
		type: "string",
		format: "cidrv6",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _base64(Class, params) {
	return new Class({
		type: "string",
		format: "base64",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _base64url(Class, params) {
	return new Class({
		type: "string",
		format: "base64url",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _e164(Class, params) {
	return new Class({
		type: "string",
		format: "e164",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _jwt(Class, params) {
	return new Class({
		type: "string",
		format: "jwt",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoDateTime(Class, params) {
	return new Class({
		type: "string",
		format: "datetime",
		check: "string_format",
		offset: false,
		local: false,
		precision: null,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoDate(Class, params) {
	return new Class({
		type: "string",
		format: "date",
		check: "string_format",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoTime(Class, params) {
	return new Class({
		type: "string",
		format: "time",
		check: "string_format",
		precision: null,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoDuration(Class, params) {
	return new Class({
		type: "string",
		format: "duration",
		check: "string_format",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _number(Class, params) {
	return new Class(snapshotChecks({
		type: "number",
		checks: [],
		...normalizeParams(params)
	}));
}
// @__NO_SIDE_EFFECTS__
function _int(Class, params) {
	return new Class({
		type: "number",
		check: "number_format",
		abort: false,
		format: "safeint",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _boolean(Class, params) {
	return new Class({
		type: "boolean",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _unknown(Class) {
	return new Class({ type: "unknown" });
}
// @__NO_SIDE_EFFECTS__
function _never(Class, params) {
	return new Class({
		type: "never",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _lt(value, params) {
	return new $ZodCheckLessThan({
		check: "less_than",
		...normalizeParams(params),
		value,
		inclusive: false
	});
}
// @__NO_SIDE_EFFECTS__
function _lte(value, params) {
	return new $ZodCheckLessThan({
		check: "less_than",
		...normalizeParams(params),
		value,
		inclusive: true
	});
}
// @__NO_SIDE_EFFECTS__
function _gt(value, params) {
	return new $ZodCheckGreaterThan({
		check: "greater_than",
		...normalizeParams(params),
		value,
		inclusive: false
	});
}
// @__NO_SIDE_EFFECTS__
function _gte(value, params) {
	return new $ZodCheckGreaterThan({
		check: "greater_than",
		...normalizeParams(params),
		value,
		inclusive: true
	});
}
// @__NO_SIDE_EFFECTS__
function _multipleOf(value, params) {
	return new $ZodCheckMultipleOf({
		check: "multiple_of",
		...normalizeParams(params),
		value
	});
}
// @__NO_SIDE_EFFECTS__
function _maxLength(maximum, params) {
	return new $ZodCheckMaxLength({
		check: "max_length",
		...normalizeParams(params),
		maximum
	});
}
// @__NO_SIDE_EFFECTS__
function _minLength(minimum, params) {
	return new $ZodCheckMinLength({
		check: "min_length",
		...normalizeParams(params),
		minimum
	});
}
// @__NO_SIDE_EFFECTS__
function _length(length, params) {
	return new $ZodCheckLengthEquals({
		check: "length_equals",
		...normalizeParams(params),
		length
	});
}
// @__NO_SIDE_EFFECTS__
function _regex(pattern, params) {
	return new $ZodCheckRegex({
		check: "string_format",
		format: "regex",
		...normalizeParams(params),
		pattern
	});
}
// @__NO_SIDE_EFFECTS__
function _lowercase(params) {
	return new $ZodCheckLowerCase({
		check: "string_format",
		format: "lowercase",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uppercase(params) {
	return new $ZodCheckUpperCase({
		check: "string_format",
		format: "uppercase",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _includes(includes, params) {
	return new $ZodCheckIncludes({
		check: "string_format",
		format: "includes",
		...normalizeParams(params),
		includes
	});
}
// @__NO_SIDE_EFFECTS__
function _startsWith(prefix, params) {
	return new $ZodCheckStartsWith({
		check: "string_format",
		format: "starts_with",
		...normalizeParams(params),
		prefix
	});
}
// @__NO_SIDE_EFFECTS__
function _endsWith(suffix, params) {
	return new $ZodCheckEndsWith({
		check: "string_format",
		format: "ends_with",
		...normalizeParams(params),
		suffix
	});
}
// @__NO_SIDE_EFFECTS__
function _overwrite(tx) {
	return new $ZodCheckOverwrite({
		check: "overwrite",
		tx
	});
}
// @__NO_SIDE_EFFECTS__
function _normalize(form) {
	return /* @__PURE__ */ _overwrite((input) => input.normalize(form));
}
// @__NO_SIDE_EFFECTS__
function _trim() {
	return /* @__PURE__ */ _overwrite((input) => input.trim());
}
// @__NO_SIDE_EFFECTS__
function _toLowerCase() {
	return /* @__PURE__ */ _overwrite((input) => input.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function _toUpperCase() {
	return /* @__PURE__ */ _overwrite((input) => input.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function _slugify() {
	return /* @__PURE__ */ _overwrite((input) => slugify(input));
}
// @__NO_SIDE_EFFECTS__
function _array(Class, element, params) {
	return new Class({
		type: "array",
		element,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _refine(Class, fn, _params) {
	return new Class({
		type: "custom",
		check: "custom",
		fn,
		...normalizeParams(_params)
	});
}
// @__NO_SIDE_EFFECTS__
function _superRefine(fn, params) {
	const ch = /* @__PURE__ */ _check((payload) => {
		payload.addIssue = (issue$2) => {
			if (typeof issue$2 === "string") payload.issues.push(issue(issue$2, payload.value, ch._zod.def));
			else {
				const _issue = issue$2;
				if (_issue.fatal) _issue.continue = false;
				_issue.code ?? (_issue.code = "custom");
				if (!("input" in _issue)) _issue.input = payload.value;
				_issue.inst ?? (_issue.inst = ch);
				_issue.continue ?? (_issue.continue = !ch._zod.def.abort);
				payload.issues.push(issue(_issue));
			}
		};
		return fn(payload.value, payload);
	}, params);
	return ch;
}
// @__NO_SIDE_EFFECTS__
function _check(fn, params) {
	const ch = new $ZodCheck({
		check: "custom",
		...normalizeParams(params)
	});
	ch._zod.check = fn;
	return ch;
}
// node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
	for (const source of sources) for (const key of Reflect.ownKeys(source)) if (Object.prototype.propertyIsEnumerable.call(source, key)) assignProp(target, key, source[key]);
	return target;
}
function initializeContext(params) {
	let target = params?.target ?? "draft-2020-12";
	if (target === "draft-4") target = "draft-04";
	if (target === "draft-7") target = "draft-07";
	return {
		processors: params.processors ?? {},
		metadataRegistry: params?.metadata ?? globalRegistry,
		target,
		unrepresentable: params?.unrepresentable ?? "throw",
		override: params?.override ?? (() => {}),
		io: params?.io ?? "output",
		counter: 0,
		seen: /* @__PURE__ */ new Map(),
		sharedDefsExtractedFor: void 0,
		sharedEmitDoneFor: void 0,
		cycles: params?.cycles ?? "ref",
		reused: params?.reused ?? "inline",
		intersections: [],
		deferred: [],
		external: params?.external ?? void 0
	};
}
/**
* Applies the `unrepresentable` setting at a site that has no JSON Schema equivalent. Throws
* `message` unless the setting (or the handler's return value) says otherwise. Returns `true` if a
* custom JSON Schema was written into `json`, in which case the caller must not write its own.
*/
function handleUnrepresentable(schema, ctx, json, params, message) {
	const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({
		zodSchema: schema,
		path: params.path,
		message
	}) : ctx.unrepresentable;
	if (result === "any") return false;
	if (result === void 0 || result === "throw") throw new Error(message);
	Object.assign(json, result);
	return true;
}
function processSchema(schema, ctx, _params = {
	path: [],
	schemaPath: []
}) {
	var _a;
	const def = schema._zod.def;
	const seen = ctx.seen.get(schema);
	if (seen) {
		seen.count++;
		if (_params.schemaPath.includes(schema)) seen.cycle = _params.path;
		return seen.schema;
	}
	const result = {
		schema: {},
		count: 1,
		cycle: void 0,
		path: _params.path
	};
	ctx.seen.set(schema, result);
	ctx.sharedDefsExtractedFor = void 0;
	ctx.sharedEmitDoneFor = void 0;
	const overrideSchema = schema._zod.toJSONSchema?.();
	if (overrideSchema) result.schema = overrideSchema;
	else {
		const params = {
			..._params,
			schemaPath: [..._params.schemaPath, schema],
			path: _params.path
		};
		if (schema._zod.processJSONSchema) schema._zod.processJSONSchema(ctx, result.schema, params);
		else {
			const _json = result.schema;
			const processor = ctx.processors[def.type];
			if (!processor) throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
			processor(schema, ctx, _json, params);
		}
		const parent = schema._zod.parent;
		if (parent) {
			if (!result.ref) result.ref = parent;
			processSchema(parent, ctx, params);
			ctx.seen.get(parent).isParent = true;
		}
	}
	const meta = ctx.metadataRegistry.get(schema);
	if (meta) assignProps(result.schema, meta);
	if (ctx.io === "input" && isTransforming(schema)) {
		delete result.schema.examples;
		delete result.schema.default;
	}
	if (ctx.io === "input" && "_prefault" in result.schema) (_a = result.schema).default ?? (_a.default = result.schema._prefault);
	delete result.schema._prefault;
	return ctx.seen.get(schema).schema;
}
function encodeJSONPointerSegment(segment) {
	return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
	const root = ctx.seen.get(schema);
	if (!root) throw new Error("Unprocessed schema. This is a bug in Zod.");
	if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external) return;
	const idToSchema = /* @__PURE__ */ new Map();
	for (const entry of ctx.seen.entries()) {
		const id = ctx.metadataRegistry.get(entry[0])?.id;
		if (id) {
			const existing = idToSchema.get(id);
			if (existing && existing !== entry[0]) throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
			idToSchema.set(id, entry[0]);
		}
	}
	const makeURI = (entry) => {
		const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
		if (ctx.external) {
			const externalId = ctx.external.registry.get(entry[0])?.id;
			const uriGenerator = ctx.external.uri ?? ((id) => id);
			if (externalId) return { ref: uriGenerator(externalId) };
			const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
			entry[1].defId = id;
			return {
				defId: id,
				ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}`
			};
		}
		const uriPrefix = `#`;
		const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
		if (entry[1] === root && !entry[1].schema.id) return { ref: uriPrefix };
		const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
		return {
			defId,
			ref: defUriPrefix + encodeJSONPointerSegment(defId)
		};
	};
	const extractToDef = (entry) => {
		if (entry[1].schema.$ref) return;
		const seen = entry[1];
		const { ref, defId } = makeURI(entry);
		seen.def = { ...seen.schema };
		if (defId) seen.defId = defId;
		const schema = seen.schema;
		for (const key in schema) delete schema[key];
		schema.$ref = ref;
	};
	if (ctx.cycles === "throw") for (const entry of ctx.seen.entries()) {
		const seen = entry[1];
		if (seen.cycle) throw new Error(`Cycle detected: #/${seen.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
	}
	for (const entry of ctx.seen.entries()) {
		const seen = entry[1];
		if (schema === entry[0]) {
			extractToDef(entry);
			continue;
		}
		if (ctx.external) {
			const ext = ctx.external.registry.get(entry[0])?.id;
			if (schema !== entry[0] && ext) {
				extractToDef(entry);
				continue;
			}
		}
		if (ctx.metadataRegistry.get(entry[0])?.id) {
			extractToDef(entry);
			continue;
		}
		if (seen.cycle) {
			extractToDef(entry);
			continue;
		}
		if (seen.count > 1) {
			if (ctx.reused === "ref") extractToDef(entry);
		}
	}
	if (ctx.external) ctx.sharedDefsExtractedFor = ctx.external;
}
/** Rewrites `anyOf: [{type: "a"}, {type: "b"}]` to `type: ["a", "b"]`, which every JSON Schema draft treats as equivalent and most consumers render far better for the nullable case. Only branches that are a bare type assertion qualify — anything carrying a constraint, `$ref`, `const` or metadata is left alone. Runs after `flattenRef`, so a branch an override decorated or `$defs` extraction turned into a `$ref` is no longer bare and correctly stays in `anyOf`. `oneOf` is excluded: `integer` and `number` overlap, so "exactly one" and "at least one" are not the same there. OpenAPI 3.0 is excluded: its `type` must be a single string. */
function compactTypeUnion(schema) {
	const options = schema.anyOf;
	if (!Array.isArray(options) || options.length === 0 || schema.type !== void 0) return;
	const types = [];
	for (const option of options) {
		if (!option || typeof option !== "object") return;
		compactTypeUnion(option);
		const keys = Object.keys(option);
		if (keys.length !== 1 || keys[0] !== "type") return;
		const type = option.type;
		for (const member of Array.isArray(type) ? type : [type]) {
			if (typeof member !== "string") return;
			if (!types.includes(member)) types.push(member);
		}
	}
	delete schema.anyOf;
	schema.type = types.length === 1 ? types[0] : types;
}
/** Keywords `foldIntersection` knows how to combine. Anything else — `$ref`, `patternProperties`,
* an annotation like `description` — makes a member unfoldable, so a constraint this does not
* understand leaves the `allOf` alone instead of being silently dropped or misattributed. */
const FOLDABLE_KEYS = /* @__PURE__ */ new Set([
	"type",
	"properties",
	"required",
	"additionalProperties"
]);
const UNION_KEYS = ["oneOf", "anyOf"];
/** A member's constraint on a key it does not declare itself. A `catchall` states one; `false`, an absent `additionalProperties`, and the empty schema a loose object emits state nothing. */
function undeclaredConstraint(member) {
	const extra = member.additionalProperties;
	if (extra === void 0 || extra === false || typeof extra !== "object" || extra === null) return null;
	return Object.keys(extra).length ? extra : null;
}
/** Combines object members into the single object they describe together, or returns `null` if any of them carries a keyword outside {@link FOLDABLE_KEYS}. */
function foldObjects(members) {
	const objects = [];
	for (const member of members) {
		if (typeof member !== "object" || member.type !== "object") return null;
		for (const key in member) if (!FOLDABLE_KEYS.has(key)) return null;
		objects.push(member);
	}
	const properties = {};
	const required = /* @__PURE__ */ new Set();
	for (const object of objects) {
		for (const key in object.properties) {
			if (Object.prototype.hasOwnProperty.call(properties, key)) continue;
			const parts = [];
			for (const other of objects) {
				const part = other.properties?.[key] ?? undeclaredConstraint(other);
				if (part === null || part === void 0) continue;
				if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part))) parts.push(part);
			}
			assignProp(properties, key, parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts });
		}
		for (const key of object.required ?? []) required.add(key);
	}
	const folded = {
		type: "object",
		properties
	};
	if (required.size) folded.required = [...required];
	if (objects.every((object) => object.additionalProperties === false)) folded.additionalProperties = false;
	else {
		const constraints = [];
		for (const object of objects) {
			const constraint = undeclaredConstraint(object);
			if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint))) constraints.push(constraint);
		}
		if (constraints.length === 1) folded.additionalProperties = constraints[0];
		else if (constraints.length > 1) folded.additionalProperties = { allOf: constraints };
	}
	return folded;
}
/** `additionalProperties` in an `allOf` member sees only that member's own `properties`, so two
* closed object members reject each other's keys and the schema validates nothing. Zod's parser
* pools the key sets instead — `handleIntersectionResults` reports a key as unrecognized only when
* *every* side rejects it — so the emitted schema has to pool them too, and folding the members
* into one object is the encoding that says so on every target.
*
* This runs from `finalize`, after `extractDefs`, which is what keeps it clear of the `$ref`
* machinery: a member extracted into `$defs` is already a `$ref` by now and declines to fold, so it
* keeps its reference and its own closedness rather than being inlined as a stale copy. */
function foldIntersection(json) {
	const allOf = json.allOf;
	if (!Array.isArray(allOf) || allOf.length < 2) return;
	for (const key of FOLDABLE_KEYS) if (key in json) return;
	const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
	let folded = null;
	if (!unions.length) folded = foldObjects(allOf);
	else {
		const union = unions[0];
		const keyword = UNION_KEYS.find((k) => Array.isArray(union[k]));
		if (Object.keys(union).length !== 1) return;
		const rest = allOf.filter((m) => m !== union);
		const branches = union[keyword].map((branch) => foldObjects([...rest, branch]));
		if (branches.some((b) => !b)) return;
		folded = { [keyword]: branches };
	}
	if (!folded) return;
	delete json.allOf;
	assignProps(json, folded);
}
function finalize(ctx, schema) {
	const root = ctx.seen.get(schema);
	if (!root) throw new Error("Unprocessed schema. This is a bug in Zod.");
	const flattenRef = (zodSchema) => {
		const seen = ctx.seen.get(zodSchema);
		if (seen.ref === null) return;
		const schema = seen.def ?? seen.schema;
		const _cached = { ...schema };
		const ref = seen.ref;
		seen.ref = null;
		if (ref) {
			flattenRef(ref);
			const refSeen = ctx.seen.get(ref);
			const refSchema = refSeen.schema;
			if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
				schema.allOf = schema.allOf ?? [];
				schema.allOf.push(refSchema);
			} else assignProps(schema, refSchema);
			assignProps(schema, _cached);
			if (zodSchema._zod.parent === ref) for (const key in schema) {
				if (key === "$ref" || key === "allOf") continue;
				if (!(key in _cached)) delete schema[key];
			}
			if (refSchema.$ref && refSeen.def) for (const key in schema) {
				if (key === "$ref" || key === "allOf") continue;
				if (key in refSeen.def && JSON.stringify(schema[key]) === JSON.stringify(refSeen.def[key])) delete schema[key];
			}
		}
		const parent = zodSchema._zod.parent;
		if (parent && parent !== ref) {
			flattenRef(parent);
			const parentSeen = ctx.seen.get(parent);
			if (parentSeen?.schema.$ref) {
				schema.$ref = parentSeen.schema.$ref;
				if (parentSeen.def) for (const key in schema) {
					if (key === "$ref" || key === "allOf") continue;
					if (key in parentSeen.def && JSON.stringify(schema[key]) === JSON.stringify(parentSeen.def[key])) delete schema[key];
				}
			}
		}
		ctx.override({
			zodSchema,
			jsonSchema: schema,
			path: seen.path ?? []
		});
	};
	if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
		for (const entry of [...ctx.seen.entries()].reverse()) flattenRef(entry[0]);
		if (ctx.target !== "openapi-3.0") for (const entry of ctx.seen.entries()) compactTypeUnion(entry[1].def ?? entry[1].schema);
		for (const rewrite of ctx.deferred) rewrite();
		if (ctx.intersections.length) {
			const carriers = /* @__PURE__ */ new Map();
			for (const seen of ctx.seen.values()) for (const json of [seen.schema, seen.def]) {
				const allOf = json?.allOf;
				if (!Array.isArray(allOf)) continue;
				const existing = carriers.get(allOf);
				if (existing) existing.push(json);
				else carriers.set(allOf, [json]);
			}
			for (const allOf of ctx.intersections) for (const json of carriers.get(allOf) ?? []) foldIntersection(json);
		}
	}
	const result = {};
	if (ctx.target === "draft-2020-12") result.$schema = "https://json-schema.org/draft/2020-12/schema";
	else if (ctx.target === "draft-07") result.$schema = "http://json-schema.org/draft-07/schema#";
	else if (ctx.target === "draft-04") result.$schema = "http://json-schema.org/draft-04/schema#";
	else if (ctx.target === "openapi-3.0") {}
	if (ctx.external?.uri) {
		const id = ctx.external.registry.get(schema)?.id;
		if (!id) throw new Error("Schema is missing an `id` property");
		result.$id = ctx.external.uri(id);
	}
	assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
	const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
	if (rootMetaId !== void 0 && result.id === rootMetaId) delete result.id;
	const defs = ctx.external?.defs ?? {};
	if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) for (const entry of ctx.seen.entries()) {
		const seen = entry[1];
		if (seen.def && seen.defId) {
			if (seen.def.id === seen.defId) delete seen.def.id;
			assignProp(defs, seen.defId, seen.def);
		}
	}
	if (ctx.external) ctx.sharedEmitDoneFor = ctx.external;
	if (ctx.external) {} else if (Object.keys(defs).length > 0) {
		if (ctx.target === "draft-2020-12") result.$defs = defs;
		else result.definitions = defs;
	}
	try {
		const finalized = JSON.parse(JSON.stringify(result));
		Object.defineProperty(finalized, "~standard", {
			value: {
				...schema["~standard"],
				jsonSchema: {
					input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
					output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
				}
			},
			enumerable: false,
			writable: false
		});
		return finalized;
	} catch (_err) {
		throw new Error("Error converting schema to JSON.");
	}
}
function isTransforming(_schema, _ctx) {
	const ctx = _ctx ?? { seen: /* @__PURE__ */ new Set() };
	if (ctx.seen.has(_schema)) return false;
	ctx.seen.add(_schema);
	const def = _schema._zod.def;
	if (def.type === "transform") return true;
	if (def.type === "array") return isTransforming(def.element, ctx);
	if (def.type === "set") return isTransforming(def.valueType, ctx);
	if (def.type === "lazy") return isTransforming(def.getter(), ctx);
	if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") return isTransforming(def.innerType, ctx);
	if (def.type === "intersection") return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
	if (def.type === "record" || def.type === "map") return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
	if (def.type === "pipe") {
		if (_schema._zod.traits.has("$ZodCodec")) return true;
		return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
	}
	if (def.type === "object") {
		for (const key in def.shape) if (isTransforming(def.shape[key], ctx)) return true;
		return false;
	}
	if (def.type === "union") {
		for (const option of def.options) if (isTransforming(option, ctx)) return true;
		return false;
	}
	if (def.type === "tuple") {
		for (const item of def.items) if (isTransforming(item, ctx)) return true;
		if (def.rest && isTransforming(def.rest, ctx)) return true;
		return false;
	}
	return false;
}
/**
* Creates a toJSONSchema method for a schema instance.
* This encapsulates the logic of initializing context, processing, extracting defs, and finalizing.
*/
const createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
	const ctx = initializeContext({
		...params,
		processors
	});
	processSchema(schema, ctx);
	extractDefs(ctx, schema);
	return finalize(ctx, schema);
};
const createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
	const { libraryOptions, target } = params ?? {};
	const ctx = initializeContext({
		...libraryOptions ?? {},
		target,
		io,
		processors
	});
	processSchema(schema, ctx);
	extractDefs(ctx, schema);
	return finalize(ctx, schema);
};
// node_modules/zod/v4/core/json-schema-processors.js
const narrowMin = (agg, key, value) => {
	if (agg[key] === void 0 || value > agg[key]) agg[key] = value;
};
const narrowMax = (agg, key, value) => {
	if (agg[key] === void 0 || value < agg[key]) agg[key] = value;
};
const narrowBoth = (agg, value) => {
	narrowMin(agg, "minimum", value);
	narrowMax(agg, "maximum", value);
};
const addDivisor = (agg, value) => {
	agg.multipleOf ?? (agg.multipleOf = []);
	if (!agg.multipleOf.includes(value)) agg.multipleOf.push(value);
};
const addPattern = (agg, pattern) => {
	agg.patterns ?? (agg.patterns = /* @__PURE__ */ new Set());
	agg.patterns.add(pattern);
};
const intersectMime = (agg, mime) => {
	agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
const setFormat = (agg, format) => {
	agg.format = format;
	if (format.includes("int")) agg.isInt = true;
};
const minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
const maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
const formatContributor = (ranges) => (agg, def) => {
	setFormat(agg, def.format);
	const [minimum, maximum] = ranges[def.format];
	narrowMin(agg, "minimum", minimum);
	narrowMax(agg, "maximum", maximum);
};
const contributors = {
	greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
	less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
	multiple_of: (agg, def) => addDivisor(agg, def.value),
	number_format: formatContributor(NUMBER_FORMAT_RANGES),
	bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
	min_length: minContributor,
	max_length: maxContributor,
	length_equals: (agg, def) => narrowBoth(agg, def.length),
	min_size: minContributor,
	max_size: maxContributor,
	size_equals: (agg, def) => narrowBoth(agg, def.size),
	string_format: (agg, def) => {
		setFormat(agg, def.format);
		if (def.pattern) addPattern(agg, def.pattern);
		if (def.format === "base64" || def.format === "base64url") agg.contentEncoding = def.format;
		if (def.local || def.precision === -1) agg.laxFormat = true;
	},
	mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
	const agg = {};
	const def = schema._zod.def;
	const list = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
	for (const ch of list) contributors[ch._zod.def.check]?.(agg, ch._zod.def);
	const bag = schema._zod.bag;
	if (bag.minimum !== void 0) narrowMin(agg, "minimum", bag.minimum);
	if (bag.exclusiveMinimum !== void 0) narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
	if (bag.maximum !== void 0) narrowMax(agg, "maximum", bag.maximum);
	if (bag.exclusiveMaximum !== void 0) narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
	if (bag.multipleOf !== void 0) addDivisor(agg, bag.multipleOf);
	if (bag.format !== void 0) {
		agg.format ?? (agg.format = bag.format);
		if (bag.format.includes("int")) agg.isInt = true;
	}
	if (bag.mime) intersectMime(agg, bag.mime);
	for (const pattern of bag.patterns ?? []) addPattern(agg, pattern);
	return agg;
}
const formatMap = {
	guid: "uuid",
	url: "uri",
	datetime: "date-time",
	json_string: "json-string",
	regex: ""
};
const exactPatterns = /* @__PURE__ */ new Map([[base64Charset, base64], [base64urlCharset, base64url]]);
const exactPattern = (p) => exactPatterns.get(p) ?? p;
const stringProcessor = (schema, ctx, _json, _params) => {
	const json = _json;
	json.type = "string";
	const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
	if (typeof minimum === "number") json.minLength = minimum;
	if (typeof maximum === "number") json.maxLength = maximum;
	if (format) {
		json.format = formatMap[format] ?? format;
		if (json.format === "") delete json.format;
		if (format === "time" || laxFormat) delete json.format;
	}
	if (contentEncoding) json.contentEncoding = contentEncoding;
	if (patterns && patterns.size > 0) {
		const patternList = [...patterns].map(exactPattern);
		if (patternList.length === 1) json.pattern = patternList[0].source;
		else if (patternList.length > 1) json.allOf = [...patternList.map((regex) => ({
			...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
			pattern: regex.source
		}))];
	}
};
const numberProcessor = (schema, ctx, _json, params) => {
	const json = _json;
	const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
	json.type = isInt ? "integer" : "number";
	const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
	const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
	const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
	if (exMin) {
		if (legacy) {
			json.minimum = exclusiveMinimum;
			json.exclusiveMinimum = true;
		} else json.exclusiveMinimum = exclusiveMinimum;
	} else if (typeof minimum === "number") json.minimum = minimum;
	if (exMax) {
		if (legacy) {
			json.maximum = exclusiveMaximum;
			json.exclusiveMaximum = true;
		} else json.exclusiveMaximum = exclusiveMaximum;
	} else if (typeof maximum === "number") json.maximum = maximum;
	if (multipleOf) {
		const divisors = /* @__PURE__ */ new Set();
		for (const divisor of multipleOf) if (Number.isFinite(divisor) && divisor !== 0) divisors.add(Math.abs(divisor));
		else handleUnrepresentable(schema, ctx, json, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
		const [first, ...rest] = divisors;
		if (first !== void 0) json.multipleOf = first;
		if (rest.length) json.allOf = [...json.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
	}
};
const booleanProcessor = (_schema, _ctx, json, _params) => {
	json.type = "boolean";
};
const neverProcessor = (_schema, _ctx, json, _params) => {
	json.not = {};
};
const enumProcessor = (schema, _ctx, json, _params) => {
	const def = schema._zod.def;
	const values = getEnumValues(def.entries);
	if (values.length === 0) {
		json.not = {};
		return;
	}
	if (values.every((v) => typeof v === "number")) json.type = "number";
	if (values.every((v) => typeof v === "string")) json.type = "string";
	json.enum = values;
};
const literalProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	if (def.values.length === 0) {
		json.not = {};
		return;
	}
	const vals = [];
	for (const val of def.values) if (val === void 0) {
		if (handleUnrepresentable(schema, ctx, json, params, "Literal `undefined` cannot be represented in JSON Schema")) return;
	} else if (typeof val === "bigint") {
		if (handleUnrepresentable(schema, ctx, json, params, "BigInt literals cannot be represented in JSON Schema")) return;
		vals.push(Number(val));
	} else vals.push(val);
	if (vals.length === 0) {} else if (vals.length === 1) {
		const val = vals[0];
		json.type = val === null ? "null" : typeof val;
		if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") json.enum = [val];
		else json.const = val;
	} else {
		if (vals.every((v) => typeof v === "number")) json.type = "number";
		if (vals.every((v) => typeof v === "string")) json.type = "string";
		if (vals.every((v) => typeof v === "boolean")) json.type = "boolean";
		if (vals.every((v) => v === null)) json.type = "null";
		json.enum = vals;
	}
};
const customProcessor = (schema, ctx, json, params) => {
	handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
};
const transformProcessor = (schema, ctx, json, params) => {
	handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
};
const arrayProcessor = (schema, ctx, _json, params) => {
	const json = _json;
	const def = schema._zod.def;
	const { minimum, maximum } = aggregateChecks(schema);
	if (typeof minimum === "number") json.minItems = minimum;
	if (typeof maximum === "number") json.maxItems = maximum;
	json.type = "array";
	json.items = processSchema(def.element, ctx, {
		...params,
		path: [...params.path, "items"]
	});
};
function inputOptin(schema) {
	const def = schema._zod.def;
	if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) return inputOptin(def.out);
	if (def.type === "catch") return inputOptin(def.innerType);
	return schema._zod.optin;
}
const objectProcessor = (schema, ctx, _json, params) => {
	const json = _json;
	const def = schema._zod.def;
	const shape = def.shape;
	if (Object.getOwnPropertySymbols(shape).length && handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")) return;
	json.type = "object";
	json.properties = {};
	for (const key in shape) assignProp(json.properties, key, processSchema(shape[key], ctx, {
		...params,
		path: [
			...params.path,
			"properties",
			key
		]
	}));
	const requiredKeys = [];
	for (const key of Object.keys(shape)) {
		const field = def.shape[key];
		if (ctx.io === "input" ? inputOptin(field) === void 0 : field._zod.optout === void 0) requiredKeys.push(key);
	}
	if (requiredKeys.length > 0) json.required = requiredKeys;
	if (def.catchall?._zod.def.type === "never") json.additionalProperties = false;
	else if (!def.catchall) {
		if (ctx.io === "output") json.additionalProperties = false;
	} else if (def.catchall) json.additionalProperties = processSchema(def.catchall, ctx, {
		...params,
		path: [...params.path, "additionalProperties"]
	});
};
const unionProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	const isExclusive = def.inclusive === false;
	const options = def.options.map((x, i) => processSchema(x, ctx, {
		...params,
		path: [
			...params.path,
			isExclusive ? "oneOf" : "anyOf",
			i
		]
	}));
	if (isExclusive) json.oneOf = options;
	else json.anyOf = options;
};
const intersectionProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	const a = processSchema(def.left, ctx, {
		...params,
		path: [
			...params.path,
			"allOf",
			0
		]
	});
	const b = processSchema(def.right, ctx, {
		...params,
		path: [
			...params.path,
			"allOf",
			1
		]
	});
	const isSimpleIntersection = (val) => "allOf" in val && Object.keys(val).length === 1;
	const allOf = [...isSimpleIntersection(a) ? a.allOf : [a], ...isSimpleIntersection(b) ? b.allOf : [b]];
	json.allOf = allOf;
	ctx.intersections.push(allOf);
};
/** JSON object keys are always strings, so a numeric record key schema is re-expressed over the
* numeric-string form the record parser matches. Deferred to `finalize`, after the flatten: a key
* behind a wrapper only carries its own `type` before then, and a union key only has its branches.
*
* A numeric bound cannot apply to a property name, so `minimum` and its siblings are dropped rather
* than carried over: keeping them beside `type: "string"` reproduces the match-nothing schema this
* exists to fix. A key that carries one therefore emits wider than the record parses — `z.record(z.number().min(5), V)`
* accepts `"3"` — which is the deliberate trade, since throwing on it would reject an ordinary schema
* outright. */
function stringifyKeyNames(bySchema, json, visited) {
	if (json.$ref) {
		if (visited.has(json)) return json;
		visited.add(json);
		const def = bySchema.get(json)?.def;
		if (!def) return json;
		const inlined = stringifyKeyNames(bySchema, def, visited);
		return inlined === def ? json : inlined;
	}
	for (const keyword of ["anyOf", "oneOf"]) {
		const branches = json[keyword];
		if (!Array.isArray(branches)) continue;
		const mapped = branches.map((branch) => stringifyKeyNames(bySchema, branch, visited));
		if (mapped.some((branch, i) => branch !== branches[i])) json = {
			...json,
			[keyword]: mapped
		};
	}
	const types = Array.isArray(json.type) ? json.type : [json.type];
	const numericType = !types.includes("string") && types.some((t) => t === "number" || t === "integer");
	const values = json.enum ?? (json.const !== void 0 ? [json.const] : void 0);
	if (!numericType && !values?.some((v) => typeof v === "number")) return json;
	const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf, format, id, ...rest } = json;
	if (rest.enum) rest.enum = rest.enum.map((v) => typeof v === "number" ? String(v) : v);
	else if (typeof rest.const === "number") rest.const = String(rest.const);
	if (!numericType) return rest;
	rest.type = "string";
	if (!values) rest.pattern = (types.includes("number") ? number$1 : integer).source;
	return rest;
}
/** Every record of one conversion, so the carriers are found in a single pass rather than once per record. */
const pendingRecords = /* @__PURE__ */ new WeakMap();
function rewriteKeyNames(ctx) {
	const bySchema = /* @__PURE__ */ new Map();
	for (const entry of ctx.seen.values()) if (entry.def && !bySchema.has(entry.schema)) bySchema.set(entry.schema, entry);
	const rewrites = /* @__PURE__ */ new Map();
	for (const record of pendingRecords.get(ctx) ?? []) {
		const seen = ctx.seen.get(record);
		const names = (seen?.def ?? seen?.schema)?.propertyNames;
		if (!names || names === true || rewrites.has(names)) continue;
		const rewritten = stringifyKeyNames(bySchema, names, /* @__PURE__ */ new Set());
		if (rewritten !== names) rewrites.set(names, rewritten);
	}
	if (!rewrites.size) return;
	for (const entry of ctx.seen.values()) for (const carrier of [entry.schema, entry.def]) {
		const rewritten = carrier && rewrites.get(carrier.propertyNames);
		if (rewritten) carrier.propertyNames = rewritten;
	}
}
const recordProcessor = (schema, ctx, _json, params) => {
	const json = _json;
	const def = schema._zod.def;
	json.type = "object";
	const keyType = def.keyType;
	const patterns = aggregateChecks(keyType).patterns;
	if (def.mode === "loose" && patterns && patterns.size > 0) {
		const valueSchema = processSchema(def.valueType, ctx, {
			...params,
			path: [
				...params.path,
				"patternProperties",
				"*"
			]
		});
		json.patternProperties = {};
		for (const pattern of patterns) assignProp(json.patternProperties, exactPattern(pattern).source, valueSchema);
	} else {
		if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
			json.propertyNames = processSchema(def.keyType, ctx, {
				...params,
				path: [...params.path, "propertyNames"]
			});
			let pending = pendingRecords.get(ctx);
			if (!pending) {
				pending = [];
				pendingRecords.set(ctx, pending);
				ctx.deferred.push(() => rewriteKeyNames(ctx));
			}
			pending.push(schema);
		}
		json.additionalProperties = processSchema(def.valueType, ctx, {
			...params,
			path: [...params.path, "additionalProperties"]
		});
	}
	const keyValues = keyType._zod.values;
	const omittableOnInput = ctx.io === "input" && inputOptin(def.valueType) !== void 0;
	if (keyValues && !def.partial && !omittableOnInput) {
		const validKeyValues = [...keyValues].filter((v) => typeof v === "string" || typeof v === "number");
		if (validKeyValues.length > 0) json.required = validKeyValues.map(String);
	}
};
const nullableProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	const inner = processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	if (ctx.target === "openapi-3.0") {
		seen.ref = def.innerType;
		json.nullable = true;
	} else json.anyOf = [inner, { type: "null" }];
};
const nonoptionalProcessor = (schema, ctx, _json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
};
/** Round-trips a default value through JSON so the emitted schema is guaranteed to be valid JSON.
* A BigInt has no reliable encoding, so it goes through `unrepresentable` like any other
* unrepresentable value. Returns a sentinel when the caller must not write a default of its own. */
const UNREPRESENTABLE_DEFAULT = Symbol();
function serializeDefaultValue(value, schema, ctx, json, params) {
	let unrepresentable = false;
	const serialized = JSON.stringify(value, (_, val) => {
		if (typeof val !== "bigint") return val;
		unrepresentable = true;
		return null;
	});
	if (!unrepresentable) return JSON.parse(serialized);
	handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
	return UNREPRESENTABLE_DEFAULT;
}
const defaultProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
	if (value !== UNREPRESENTABLE_DEFAULT) json.default = value;
};
const prefaultProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	if (ctx.io !== "input") return;
	const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
	if (value !== UNREPRESENTABLE_DEFAULT) json._prefault = value;
};
const catchProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	let catchValue;
	try {
		catchValue = def.catchValue(void 0);
	} catch {
		handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
		return;
	}
	json.default = catchValue;
};
const pipeProcessor = (schema, ctx, _json, params) => {
	const def = schema._zod.def;
	const inIsTransform = def.in._zod.traits.has("$ZodTransform");
	const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
	processSchema(innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = innerType;
};
const readonlyProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	json.readOnly = true;
};
const optionalProcessor = (schema, ctx, _json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
};
// node_modules/zod/v4/classic/errors.js
const _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
	Object.defineProperty(proto, key, {
		configurable: true,
		enumerable: false,
		get() {
			const value = make(this);
			Object.defineProperty(this, key, {
				value,
				configurable: true,
				writable: true
			});
			return value;
		},
		set(value) {
			Object.defineProperty(this, key, {
				value,
				configurable: true,
				writable: true
			});
		}
	});
}
const initializer = (inst, issues) => {
	$ZodError.init(inst, issues);
	inst.name = "ZodError";
	const proto = Object.getPrototypeOf(inst);
	if (_installedErrorProtos.has(proto)) return;
	_installedErrorProtos.add(proto);
	_lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
	_lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
	_lazyMethod(proto, "addIssue", (self) => (issue) => {
		self.issues.push(issue);
		self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
	});
	_lazyMethod(proto, "addIssues", (self) => (issues) => {
		self.issues.push(...issues);
		self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
	});
	Object.defineProperty(proto, "isEmpty", {
		configurable: true,
		enumerable: false,
		get() {
			return this.issues.length === 0;
		}
	});
};
const ZodRealError = /*@__PURE__*/ $constructor("ZodError", initializer, void 0, { Parent: Error });
// node_modules/zod/v4/classic/parse.js
const parse = /* @__PURE__ */ _parse(ZodRealError);
const parseAsync = /* @__PURE__ */ _parseAsync(ZodRealError);
const safeParse = /* @__PURE__ */ _safeParse(ZodRealError);
const safeParseAsync = /* @__PURE__ */ _safeParseAsync(ZodRealError);
const encode = /* @__PURE__ */ _encode(ZodRealError);
const decode = /* @__PURE__ */ _decode(ZodRealError);
const encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
const decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
const safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
const safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
const safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
const safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);
// node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
	if (!globalConfig.localeError) config(en_default());
}
function _ensureDefaultMemoizer() {
	if (!globalConfig.memoizer) config({ memoizer: memoizer() });
}
const ZodType = /*@__PURE__*/ $constructor("ZodType", (inst, def) => {
	_ensureDefaultLocale();
	$ZodType.init(inst, def);
	inst.def = def;
	inst.type = def.type;
	return inst;
}, {
	check(...chks) {
		const def = this.def;
		return this.clone(mergeDefs(def, { checks: [...def.checks ?? [], ...chks.map((ch) => typeof ch === "function" ? { _zod: {
			check: ch,
			def: { check: "custom" },
			onattach: []
		} } : ch)] }), { parent: true });
	},
	with(...chks) {
		return this.check(...chks);
	},
	clone(def, params) {
		return clone(this, def, params);
	},
	brand() {
		return this;
	},
	register(reg, meta) {
		reg.add(this, meta);
		return this;
	},
	refine(check, params) {
		return this.check(refine(check, params));
	},
	superRefine(refinement, params) {
		return this.check(superRefine(refinement, params));
	},
	overwrite(fn) {
		return this.check(/* @__PURE__ */ _overwrite(fn));
	},
	optional() {
		return optional(this);
	},
	exactOptional() {
		return exactOptional(this);
	},
	nullable() {
		return nullable(this);
	},
	nullish() {
		return optional(nullable(this));
	},
	nonoptional(params) {
		return nonoptional(this, params);
	},
	array() {
		return array(this);
	},
	or(arg) {
		return union([this, arg]);
	},
	and(arg) {
		return intersection(this, arg);
	},
	transform(tx) {
		return pipe(this, transform(tx));
	},
	default(d) {
		return _default(this, d);
	},
	prefault(d) {
		return prefault(this, d);
	},
	catch(params) {
		return _catch(this, params);
	},
	pipe(target) {
		return pipe(this, target);
	},
	readonly() {
		return readonly(this);
	},
	describe(description) {
		const cl = this.clone();
		globalRegistry.add(cl, { description });
		return cl;
	},
	meta(...args) {
		if (args.length === 0) return globalRegistry.get(this);
		const cl = this.clone();
		globalRegistry.add(cl, args[0]);
		return cl;
	},
	isOptional() {
		return this.safeParse(void 0).success;
	},
	isNullable() {
		return this.safeParse(null).success;
	},
	apply(fn, ...args) {
		return args.length === 0 ? fn(this) : fn(this, ...args);
	},
	get "~standard"() {
		return hide(this, "~standard", {
			...standardProps(this),
			jsonSchema: {
				input: createStandardJSONSchemaMethod(this, "input"),
				output: createStandardJSONSchemaMethod(this, "output")
			}
		});
	},
	set "~standard"(value) {
		own(this, "~standard", value);
	},
	parse: function _parse(data, params) {
		return parse(this, data, params, { callee: _parse });
	},
	parseAsync: async function _parseAsync(data, params) {
		return await parseAsync(this, data, params, { callee: _parseAsync });
	},
	safeParse(data, params) {
		return safeParse(this, data, params);
	},
	async safeParseAsync(data, params) {
		return safeParseAsync(this, data, params);
	},
	get spa() {
		return this?.safeParseAsync;
	},
	set spa(value) {
		own(this, "spa", value);
	},
	validate(data, params) {
		return validate(this, data, params);
	},
	validateAsync(data, params) {
		return validateAsync$1(this, data, params);
	},
	encode: function _encode(data, params) {
		return encode(this, data, params, { callee: _encode });
	},
	decode: function _decode(data, params) {
		return decode(this, data, params, { callee: _decode });
	},
	encodeAsync: async function _encodeAsync(data, params) {
		return await encodeAsync(this, data, params, { callee: _encodeAsync });
	},
	decodeAsync: async function _decodeAsync(data, params) {
		return await decodeAsync(this, data, params, { callee: _decodeAsync });
	},
	safeEncode(data, params) {
		return safeEncode(this, data, params);
	},
	safeDecode(data, params) {
		return safeDecode(this, data, params);
	},
	async safeEncodeAsync(data, params) {
		return safeEncodeAsync(this, data, params);
	},
	async safeDecodeAsync(data, params) {
		return safeDecodeAsync(this, data, params);
	},
	toJSONSchema(params) {
		return createToJSONSchemaMethod(this, {})(params);
	},
	get description() {
		return globalRegistry.get(this)?.description;
	},
	get _def() {
		return this._zod.def;
	}
});
/** @internal */
const _ZodString = /*@__PURE__*/ $constructor("_ZodString", (inst, def) => {
	$ZodString.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
}, /*@__PURE__*/ derived({
	format: (inst) => aggregateChecks(inst).format ?? null,
	minLength: (inst) => aggregateChecks(inst).minimum ?? null,
	maxLength: (inst) => aggregateChecks(inst).maximum ?? null
}, {
	regex(...args) {
		return this.check(/* @__PURE__ */ _regex(...args));
	},
	includes(...args) {
		return this.check(/* @__PURE__ */ _includes(...args));
	},
	startsWith(...args) {
		return this.check(/* @__PURE__ */ _startsWith(...args));
	},
	endsWith(...args) {
		return this.check(/* @__PURE__ */ _endsWith(...args));
	},
	min(...args) {
		return this.check(/* @__PURE__ */ _minLength(...args));
	},
	max(...args) {
		return this.check(/* @__PURE__ */ _maxLength(...args));
	},
	length(...args) {
		return this.check(/* @__PURE__ */ _length(...args));
	},
	nonempty(...args) {
		return this.check(/* @__PURE__ */ _minLength(1, ...args));
	},
	lowercase(params) {
		return this.check(/* @__PURE__ */ _lowercase(params));
	},
	uppercase(params) {
		return this.check(/* @__PURE__ */ _uppercase(params));
	},
	trim() {
		return this.check(/* @__PURE__ */ _trim());
	},
	normalize(...args) {
		return this.check(/* @__PURE__ */ _normalize(...args));
	},
	toLowerCase() {
		return this.check(/* @__PURE__ */ _toLowerCase());
	},
	toUpperCase() {
		return this.check(/* @__PURE__ */ _toUpperCase());
	},
	slugify() {
		return this.check(/* @__PURE__ */ _slugify());
	}
}));
const ZodString = /*@__PURE__*/ $constructor("ZodString", (inst, def) => {
	$ZodString.init(inst, def);
	_ZodString.init(inst, def);
}, {
	email(params) {
		return this.check(/* @__PURE__ */ _email(ZodEmail, params));
	},
	url(params) {
		return this.check(/* @__PURE__ */ _url(ZodURL, params));
	},
	jwt(params) {
		return this.check(/* @__PURE__ */ _jwt(ZodJWT, params));
	},
	emoji(params) {
		return this.check(/* @__PURE__ */ _emoji(ZodEmoji, params));
	},
	guid(params) {
		return this.check(/* @__PURE__ */ _guid(ZodGUID, params));
	},
	uuid(params) {
		return this.check(/* @__PURE__ */ _uuid(ZodUUID, params));
	},
	uuidv4(params) {
		return this.check(/* @__PURE__ */ _uuidv4(ZodUUID, params));
	},
	uuidv6(params) {
		return this.check(/* @__PURE__ */ _uuidv6(ZodUUID, params));
	},
	uuidv7(params) {
		return this.check(/* @__PURE__ */ _uuidv7(ZodUUID, params));
	},
	nanoid(params) {
		return this.check(/* @__PURE__ */ _nanoid(ZodNanoID, params));
	},
	cuid(params) {
		return this.check(/* @__PURE__ */ _cuid(ZodCUID, params));
	},
	cuid2(params) {
		return this.check(/* @__PURE__ */ _cuid2(ZodCUID2, params));
	},
	ulid(params) {
		return this.check(/* @__PURE__ */ _ulid(ZodULID, params));
	},
	base64(params) {
		return this.check(/* @__PURE__ */ _base64(ZodBase64, params));
	},
	base64url(params) {
		return this.check(/* @__PURE__ */ _base64url(ZodBase64URL, params));
	},
	xid(params) {
		return this.check(/* @__PURE__ */ _xid(ZodXID, params));
	},
	ksuid(params) {
		return this.check(/* @__PURE__ */ _ksuid(ZodKSUID, params));
	},
	ipv4(params) {
		return this.check(/* @__PURE__ */ _ipv4(ZodIPv4, params));
	},
	ipv6(params) {
		return this.check(/* @__PURE__ */ _ipv6(ZodIPv6, params));
	},
	cidrv4(params) {
		return this.check(/* @__PURE__ */ _cidrv4(ZodCIDRv4, params));
	},
	cidrv6(params) {
		return this.check(/* @__PURE__ */ _cidrv6(ZodCIDRv6, params));
	},
	e164(params) {
		return this.check(/* @__PURE__ */ _e164(ZodE164, params));
	},
	datetime(params) {
		return this.check(/* @__PURE__ */ _isoDateTime(ZodISODateTime, params));
	},
	date(params) {
		return this.check(/* @__PURE__ */ _isoDate(ZodISODate, params));
	},
	time(params) {
		return this.check(/* @__PURE__ */ _isoTime(ZodISOTime, params));
	},
	duration(params) {
		return this.check(/* @__PURE__ */ _isoDuration(ZodISODuration, params));
	}
});
function string(params) {
	return /* @__PURE__ */ _string(ZodString, params);
}
const ZodStringFormat = /*@__PURE__*/ $constructor("ZodStringFormat", (inst, def) => {
	$ZodStringFormat.init(inst, def);
	_ZodString.init(inst, def);
});
const ZodISODateTime = /*@__PURE__*/ $constructor("ZodISODateTime", (inst, def) => {
	$ZodISODateTime.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodISODate = /*@__PURE__*/ $constructor("ZodISODate", (inst, def) => {
	$ZodISODate.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodISOTime = /*@__PURE__*/ $constructor("ZodISOTime", (inst, def) => {
	$ZodISOTime.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodISODuration = /*@__PURE__*/ $constructor("ZodISODuration", (inst, def) => {
	$ZodISODuration.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodEmail = /*@__PURE__*/ $constructor("ZodEmail", (inst, def) => {
	$ZodEmail.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodGUID = /*@__PURE__*/ $constructor("ZodGUID", (inst, def) => {
	$ZodGUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodUUID = /*@__PURE__*/ $constructor("ZodUUID", (inst, def) => {
	$ZodUUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodURL = /*@__PURE__*/ $constructor("ZodURL", (inst, def) => {
	$ZodURL.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodEmoji = /*@__PURE__*/ $constructor("ZodEmoji", (inst, def) => {
	$ZodEmoji.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodNanoID = /*@__PURE__*/ $constructor("ZodNanoID", (inst, def) => {
	$ZodNanoID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link ZodCUID2} instead.
* See https://github.com/paralleldrive/cuid.
*/
const ZodCUID = /*@__PURE__*/ $constructor("ZodCUID", (inst, def) => {
	$ZodCUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodCUID2 = /*@__PURE__*/ $constructor("ZodCUID2", (inst, def) => {
	$ZodCUID2.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodULID = /*@__PURE__*/ $constructor("ZodULID", (inst, def) => {
	$ZodULID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodXID = /*@__PURE__*/ $constructor("ZodXID", (inst, def) => {
	$ZodXID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodKSUID = /*@__PURE__*/ $constructor("ZodKSUID", (inst, def) => {
	$ZodKSUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodIPv4 = /*@__PURE__*/ $constructor("ZodIPv4", (inst, def) => {
	$ZodIPv4.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodIPv6 = /*@__PURE__*/ $constructor("ZodIPv6", (inst, def) => {
	$ZodIPv6.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodCIDRv4 = /*@__PURE__*/ $constructor("ZodCIDRv4", (inst, def) => {
	$ZodCIDRv4.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodCIDRv6 = /*@__PURE__*/ $constructor("ZodCIDRv6", (inst, def) => {
	$ZodCIDRv6.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodBase64 = /*@__PURE__*/ $constructor("ZodBase64", (inst, def) => {
	$ZodBase64.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodBase64URL = /*@__PURE__*/ $constructor("ZodBase64URL", (inst, def) => {
	$ZodBase64URL.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodE164 = /*@__PURE__*/ $constructor("ZodE164", (inst, def) => {
	$ZodE164.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodJWT = /*@__PURE__*/ $constructor("ZodJWT", (inst, def) => {
	$ZodJWT.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodNumber = /*@__PURE__*/ $constructor("ZodNumber", (inst, def) => {
	$ZodNumber.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
	inst.isFinite = true;
}, /*@__PURE__*/ derived({
	minValue: (inst) => {
		const { minimum, exclusiveMinimum } = aggregateChecks(inst);
		return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
	},
	maxValue: (inst) => {
		const { maximum, exclusiveMaximum } = aggregateChecks(inst);
		return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
	},
	isInt: (inst) => {
		const { isInt, multipleOf } = aggregateChecks(inst);
		return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
	},
	format: (inst) => aggregateChecks(inst).format ?? null
}, {
	gt(value, params) {
		return this.check(/* @__PURE__ */ _gt(value, params));
	},
	gte(value, params) {
		return this.check(/* @__PURE__ */ _gte(value, params));
	},
	min(value, params) {
		return this.check(/* @__PURE__ */ _gte(value, params));
	},
	lt(value, params) {
		return this.check(/* @__PURE__ */ _lt(value, params));
	},
	lte(value, params) {
		return this.check(/* @__PURE__ */ _lte(value, params));
	},
	max(value, params) {
		return this.check(/* @__PURE__ */ _lte(value, params));
	},
	int(params) {
		return this.check(int(params));
	},
	safe(params) {
		return this.check(int(params));
	},
	positive(params) {
		return this.check(/* @__PURE__ */ _gt(0, params));
	},
	nonnegative(params) {
		return this.check(/* @__PURE__ */ _gte(0, params));
	},
	negative(params) {
		return this.check(/* @__PURE__ */ _lt(0, params));
	},
	nonpositive(params) {
		return this.check(/* @__PURE__ */ _lte(0, params));
	},
	multipleOf(value, params) {
		return this.check(/* @__PURE__ */ _multipleOf(value, params));
	},
	step(value, params) {
		return this.check(/* @__PURE__ */ _multipleOf(value, params));
	},
	finite() {
		return this;
	}
}));
function number(params) {
	return /* @__PURE__ */ _number(ZodNumber, params);
}
const ZodNumberFormat = /*@__PURE__*/ $constructor("ZodNumberFormat", (inst, def) => {
	$ZodNumberFormat.init(inst, def);
	ZodNumber.init(inst, def);
});
function int(params) {
	return /* @__PURE__ */ _int(ZodNumberFormat, params);
}
const ZodBoolean = /*@__PURE__*/ $constructor("ZodBoolean", (inst, def) => {
	$ZodBoolean.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean(params) {
	return /* @__PURE__ */ _boolean(ZodBoolean, params);
}
const ZodUnknown = /*@__PURE__*/ $constructor("ZodUnknown", (inst, def) => {
	$ZodUnknown.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => void 0;
});
function unknown() {
	return /* @__PURE__ */ _unknown(ZodUnknown);
}
const ZodNever = /*@__PURE__*/ $constructor("ZodNever", (inst, def) => {
	$ZodNever.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
	return /* @__PURE__ */ _never(ZodNever, params);
}
const ZodArray = /*@__PURE__*/ $constructor("ZodArray", (inst, def) => {
	_ensureDefaultMemoizer();
	$ZodArray.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
	inst.element = def.element;
}, {
	min(n, params) {
		return this.check(/* @__PURE__ */ _minLength(n, params));
	},
	nonempty(params) {
		return this.check(/* @__PURE__ */ _minLength(1, params));
	},
	max(n, params) {
		return this.check(/* @__PURE__ */ _maxLength(n, params));
	},
	length(n, params) {
		return this.check(/* @__PURE__ */ _length(n, params));
	},
	unwrap() {
		return this.element;
	}
});
function array(element, params) {
	return /* @__PURE__ */ _array(ZodArray, element, params);
}
const ZodObject = /*@__PURE__*/ $constructor("ZodObject", (inst, def) => {
	_ensureDefaultMemoizer();
	$ZodObjectJIT.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
	installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
	keyof() {
		return _enum(Object.keys(this._zod.def.shape));
	},
	catchall(catchall) {
		return this.clone(mergeDefs(this._zod.def, { catchall }));
	},
	passthrough() {
		return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
	},
	loose() {
		return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
	},
	strict() {
		return this.clone(mergeDefs(this._zod.def, { catchall: never() }));
	},
	strip() {
		return this.clone(mergeDefs(this._zod.def, { catchall: void 0 }));
	},
	extend(incoming) {
		return extend(this, incoming);
	},
	safeExtend(incoming) {
		return safeExtend(this, incoming);
	},
	merge(other) {
		return merge(this, other);
	},
	pick(mask) {
		return pick(this, mask);
	},
	omit(mask) {
		return omit(this, mask);
	},
	partial(...args) {
		return partial(ZodOptional, this, args[0]);
	},
	exactPartial(...args) {
		return partial(ZodExactOptional, this, args[0], "exactPartial");
	},
	required(...args) {
		return required(ZodNonOptional, this, args[0]);
	}
});
function object(shape, params) {
	const def = {
		type: "object",
		shape: shape ?? {},
		...normalizeParams(params)
	};
	return new ZodObject(def);
}
function strictObject(shape, params) {
	return new ZodObject({
		type: "object",
		shape,
		catchall: never(),
		...normalizeParams(params)
	});
}
const ZodUnion = /*@__PURE__*/ $constructor("ZodUnion", (inst, def) => {
	$ZodUnion.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
	inst.options = def.options;
});
function union(options, params) {
	return new ZodUnion({
		type: "union",
		options,
		...normalizeParams(params)
	});
}
const ZodDiscriminatedUnion = /*@__PURE__*/ $constructor("ZodDiscriminatedUnion", (inst, def) => {
	ZodUnion.init(inst, def);
	$ZodDiscriminatedUnion.init(inst, def);
});
function discriminatedUnion(discriminator, options, params) {
	return new ZodDiscriminatedUnion({
		type: "union",
		options,
		discriminator,
		...normalizeParams(params)
	});
}
const ZodIntersection = /*@__PURE__*/ $constructor("ZodIntersection", (inst, def) => {
	$ZodIntersection.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
	return new ZodIntersection({
		type: "intersection",
		left,
		right
	});
}
const ZodRecord = /*@__PURE__*/ $constructor("ZodRecord", (inst, def) => {
	_ensureDefaultMemoizer();
	$ZodRecord.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => recordProcessor(inst, ctx, json, params);
	inst.keyType = def.keyType;
	inst.valueType = def.valueType;
});
function record(keyType, valueType, params) {
	if (!valueType || !valueType._zod) return new ZodRecord({
		type: "record",
		keyType: string(),
		valueType: keyType,
		...normalizeParams(valueType)
	});
	return new ZodRecord({
		type: "record",
		keyType,
		valueType,
		...normalizeParams(params)
	});
}
const ZodEnum = /*@__PURE__*/ $constructor("ZodEnum", (inst, def) => {
	$ZodEnum.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
	inst.enum = def.entries;
	inst.options = [...inst._zod.values];
	const keys = new Set(Object.keys(def.entries));
	inst.extract = (values, params) => {
		const newEntries = {};
		for (const value of values) if (keys.has(value)) newEntries[value] = def.entries[value];
		else throw new Error(`Key ${value} not found in enum`);
		return new ZodEnum({
			...def,
			checks: [],
			...normalizeParams(params),
			entries: newEntries
		});
	};
	inst.exclude = (values, params) => {
		const newEntries = { ...def.entries };
		for (const value of values) if (keys.has(value)) delete newEntries[value];
		else throw new Error(`Key ${value} not found in enum`);
		return new ZodEnum({
			...def,
			checks: [],
			...normalizeParams(params),
			entries: newEntries
		});
	};
});
function _enum(values, params) {
	const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
	return new ZodEnum({
		type: "enum",
		entries,
		...normalizeParams(params)
	});
}
const ZodLiteral = /*@__PURE__*/ $constructor("ZodLiteral", (inst, def) => {
	$ZodLiteral.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => literalProcessor(inst, ctx, json, params);
	inst.values = new Set(def.values);
	Object.defineProperty(inst, "value", { get() {
		if (def.values.length > 1) throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
		return def.values[0];
	} });
});
function literal(value, params) {
	return new ZodLiteral({
		type: "literal",
		values: Array.isArray(value) ? value : [value],
		...normalizeParams(params)
	});
}
const ZodTransform = /*@__PURE__*/ $constructor("ZodTransform", (inst, def) => {
	_ensureDefaultMemoizer();
	$ZodTransform.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
	inst._zod.parse = (payload, _ctx) => {
		if (_ctx.direction === "backward") throw new $ZodEncodeError(inst.constructor.name);
		payload.addIssue = (issue$1) => {
			if (typeof issue$1 === "string") payload.issues.push(issue(issue$1, payload.value, def));
			else {
				const _issue = issue$1;
				if (_issue.fatal) _issue.continue = false;
				_issue.code ?? (_issue.code = "custom");
				if (!("input" in _issue)) _issue.input = payload.value;
				_issue.inst ?? (_issue.inst = inst);
				payload.issues.push(issue(_issue));
			}
		};
		const output = def.transform(payload.value, payload);
		if (output instanceof Promise) return output.then((output) => {
			payload.value = output;
			return payload;
		});
		payload.value = output;
		return payload;
	};
});
function transform(fn) {
	return new ZodTransform({
		type: "transform",
		transform: fn
	});
}
const ZodOptional = /*@__PURE__*/ $constructor("ZodOptional", (inst, def) => {
	$ZodOptional.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
	return new ZodOptional({
		type: "optional",
		innerType
	});
}
const ZodExactOptional = /*@__PURE__*/ $constructor("ZodExactOptional", (inst, def) => {
	$ZodExactOptional.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
	return new ZodExactOptional({
		type: "optional",
		innerType
	});
}
const ZodNullable = /*@__PURE__*/ $constructor("ZodNullable", (inst, def) => {
	$ZodNullable.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
	return new ZodNullable({
		type: "nullable",
		innerType
	});
}
const ZodDefault = /*@__PURE__*/ $constructor("ZodDefault", (inst, def) => {
	$ZodDefault.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
	inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
	return new ZodDefault({
		type: "default",
		innerType,
		get defaultValue() {
			return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
		}
	});
}
const ZodPrefault = /*@__PURE__*/ $constructor("ZodPrefault", (inst, def) => {
	$ZodPrefault.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
	return new ZodPrefault({
		type: "prefault",
		innerType,
		get defaultValue() {
			return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
		}
	});
}
const ZodNonOptional = /*@__PURE__*/ $constructor("ZodNonOptional", (inst, def) => {
	$ZodNonOptional.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
	return new ZodNonOptional({
		type: "nonoptional",
		innerType,
		...normalizeParams(params)
	});
}
const ZodCatch = /*@__PURE__*/ $constructor("ZodCatch", (inst, def) => {
	$ZodCatch.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
	inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
	return new ZodCatch({
		type: "catch",
		innerType,
		catchValue: typeof catchValue === "function" ? catchValue : constantCatch(catchValue)
	});
}
const ZodPipe = /*@__PURE__*/ $constructor("ZodPipe", (inst, def) => {
	$ZodPipe.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
	inst.in = def.in;
	inst.out = def.out;
});
function pipe(in_, out) {
	return new ZodPipe({
		type: "pipe",
		in: in_,
		out
	});
}
const ZodReadonly = /*@__PURE__*/ $constructor("ZodReadonly", (inst, def) => {
	$ZodReadonly.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
	return new ZodReadonly({
		type: "readonly",
		innerType
	});
}
const ZodCustom = /*@__PURE__*/ $constructor("ZodCustom", (inst, def) => {
	$ZodCustom.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function refine(fn, _params = {}) {
	return /* @__PURE__ */ _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
	return /* @__PURE__ */ _superRefine(fn, params);
}
// node_modules/zod/v4/classic/iso.js
function datetime(params) {
	return /* @__PURE__ */ _isoDateTime(ZodISODateTime, params);
}
/** Default per-task attempt wall clock. */
const DEFAULT_TASK_MAX_ATTEMPT_MS = 9e5;
/**
* Paths task workers may never write. Test files are allowed only when the
* approved task scope explicitly includes them (enforced by writeScope).
*/
const PROTECTED_TASK_PATHS = Object.freeze([
	".factory/config.json",
	".factory/project.json",
	".github/workflows",
	".gitlab-ci.yml",
	".circleci"
]);
/** Canonical `provider/model` role-model key. */
function modelKey(provider, model) {
	return `${provider}/${model}`;
}
/** Split a canonical key at the first slash; `null` when malformed. */
function parseModelKey(key) {
	const slash = key.indexOf("/");
	if (slash <= 0 || slash === key.length - 1) return null;
	const provider = key.slice(0, slash);
	const model = key.slice(slash + 1);
	if (provider.length === 0 || model.length === 0) return null;
	return {
		provider,
		model
	};
}
/**
* Normalize a write-scope pattern: strip a leading `./` and trailing slashes.
* Patterns are POSIX and may only use `*` and `?` as wildcards.
*/
function normalizePattern(value) {
	return value.replace(/^\.\//, "").replace(/\/+$/, "");
}
/** One path segment contains a glob metacharacter. */
function isGlobSegment(segment) {
	return /[*?]/.test(segment);
}
/**
* Validate one repo-relative POSIX glob. Rejects absolute paths, parent
* traversal, empty patterns, and backslashes.
*/
function validateWriteScopePattern(pattern) {
	if (pattern.length === 0) return "Write scope patterns must be non-empty.";
	if (pattern.startsWith("/") || /^[A-Za-z]:[\\/]/.test(pattern)) return `Write scope pattern "${pattern}" must be repository-relative.`;
	if (pattern.includes("\\")) return `Write scope pattern "${pattern}" must use POSIX separators.`;
	if (/[[\]{}]/.test(pattern)) return `Write scope pattern "${pattern}" may only use "*" and "?" as wildcards.`;
	const normalized = normalizePattern(pattern);
	if (normalized.length === 0) return `Write scope pattern "${pattern}" is empty after normalization.`;
	if (normalized.split("/").some((segment) => segment === "..")) return `Write scope pattern "${pattern}" must not traverse parent directories.`;
	return null;
}
function scopeSegments(pattern) {
	return normalizePattern(pattern).split("/");
}
/**
* Conservative overlap test between two write scopes. Two patterns overlap
* when every leading literal segment is equal and either continues into a
* glob or is a prefix of the other. Unknown/empty scopes never overlap.
*/
function writeScopesOverlap(left, right) {
	if (left.length === 0 || right.length === 0) return false;
	for (const leftPattern of left) for (const rightPattern of right) if (patternsOverlap(leftPattern, rightPattern)) return true;
	return false;
}
function patternsOverlap(left, right) {
	const a = scopeSegments(left);
	const b = scopeSegments(right);
	const length = Math.min(a.length, b.length);
	for (let index = 0; index < length; index++) {
		const leftSegment = a[index] ?? "";
		const rightSegment = b[index] ?? "";
		if (isGlobSegment(leftSegment) || isGlobSegment(rightSegment)) return true;
		if (leftSegment.toLowerCase() !== rightSegment.toLowerCase()) return false;
	}
	return true;
}
/**
* True when `path` matches a repo-relative write-scope glob. The path is
* compared exactly as reported: no trimming, separator conversion, or other
* rewriting, so a literal `src\\escape.ts` cannot slip under a `src/**` scope.
*/
function writeScopeAllows(scope, path) {
	if (path.length === 0 || scope.length === 0) return false;
	const segments = path.split("/");
	for (const pattern of scope) if (globMatches(scopeSegments(pattern), segments)) return true;
	return false;
}
function globMatches(pattern, path) {
	if (pattern.length === 0) return path.length === 0;
	const [segment, ...rest] = pattern;
	if (segment === void 0) return path.length === 0;
	if (segment === "**") {
		if (globMatches(rest, path)) return true;
		return path.length > 0 && globMatches(pattern, path.slice(1));
	}
	const [first, ...tail] = path;
	if (first === void 0) return false;
	if (!segmentMatches(segment, first)) return false;
	return globMatches(rest, tail);
}
/**
* Match one path segment against one glob segment. `*` matches any run of
* characters and `?` matches exactly one; every other character is literal, so
* a bracket or brace never reaches a regular expression.
*/
function segmentMatches(pattern, value) {
	let patternIndex = 0;
	let valueIndex = 0;
	let starPatternIndex = -1;
	let starValueIndex = 0;
	while (valueIndex < value.length) {
		const patternChar = pattern[patternIndex];
		if (patternChar === "*") {
			starPatternIndex = patternIndex;
			starValueIndex = valueIndex;
			patternIndex += 1;
			continue;
		}
		if (patternChar === "?" || patternChar === value[valueIndex]) {
			patternIndex += 1;
			valueIndex += 1;
			continue;
		}
		if (starPatternIndex === -1) return false;
		patternIndex = starPatternIndex + 1;
		starValueIndex += 1;
		valueIndex = starValueIndex;
	}
	while (pattern[patternIndex] === "*") patternIndex += 1;
	return patternIndex === pattern.length;
}
/**
* True when a write-scope glob covers a protected path (or a directory above
* it). Conservative: a glob segment over the protected path counts as covering.
*/
function patternCoversPath(pattern, path) {
	const segments = scopeSegments(pattern);
	const target = path.split("/").map((segment) => segment.toLowerCase());
	for (const [index, segment] of segments.entries()) {
		if (segment === "**") return true;
		const wanted = target[index];
		if (wanted === void 0) return false;
		if (isGlobSegment(segment)) return true;
		if (segment.toLowerCase() !== wanted) return false;
	}
	return segments.length === target.length;
}
/** True when a path is a protected gate/CI path a task may not write. */
function isProtectedTaskPath(path, protectedPaths = PROTECTED_TASK_PATHS) {
	const foldedPath = path.toLowerCase();
	for (const protectedPath of protectedPaths) {
		const prefix = normalizePattern(protectedPath).toLowerCase();
		if (prefix.length === 0) continue;
		if (foldedPath === prefix) return true;
		if (foldedPath.startsWith(`${prefix}/`)) return true;
	}
	return false;
}
/**
* The write-scope patterns that cover any of `protectedPaths`. Uses the same
* case-insensitive conservative coverage rule as plan validation so callers
* (including workspace-remapped protected paths) share one policy.
*/
function protectedScopeCoverage(scope, protectedPaths = PROTECTED_TASK_PATHS) {
	return scope.filter((pattern) => protectedPaths.some((protectedPath) => patternCoversPath(pattern, protectedPath)));
}
const MAX_TASK_TEXT_CHARS = 8e3;
const MAX_TASKS = 64;
const MAX_ROLES = 32;
const MAX_MODEL_KEY_CHARS = 256;
function isJsonRecord(value) {
	return value !== null && value !== void 0 && Object.prototype.toString.call(value) === "[object Object]";
}
function isJsonString(value) {
	return Object.prototype.toString.call(value) === "[object String]";
}
function isJsonNumber(value) {
	return Object.prototype.toString.call(value) === "[object Number]";
}
function isStringArray(value) {
	if (!Array.isArray(value)) return null;
	const strings = [];
	for (const item of value) {
		if (!isJsonString(item)) return null;
		strings.push(item);
	}
	return strings;
}
/**
* Normalize the LLM-shaped writeScope value: a missing/null scope is empty, a
* single string is a one-glob scope, and an array must contain only strings.
* Anything else is rejected. Empty-scope legality is checked per role later.
*/
function normalizeWriteScope(value) {
	if (value === void 0 || value === null) return [];
	if (isJsonString(value)) return [value];
	return isStringArray(value);
}
function boundedString(value, maxChars) {
	if (!isJsonString(value)) return null;
	if (value.length === 0 || [...value].length > maxChars) return null;
	return value;
}
/**
* Validate an untrusted plan-graph value (the planner's structured result).
* Returns the narrowed graph only when every structure/business rule passes.
*/
function parseTaskGraph(value) {
	const issues = [];
	if (!isJsonRecord(value)) return {
		ok: false,
		graph: null,
		issues: [{
			code: "invalid-graph",
			path: "plan",
			message: "The plan graph must be an object."
		}]
	};
	for (const key of Object.keys(value)) if (key !== "tasks" && key !== "roles") issues.push({
		code: "unknown-field",
		path: `plan.${key}`,
		message: `Unknown plan field "${key}".`
	});
	const rawTasks = value["tasks"];
	const rawRoles = value["roles"];
	if (!Array.isArray(rawTasks)) issues.push({
		code: "invalid-graph",
		path: "plan.tasks",
		message: "The plan graph needs a tasks array."
	});
	else if (rawTasks.length === 0) issues.push({
		code: "empty-graph",
		path: "plan.tasks",
		message: "The task graph must not be empty."
	});
	else if (rawTasks.length > MAX_TASKS) issues.push({
		code: "graph-too-large",
		path: "plan.tasks",
		message: `The task graph may declare at most ${MAX_TASKS} tasks.`
	});
	if (!Array.isArray(rawRoles)) issues.push({
		code: "invalid-graph",
		path: "plan.roles",
		message: "The plan graph needs a roles array."
	});
	else if (rawRoles.length === 0) issues.push({
		code: "empty-roles",
		path: "plan.roles",
		message: "The plan graph must declare at least one role."
	});
	else if (rawRoles.length > MAX_ROLES) issues.push({
		code: "too-many-roles",
		path: "plan.roles",
		message: `A plan may declare at most ${MAX_ROLES} roles.`
	});
	const declaredRoles = [];
	const roleIds = /* @__PURE__ */ new Set();
	if (Array.isArray(rawRoles)) for (const [index, raw] of rawRoles.entries()) {
		const path = `plan.roles[${index}]`;
		const role = parseRole(raw, path, issues);
		if (role === null) continue;
		if (roleIds.has(role.id)) issues.push({
			code: "duplicate-role-id",
			path: `${path}.id`,
			message: `Role id "${role.id}" is declared more than once.`
		});
		else roleIds.add(role.id);
		declaredRoles.push(role);
	}
	const tasks = [];
	const taskIds = /* @__PURE__ */ new Set();
	const taskIndices = /* @__PURE__ */ new Map();
	if (Array.isArray(rawTasks)) for (const [index, raw] of rawTasks.entries()) {
		const path = `plan.tasks[${index}]`;
		const task = parseTask(raw, path, issues);
		if (task === null) continue;
		if (taskIds.has(task.id)) issues.push({
			code: "duplicate-task-id",
			path: `${path}.id`,
			message: `Task id "${task.id}" is declared more than once.`
		});
		else taskIds.add(task.id);
		taskIndices.set(task.id, index);
		tasks.push(task);
	}
	const taskIndex = (task) => taskIndices.get(task.id) ?? 0;
	const graph = {
		tasks,
		roles: declaredRoles
	};
	for (const task of tasks) for (const dependency of task.dependsOn) if (dependency === task.id) issues.push({
		code: "self-dependency",
		path: `plan.tasks[${taskIndex(task)}].dependsOn`,
		message: `Task "${task.id}" depends on itself.`
	});
	else if (!taskIds.has(dependency)) issues.push({
		code: "unknown-dependency",
		path: `plan.tasks[${taskIndex(task)}].dependsOn`,
		message: `Task "${task.id}" depends on unknown task "${dependency}".`
	});
	const cycle = findCycle(graph);
	if (cycle !== null) issues.push({
		code: "cycle",
		path: "plan.tasks",
		message: `The task graph has a dependency cycle: ${cycle.join(" -> ")}.`
	});
	for (const task of tasks) if (!roleIds.has(task.role)) issues.push({
		code: "unknown-role",
		path: `plan.tasks[${taskIndex(task)}].role`,
		message: `Task "${task.id}" references undefined role "${task.role}".`
	});
	const usedRoles = new Set(tasks.map((task) => task.role));
	const roles = declaredRoles.filter((role) => usedRoles.has(role.id));
	const finalGraph = {
		tasks,
		roles
	};
	for (const task of tasks) {
		const path = `plan.tasks[${taskIndex(task)}].writeScope`;
		if (task.writeScope.length === 0 && roleCapabilityFor(roles, task.role) === "workspace") issues.push({
			code: "missing-write-scope",
			path,
			message: `Task "${task.id}" is assigned to a workspace role but declares no write scope.`
		});
		if (task.writeScope.length > 0 && roleCapabilityFor(roles, task.role) === "readOnly") issues.push({
			code: "readonly-write-task",
			path,
			message: `Task "${task.id}" writes files but its role "${task.role}" is read-only.`
		});
		const covered = protectedScopeCoverage(task.writeScope, PROTECTED_TASK_PATHS);
		if (covered.length > 0) issues.push({
			code: "protected-write-scope",
			path,
			message: `Task "${task.id}" write scope covers a protected path: ${covered.join(", ")}.`
		});
	}
	return {
		ok: issues.length === 0,
		graph: issues.length === 0 ? finalGraph : null,
		issues
	};
}
function parseRole(value, path, issues) {
	if (!isJsonRecord(value)) {
		issues.push({
			code: "invalid-role",
			path,
			message: "A role profile must be an object."
		});
		return null;
	}
	const allowed = /* @__PURE__ */ new Set([
		"id",
		"name",
		"description",
		"preset",
		"instructions",
		"capability",
		"defaultModel"
	]);
	for (const key of Object.keys(value)) if (!allowed.has(key)) issues.push({
		code: "unknown-field",
		path: `${path}.${key}`,
		message: `Unknown role field "${key}".`
	});
	const id = boundedString(value["id"], 128);
	const name = boundedString(value["name"], 200);
	const description = boundedString(value["description"], MAX_TASK_TEXT_CHARS);
	const preset = boundedString(value["preset"], 200);
	const instructions = boundedString(value["instructions"], MAX_TASK_TEXT_CHARS);
	const capability = value["capability"];
	if (id === null) issues.push({
		code: "invalid-role",
		path: `${path}.id`,
		message: "A role needs a non-empty id."
	});
	if (name === null) issues.push({
		code: "invalid-role",
		path: `${path}.name`,
		message: "A role needs a non-empty name."
	});
	if (description === null) issues.push({
		code: "invalid-role",
		path: `${path}.description`,
		message: "A role needs a non-empty description."
	});
	if (preset === null) issues.push({
		code: "invalid-role",
		path: `${path}.preset`,
		message: "A role needs a non-empty preset id."
	});
	if (instructions === null) issues.push({
		code: "invalid-role",
		path: `${path}.instructions`,
		message: "A role needs non-empty instructions."
	});
	if (capability !== "workspace" && capability !== "readOnly") issues.push({
		code: "unsupported-capability",
		path: `${path}.capability`,
		message: "Role capability must be \"workspace\" or \"readOnly\"."
	});
	const defaultModelField = value["defaultModel"];
	let defaultModel;
	if (defaultModelField !== void 0) {
		if (!isJsonString(defaultModelField) || defaultModelField.length === 0 || defaultModelField.length > MAX_MODEL_KEY_CHARS) issues.push({
			code: "invalid-model",
			path: `${path}.defaultModel`,
			message: "defaultModel must be a valid provider/model key."
		});
		else if (parseModelKey(defaultModelField) === null) issues.push({
			code: "invalid-model",
			path: `${path}.defaultModel`,
			message: `defaultModel "${defaultModelField}" is not a provider/model key.`
		});
		else defaultModel = defaultModelField;
	}
	if (id === null || name === null || description === null || preset === null || instructions === null || capability !== "workspace" && capability !== "readOnly") return null;
	const profile = {
		id,
		name,
		description,
		preset,
		instructions,
		capability
	};
	return defaultModel === void 0 ? profile : {
		...profile,
		defaultModel
	};
}
function parseTask(value, path, issues) {
	if (!isJsonRecord(value)) {
		issues.push({
			code: "invalid-task",
			path,
			message: "A task node must be an object."
		});
		return null;
	}
	const allowed = /* @__PURE__ */ new Set([
		"id",
		"title",
		"description",
		"dependsOn",
		"writeScope",
		"acceptance",
		"checks",
		"role",
		"limits"
	]);
	for (const key of Object.keys(value)) if (!allowed.has(key)) issues.push({
		code: "unknown-field",
		path: `${path}.${key}`,
		message: `Unknown task field "${key}".`
	});
	const id = boundedString(value["id"], 128);
	const title = boundedString(value["title"], 300);
	const description = boundedString(value["description"], MAX_TASK_TEXT_CHARS);
	const role = boundedString(value["role"], 128);
	const dependsOn = isStringArray(value["dependsOn"]);
	const writeScope = normalizeWriteScope(value["writeScope"]);
	const acceptance = isStringArray(value["acceptance"]);
	const checks = isStringArray(value["checks"]);
	if (id === null) issues.push({
		code: "invalid-task",
		path: `${path}.id`,
		message: "A task needs a non-empty id."
	});
	if (title === null) issues.push({
		code: "invalid-task",
		path: `${path}.title`,
		message: "A task needs a non-empty title."
	});
	if (description === null) issues.push({
		code: "invalid-task",
		path: `${path}.description`,
		message: "A task needs a non-empty description."
	});
	if (role === null) issues.push({
		code: "invalid-task",
		path: `${path}.role`,
		message: "A task needs a role id."
	});
	if (dependsOn === null) issues.push({
		code: "invalid-task",
		path: `${path}.dependsOn`,
		message: "dependsOn must be an array of task ids."
	});
	if (writeScope === null) issues.push({
		code: "invalid-task",
		path: `${path}.writeScope`,
		message: "writeScope must be a string or an array of globs."
	});
	if (acceptance === null) issues.push({
		code: "invalid-task",
		path: `${path}.acceptance`,
		message: "acceptance must be an array of strings."
	});
	if (checks === null) issues.push({
		code: "invalid-task",
		path: `${path}.checks`,
		message: "checks must be an array of command ids."
	});
	if (writeScope !== null) for (const pattern of writeScope) {
		const problem = validateWriteScopePattern(pattern);
		if (problem !== null) issues.push({
			code: "invalid-write-scope",
			path: `${path}.writeScope`,
			message: problem
		});
	}
	if (checks !== null) {
		for (const check of checks) if (check.length === 0) issues.push({
			code: "invalid-check",
			path: `${path}.checks`,
			message: "A task check id must be non-empty."
		});
	}
	let limits;
	if (value["limits"] !== void 0) {
		const raw = value["limits"];
		if (!isJsonRecord(raw)) issues.push({
			code: "invalid-limits",
			path: `${path}.limits`,
			message: "Task limits must be an object."
		});
		else {
			const maxAttemptsField = raw["maxAttempts"];
			const maxAttemptMsField = raw["maxAttemptMs"];
			const maxAttempts = isJsonNumber(maxAttemptsField) ? maxAttemptsField : null;
			const maxAttemptMs = isJsonNumber(maxAttemptMsField) ? maxAttemptMsField : null;
			if (maxAttempts === null || !Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) issues.push({
				code: "invalid-limits",
				path: `${path}.limits.maxAttempts`,
				message: "maxAttempts must be an integer from 1 to 5."
			});
			if (maxAttemptMs === null || !Number.isFinite(maxAttemptMs) || maxAttemptMs <= 0) issues.push({
				code: "invalid-limits",
				path: `${path}.limits.maxAttemptMs`,
				message: "maxAttemptMs must be a positive number."
			});
			if (maxAttempts !== null && Number.isInteger(maxAttempts) && maxAttempts >= 1 && maxAttempts <= 5 && maxAttemptMs !== null && Number.isFinite(maxAttemptMs) && maxAttemptMs > 0) limits = {
				maxAttempts,
				maxAttemptMs
			};
		}
	}
	if (id === null || title === null || description === null || role === null || dependsOn === null || writeScope === null || acceptance === null || checks === null) return null;
	const node = {
		id,
		title,
		description,
		dependsOn,
		writeScope,
		acceptance,
		checks,
		role
	};
	return limits === void 0 ? node : {
		...node,
		limits
	};
}
function roleCapabilityFor(roles, roleId) {
	return roles.find((role) => role.id === roleId)?.capability ?? null;
}
function findCycle(graph) {
	const byId = new Map(graph.tasks.map((task) => [task.id, task]));
	const visiting = /* @__PURE__ */ new Set();
	const visited = /* @__PURE__ */ new Set();
	const stack = [];
	const visit = (id) => {
		if (visited.has(id)) return null;
		if (visiting.has(id)) {
			const start = stack.indexOf(id);
			return [...stack.slice(start), id];
		}
		const task = byId.get(id);
		if (task === void 0) return null;
		visiting.add(id);
		stack.push(id);
		for (const dependency of task.dependsOn) {
			const found = visit(dependency);
			if (found !== null) return found;
		}
		stack.pop();
		visiting.delete(id);
		visited.add(id);
		return null;
	};
	for (const task of graph.tasks) {
		const found = visit(task.id);
		if (found !== null) return found;
	}
	return null;
}
/**
* Validate a graph against the host: every role's preset must be supported
* with the declared capability, every role must have a valid selected model,
* and every task check must name a snapshotted verification command.
*/
function validatePlanForSupport(graph, roleModels, support, verificationIds) {
	const issues = [];
	const presetById = new Map(support.presets.map((preset) => [preset.preset, preset]));
	const modelKeys = new Set(support.models.map((option) => modelKey(option.provider, option.model)));
	const roleIds = new Set(graph.roles.map((role) => role.id));
	const checkIds = new Set(verificationIds);
	for (const [index, role] of graph.roles.entries()) {
		const preset = presetById.get(role.preset);
		if (preset === void 0) issues.push({
			code: "unsupported-preset",
			path: `plan.roles[${index}].preset`,
			message: `Role "${role.id}" uses preset "${role.preset}", which the host does not support.`
		});
		else if (preset.capability !== role.capability) issues.push({
			code: "capability-mismatch",
			path: `plan.roles[${index}].capability`,
			message: `Role "${role.id}" declares capability "${role.capability}", but preset "${role.preset}" is ${preset.capability}.`
		});
		const model = roleModels[role.id];
		if (model === void 0 || model.length === 0) issues.push({
			code: "missing-model",
			path: `plan.roleModels.${role.id}`,
			message: `Role "${role.id}" has no selected model.`
		});
		else if (!modelKeys.has(model)) issues.push({
			code: "unsupported-model",
			path: `plan.roleModels.${role.id}`,
			message: `Model "${model}" is not available on the host.`
		});
	}
	for (const key of Object.keys(roleModels)) if (!roleIds.has(key)) issues.push({
		code: "unknown-role-model",
		path: `plan.roleModels.${key}`,
		message: `Selected model mapping references undefined role "${key}".`
	});
	for (const task of graph.tasks) for (const check of task.checks) if (!checkIds.has(check)) issues.push({
		code: "unknown-check",
		path: `plan.tasks[${graph.tasks.indexOf(task)}].checks`,
		message: `Task "${task.id}" references unknown verification command "${check}".`
	});
	return issues;
}
function taskJson(task) {
	const base = {
		id: task.id,
		title: task.title,
		description: task.description,
		dependsOn: [...task.dependsOn],
		writeScope: [...task.writeScope],
		acceptance: [...task.acceptance],
		checks: [...task.checks],
		role: task.role
	};
	if (task.limits === void 0) return base;
	return {
		...base,
		limits: {
			maxAttempts: task.limits.maxAttempts,
			maxAttemptMs: task.limits.maxAttemptMs
		}
	};
}
function roleJson(role) {
	const base = {
		id: role.id,
		name: role.name,
		description: role.description,
		preset: role.preset,
		instructions: role.instructions,
		capability: role.capability
	};
	if (role.defaultModel === void 0) return base;
	return {
		...base,
		defaultModel: role.defaultModel
	};
}
/** Deterministic JSON: object keys sorted recursively; array order preserved. */
function stableStringify(value) {
	if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
	if (isJsonRecord(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key] ?? null)}`).join(",")}}`;
	return JSON.stringify(value) ?? "null";
}
/**
* The canonical plan-hash payload. It covers the graph, role definitions,
* selected role models, and the planning artifacts that define the
* specification; any semantic edit changes the payload (and so the hash).
*/
function canonicalPlanPayload(input) {
	const roleModels = Object.fromEntries(Object.keys(input.roleModels).sort().flatMap((key) => {
		const value = input.roleModels[key];
		return value === void 0 ? [] : [[key, value]];
	}));
	return stableStringify({
		version: 1,
		graph: {
			tasks: input.graph.tasks.map(taskJson),
			roles: input.graph.roles.map(roleJson)
		},
		roleModels,
		spec: [...input.spec].sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0).map((entry) => ({
			name: entry.name,
			sha256: entry.sha256
		}))
	});
}
/**
* Pure deterministic ready-set: pending tasks whose dependencies are passed
* and merged, whose write scope is disjoint from every running task, within
* the concurrency budget, in graph order. At most one ready task means the
* serial path; nothing fans out speculatively.
*/
function readyTaskIds(input) {
	if (input.capacity <= 0) return [];
	const entries = new Map(input.tasks.map((entry) => [entry.id, entry]));
	const nodes = new Map(input.graph.tasks.map((node) => [node.id, node]));
	const running = input.tasks.filter((entry) => entry.state === "running");
	const runningNodes = running.map((entry) => nodes.get(entry.id)).filter((node) => node !== void 0);
	let slots = Math.max(0, input.capacity - running.length);
	const ready = [];
	for (const node of input.graph.tasks) {
		if (slots === 0) break;
		const entry = entries.get(node.id);
		if (entry === void 0 || entry.state !== "pending") continue;
		if (!node.dependsOn.every((dependency) => {
			const dependencyEntry = entries.get(dependency);
			return dependencyEntry !== void 0 && dependencyEntry.state === "passed" && dependencyEntry.merged;
		})) continue;
		if (runningNodes.some((candidate) => writeScopesOverlap(node.writeScope, candidate.writeScope))) continue;
		ready.push(node.id);
		runningNodes.push(node);
		slots -= 1;
	}
	return ready;
}
/** Default per-task attempt limit and wall clock from node/plan defaults. */
function taskLimits(node) {
	return {
		maxAttempts: node.limits?.maxAttempts ?? 3,
		maxAttemptMs: node.limits?.maxAttemptMs ?? 9e5
	};
}
// src/factory/workflow/templates.ts
/** Maximum accepted UTF-8 size of any Plan artifact. */
const PLAN_ARTIFACT_MAX_BYTES = 65536;
/** Maximum accepted UTF-8 size of any v3 Markdown artifact. */
const V3_ARTIFACT_MAX_BYTES = 65536;
/** Evidence budget for the engine-captured implementation diff. Oversized diffs are bounded with a notice. */
const IMPLEMENT_DIFF_MAX_BYTES = 262144;
/** Registered DSH preset used by the implementer role. */
const IMPLEMENTER_PRESET_ID = "software-factory-implementer";
/** Registered DSH preset used by the read-only reviewer role. */
const REVIEWER_PRESET_ID = "software-factory-reviewer";
const PLANNER_ROLE = {
	id: "planner",
	preset: "software-factory-planner",
	instructions: "You are the Software Factory planner. Produce reviewable planning documents from the work item prompt and the accepted inputs. Follow the requested output schema exactly. You have no file or command tools. Never claim that a tool ran or a file was written. If the task cannot be completed from the information given, return producerStatus \"needs_input\" or \"blocked\" with a concrete reason instead of inventing artifacts."
};
const IMPLEMENTER_ROLE = {
	id: "implementer",
	preset: IMPLEMENTER_PRESET_ID,
	instructions: "You are the Software Factory implementer. You are the only role that may change code. Your working directory is an isolated git worktree on the run branch, never the main working tree. Implement the work item prompt in that worktree and write or update the tests the project verification commands require. Use the accepted planning artifacts (brief, requirements, design) and any committed plan files in the worktree as the specification. Do not commit, amend, merge, rebase, push, or switch branches: the engine commits the worktree and captures the diff itself. When the implementation and its tests are complete, return the structured result with producerStatus \"completed\" and the implementation.md output summarizing what changed and how it was verified. If the work cannot be completed, return \"needs_input\", \"blocked\", or \"failed\" with a concrete reason instead of claiming success."
};
const REVIEWER_ROLE = {
	id: "reviewer",
	preset: REVIEWER_PRESET_ID,
	instructions: "You are the independent Software Factory reviewer. You have read-only file and search access to the run worktree and cannot write, edit, run commands, change git state, or delegate. Review the implementation commit against the work item prompt, the accepted planning artifacts, and any committed plan files in the worktree. Read the implementation notes, the captured diff, and the engine-produced test report from the accepted input artifacts. Return the structured result with producerStatus \"completed\", the review.md output, and decision \"pass\" when the change satisfies the specification, or \"needs_revision\" with concrete, bounded findings when it does not. Never claim that a tool ran when it did not; never invent a diff or test result that is not in the accepted inputs."
};
function artifactGate(stageId, artifact, checks) {
	return {
		id: `${stageId}.output`,
		type: "artifact",
		required: true,
		artifact,
		checks
	};
}
const BRIEF_GATE = artifactGate("brief", "brief.md", {
	nonEmpty: true,
	maxBytes: PLAN_ARTIFACT_MAX_BYTES,
	minChars: 300,
	requiredSections: [
		{
			heading: "Problem",
			minChars: 80
		},
		{
			heading: "Goals",
			minChars: 80
		},
		{
			heading: "Constraints",
			minChars: 40
		},
		{
			heading: "Success Criteria",
			minChars: 40
		}
	]
});
const REQUIREMENT_GATE = artifactGate("requirement", "requirements.md", {
	nonEmpty: true,
	maxBytes: PLAN_ARTIFACT_MAX_BYTES,
	minChars: 400,
	requiredSections: [
		{
			heading: "Functional Requirements",
			minChars: 100
		},
		{
			heading: "Non-functional Requirements",
			minChars: 60
		},
		{
			heading: "Acceptance Criteria",
			minChars: 80
		},
		{
			heading: "Open Questions",
			minChars: 20
		}
	]
});
const DESIGN_GATE = artifactGate("design", "design.md", {
	nonEmpty: true,
	maxBytes: PLAN_ARTIFACT_MAX_BYTES,
	minChars: 600,
	requiredSections: [
		{
			heading: "Context",
			minChars: 60
		},
		{
			heading: "Proposed Design",
			minChars: 160
		},
		{
			heading: "Components and Interfaces",
			minChars: 120
		},
		{
			heading: "Data and State",
			minChars: 60
		},
		{
			heading: "Risks",
			minChars: 60
		},
		{
			heading: "Validation Plan",
			minChars: 80
		}
	]
});
const STAGE_BRIEF = {
	id: "brief",
	name: "Brief",
	description: "Frame the ask: the problem, goals, constraints, and a testable definition of done.",
	kind: "agent",
	pattern: "single",
	role: "planner",
	inputs: [],
	outputs: [{
		name: "brief.md",
		format: "markdown",
		required: true
	}],
	gates: [BRIEF_GATE],
	onPass: "requirement",
	retry: {
		maxAttempts: 3,
		backoffMs: [2e3, 8e3]
	},
	limits: {
		maxAttemptMs: 6e5,
		maxStageMs: 18e5
	},
	isolation: { mode: "readOnly" }
};
const STAGE_REQUIREMENT = {
	id: "requirement",
	name: "Requirement",
	description: "Turn the brief into explicit requirements, acceptance criteria, and open questions.",
	kind: "agent",
	pattern: "single",
	role: "planner",
	inputs: ["brief.md"],
	outputs: [{
		name: "requirements.md",
		format: "markdown",
		required: true
	}],
	gates: [REQUIREMENT_GATE],
	onPass: "design",
	retry: {
		maxAttempts: 3,
		backoffMs: [2e3, 8e3]
	},
	limits: {
		maxAttemptMs: 6e5,
		maxStageMs: 18e5
	},
	isolation: { mode: "readOnly" }
};
const STAGE_DESIGN = {
	id: "design",
	name: "Design",
	description: "Shape the solution: context, components and interfaces, data and state, risks, and validation.",
	kind: "agent",
	pattern: "single",
	role: "planner",
	inputs: ["brief.md", "requirements.md"],
	outputs: [{
		name: "design.md",
		format: "markdown",
		required: true
	}],
	gates: [DESIGN_GATE],
	onPass: null,
	retry: {
		maxAttempts: 3,
		backoffMs: [2e3, 8e3]
	},
	limits: {
		maxAttemptMs: 6e5,
		maxStageMs: 18e5
	},
	isolation: { mode: "readOnly" }
};
const BRIEF_OUTPUT = {
	name: "brief.md",
	format: "markdown",
	required: true
};
const REQUIREMENT_OUTPUT = {
	name: "requirements.md",
	format: "markdown",
	required: true
};
const DESIGN_OUTPUT = {
	name: "design.md",
	format: "markdown",
	required: true
};
/** One v3 planning stage: the planner produces an accepted Markdown artifact. */
function planningStage(id, name, description, inputs, output, gate, onPass) {
	return {
		id,
		name,
		description,
		kind: "agent",
		pattern: "single",
		role: "planner",
		inputs,
		outputs: [output],
		captures: [],
		gates: [gate],
		onPass,
		retry: {
			maxAttempts: 3,
			backoffMs: [2e3, 8e3]
		},
		limits: {
			maxAttemptMs: 6e5,
			maxStageMs: 18e5
		},
		isolation: { mode: "readOnly" },
		producer: "agent",
		review: null,
		repair: null
	};
}
function stageBrief(onPass) {
	return planningStage("brief", "Brief", "Frame the ask: the problem, goals, constraints, and a testable definition of done.", [], BRIEF_OUTPUT, BRIEF_GATE, onPass);
}
function stageRequirement(onPass) {
	return planningStage("requirement", "Requirement", "Turn the brief into explicit requirements, acceptance criteria, and open questions.", ["brief.md"], REQUIREMENT_OUTPUT, REQUIREMENT_GATE, onPass);
}
function stageDesign(onPass) {
	return planningStage("design", "Design", "Shape the solution: context, components and interfaces, data and state, risks, and validation.", ["brief.md", "requirements.md"], DESIGN_OUTPUT, DESIGN_GATE, onPass);
}
const IMPLEMENT_OUTPUT = {
	name: "implementation.md",
	format: "markdown",
	required: true
};
const TEST_OUTPUT = {
	name: "test-report.md",
	format: "markdown",
	required: true
};
const REVIEW_OUTPUT = {
	name: "review.md",
	format: "markdown",
	required: true
};
const DELIVER_OUTPUT = {
	name: "delivery.md",
	format: "markdown",
	required: true
};
const IMPLEMENT_DIFF_CAPTURE = {
	name: "implement.diff",
	kind: "git-diff",
	format: "text",
	maxBytes: IMPLEMENT_DIFF_MAX_BYTES
};
const IMPLEMENT_GATE = artifactGate("implement", "implementation.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const TEST_GATE = artifactGate("test", "test-report.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const REVIEW_GATE = artifactGate("review", "review.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const DELIVER_GATE = artifactGate("deliver", "delivery.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const IMPLEMENT_REPAIR_LIMIT = {
	targetStageId: "implement",
	maxRounds: 2
};
function stageImplement(inputs) {
	return {
		id: "implement",
		name: "Implement",
		description: "Implement the work item in the isolated run worktree and write the tests the verification commands need.",
		kind: "agent",
		pattern: "single",
		role: "implementer",
		inputs,
		outputs: [IMPLEMENT_OUTPUT],
		captures: [IMPLEMENT_DIFF_CAPTURE],
		gates: [IMPLEMENT_GATE],
		onPass: "test",
		retry: {
			maxAttempts: 3,
			backoffMs: [2e3, 8e3]
		},
		limits: {
			maxAttemptMs: 9e5,
			maxStageMs: 27e5
		},
		isolation: { mode: "workspace" },
		producer: "agent",
		review: null,
		repair: null
	};
}
function stageTest(onPass) {
	return {
		id: "test",
		name: "Test",
		description: "Run the snapshotted project verification commands in the run worktree and record their evidence.",
		kind: "checks",
		pattern: "single",
		role: null,
		inputs: ["implement.diff"],
		outputs: [TEST_OUTPUT],
		captures: [],
		gates: [TEST_GATE],
		onPass,
		retry: {
			maxAttempts: 2,
			backoffMs: [2e3]
		},
		limits: {
			maxAttemptMs: 12e5,
			maxStageMs: 24e5
		},
		isolation: { mode: "readOnly" },
		producer: "engine",
		review: null,
		repair: IMPLEMENT_REPAIR_LIMIT
	};
}
function stageReview() {
	return {
		id: "review",
		name: "Review",
		description: "Independently review the implementation diff, implementation notes, and test report against the specification.",
		kind: "agent",
		pattern: "single",
		role: "reviewer",
		inputs: [
			"brief.md",
			"requirements.md",
			"design.md",
			"implementation.md",
			"implement.diff",
			"test-report.md"
		],
		outputs: [REVIEW_OUTPUT],
		captures: [],
		gates: [REVIEW_GATE],
		onPass: "deliver",
		retry: {
			maxAttempts: 2,
			backoffMs: [2e3]
		},
		limits: {
			maxAttemptMs: 6e5,
			maxStageMs: 12e5
		},
		isolation: { mode: "readOnly" },
		producer: "agent",
		review: { decisions: ["pass", "needs_revision"] },
		repair: IMPLEMENT_REPAIR_LIMIT
	};
}
function deliverStage(templateId) {
	return {
		id: "deliver",
		name: "Deliver",
		description: "Summarize the retained branch, commits, verification evidence, and accepted artifacts for hand-off.",
		kind: "report",
		pattern: "single",
		role: null,
		inputs: templateId === "full" ? [
			"implementation.md",
			"implement.diff",
			"test-report.md",
			"review.md"
		] : [
			"implementation.md",
			"implement.diff",
			"test-report.md"
		],
		outputs: [DELIVER_OUTPUT],
		captures: [],
		gates: [DELIVER_GATE],
		onPass: null,
		retry: {
			maxAttempts: 2,
			backoffMs: [2e3]
		},
		limits: {
			maxAttemptMs: 12e4,
			maxStageMs: 24e4
		},
		isolation: { mode: "readOnly" },
		producer: "engine",
		review: null,
		repair: null
	};
}
/** Deep-freeze every level of a v2 or v3 template so callers cannot mutate it. */
function freezeStage(stage) {
	Object.freeze(stage.retry.backoffMs);
	Object.freeze(stage.retry);
	Object.freeze(stage.limits);
	Object.freeze(stage.isolation);
	Object.freeze(stage.inputs);
	for (const output of stage.outputs) Object.freeze(output);
	Object.freeze(stage.outputs);
	for (const gate of stage.gates) {
		if (gate.type === "artifact") {
			for (const section of gate.checks.requiredSections) Object.freeze(section);
			Object.freeze(gate.checks.requiredSections);
			Object.freeze(gate.checks);
		} else Object.freeze(gate.argv);
		Object.freeze(gate);
	}
	Object.freeze(stage.gates);
	if ("captures" in stage) {
		for (const capture of stage.captures) Object.freeze(capture);
		Object.freeze(stage.captures);
	}
	if ("review" in stage && stage.review !== null && stage.review !== void 0) {
		Object.freeze(stage.review.decisions);
		Object.freeze(stage.review);
	}
	if ("repair" in stage && stage.repair !== null && stage.repair !== void 0) Object.freeze(stage.repair);
	if ("graph" in stage && stage.graph !== null && stage.graph !== void 0) {
		Object.freeze(stage.graph.protectedPaths);
		Object.freeze(stage.graph);
	}
	if ("plan" in stage && stage.plan !== null && stage.plan !== void 0) Object.freeze(stage.plan);
	Object.freeze(stage);
}
function freezeTemplate(template) {
	for (const role of template.roles) Object.freeze(role);
	for (const stage of template.stages) freezeStage(stage);
	Object.freeze(template.roles);
	Object.freeze(template.completion);
	Object.freeze(template.stages);
	return Object.freeze(template);
}
freezeTemplate({
	id: "plan",
	version: 2,
	name: "Plan",
	description: "Turn a work item prompt into reviewable planning documents: a brief, requirements, and a design.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "design",
		artifact: "design.md"
	},
	roles: [PLANNER_ROLE],
	stages: [
		STAGE_BRIEF,
		STAGE_REQUIREMENT,
		STAGE_DESIGN
	]
});
freezeTemplate({
	id: "light",
	version: 3,
	name: "Light",
	description: "Frame the change in a brief, implement it in an isolated git worktree, run the project verification commands, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [PLANNER_ROLE, IMPLEMENTER_ROLE],
	stages: [
		stageBrief("implement"),
		stageImplement(["brief.md"]),
		stageTest("deliver"),
		deliverStage("light")
	]
});
const PLAN_STAGE_GATE = artifactGate("plan", "plan.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
/** Task-graph Implement contract shared by Light v4 and Full v4. */
const TASK_GRAPH_CONTRACT = {
	maxConcurrency: 2,
	maxAttempts: 3,
	maxAttemptMs: DEFAULT_TASK_MAX_ATTEMPT_MS,
	protectedPaths: [...PROTECTED_TASK_PATHS]
};
/** v4 Plan stage: the planner returns plan.md plus the structured task graph. */
function stagePlan(inputs, onPass) {
	return {
		id: "plan",
		name: "Plan",
		description: "Decompose the accepted planning artifacts into an approvable task graph: task nodes, dependencies, write scopes, acceptance, checks, and Implement task role profiles.",
		kind: "agent",
		pattern: "single",
		role: "planner",
		inputs,
		outputs: [{
			name: "plan.md",
			format: "markdown",
			required: true
		}],
		captures: [],
		gates: [PLAN_STAGE_GATE],
		onPass,
		retry: {
			maxAttempts: 3,
			backoffMs: [2e3, 8e3]
		},
		limits: {
			maxAttemptMs: 6e5,
			maxStageMs: 18e5
		},
		isolation: { mode: "readOnly" },
		producer: "agent",
		review: null,
		repair: null,
		plan: { producesGraph: true },
		graph: null
	};
}
/**
* v4 Implement stage: an agent stage whose graph contract makes the engine
* schedule one fresh subagent per task attempt instead of a single child.
*/
function stageGraphImplement(inputs) {
	return {
		...stageImplement(inputs),
		description: "Execute the approved task graph: one fresh subagent per ready task attempt in its own worktree, then merge and retest on the run branch.",
		graph: TASK_GRAPH_CONTRACT,
		plan: null
	};
}
function stageTestV4(onPass) {
	return {
		...stageTest(onPass),
		plan: null,
		graph: null
	};
}
function stageBriefV4(onPass) {
	return {
		...stageBrief(onPass),
		plan: null,
		graph: null
	};
}
function stageRequirementV4(onPass) {
	return {
		...stageRequirement(onPass),
		plan: null,
		graph: null
	};
}
function stageDesignV4(onPass) {
	return {
		...stageDesign(onPass),
		plan: null,
		graph: null
	};
}
function stageReviewV4() {
	return {
		...stageReview(),
		plan: null,
		graph: null
	};
}
function stageDeliverV4(templateId) {
	return {
		...deliverStage(templateId),
		plan: null,
		graph: null
	};
}
freezeTemplate({
	id: "full",
	version: 3,
	name: "Full",
	description: "Frame the change in a brief, requirements, and design, implement it in an isolated git worktree, run verification, independently review the diff, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [
		PLANNER_ROLE,
		IMPLEMENTER_ROLE,
		REVIEWER_ROLE
	],
	stages: [
		stageBrief("requirement"),
		stageRequirement("design"),
		stageDesign("implement"),
		stageImplement([
			"brief.md",
			"requirements.md",
			"design.md"
		]),
		stageTest("review"),
		stageReview(),
		deliverStage("full")
	]
});
/**
* Light v4: Brief → Plan → Implement (task graph) → Test → Deliver.
* The Implement stage executes an approved task graph; it has no reviewer.
*/
const LIGHT_TEMPLATE_V4 = freezeTemplate({
	id: "light",
	version: 4,
	name: "Light",
	description: "Frame the change in a brief, decompose it into an approved task graph, implement it in isolated task worktrees, run the project verification commands, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [PLANNER_ROLE, IMPLEMENTER_ROLE],
	stages: [
		stageBriefV4("plan"),
		stagePlan(["brief.md"], "implement"),
		stageGraphImplement(["brief.md", "plan.md"]),
		stageTestV4("deliver"),
		stageDeliverV4("light")
	]
});
/**
* Full v4: Brief → Requirement → Design → Plan → Implement (task graph) →
* Test → Review → Deliver. The Review stage keeps its own `reviewer` role;
* the Implement task graph never inherits it implicitly.
*/
const FULL_TEMPLATE_V4 = freezeTemplate({
	id: "full",
	version: 4,
	name: "Full",
	description: "Frame the change in a brief, requirements, and design, decompose it into an approved task graph, implement it in isolated task worktrees, run verification, independently review the diff, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [
		PLANNER_ROLE,
		IMPLEMENTER_ROLE,
		REVIEWER_ROLE
	],
	stages: [
		stageBriefV4("requirement"),
		stageRequirementV4("design"),
		stageDesignV4("plan"),
		stagePlan([
			"brief.md",
			"requirements.md",
			"design.md"
		], "implement"),
		stageGraphImplement([
			"brief.md",
			"requirements.md",
			"design.md",
			"plan.md"
		]),
		stageTestV4("review"),
		stageReviewV4(),
		stageDeliverV4("full")
	]
});
// src/factory/workflow/catalog.ts
/**
* The startable workflow catalog. Light and Full are the only templates a new
* run may start with; Light is listed first because it is the default choice.
*/
const WORKFLOW_CATALOG = Object.freeze([LIGHT_TEMPLATE_V4, FULL_TEMPLATE_V4]);
/**
* The Plan template's runs stay recoverable, so its entry is preserved for
* display and name resolution only. It is never offered for a new run.
*/
const LEGACY_PLAN_ENTRY = Object.freeze({
	id: "plan",
	version: 2,
	name: "Plan",
	description: "Legacy planning template; preserved for recovering existing Plan v2 runs.",
	executable: false,
	reasonCode: "legacy-runs-only",
	reason: "The Plan template is no longer startable. Planning happens in a DSH session; existing Plan runs remain recoverable."
});
/** Light v3 stays executable for existing runs, but is not startable. */
const LEGACY_LIGHT_ENTRY = Object.freeze({
	id: "light",
	version: 3,
	name: "Light",
	description: "Legacy Light v3 template; preserved for recovering existing Light v3 runs.",
	executable: false,
	reasonCode: "legacy-runs-only",
	reason: "Light v3 is no longer startable; existing Light v3 runs remain recoverable."
});
/** Full v3 stays executable for existing runs, but is not startable. */
const LEGACY_FULL_ENTRY = Object.freeze({
	id: "full",
	version: 3,
	name: "Full",
	description: "Legacy Full v3 template; preserved for recovering existing Full v3 runs.",
	executable: false,
	reasonCode: "legacy-runs-only",
	reason: "Full v3 is no longer startable; existing Full v3 runs remain recoverable."
});
/** Catalog rows (startable first, then legacy) for display-only lookups. */
const WORKFLOW_DISPLAY_CATALOG = Object.freeze([
	...WORKFLOW_CATALOG,
	LEGACY_PLAN_ENTRY,
	LEGACY_LIGHT_ENTRY,
	LEGACY_FULL_ENTRY
]);
/**
* Decide whether a start request is supported. The UI and the host call the
* same function; the host never trusts the UI's verdict.
*
* Precedence: template, then approval mode, then session mode. Only the
* startable Light/Full v4 templates are accepted with `auto` or `human`; the
* preserved v2/v3 templates are refused with `unsupported-template`.
*/
function checkStartSupport(input) {
	const entry = WORKFLOW_DISPLAY_CATALOG.find((candidate) => candidate.id === input.templateId);
	if (entry === void 0) return {
		ok: false,
		code: "unsupported-template",
		message: `Unknown workflow template "${input.templateId}".`
	};
	if (!entry.executable) return {
		ok: false,
		code: "unsupported-template",
		message: entry.reason
	};
	if (input.approvalMode !== "auto" && input.approvalMode !== "human") return {
		ok: false,
		code: "unsupported-approval",
		message: `Approval mode "${input.approvalMode}" is not supported; use "auto" or "human".`
	};
	if (input.sessionMode !== "new") return {
		ok: false,
		code: "unsupported-session",
		message: `Session mode "${input.sessionMode}" is not supported; only a new session ("new") is supported.`
	};
	return { ok: true };
}
// src/factory/workflow/verification.ts
/** User-owned verification configuration, relative to the workspace root. */
const VERIFICATION_CONFIG_FILE = ".factory/config.json";
/**
* Longest delay a Node timer honours. A longer timeout is clamped to 1 ms, so
* any declared timeout above this bound is rejected instead.
*/
const MAX_TIMER_MS = 2147483647;
/** Command gates for one snapshotted verification command list. */
function verificationCommandGates(commands) {
	return commands.map((command) => ({
		id: `verify.${command.id}`,
		type: "command",
		required: true,
		argv: command.argv,
		timeoutMs: command.timeoutMs,
		maxOutputBytes: command.maxOutputBytes
	}));
}
/**
* Snapshot a v3 template's stages for one run: the checks stage receives the
* resolved verification command gates next to its own artifact gate, so the
* run record carries the exact command contract it was started with.
*/
function resolveRunStages(stages, commands) {
	return stages.map((stage) => {
		if (stage.kind !== "checks") return stage;
		return {
			...stage,
			gates: [...stage.gates, ...verificationCommandGates(commands)]
		};
	});
}
// src/factory/artifacts/markdown.ts
const WHITESPACE = /\s/u;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?[ \t]*$/;
const CLOSING_HASHES = /[ \t]+#+[ \t]*$/;
/** Unicode code points in `text` (surrogate pairs count once). */
function countCodePoints(text) {
	return [...text].length;
}
/** Unicode code points in `text` with every whitespace code point removed. */
function countNonWhitespaceChars(text) {
	let count = 0;
	for (const char of text) if (!WHITESPACE.test(char)) count += 1;
	return count;
}
/** UTF-8 encoded byte length of `text`, computed without any runtime API. */
function utf8ByteLength(text) {
	let bytes = 0;
	for (const char of text) {
		const code = char.codePointAt(0) ?? 0;
		if (code < 128) bytes += 1;
		else if (code < 2048) bytes += 2;
		else if (code < 65536) bytes += 3;
		else bytes += 4;
	}
	return bytes;
}
function openFence(line) {
	const match = FENCE_OPEN.exec(line);
	if (match === null) return null;
	const marker = match[1] ?? "";
	const info = match[2] ?? "";
	if (marker.length === 0) return null;
	const char = marker.charAt(0);
	if (char === "`" && info.includes("`")) return null;
	return {
		char,
		length: marker.length
	};
}
function closesFence(line, fence) {
	const match = FENCE_CLOSE.exec(line);
	if (match === null) return false;
	const marker = match[1] ?? "";
	return marker.length >= fence.length && marker.startsWith(fence.char);
}
function parseAtxHeading(line) {
	const match = ATX_HEADING.exec(line);
	if (match === null) return null;
	const hashes = match[1] ?? "";
	const raw = match[2] ?? "";
	return {
		level: hashes.length,
		title: raw.replace(CLOSING_HASHES, "").trim()
	};
}
/**
* Scan level-1 and level-2 ATX headings (inside fenced code blocks ignored).
* A section's body runs until the next such heading, so a level-3+ heading
* remains part of the body.
*/
function scanMarkdownSections(markdown) {
	const lines = markdown.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
	const headings = [];
	let fence = null;
	for (const [index, line] of lines.entries()) {
		if (fence !== null) {
			if (closesFence(line, fence)) fence = null;
			continue;
		}
		const opened = openFence(line);
		if (opened !== null) {
			fence = opened;
			continue;
		}
		const heading = parseAtxHeading(line);
		if (heading === null) continue;
		if (heading.level === 1 || heading.level === 2) headings.push({
			level: heading.level,
			heading: heading.title,
			line: index
		});
	}
	const sections = [];
	for (const [index, heading] of headings.entries()) {
		const next = headings[index + 1];
		const endLine = next === void 0 ? lines.length : next.line;
		const body = lines.slice(heading.line + 1, endLine).join("\n");
		sections.push({
			level: heading.level,
			heading: heading.heading,
			line: heading.line,
			body,
			bodyChars: countNonWhitespaceChars(body)
		});
	}
	return sections;
}
/** Find the first level-2 section whose heading matches case-insensitively. */
function findMarkdownSection(sections, heading) {
	const wanted = heading.trim().toLowerCase();
	for (const section of sections) if (section.level === 2 && section.heading.trim().toLowerCase() === wanted) return section;
	return null;
}
/**
* Evaluate one artifact gate's checks against an artifact's content.
*
* `minChars` is the whole-artifact non-whitespace code-point minimum;
* `requiredSections` measures each required level-2 section body. Reasons name
* the missing section and the actual/required counts.
*/
function checkArtifactContent(content, checks) {
	const reasons = [];
	const chars = countNonWhitespaceChars(content);
	const bytes = utf8ByteLength(content);
	if (checks.nonEmpty && chars === 0) reasons.push("Artifact is empty.");
	if (bytes > checks.maxBytes) reasons.push(`Artifact is ${bytes} bytes; the limit is ${checks.maxBytes} bytes.`);
	if (chars < checks.minChars) reasons.push(`Artifact has ${chars} non-whitespace characters; requires at least ${checks.minChars}.`);
	const sections = scanMarkdownSections(content);
	for (const required of checks.requiredSections) {
		const section = findMarkdownSection(sections, required.heading);
		if (section === null) {
			reasons.push(`Missing required section "${required.heading}": found 0 non-whitespace characters, requires at least ${required.minChars}.`);
			continue;
		}
		if (section.bodyChars < required.minChars) reasons.push(`Section "${required.heading}" has ${section.bodyChars} non-whitespace characters; requires at least ${required.minChars}.`);
	}
	return {
		ok: reasons.length === 0,
		reasons
	};
}
/** The exact string whose sha256 yields an artifact's identity hash. */
function artifactIdentityPayload(input) {
	return `${input.stageId}\n${input.name}\n${input.contentSha256}`;
}
/** `art-` followed by the first 32 hex characters of the identity hash. */
function artifactIdFromIdentityHash(identityHash) {
	return `art-${identityHash.slice(0, 32)}`;
}
// src/factory/artifacts/result-schema.ts
/**
* The per-attempt structured-output schema and the engine's own draft
* validation. Pure: the provider's `structured_output` tool enforces the schema
* from section 4.3 of the plan, and the engine revalidates the value here with
* the length / identity rules that the supported JSON-schema subset cannot say.
*/
const PRODUCER_STATUSES = [
	"completed",
	"needs_input",
	"blocked",
	"failed"
];
/** Bounds the schema subset cannot express; engine code enforces them. */
const MAX_RESULT_SUMMARY_CHARS = 4e3;
const MAX_RESULT_REASON_CHARS = 4e3;
/** UTF-8 bytes of the JSON serialization of the outputs array. */
const MAX_RESULT_CONTENT_BYTES = 262144;
/** The complete nested `plan` schema a plan-producing stage must return. */
const PLAN_RESULT_SCHEMA = {
	type: "object",
	additionalProperties: false,
	required: ["tasks", "roles"],
	properties: {
		tasks: {
			type: "array",
			items: {
				type: "object",
				additionalProperties: false,
				required: [
					"id",
					"title",
					"description",
					"dependsOn",
					"writeScope",
					"acceptance",
					"checks",
					"role"
				],
				properties: {
					id: { type: "string" },
					title: { type: "string" },
					description: { type: "string" },
					dependsOn: {
						type: "array",
						items: { type: "string" }
					},
					writeScope: {
						type: "array",
						items: { type: "string" }
					},
					acceptance: {
						type: "array",
						items: { type: "string" }
					},
					checks: {
						type: "array",
						items: { type: "string" }
					},
					role: { type: "string" },
					limits: {
						type: "object",
						additionalProperties: false,
						required: ["maxAttempts", "maxAttemptMs"],
						properties: {
							maxAttempts: { type: "number" },
							maxAttemptMs: { type: "number" }
						}
					}
				}
			}
		},
		roles: {
			type: "array",
			items: {
				type: "object",
				additionalProperties: false,
				required: [
					"id",
					"name",
					"description",
					"preset",
					"instructions",
					"capability"
				],
				properties: {
					id: { type: "string" },
					name: { type: "string" },
					description: { type: "string" },
					preset: { type: "string" },
					instructions: { type: "string" },
					capability: {
						type: "string",
						enum: ["workspace", "readOnly"]
					},
					defaultModel: { type: "string" }
				}
			}
		}
	}
};
/** Build the exact per-attempt schema (section 4.3), using only supported keywords. */
function buildResultSchema(identity) {
	const { runId, stage, attemptId } = identity;
	const review = stage.review;
	const base = {
		type: "object",
		additionalProperties: false,
		required: [
			"runId",
			"stageId",
			"attemptId",
			"producerStatus",
			"summary",
			"outputs"
		],
		properties: {
			runId: {
				type: "string",
				const: runId
			},
			stageId: {
				type: "string",
				const: stage.id
			},
			attemptId: {
				type: "string",
				const: attemptId
			},
			producerStatus: {
				type: "string",
				enum: [...PRODUCER_STATUSES]
			},
			summary: { type: "string" },
			outputs: {
				type: "array",
				items: {
					type: "object",
					additionalProperties: false,
					required: ["name", "content"],
					properties: {
						name: {
							type: "string",
							enum: stage.outputs.map((output) => output.name)
						},
						content: { type: "string" }
					}
				}
			},
			reason: { type: "string" }
		}
	};
	const planStage = stage.plan !== null && stage.plan !== void 0 && stage.plan.producesGraph === true;
	const reviewStage = review !== null && review !== void 0;
	if (!reviewStage && !planStage) return base;
	if (reviewStage && review !== void 0 && planStage) return {
		...base,
		required: [
			"runId",
			"stageId",
			"attemptId",
			"producerStatus",
			"summary",
			"outputs",
			"decision",
			"plan"
		],
		properties: {
			...base.properties,
			decision: {
				type: "string",
				enum: [...review.decisions]
			},
			plan: PLAN_RESULT_SCHEMA
		}
	};
	if (reviewStage && review !== void 0) return {
		...base,
		required: [
			"runId",
			"stageId",
			"attemptId",
			"producerStatus",
			"summary",
			"outputs",
			"decision"
		],
		properties: {
			...base.properties,
			decision: {
				type: "string",
				enum: [...review.decisions]
			}
		}
	};
	return {
		...base,
		required: [
			"runId",
			"stageId",
			"attemptId",
			"producerStatus",
			"summary",
			"outputs",
			"plan"
		],
		properties: {
			...base.properties,
			plan: PLAN_RESULT_SCHEMA
		}
	};
}
const RESULT_FIELDS = /* @__PURE__ */ new Set([
	"runId",
	"stageId",
	"attemptId",
	"producerStatus",
	"summary",
	"outputs",
	"reason",
	"decision",
	"plan"
]);
const OUTPUT_FIELDS = /* @__PURE__ */ new Set(["name", "content"]);
function isStructuredRecord(value) {
	return value !== null && Object.prototype.toString.call(value) === "[object Object]";
}
function isStringValue(value) {
	return Object.prototype.toString.call(value) === "[object String]";
}
function isStructuredArray(value) {
	return Array.isArray(value);
}
function readRequiredString(record, key, reasons) {
	const field = record[key];
	if (field === void 0) {
		reasons.push(`Result is missing required field "${key}".`);
		return null;
	}
	if (!isStringValue(field)) {
		reasons.push(`Result field "${key}" must be a string.`);
		return null;
	}
	return field;
}
function artifactGateFor(stage, name) {
	for (const gate of stage.gates) if (gate.type === "artifact" && gate.required === true && gate.artifact === name) return gate;
	return null;
}
/**
* Validate an untrusted structured result against the schema, the attempt
* identity, the stage contract, summary/reason bounds, completed-output
* completeness, per-output gate byte limits, and the total serialized-content
* cap. Every problem is returned as a reason; a malformed draft yields
* `ok: false` with `draft: null`.
*/
function validateResultDraft(value, identity) {
	if (value === void 0) return {
		ok: false,
		reasons: ["Missing structured result."],
		draft: null
	};
	if (!isStructuredRecord(value)) return {
		ok: false,
		reasons: ["Result must be a JSON object."],
		draft: null
	};
	const reasons = [];
	for (const key of Object.keys(value)) if (!RESULT_FIELDS.has(key)) reasons.push(`Result has unknown field "${key}".`);
	const runId = readRequiredString(value, "runId", reasons);
	const stageId = readRequiredString(value, "stageId", reasons);
	const attemptId = readRequiredString(value, "attemptId", reasons);
	if (runId !== null && runId !== identity.runId) reasons.push(`Result runId "${runId}" does not match the expected run "${identity.runId}".`);
	if (stageId !== null && stageId !== identity.stage.id) reasons.push(`Result stageId "${stageId}" does not match the expected stage "${identity.stage.id}".`);
	if (attemptId !== null && attemptId !== identity.attemptId) reasons.push(`Result attemptId "${attemptId}" does not match the expected attempt "${identity.attemptId}".`);
	const statusField = value["producerStatus"];
	let producerStatus = null;
	if (statusField === void 0) reasons.push("Result is missing required field \"producerStatus\".");
	else if (!isStringValue(statusField)) reasons.push("Result field \"producerStatus\" must be a string.");
	else {
		const matched = PRODUCER_STATUSES.find((status) => status === statusField);
		if (matched === void 0) reasons.push(`Result producerStatus "${statusField}" must be one of ${PRODUCER_STATUSES.join(", ")}.`);
		else producerStatus = matched;
	}
	const summary = readRequiredString(value, "summary", reasons);
	if (summary !== null) {
		const summaryChars = countCodePoints(summary);
		if (summaryChars < 1 || summaryChars > 4e3) reasons.push(`Result summary must be 1..${MAX_RESULT_SUMMARY_CHARS} characters; found ${summaryChars}.`);
	}
	const reasonField = value["reason"];
	let reason = null;
	if (reasonField !== void 0) {
		if (isStringValue(reasonField)) reason = reasonField;
		else reasons.push("Result field \"reason\" must be a string.");
	}
	const decisionField = value["decision"];
	let decision = null;
	const review = identity.stage.review;
	if (review === null || review === void 0) {
		if (decisionField !== void 0) reasons.push("Result field \"decision\" is only allowed for a review stage.");
	} else if (decisionField === void 0) reasons.push("Result is missing required field \"decision\" for a review stage.");
	else if (!isStringValue(decisionField)) reasons.push("Result field \"decision\" must be a string.");
	else {
		const matched = review.decisions.find((candidate) => candidate === decisionField);
		if (matched === void 0) reasons.push(`Result decision "${decisionField}" must be one of ${review.decisions.join(", ")}.`);
		else decision = matched;
	}
	const planField = value["plan"];
	const planStage = identity.stage.plan !== null && identity.stage.plan !== void 0 && identity.stage.plan.producesGraph === true;
	let plan;
	if (!planStage) {
		if (planField !== void 0) reasons.push("Result field \"plan\" is only allowed for a plan stage.");
	} else if (planField === void 0) {
		if (producerStatus === "completed") reasons.push("Result is missing required field \"plan\" for a plan stage.");
	} else if (!isStructuredRecord(planField)) reasons.push("Result field \"plan\" must be an object.");
	else plan = planField;
	if (producerStatus !== null && producerStatus !== "completed") {
		if (reasonField === void 0) reasons.push(`Result reason is required when producerStatus is "${producerStatus}".`);
	}
	if (reason !== null) {
		const reasonChars = countCodePoints(reason);
		if (reasonChars < 1 || reasonChars > 4e3) reasons.push(`Result reason must be 1..${MAX_RESULT_REASON_CHARS} characters; found ${reasonChars}.`);
	}
	const declaredNames = new Set(identity.stage.outputs.map((output) => output.name));
	const outputsField = value["outputs"];
	const outputs = [];
	let outputsParsed = outputsField !== void 0 && isStructuredArray(outputsField);
	if (outputsField === void 0) reasons.push("Result is missing required field \"outputs\".");
	else if (!isStructuredArray(outputsField)) reasons.push("Result field \"outputs\" must be an array.");
	else for (const [index, item] of outputsField.entries()) {
		const itemPath = `Result output at index ${index}`;
		if (!isStructuredRecord(item)) {
			reasons.push(`${itemPath} must be an object.`);
			outputsParsed = false;
			continue;
		}
		for (const key of Object.keys(item)) if (!OUTPUT_FIELDS.has(key)) reasons.push(`${itemPath} has unknown field "${key}".`);
		const nameField = item["name"];
		const contentField = item["content"];
		let name = null;
		let content = null;
		if (nameField === void 0) reasons.push(`${itemPath} is missing required field "name".`);
		else if (!isStringValue(nameField)) reasons.push(`${itemPath} field "name" must be a string.`);
		else if (!declaredNames.has(nameField)) reasons.push(`${itemPath} has unknown output name "${nameField}".`);
		else name = nameField;
		if (contentField === void 0) reasons.push(`${itemPath} is missing required field "content".`);
		else if (!isStringValue(contentField)) reasons.push(`${itemPath} field "content" must be a string.`);
		else content = contentField;
		if (name === null || content === null) {
			outputsParsed = false;
			continue;
		}
		outputs.push({
			name,
			content
		});
	}
	if (outputsParsed) {
		const serializedBytes = utf8ByteLength(JSON.stringify(outputs));
		if (serializedBytes > 262144) reasons.push(`Result outputs serialize to ${serializedBytes} bytes; the limit is ${MAX_RESULT_CONTENT_BYTES} bytes.`);
	}
	if (producerStatus === "completed" && outputsParsed) {
		const seen = /* @__PURE__ */ new Set();
		const duplicates = /* @__PURE__ */ new Set();
		for (const output of outputs) if (seen.has(output.name)) duplicates.add(output.name);
		else seen.add(output.name);
		for (const name of duplicates) reasons.push(`Result output "${name}" appears more than once.`);
		for (const declared of identity.stage.outputs) if (!seen.has(declared.name)) reasons.push(`Result is missing required output "${declared.name}".`);
		for (const output of outputs) {
			const gate = artifactGateFor(identity.stage, output.name);
			if (gate === null) {
				reasons.push(`Output "${output.name}" has no required artifact gate with a byte limit.`);
				continue;
			}
			const bytes = utf8ByteLength(output.content);
			if (bytes > gate.checks.maxBytes) reasons.push(`Output "${output.name}" is ${bytes} bytes; the gate limit is ${gate.checks.maxBytes} bytes.`);
		}
	}
	if (reasons.length === 0) {
		if (runId !== null && stageId !== null && attemptId !== null && producerStatus !== null && summary !== null && outputsParsed) {
			const baseDraft = {
				runId,
				stageId,
				attemptId,
				producerStatus,
				summary,
				outputs,
				reason
			};
			const reviewable = review !== null && review !== void 0;
			if (!reviewable && plan === void 0) return {
				ok: true,
				reasons: [],
				draft: baseDraft
			};
			if (reviewable && plan === void 0) return {
				ok: true,
				reasons: [],
				draft: {
					...baseDraft,
					decision
				}
			};
			if (!reviewable) return {
				ok: true,
				reasons: [],
				draft: {
					...baseDraft,
					plan
				}
			};
			return {
				ok: true,
				reasons: [],
				draft: {
					...baseDraft,
					decision,
					plan
				}
			};
		}
		reasons.push("Result is incomplete.");
	}
	return {
		ok: false,
		reasons,
		draft: null
	};
}
// src/factory/execution/records.ts
/** True for an accepted artifact that is still current evidence. */
function isActiveArtifact(ref) {
	return ref.superseded !== true;
}
/** Feedback stored on a retry/repair attempt is bounded to this many characters. */
const MAX_FEEDBACK_CHARS = 8e3;
/**
* Active for conflict, polling, and cancellation purposes while queued,
* running, or waiting for a human plan decision.
*/
function isActiveRunState(state) {
	return state === "queued" || state === "running" || state === "awaiting_approval";
}
function isTerminalRunState(state) {
	return state === "completed" || state === "failed" || state === "cancelled";
}
// src/factory/execution/prompt.ts
/**
* Stage prompt builder (section 4.7 of the plan).
*
* Pure: builds the single text message an activation receives. It contains the
* role instructions, explicit identity, the work-item prompt, the accepted input
* artifacts (bounded), the required outputs and gate limits, the exact result
* schema, and either a curated retry context or bare repair feedback. It never
* includes a child transcript.
*/
/** The work-item prompt is bounded to this many Unicode code points. */
const MAX_RUN_PROMPT_CHARS = 16e3;
/** Each accepted input artifact is embedded up to this many UTF-8 bytes. */
const MAX_PROMPT_ARTIFACT_BYTES = 65536;
/** Repair feedback is bounded to this many Unicode code points. */
const MAX_PROMPT_FEEDBACK_CHARS = MAX_FEEDBACK_CHARS;
/** Aggregate prior-attempt evidence is bounded to this many Unicode code points. */
const MAX_PROMPT_RETRY_EVIDENCE_CHARS = 64e3;
/** Each attempt summary in the retry history is bounded to this many characters. */
const MAX_PROMPT_RETRY_ATTEMPT_SUMMARY_CHARS = 1200;
function truncateChars(text, maxChars) {
	const chars = [...text];
	if (chars.length <= maxChars) return text;
	return chars.slice(0, maxChars).join("");
}
function truncateBytes(text, maxBytes) {
	if (utf8ByteLength(text) <= maxBytes) return text;
	const parts = [];
	let bytes = 0;
	for (const char of text) {
		const charBytes = utf8ByteLength(char);
		if (bytes + charBytes > maxBytes) break;
		parts.push(char);
		bytes += charBytes;
	}
	return parts.join("");
}
function truncateWithMarker(text, maxChars, label) {
	const chars = [...text];
	if (chars.length <= maxChars) return text;
	return `${chars.slice(0, maxChars).join("")}\n\n[${label}: showing the first ${maxChars} of ${chars.length} characters.]`;
}
function formatInputs(inputs) {
	if (inputs.length === 0) return "No accepted input artifacts.";
	return inputs.map((input) => {
		const body = truncateBytes(input.content, MAX_PROMPT_ARTIFACT_BYTES);
		const note = utf8ByteLength(input.content) > 65536 ? `\n\n[This artifact is truncated for the prompt: showing the first ${MAX_PROMPT_ARTIFACT_BYTES} of ${input.ref.bytes} bytes. Inspect the artifact or run worktree for the remainder.]` : "";
		return `## ${input.ref.name} (sha256: ${input.ref.sha256}, ${input.ref.bytes} bytes)\n\n${body}${note}`;
	}).join("\n\n");
}
function formatRequiredOutputs(stage) {
	if (stage.outputs.length === 0) return "No required outputs are declared.";
	const blocks = [];
	for (const output of stage.outputs) {
		const lines = [
			`## ${output.name}`,
			"",
			`- Format: ${output.format}`,
			`- Required: yes`
		];
		const gate = stage.gates.find((candidate) => candidate.type === "artifact" && candidate.required === true && candidate.artifact === output.name);
		if (gate !== void 0 && gate.type === "artifact") {
			lines.push(`- Required gate: ${gate.id}`);
			if (gate.checks.nonEmpty) lines.push("- Must not be empty.");
			lines.push(`- Maximum UTF-8 bytes: ${gate.checks.maxBytes}`);
			lines.push(`- Minimum non-whitespace characters (whole artifact): ${gate.checks.minChars}`);
			if (gate.checks.requiredSections.length === 0) lines.push("- Required level-2 sections: none");
			else {
				lines.push("- Required level-2 sections (minimum non-whitespace characters in the section body):");
				for (const section of gate.checks.requiredSections) lines.push(`  - ${section.heading}: at least ${section.minChars}`);
			}
		}
		blocks.push(lines.join("\n"));
	}
	return blocks.join("\n\n");
}
function formatGates(stage) {
	if (stage.gates.length === 0) return "No gates are declared.";
	const lines = [];
	for (const gate of stage.gates) if (gate.type === "artifact") {
		const sections = gate.checks.requiredSections.length === 0 ? "none" : gate.checks.requiredSections.map((section) => `${section.heading} >= ${section.minChars}`).join(", ");
		lines.push(`- ${gate.id}: artifact gate over ${gate.artifact}; must not be empty; max ${gate.checks.maxBytes} bytes; min ${gate.checks.minChars} non-whitespace characters; required sections: ${sections}`);
	} else lines.push(`- ${gate.id}: command gate; argv ${JSON.stringify(gate.argv)}; timeout ${gate.timeoutMs} ms; max output ${gate.maxOutputBytes} bytes`);
	return lines.join("\n");
}
function formatStructuredResult(schema) {
	return [
		"Return exactly one JSON object as your entire final assistant message, matching this JSON schema exactly (no additional fields are allowed):",
		"",
		"```json",
		JSON.stringify(schema, null, 2),
		"```",
		"",
		"- Do not add prose before or after the JSON object and do not wrap it in a markdown code fence.",
		"- Use producerStatus \"completed\" only when every required output is complete and satisfies its gates; otherwise use \"needs_input\", \"blocked\", or \"failed\" and include a non-empty \"reason\".",
		"- For \"completed\", list every declared output exactly once in \"outputs\", each with its full Markdown content.",
		"- The engine revalidates this result; prose outside the JSON, chat messages, or stop reasons never complete the stage."
	].join("\n");
}
function formatAttemptSummary(attempt) {
	const summary = truncateWithMarker(attempt.summary ?? attempt.failureMessage ?? "No summary was recorded.", MAX_PROMPT_RETRY_ATTEMPT_SUMMARY_CHARS, "Attempt summary truncated");
	const codeIsState = attempt.failureCode === attempt.state || attempt.state === "needs_revision" && attempt.failureCode === "needs-revision";
	const code = attempt.failureCode !== null && !codeIsState ? ` (${attempt.failureCode})` : "";
	return `- ${attempt.stageId} #${attempt.number}: ${attempt.state}${code} — ${summary}`;
}
function formatTrigger(stage, trigger) {
	if (trigger === null) return "No failed earlier attempt is recorded for this retry. Use the previous attempts and worktree state below to reconstruct the current state.";
	const label = trigger.stageId === stage.id ? `Attempt ${trigger.number}` : `${trigger.stageName} (${trigger.stageId}) attempt ${trigger.number}`;
	const detail = truncateWithMarker((trigger.state === "needs_revision" ? trigger.summary ?? trigger.failureMessage : trigger.failureMessage ?? trigger.summary) ?? "No summary was recorded.", MAX_PROMPT_RETRY_ATTEMPT_SUMMARY_CHARS, "Trigger summary truncated");
	if (trigger.state === "needs_revision" || trigger.failureCode === "needs-revision") return `${label} requested revision (needs_revision): ${detail}`;
	if (trigger.failureCode !== null) return `${label} failed (${trigger.failureCode}): ${detail}`;
	return `${label} ended ${trigger.state}: ${detail}`;
}
function formatRetryHistory(context) {
	if (context.previousAttempts.length === 0) return "No earlier attempts are recorded.";
	const visible = context.previousAttempts.slice(-12);
	const omitted = context.previousAttempts.length - visible.length;
	const lines = visible.map(formatAttemptSummary);
	if (omitted > 0) lines.push(`${omitted} older attempt${omitted === 1 ? "" : "s"} omitted from this history because only the most recent 12 are shown.`);
	return lines.join("\n");
}
function formatRetryWorktree(worktree) {
	if (worktree === null) return "No run worktree state is recorded for this attempt. Previous work may be unavailable; do not assume the main working tree contains it.";
	const lines = [`- Branch: ${worktree.branch}`, `- Base commit: ${worktree.baseCommit}`];
	if (worktree.headCommit === null) lines.push("- Current HEAD: unknown (the run worktree HEAD could not be read)");
	else if (worktree.headCommit === worktree.baseCommit) lines.push(`- Current HEAD: ${worktree.headCommit} (no earlier attempt commit is recorded on this branch yet; uncommitted work may still exist)`);
	else lines.push(`- Current HEAD: ${worktree.headCommit} (contains work committed by earlier attempts)`);
	lines.push(`- Prior work is already in the worktree. Run \`git status --short\` and \`git log --oneline ${worktree.baseCommit}..HEAD\` before re-reading the specification; preserve working code and change only what the feedback requires.`);
	return lines.join("\n");
}
function formatAttemptContext(stage, attempt, context) {
	const feedback = context.immediateFeedback === null || context.immediateFeedback.length === 0 ? "No explicit feedback was recorded for this retry. Re-read the specification and inspect the worktree." : truncateChars(context.immediateFeedback, MAX_PROMPT_FEEDBACK_CHARS);
	const sections = [
		"# Attempt context",
		"",
		`This is attempt ${attempt.number} of ${stage.retry.maxAttempts} for ${stage.name} (${stage.id}).`,
		"",
		"## Why this attempt is running",
		"",
		formatTrigger(stage, context.trigger),
		"",
		"## Previous attempts",
		"",
		formatRetryHistory(context),
		"",
		"## Worktree",
		"",
		formatRetryWorktree(context.worktree),
		"",
		"## Immediate feedback",
		"",
		feedback
	];
	if (context.notes.length > 0) sections.push("", "## Notes", "", context.notes.map((note) => `- ${note}`).join("\n"));
	return sections.join("\n");
}
function formatRetryEvidence(evidence) {
	if (evidence.length === 0) return "No prior accepted artifacts from earlier attempts are available for this retry.";
	let remaining = MAX_PROMPT_RETRY_EVIDENCE_CHARS;
	const blocks = [];
	for (const item of evidence) {
		const byteBounded = truncateBytes(item.content, MAX_PROMPT_ARTIFACT_BYTES);
		const byteTruncated = utf8ByteLength(item.content) > MAX_PROMPT_ARTIFACT_BYTES;
		const chars = [...byteBounded];
		const taken = Math.min(chars.length, remaining);
		const body = chars.slice(0, taken).join("");
		const budgetTruncated = taken < chars.length;
		const notes = [];
		remaining -= taken;
		if (byteTruncated) notes.push(`[This artifact is truncated for the prompt: showing the first ${MAX_PROMPT_ARTIFACT_BYTES} of ${item.ref.bytes} bytes. Inspect the artifact or run worktree for the remainder.]`);
		if (budgetTruncated) notes.push(taken === 0 ? `[This artifact is omitted because the ${MAX_PROMPT_RETRY_EVIDENCE_CHARS}-character prior-evidence budget is exhausted. Inspect the run artifacts or worktree for it.]` : `[This artifact is truncated because the ${MAX_PROMPT_RETRY_EVIDENCE_CHARS}-character prior-evidence budget allows only the first ${taken} of ${chars.length} characters. Inspect the run artifacts or worktree for the remainder.]`);
		const noteText = notes.length === 0 ? "" : `\n\n${notes.join("\n\n")}`;
		blocks.push(`## ${item.ref.name} (sha256: ${item.ref.sha256}, ${item.ref.bytes} bytes)\n\n${body}${noteText}`);
	}
	return blocks.join("\n\n");
}
function formatPriorEvidence(context) {
	return [
		"# Prior attempt evidence (context only)",
		"",
		"These artifacts are from earlier attempts and are superseded for gate purposes. They are included so you do not have to rediscover the work. They are NOT accepted inputs and cannot satisfy this stage's gates.",
		"",
		formatRetryEvidence(context.priorEvidence)
	].join("\n");
}
function formatRetryReminder(stage, attempt) {
	return [
		"# Retry reminder",
		"",
		`This is attempt ${attempt.number} for ${stage.name} (${stage.id}), not a first attempt. Read \`# Attempt context\` above before re-reading the specification.`,
		"",
		"The worktree may already contain prior work: inspect it first and preserve working code. `# Prior attempt evidence (context only)` is not accepted input and cannot satisfy any gate; only fresh outputs from this attempt count."
	].join("\n");
}
/**
* Build the complete stage prompt text. Every component is bounded:
* run prompt ≤ 16000 code points, each input artifact ≤ 65536 UTF-8 bytes,
* feedback ≤ 8000 code points, and retry evidence ≤ 64000 code points.
*/
function buildStagePrompt(input) {
	const { run, stage, attempt, role, inputs, retryContext } = input;
	const stageIndex = run.stages.findIndex((candidate) => candidate.id === stage.id);
	const position = stageIndex >= 0 ? stageIndex + 1 : 0;
	const schema = buildResultSchema({
		runId: run.id,
		stage,
		attemptId: attempt.id
	});
	const feedback = attempt.feedback === null ? null : truncateChars(attempt.feedback, MAX_PROMPT_FEEDBACK_CHARS);
	const sections = [];
	sections.push(role.instructions);
	sections.push([
		"# Run identity",
		"",
		`- Run id: ${run.id}`,
		`- Work item id: ${run.workItemId}`,
		`- Template: ${run.templateId} (version ${run.templateVersion})`,
		`- Stage: ${stage.name} (${stage.id}), stage ${position} of ${run.stages.length}`,
		`- Role: ${role.id}`,
		`- Attempt: ${attempt.number}`,
		`- Attempt id: ${attempt.id}`,
		`- Result identity constants: runId = ${JSON.stringify(run.id)}, stageId = ${JSON.stringify(stage.id)}, attemptId = ${JSON.stringify(attempt.id)}`,
		`- Stage description: ${stage.description}`
	].join("\n"));
	if (retryContext !== void 0) sections.push(formatAttemptContext(stage, attempt, retryContext));
	sections.push([
		"# Work item prompt",
		"",
		truncateChars(run.prompt, MAX_RUN_PROMPT_CHARS)
	].join("\n"));
	sections.push([
		"# Accepted input artifacts",
		"",
		formatInputs(inputs)
	].join("\n"));
	if (retryContext !== void 0) sections.push(formatPriorEvidence(retryContext));
	sections.push([
		"# Required outputs",
		"",
		formatRequiredOutputs(stage)
	].join("\n"));
	if (stage.plan !== null && stage.plan !== void 0 && stage.plan.producesGraph === true) sections.push(formatPlanGraphInstructions(run));
	sections.push([
		"# Declared gates",
		"",
		"Every required gate is evaluated by the engine after your result; a gate cannot be skipped.",
		"",
		formatGates(stage)
	].join("\n"));
	sections.push([
		"# Structured result",
		"",
		formatStructuredResult(schema)
	].join("\n"));
	if (retryContext === void 0 && feedback !== null && feedback.length > 0) sections.push([
		"# Repair feedback",
		"",
		feedback
	].join("\n"));
	if (retryContext !== void 0) sections.push(formatRetryReminder(stage, attempt));
	return `${sections.join("\n\n")}\n`;
}
/**
* Build the prompt for one task attempt. It carries the role profile, the task
* node contract, the approved role model, the task's base and dependency
* commits, and prior-attempt feedback. It is plain text: task children return a
* short summary rather than the stage result schema.
*/
function buildTaskPrompt(input) {
	const { run, stage, task, role, model, baseCommit, dependsOnCommits, feedback, inputs } = input;
	const sections = [
		[
			"# Agent role",
			"",
			`- Role: ${role.name} (${role.id})`,
			`- Preset: ${role.preset}`,
			`- Capability: ${role.capability}`,
			`- Selected model: ${model}`,
			"",
			role.instructions
		].join("\n"),
		[
			"# Run and task",
			"",
			`- Run: ${run.id}`,
			`- Stage: ${stage.id}`,
			`- Task: ${task.id} — ${task.title}`,
			`- Base commit: ${baseCommit}`,
			"",
			"# Work item prompt",
			"",
			truncateChars(run.prompt, MAX_RUN_PROMPT_CHARS)
		].join("\n"),
		[
			"# Task description",
			"",
			truncateChars(task.description, 8e3)
		].join("\n"),
		[
			"# Accepted planning artifacts",
			"",
			formatInputs(inputs)
		].join("\n")
	];
	const dependencies = task.dependsOn.map((dependency) => {
		const commit = dependsOnCommits[dependency];
		return commit === void 0 ? dependency : `${dependency} @ ${commit}`;
	});
	sections.push([
		"# Dependencies",
		"",
		dependencies.length === 0 ? "None." : dependencies.map((value) => `- ${value}`).join("\n")
	].join("\n"));
	sections.push([
		"# Acceptance criteria",
		"",
		task.acceptance.length === 0 ? "None declared." : task.acceptance.map((item) => `- ${item}`).join("\n")
	].join("\n"));
	sections.push([
		"# Write scope",
		"",
		task.writeScope.length === 0 ? "No files may be written by this task." : task.writeScope.map((pattern) => `- ${pattern}`).join("\n"),
		"",
		"The engine commits your worktree and rejects changes outside this scope or in protected gate/CI paths."
	].join("\n"));
	sections.push([
		"# Task checks",
		"",
		task.checks.length === 0 ? "The engine runs no task-specific verification before acceptance." : task.checks.map((id) => `- ${id}`).join("\n")
	].join("\n"));
	sections.push([
		"# Isolation and completion",
		"",
		`Your working directory is a fresh git worktree on task branch for this attempt, starting at ${baseCommit}.`,
		"Do not commit, amend, merge, rebase, push, or switch branches: the engine commits the worktree, enforces the write scope, runs the task checks, and merges the accepted commit.",
		"Another attempt of this task is a separate subagent with no shared conversation or memory.",
		"Finish by returning a short plain-text summary of what you changed and how it was verified. Do not return the stage result JSON."
	].join("\n"));
	if (feedback !== null && feedback.length > 0) sections.push([
		"# Feedback from the previous attempt",
		"",
		truncateChars(feedback, MAX_PROMPT_FEEDBACK_CHARS)
	].join("\n"));
	return `${sections.join("\n\n")}\n`;
}
/**
* Describe the structured `plan` field a plan stage must return. The host
* validates every rule again; this text lets the planner produce a valid graph
* on its first attempt.
*/
function formatPlanGraphInstructions(run) {
	const checkIds = (run.verification ?? []).map((command) => command.id);
	return [
		"# Plan graph (`plan` field)",
		"",
		"The structured result must include a `plan` object with exactly `tasks` and `roles`:",
		"",
		"```json",
		"{",
		"  \"tasks\": [",
		"    {",
		"      \"id\": \"t1\",",
		"      \"title\": \"Short task title\",",
		"      \"description\": \"Concrete implementation task\",",
		"      \"dependsOn\": [],",
		"      \"writeScope\": [\"repo/relative/glob/**\"],",
		"      \"acceptance\": [\"testable criterion\"],",
		"      \"checks\": [],",
		"      \"role\": \"role-id\",",
		"      \"limits\": { \"maxAttempts\": 3, \"maxAttemptMs\": 900000 }",
		"    }",
		"  ],",
		"  \"roles\": [",
		"    {",
		"      \"id\": \"role-id\",",
		"      \"name\": \"Agent Role Name\",",
		"      \"description\": \"What this role is responsible for\",",
		"      \"preset\": \"software-factory-implementer\",",
		"      \"instructions\": \"Role instructions for every task attempt\",",
		"      \"capability\": \"workspace\",",
		"      \"defaultModel\": \"provider/model\"",
		"    }",
		"  ]",
		"}",
		"```",
		"",
		"- `tasks` must be non-empty with unique ids; every `dependsOn` id must exist, no task may depend on itself, and the graph must be acyclic.",
		"- `plan.roles` are **Implement task roles only**. Do not copy the workflow template stage roles (planner, implementer, reviewer) into `plan.roles` unless a task is assigned to them. In Full, `reviewer` belongs to the Review stage and is not an implicit Implement task role.",
		"- Every task `role` must reference a role defined in `roles`. A role that no task uses is dropped from the graph, but you should normally declare only roles that tasks actually use.",
		"- `writeScope` must be an array of strings (a single string is accepted and normalized); use an empty array only for a read-only role task.",
		"- A write-capable role uses preset `software-factory-implementer` with capability `workspace` and must declare a non-empty writeScope on its tasks; a read-only role uses preset `software-factory-reviewer` with capability `readOnly` and may not declare a writeScope.",
		"- `writeScope` entries are repository-relative POSIX globs; tasks may not write `.factory/config.json` or CI workflow paths.",
		"- `checks` may reference only these snapshotted verification command ids: " + (checkIds.length === 0 ? "none are configured for this run." : `${checkIds.join(", ")}.`),
		"- `defaultModel` is optional; when present it must be a host `provider/model` route. The host default route is used otherwise."
	].join("\n");
}
// src/factory/execution/captain.ts
/**
* Captain-facing coordination messages for a run.
*
* The run's main session is the Captain (Lead) session. These messages let the
* engine keep that session visibly involved without giving it control: the
* engine still schedules stages, evaluates gates, and decides completion. The
* Captain reads accepted results and failure notices and replies with its
* coordination notes. Nothing the Captain says is read back as control state.
*/
const MAX_CAPTAIN_ARTIFACT_CHARS = 32e3;
function truncateCodePoints$1(text, maxChars) {
	const chars = [...text];
	if (chars.length <= maxChars) return text;
	return `${chars.slice(0, maxChars).join("")}\n[truncated at ${maxChars} characters]`;
}
function stageName(record, stageId) {
	return record.stages.find((stage) => stage.id === stageId)?.name ?? stageId;
}
function shortDigest(sha256) {
	return sha256.slice(0, 8);
}
function artifactBlock(artifact) {
	return [
		`--- ${artifact.name} (${artifact.bytes} bytes, sha256 ${shortDigest(artifact.sha256)}) ---`,
		truncateCodePoints$1(artifact.content, MAX_CAPTAIN_ARTIFACT_CHARS),
		`--- end ${artifact.name} ---`
	].join("\n");
}
/** The opening message that makes the run's main session an active Captain. */
function buildCaptainKickoff(record) {
	return [
		"You are the Captain (Lead) for this Software Factory run.",
		"",
		"The factory engine schedules the stages, enforces the gates, and records completion. Stage agents run as your subagents and produce the artifacts. You own intent, coordination, and final sign-off. Do not schedule stages or modify the workspace from this conversation; your replies are coordination notes, not control commands.",
		"",
		`Run: ${record.id}`,
		`Template: ${record.templateId}`,
		`Stages: ${record.stages.map((stage) => `${stage.name} (${stage.id})`).join(" → ")}`,
		"",
		"Work item request:",
		record.prompt,
		"",
		"The engine will send you accepted stage results and any failure that needs your attention. Review each message and reply with a concise coordination note."
	].join("\n");
}
/** A non-terminal attempt passed; the engine continues with the next stage. */
function buildCaptainStagePassed(record, attempt, artifacts) {
	const lines = [`[Software Factory] Run ${record.id}: stage "${stageName(record, attempt.stageId)}" passed on attempt ${attempt.number}.`];
	const summary = attempt.result?.summary.trim() ?? "";
	if (summary.length > 0) lines.push(`Stage summary: ${summary}`);
	for (const artifact of artifacts) lines.push("", artifactBlock(artifact));
	lines.push("", "The engine will continue with the next stage. Review this result and reply with a concise coordination note or approval.");
	return lines.join("\n");
}
/** A non-terminal attempt failed and the engine is retrying or blocking. */
function buildCaptainStageFailed(record, attempt) {
	const failure = attempt.failure;
	const code = failure?.code ?? "execution-failed";
	const message = failure?.message ?? "The attempt failed.";
	const tail = record.state === "running" ? "The engine is retrying under the stage retry policy. Reply with concise guidance if useful." : "The run is no longer running. Review the failure and reply with a concise coordination note.";
	return [
		`[Software Factory] Run ${record.id}: stage "${stageName(record, attempt.stageId)}" attempt ${attempt.number} failed (${code}).`,
		message,
		"",
		tail
	].join("\n");
}
/** The run reached a terminal or blocked state; this is the Captain's final notice. */
function buildCaptainFinal(record, finalArtifact) {
	const lines = [`[Software Factory] Run ${record.id} is ${record.state}.`];
	if (finalArtifact !== null) lines.push("", artifactBlock(finalArtifact));
	if (record.state === "completed") {
		const names = record.artifacts.map((artifact) => artifact.name).join(", ");
		lines.push("", `All stages passed. Accepted artifacts: ${names}.`, "Provide the final coordination sign-off for the user.");
	} else if (record.state === "blocked") lines.push("", record.blocked === null ? "The run is blocked." : `Blocked (${record.blocked.code}): ${record.blocked.message}`, "Reply with a concise coordination note for the user.");
	else if (record.state === "cancelled") lines.push("", "The run was cancelled.");
	else lines.push("", "The run ended without completing. Reply with a concise coordination note for the user.");
	return lines.join("\n");
}
// src/factory/execution/transitions.ts
/** Returned (not thrown) by a transition that refuses to produce a new record. */
var TransitionError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.name = "TransitionError";
		this.code = code;
	}
};
function isTransitionError(result) {
	return result instanceof TransitionError;
}
/**
* Record a GitHub delivery outcome on a completed run. Delivery failures are
* never code-run failures; the run stays completed and only its delivery state
* (and optional pull request) changes. A retry is another call of this
* transition with the same completed record.
*/
function recordRunDelivery(record, input) {
	if (record.state !== "completed") return new TransitionError("illegal-state", `recordRunDelivery requires a completed run, found "${record.state}".`);
	const message = input.message === void 0 || input.message === null ? null : truncateFeedback(input.message, "gate-failed");
	const delivery = {
		status: input.status,
		message,
		at: input.now
	};
	const githubBase = {
		...record.github,
		delivery
	};
	const github = input.pullRequest === void 0 ? githubBase : {
		...githubBase,
		pullRequest: input.pullRequest
	};
	return {
		...record,
		revision: record.revision + 1,
		github,
		events: appendEvents(record, input.now, [{
			type: "run.delivery",
			status: input.status,
			message
		}])
	};
}
function nextEvent(events, runId, at, body) {
	return {
		...body,
		seq: events.length + 1,
		at,
		runId
	};
}
function appendEvents(record, at, bodies) {
	const events = [...record.events];
	for (const body of bodies) events.push(nextEvent(events, record.id, at, body));
	return events;
}
function stageById(record, stageId) {
	return record.stages.find((stage) => stage.id === stageId) ?? null;
}
function attemptById(record, attemptId) {
	if (attemptId === null) return null;
	return record.attempts.find((attempt) => attempt.id === attemptId) ?? null;
}
function replaceAttempt(attempts, updated) {
	return attempts.map((attempt) => attempt.id === updated.id ? updated : attempt);
}
function stageStartedAt(record, stageId) {
	for (const attempt of record.attempts) if (attempt.stageId === stageId && attempt.startedAt !== null) return attempt.startedAt;
	return null;
}
function truncateFeedback(message, code) {
	const text = message.length > 0 ? message : code;
	const chars = [...text];
	if (chars.length <= 8e3) return text;
	return chars.slice(0, MAX_FEEDBACK_CHARS).join("");
}
function checkNewAttemptId(record, attemptId) {
	if (attemptId.length === 0) return new TransitionError("invalid-attempt-id", "A new attempt needs a non-empty id.");
	if (record.attempts.some((attempt) => attempt.id === attemptId)) return new TransitionError("duplicate-attempt-id", `Attempt id "${attemptId}" is already used in this run.`);
	return null;
}
function checkFencingToken(record, fencingToken) {
	if (!Number.isInteger(fencingToken) || fencingToken < record.nextFencingToken) return new TransitionError("stale-fencing-token", `Fencing token ${String(fencingToken)} is not ahead of the record's next token ${record.nextFencingToken}.`);
	return null;
}
function resolveInputs(stage, artifacts) {
	const refs = [];
	for (const name of stage.inputs) {
		const ref = artifacts.find((artifact) => artifact.name === name && isActiveArtifact(artifact));
		if (ref === void 0) return new TransitionError("input-missing", `Stage "${stage.id}" input "${name}" has no current accepted artifact.`);
		refs.push(ref);
	}
	return refs;
}
/**
* Supersede every still-current artifact produced at or after the repair
* target's stage so none can satisfy a later round. Artifacts from earlier
* stages (the planning documents) are the specification and stay current.
*/
function supersedeArtifactsFromStage(record, targetStageId) {
	const targetIndex = record.stages.findIndex((stage) => stage.id === targetStageId);
	return record.artifacts.map((artifact) => {
		if (artifact.superseded === true) return artifact;
		const artifactIndex = record.stages.findIndex((stage) => stage.id === artifact.stageId);
		if (artifactIndex !== -1 && artifactIndex < targetIndex) return artifact;
		return {
			...artifact,
			superseded: true
		};
	});
}
/**
* v3 stage wall clock: every attempt records the start of its stage cycle. A
* repair re-entry starts a fresh cycle; a retry inherits the failed attempt's
* cycle. v2 records keep the original first-start semantics.
*/
function attemptCycleStartedAt(record, attempt, now) {
	if (record.templateVersion < 3) return stageStartedAt(record, attempt.stageId) ?? now;
	return attempt.stageCycleStartedAt ?? attempt.startedAt ?? now;
}
function withCycleStart(record, attempt, cycleStartedAt) {
	if (record.templateVersion < 3) return attempt;
	return {
		...attempt,
		stageCycleStartedAt: cycleStartedAt
	};
}
/** The later of the persisted and newly observed activity anchors. */
function laterStageActivity(persisted, observed) {
	if (observed === null || observed === void 0) return persisted;
	if (persisted === null || persisted === void 0) return observed;
	return Math.max(persisted, observed);
}
/** True when the stage captures a git diff (the implement stage). */
function capturesGitDiff(stage) {
	return stage?.captures?.some((capture) => capture.kind === "git-diff") ?? false;
}
/**
* v3 evidence binding: the attempt may only pass while every accepted input is
* still current and tied to the implementation commit the run last produced.
*/
function checkEvidenceBinding(record, stage, attempt) {
	if (record.templateVersion < 3) return null;
	if (attempt.inputRefs.length === 0) return null;
	for (const input of attempt.inputRefs) {
		if (record.artifacts.find((artifact) => artifact.id === input.id && isActiveArtifact(artifact)) === void 0) return new TransitionError("stale-evidence", `Stage "${stage.id}" input "${input.name}" was superseded by a later repair round.`);
		if (input.commitId !== void 0 && record.headCommit != null && input.commitId !== record.headCommit) return new TransitionError("stale-evidence", `Stage "${stage.id}" input "${input.name}" was checked for commit ${input.commitId}, but the current implementation commit is ${record.headCommit}.`);
	}
	return null;
}
function classifyFailure(code) {
	switch (code) {
		case "producer-needs-input":
		case "producer-blocked": return "block-run";
		case "invalid-result":
		case "gate-failed":
		case "producer-failed": return "repair";
		case "execution-failed":
		case "execution-timeout":
		case "interrupted": return "transient";
		case "needs-revision":
		case "cancelled": return "invalid";
	}
}
/**
* Create a queued run record: revision 1, no attempts, `run.created`, lease
* `{ owner, epoch: 1 }`, and the template's stages/roles/completion copied in.
*/
function newRunRecord(input, template, ids, now, extras = {}) {
	const created = nextEvent([], ids.runId, now, { type: "run.created" });
	const v3 = template.version >= 3;
	const record = {
		workspaceId: input.workspaceId,
		workspacePath: input.workspacePath,
		id: ids.runId,
		number: input.number,
		workItemId: input.workItemId,
		prompt: input.prompt,
		templateId: template.id,
		templateVersion: template.version,
		approvalMode: extras.approvalMode ?? "auto",
		session: {
			mode: "new",
			mainSessionId: null
		},
		stages: template.stages,
		roles: template.roles,
		completion: template.completion,
		createdAt: now,
		state: "queued",
		revision: 1,
		startedAt: null,
		finishedAt: null,
		activeStageId: null,
		activeAttemptId: null,
		attempts: [],
		artifacts: [],
		events: [created],
		blocked: null,
		lease: {
			owner: ids.owner,
			epoch: 1
		},
		nextFencingToken: 1
	};
	if (!v3) return record;
	const base = {
		...record,
		worktree: extras.worktree ?? null,
		headCommit: null,
		verification: extras.verification ?? null,
		repairRounds: 0
	};
	let extended = extras.skipHooks === true ? {
		...base,
		skipHooks: true
	} : base;
	if (extras.delivery !== void 0) extended = {
		...extended,
		delivery: extras.delivery
	};
	if (extras.github !== void 0) extended = {
		...extended,
		github: extras.github
	};
	if (extras.agentModels !== void 0) extended = {
		...extended,
		agentModels: extras.agentModels
	};
	if (template.version !== 4) return extended;
	return {
		...extended,
		plan: null,
		tasks: [],
		taskAttempts: []
	};
}
/** queued → running: set the root session, activate the first stage, queue attempt 1. */
function beginExecution(record, input) {
	if (record.state !== "queued") return new TransitionError("illegal-state", `beginExecution requires a queued run, found "${record.state}".`);
	if (record.activeStageId !== null || record.activeAttemptId !== null) return new TransitionError("illegal-state", "A queued run must not have an active stage or attempt.");
	if (input.rootSessionId.length === 0) return new TransitionError("invalid-input", "beginExecution needs a root session id.");
	const stage = record.stages[0];
	if (stage === void 0) return new TransitionError("missing-stage", "The run has no stages.");
	const idError = checkNewAttemptId(record, input.attemptId);
	if (idError !== null) return idError;
	const tokenError = checkFencingToken(record, input.fencingToken);
	if (tokenError !== null) return tokenError;
	const attempt = withCycleStart(record, {
		id: input.attemptId,
		stageId: stage.id,
		number: 1,
		fencingToken: input.fencingToken,
		state: "queued",
		inputRefs: [],
		feedback: null,
		notBefore: input.now,
		createdAt: input.now,
		startedAt: null,
		deadlineAt: null,
		finishedAt: null,
		result: null,
		gateResults: [],
		failure: null
	}, input.now);
	return {
		...record,
		session: {
			mode: "new",
			mainSessionId: input.rootSessionId
		},
		state: "running",
		revision: record.revision + 1,
		startedAt: input.now,
		activeStageId: stage.id,
		activeAttemptId: input.attemptId,
		attempts: [...record.attempts, attempt],
		events: appendEvents(record, input.now, [{
			type: "run.started",
			rootSessionId: input.rootSessionId,
			stageId: stage.id,
			attemptId: input.attemptId
		}, {
			type: "attempt.queued",
			stageId: stage.id,
			attemptId: input.attemptId
		}]),
		nextFencingToken: input.fencingToken + 1
	};
}
/** queued → running for the active attempt; sets `deadlineAt` from both limits. */
function promoteAttempt(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `promoteAttempt requires a running run, found "${record.state}".`);
	if (record.activeAttemptId !== input.attemptId) return new TransitionError("illegal-state", `Attempt "${input.attemptId}" is not the active attempt of run "${record.id}".`);
	const attempt = attemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-attempt", `Attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "queued") return new TransitionError("illegal-state", `Attempt "${attempt.id}" is ${attempt.state}, not queued.`);
	if (input.now < attempt.notBefore) return new TransitionError("not-before", `Attempt "${attempt.id}" cannot run before ${attempt.notBefore} (now is ${input.now}).`);
	const stage = stageById(record, attempt.stageId);
	if (stage === null) return new TransitionError("missing-stage", `Stage "${attempt.stageId}" does not exist.`);
	const stageStart = attempt.stageActivityAt ?? attemptCycleStartedAt(record, attempt, input.now);
	const deadlineAt = Math.min(input.now + stage.limits.maxAttemptMs, stageStart + stage.limits.maxStageMs);
	const updated = {
		...attempt,
		state: "running",
		startedAt: input.now,
		deadlineAt
	};
	return {
		...record,
		revision: record.revision + 1,
		attempts: replaceAttempt(record.attempts, updated),
		events: appendEvents(record, input.now, [{
			type: "attempt.started",
			stageId: attempt.stageId,
			attemptId: attempt.id
		}])
	};
}
/**
* Record observable child-session activity for the active running attempt.
* Activity extends the attempt deadline and anchors the stage inactivity
* budget. It is not a stage outcome: no journal event is appended, and late
* activity for a settled or superseded attempt returns the record unchanged.
*/
function recordAttemptActivity(record, input) {
	if (record.state !== "running" || record.activeAttemptId !== input.attemptId) return record;
	const attempt = attemptById(record, input.attemptId);
	if (attempt === null || attempt.state !== "running") return record;
	const stage = stageById(record, attempt.stageId);
	if (stage === null) return record;
	const updated = {
		...attempt,
		stageActivityAt: input.now,
		deadlineAt: input.now + stage.limits.maxAttemptMs
	};
	return {
		...record,
		revision: record.revision + 1,
		attempts: replaceAttempt(record.attempts, updated)
	};
}
function checkGateResults(stage, gateResults) {
	const declared = new Map(stage.gates.map((gate) => [gate.id, gate]));
	const seen = /* @__PURE__ */ new Set();
	for (const result of gateResults) {
		const gate = declared.get(result.gateId);
		if (gate === void 0) return new TransitionError("gate-unknown", `Gate result "${result.gateId}" does not belong to stage "${stage.id}".`);
		if (seen.has(result.gateId)) return new TransitionError("gate-duplicate", `Gate "${result.gateId}" was evaluated more than once.`);
		seen.add(result.gateId);
		if (result.type !== gate.type) return new TransitionError("gate-type-mismatch", `Gate "${result.gateId}" is a ${gate.type} gate but its result is typed ${result.type}.`);
	}
	for (const gate of stage.gates) {
		if (gate.required !== true) continue;
		const result = gateResults.find((candidate) => candidate.gateId === gate.id);
		if (result === void 0) return new TransitionError("gate-missing", `Required gate "${gate.id}" has no result.`);
		if (result.status !== "pass") {
			const reasons = result.reasons.length > 0 ? result.reasons.join("; ") : "no reason given";
			return new TransitionError("gate-failed", `Required gate "${gate.id}" did not pass: ${reasons}.`);
		}
	}
	return null;
}
function checkPassArtifacts(stage, attempt, artifacts) {
	const declared = /* @__PURE__ */ new Map();
	for (const output of stage.outputs) declared.set(output.name, { format: output.format });
	for (const capture of stage.captures ?? []) declared.set(capture.name, { format: capture.format });
	const seen = /* @__PURE__ */ new Set();
	for (const artifact of artifacts) {
		const output = declared.get(artifact.name);
		if (output === void 0) return new TransitionError("artifact-unknown", `Artifact "${artifact.name}" is not a declared output of stage "${stage.id}".`);
		if (seen.has(artifact.name)) return new TransitionError("artifact-duplicate", `Output "${artifact.name}" was accepted more than once.`);
		seen.add(artifact.name);
		if (artifact.stageId !== stage.id || artifact.attemptId !== attempt.id) return new TransitionError("artifact-invalid", `Artifact "${artifact.name}" belongs to stage "${artifact.stageId}" attempt "${artifact.attemptId}", not this attempt.`);
		if (artifact.format !== output.format) return new TransitionError("artifact-invalid", `Artifact "${artifact.name}" has format "${artifact.format}", expected "${output.format}".`);
		if (artifact.superseded === true) return new TransitionError("artifact-invalid", `Artifact "${artifact.name}" is already superseded.`);
		const capture = (stage.captures ?? []).find((candidate) => candidate.name === artifact.name);
		if (capture !== void 0) {
			if (artifact.bytes <= 0) return new TransitionError("artifact-invalid", `Captured artifact "${artifact.name}" must not be empty.`);
			if (artifact.bytes > capture.maxBytes) return new TransitionError("artifact-invalid", `Captured artifact "${artifact.name}" is ${artifact.bytes} bytes; the limit is ${capture.maxBytes}.`);
		}
	}
	for (const output of stage.outputs) if (!seen.has(output.name)) return new TransitionError("artifact-missing", `Declared output "${output.name}" of stage "${stage.id}" has no accepted artifact.`);
	for (const capture of stage.captures ?? []) if (!seen.has(capture.name)) return new TransitionError("artifact-missing", `Captured artifact "${capture.name}" of stage "${stage.id}" has no accepted artifact.`);
	return null;
}
/**
* Record a passing attempt. Refuses unless the attempt is the active running
* attempt, every required gate has exactly one passing result, and exactly the
* declared outputs were accepted. Then queues the successor attempt or, at the
* final stage, verifies the completion artifact and completes the run.
*/
function recordAttemptPass(record, input) {
	if (record.activeAttemptId !== input.attemptId) return record;
	if (record.state !== "running") return new TransitionError("illegal-state", `recordAttemptPass requires a running run, found "${record.state}".`);
	const attempt = attemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-attempt", `Attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "running") return new TransitionError("illegal-state", `Attempt "${attempt.id}" is ${attempt.state}; only a running attempt can pass.`);
	if (input.result.producerStatus !== "completed") return new TransitionError("invalid-result", `recordAttemptPass requires producerStatus "completed", found "${String(input.result.producerStatus)}".`);
	const stage = stageById(record, attempt.stageId);
	if (stage === null) return new TransitionError("missing-stage", `Stage "${attempt.stageId}" does not exist.`);
	const gateError = checkGateResults(stage, input.gateResults);
	if (gateError !== null) return gateError;
	const artifactError = checkPassArtifacts(stage, attempt, input.artifacts);
	if (artifactError !== null) return artifactError;
	const evidenceError = checkEvidenceBinding(record, stage, attempt);
	if (evidenceError !== null) return evidenceError;
	const v3 = record.templateVersion >= 3;
	const nextHeadCommit = v3 && capturesGitDiff(stage) && input.commitId != null ? input.commitId : record.headCommit;
	const acceptedResult = {
		attemptId: attempt.id,
		producerStatus: "completed",
		summary: input.result.summary,
		outputs: input.artifacts,
		acceptedAt: input.now
	};
	const passedBase = {
		...attempt,
		state: "passed",
		finishedAt: input.now,
		result: acceptedResult,
		gateResults: input.gateResults,
		failure: null
	};
	const passedAttempt = v3 ? {
		...passedBase,
		commitId: input.commitId ?? record.headCommit ?? null
	} : passedBase;
	const attempts = replaceAttempt(record.attempts, passedAttempt);
	const artifacts = [...record.artifacts, ...input.artifacts];
	const gateEvents = input.gateResults.map((result) => ({
		type: "gate.evaluated",
		stageId: stage.id,
		attemptId: attempt.id,
		gateId: result.gateId,
		status: result.status
	}));
	const artifactEvents = input.artifacts.map((artifact) => ({
		type: "artifact.accepted",
		stageId: stage.id,
		attemptId: attempt.id,
		artifactId: artifact.id,
		name: artifact.name,
		sha256: artifact.sha256,
		bytes: artifact.bytes
	}));
	const passedEvents = [
		...gateEvents,
		...artifactEvents,
		{
			type: "attempt.passed",
			stageId: stage.id,
			attemptId: attempt.id
		}
	];
	const planStage = stage.plan !== null && stage.plan !== void 0 && stage.plan.producesGraph === true;
	let planState = null;
	const planEvents = [];
	if (planStage) {
		if (input.plan === void 0) return new TransitionError("invalid-plan", `Plan stage "${stage.id}" passed without a plan graph.`);
		if (stage.onPass === null || stageById(record, stage.onPass) === null) return new TransitionError("invalid-plan", `Plan stage "${stage.id}" has no executable successor stage.`);
		const revision = (record.plan?.revision ?? 0) + 1;
		if (revision > 3) return new TransitionError("invalid-plan", `Plan revision ${revision} exceeds the limit of 3.`);
		const human = record.approvalMode === "human";
		if (human && (input.plan.requestId === null || input.plan.requestId.length === 0)) return new TransitionError("invalid-plan", "Human-approved plans need an approval request id.");
		planState = {
			revision,
			graph: input.plan.graph,
			roleModels: input.plan.roleModels,
			planHash: input.plan.planHash,
			requestId: human ? input.plan.requestId : null,
			requestedAt: human ? input.now : null,
			approvedAt: human ? null : input.now,
			approvalSource: human ? null : "auto",
			decisions: record.plan?.decisions ?? [],
			spec: input.plan.spec
		};
		planEvents.push({
			type: "plan.submitted",
			planRevision: revision,
			planHash: input.plan.planHash
		});
		if (human) planEvents.push({
			type: "plan.approval_requested",
			requestId: input.plan.requestId ?? "",
			planRevision: revision,
			planHash: input.plan.planHash
		});
		else planEvents.push({
			type: "plan.decided",
			requestId: "auto",
			planRevision: revision,
			planHash: input.plan.planHash,
			outcome: "approve",
			actor: "auto"
		});
	} else if (input.plan !== void 0) return new TransitionError("invalid-plan", `Stage "${stage.id}" is not a plan stage but a plan graph was submitted.`);
	if (planState !== null && record.approvalMode === "human") return {
		...record,
		revision: record.revision + 1,
		state: "awaiting_approval",
		activeStageId: stage.id,
		activeAttemptId: null,
		attempts,
		artifacts,
		events: appendEvents(record, input.now, [...passedEvents, ...planEvents]),
		plan: planState,
		tasks: [],
		taskAttempts: []
	};
	const planExtras = planState === null ? {} : {
		plan: planState,
		tasks: initialTaskRecords(planState.graph),
		taskAttempts: []
	};
	if (stage.onPass === null) {
		if (stage.id !== record.completion.stageId) return new TransitionError("completion-invalid", `Stage "${stage.id}" has no successor but is not the completion stage "${record.completion.stageId}".`);
		const completionArtifact = input.artifacts.find((artifact) => artifact.name === record.completion.artifact);
		if (completionArtifact === void 0) return new TransitionError("completion-artifact-missing", `Stage "${stage.id}" did not accept the completion artifact "${record.completion.artifact}".`);
		const completed = {
			...record,
			revision: record.revision + 1,
			state: "completed",
			finishedAt: input.now,
			activeStageId: null,
			activeAttemptId: null,
			attempts,
			artifacts,
			events: appendEvents(record, input.now, [
				...passedEvents,
				...planEvents,
				{
					type: "run.completed",
					artifactId: completionArtifact.id
				}
			]),
			blocked: null,
			lease: null
		};
		return v3 ? {
			...completed,
			headCommit: nextHeadCommit ?? null
		} : completed;
	}
	const successor = stageById(record, stage.onPass);
	if (successor === null) return new TransitionError("successor-missing", `Stage "${stage.id}" continues to unknown stage "${stage.onPass}".`);
	if (record.templateVersion < 3 && record.attempts.some((candidate) => candidate.stageId === successor.id && candidate.state === "passed")) return new TransitionError("illegal-state", `Successor stage "${successor.id}" has already passed and is never rerun.`);
	const idError = checkNewAttemptId(record, input.nextAttemptId);
	if (idError !== null) return idError;
	const tokenError = checkFencingToken(record, input.fencingToken);
	if (tokenError !== null) return tokenError;
	const inputRefs = resolveInputs(successor, artifacts);
	if (inputRefs instanceof TransitionError) return inputRefs;
	const nextNumber = record.attempts.filter((candidate) => candidate.stageId === successor.id).length + 1;
	const nextAttempt = withCycleStart(record, {
		id: input.nextAttemptId,
		stageId: successor.id,
		number: nextNumber,
		fencingToken: input.fencingToken,
		state: "queued",
		inputRefs,
		feedback: null,
		notBefore: input.now,
		createdAt: input.now,
		startedAt: null,
		deadlineAt: null,
		finishedAt: null,
		result: null,
		gateResults: [],
		failure: null
	}, input.now);
	const withPlan = {
		...record,
		revision: record.revision + 1,
		activeStageId: successor.id,
		activeAttemptId: input.nextAttemptId,
		attempts: [...attempts, nextAttempt],
		artifacts,
		events: appendEvents(record, input.now, [
			...passedEvents,
			...planEvents,
			{
				type: "attempt.queued",
				stageId: successor.id,
				attemptId: input.nextAttemptId
			}
		]),
		nextFencingToken: input.fencingToken + 1,
		...planExtras
	};
	return v3 ? {
		...withPlan,
		headCommit: nextHeadCommit ?? null
	} : withPlan;
}
/**
* Record a review attempt whose structured decision is `needs_revision`.
*
* The review artifact and its gates must be valid and are accepted first, then
* every current artifact is superseded and the run returns to the stage's
* repair target with the bounded findings as feedback. The attempt is kept in
* the `needs_revision` state for the read model.
*/
function recordAttemptNeedsRevision(record, input) {
	if (record.activeAttemptId !== input.attemptId) return record;
	if (record.state !== "running") return new TransitionError("illegal-state", `recordAttemptNeedsRevision requires a running run, found "${record.state}".`);
	const attempt = attemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-attempt", `Attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "running") return new TransitionError("illegal-state", `Attempt "${attempt.id}" is ${attempt.state}; only a running attempt can request a revision.`);
	const stage = stageById(record, attempt.stageId);
	if (stage === null) return new TransitionError("missing-stage", `Stage "${attempt.stageId}" does not exist.`);
	if (stage.review === null || stage.review === void 0 || stage.repair === null || stage.repair === void 0) return new TransitionError("invalid-repair", `Stage "${stage.id}" has no review/repair contract for a needs_revision decision.`);
	const gateError = checkGateResults(stage, input.gateResults);
	if (gateError !== null) return gateError;
	const artifactError = checkPassArtifacts(stage, attempt, input.artifacts);
	if (artifactError !== null) return artifactError;
	const evidenceError = checkEvidenceBinding(record, stage, attempt);
	if (evidenceError !== null) return evidenceError;
	const acceptedResult = {
		attemptId: attempt.id,
		producerStatus: "completed",
		summary: input.result.summary,
		outputs: input.artifacts,
		acceptedAt: input.now
	};
	const revisedAttempt = {
		...attempt,
		state: "needs_revision",
		finishedAt: input.now,
		result: acceptedResult,
		gateResults: input.gateResults,
		failure: {
			code: "needs-revision",
			message: truncateFeedback(input.feedback, "needs-revision")
		},
		commitId: input.commitId ?? record.headCommit ?? null
	};
	const attempts = replaceAttempt(record.attempts, revisedAttempt);
	const artifacts = [...record.artifacts, ...input.artifacts];
	const events = [
		...input.gateResults.map((result) => ({
			type: "gate.evaluated",
			stageId: stage.id,
			attemptId: attempt.id,
			gateId: result.gateId,
			status: result.status
		})),
		...input.artifacts.map((artifact) => ({
			type: "artifact.accepted",
			stageId: stage.id,
			attemptId: attempt.id,
			artifactId: artifact.id,
			name: artifact.name,
			sha256: artifact.sha256,
			bytes: artifact.bytes
		})),
		{
			type: "attempt.needs_revision",
			stageId: stage.id,
			attemptId: attempt.id,
			targetStageId: stage.repair.targetStageId
		}
	];
	return routeRepair({
		...record,
		attempts,
		artifacts
	}, stage, attempts, events, input.feedback, input);
}
function blockAfterFailure(record, stageId, attempts, eventBodies, code, message, now) {
	return {
		...record,
		revision: record.revision + 1,
		state: "blocked",
		finishedAt: now,
		activeStageId: stageId,
		activeAttemptId: null,
		attempts,
		tasks: record.tasks === void 0 ? void 0 : blockedTaskRecords(record.tasks, now, message),
		taskAttempts: record.taskAttempts === void 0 ? void 0 : settledTaskAttempts(record.taskAttempts, now, message),
		events: appendEvents(record, now, [...eventBodies, {
			type: "run.blocked",
			code,
			message
		}]),
		blocked: {
			code,
			message
		},
		lease: null
	};
}
/**
* Route a rejected checks result or review `needs_revision` decision back to
* the repair target, superseding every current artifact so earlier evidence can
* never satisfy the next round. Exceeding the declared repair-round cap (or the
* target's own attempt cap) blocks the run with a typed code.
*/
function routeRepair(record, fromStage, attempts, leadingEvents, feedback, input) {
	const repair = fromStage.repair;
	if (repair === null || repair === void 0) return new TransitionError("invalid-repair", `Stage "${fromStage.id}" has no repair target.`);
	const rounds = record.repairRounds ?? 0;
	if (rounds >= repair.maxRounds) return blockAfterFailure(record, fromStage.id, attempts, leadingEvents, "repair-limit", `Stage "${fromStage.id}" reached its repair-round limit of ${repair.maxRounds}.`, input.now);
	const target = stageById(record, repair.targetStageId);
	if (target === null) return new TransitionError("missing-stage", `Stage "${fromStage.id}" repairs to unknown stage "${repair.targetStageId}".`);
	const targetAttempts = attempts.filter((attempt) => attempt.stageId === target.id);
	if (targetAttempts.length >= target.retry.maxAttempts) return blockAfterFailure(record, target.id, attempts, leadingEvents, "attempt-limit", `Repair target stage "${target.id}" reached its attempt limit of ${target.retry.maxAttempts}.`, input.now);
	const idError = checkNewAttemptId(record, input.nextAttemptId);
	if (idError !== null) return idError;
	const tokenError = checkFencingToken(record, input.fencingToken);
	if (tokenError !== null) return tokenError;
	const artifacts = supersedeArtifactsFromStage(record, target.id);
	const inputRefs = resolveInputs(target, artifacts);
	if (inputRefs instanceof TransitionError) return inputRefs;
	const nextAttempt = withCycleStart(record, {
		id: input.nextAttemptId,
		stageId: target.id,
		number: targetAttempts.length + 1,
		fencingToken: input.fencingToken,
		state: "queued",
		inputRefs,
		feedback: truncateFeedback(feedback, "gate-failed"),
		notBefore: input.now,
		createdAt: input.now,
		startedAt: null,
		deadlineAt: null,
		finishedAt: null,
		result: null,
		gateResults: [],
		failure: null
	}, input.now);
	const rearmed = target.graph === null || target.graph === void 0 ? record.tasks : rearmedTaskRecords(record, feedback);
	return {
		...record,
		revision: record.revision + 1,
		activeStageId: target.id,
		activeAttemptId: input.nextAttemptId,
		attempts: [...attempts, nextAttempt],
		tasks: rearmed,
		artifacts,
		repairRounds: rounds + 1,
		events: appendEvents(record, input.now, [...leadingEvents, {
			type: "attempt.queued",
			stageId: target.id,
			attemptId: input.nextAttemptId
		}]),
		nextFencingToken: input.fencingToken + 1
	};
}
function applyFailure(record, attempt, stage, failure, input, kind, leadingEvents) {
	const failedState = kind === "block-run" ? "blocked" : "failed";
	const stageActivityAt = laterStageActivity(attempt.stageActivityAt, input.stageActivityAt);
	const failedAttempt = {
		...attempt,
		state: failedState,
		finishedAt: input.now,
		failure
	};
	const attempts = replaceAttempt(record.attempts, stageActivityAt === void 0 ? failedAttempt : {
		...failedAttempt,
		stageActivityAt
	});
	if (kind === "block-run") return {
		...record,
		revision: record.revision + 1,
		state: "blocked",
		finishedAt: input.now,
		activeStageId: attempt.stageId,
		activeAttemptId: null,
		attempts,
		tasks: record.tasks === void 0 ? void 0 : blockedTaskRecords(record.tasks, input.now, failure.message),
		taskAttempts: record.taskAttempts === void 0 ? void 0 : settledTaskAttempts(record.taskAttempts, input.now, failure.message),
		events: appendEvents(record, input.now, [
			...leadingEvents,
			{
				type: "attempt.blocked",
				stageId: attempt.stageId,
				attemptId: attempt.id,
				code: failure.code,
				message: failure.message
			},
			{
				type: "run.blocked",
				code: failure.code,
				message: failure.message
			}
		]),
		blocked: {
			code: failure.code,
			message: failure.message
		},
		lease: null
	};
	const attemptEvents = [...leadingEvents, {
		type: "attempt.failed",
		stageId: attempt.stageId,
		attemptId: attempt.id,
		code: failure.code,
		message: failure.message
	}];
	if (kind === "repair" && stage.kind === "checks" && stage.repair !== null && stage.repair !== void 0) return routeRepair(record, stage, attempts, attemptEvents, failure.message, input);
	const attemptCount = record.attempts.filter((candidate) => candidate.stageId === stage.id).length;
	if (attemptCount >= stage.retry.maxAttempts) {
		if (stage.plan !== null && stage.plan !== void 0 && stage.plan.producesGraph === true) return blockAfterFailure(record, stage.id, attempts, attemptEvents, "plan-invalid", `Plan stage "${stage.id}" could not produce a valid task graph after ${attemptCount} attempt(s): ${truncateFeedback(failure.message, failure.code)}`, input.now);
		return blockAfterFailure(record, stage.id, attempts, attemptEvents, "attempt-limit", `Stage "${stage.id}" reached its attempt limit of ${stage.retry.maxAttempts}.`, input.now);
	}
	const stageStart = stageActivityAt ?? attemptCycleStartedAt(record, attempt, input.now);
	const stageDeadline = stageStart + stage.limits.maxStageMs;
	const backoff = kind === "transient" ? stage.retry.backoffMs[attempt.number - 1] ?? 0 : 0;
	const notBefore = input.now + backoff;
	if (notBefore >= stageDeadline) return blockAfterFailure(record, stage.id, attempts, attemptEvents, "stage-time-limit", `Stage "${stage.id}" would exceed its stage time limit of ${stage.limits.maxStageMs} ms.`, input.now);
	const idError = checkNewAttemptId(record, input.nextAttemptId);
	if (idError !== null) return idError;
	const tokenError = checkFencingToken(record, input.fencingToken);
	if (tokenError !== null) return tokenError;
	const inputRefs = resolveInputs(stage, record.artifacts);
	if (inputRefs instanceof TransitionError) return inputRefs;
	const nextAttempt = withCycleStart(record, {
		id: input.nextAttemptId,
		stageId: stage.id,
		number: attempt.number + 1,
		fencingToken: input.fencingToken,
		state: "queued",
		inputRefs,
		feedback: truncateFeedback(failure.message, failure.code),
		notBefore,
		createdAt: input.now,
		startedAt: null,
		deadlineAt: null,
		finishedAt: null,
		result: null,
		gateResults: [],
		failure: null,
		stageActivityAt: stageActivityAt ?? null
	}, stageStart);
	const graphRetry = stage.graph !== null && stage.graph !== void 0;
	const retryRecord = {
		...record,
		revision: record.revision + 1,
		activeStageId: stage.id,
		activeAttemptId: input.nextAttemptId,
		attempts: [...attempts, nextAttempt],
		events: appendEvents(record, input.now, [...attemptEvents, {
			type: "attempt.queued",
			stageId: stage.id,
			attemptId: input.nextAttemptId
		}]),
		nextFencingToken: input.fencingToken + 1
	};
	if (!graphRetry) return retryRecord;
	return {
		...retryRecord,
		tasks: resumedTaskRecords(record, failure.message),
		taskAttempts: record.taskAttempts === void 0 ? void 0 : settledTaskAttempts(record.taskAttempts, input.now, failure.message)
	};
}
/**
* Record a failed running attempt: marks it failed, applies the retry policy
* (repair, transient backoff, attempt cap, or stage wall clock), and queues the
* next attempt or blocks the run. `producer-needs-input` and `producer-blocked`
* block immediately.
*/
function recordAttemptFailure(record, input) {
	if (record.activeAttemptId !== input.attemptId) return record;
	if (record.state !== "running") return new TransitionError("illegal-state", `recordAttemptFailure requires a running run, found "${record.state}".`);
	const attempt = attemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-attempt", `Attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "running") return new TransitionError("illegal-state", `Attempt "${attempt.id}" is ${attempt.state}; only a running attempt can fail.`);
	const kind = classifyFailure(input.failure.code);
	if (kind === "invalid") return new TransitionError("invalid-failure", `Failure code "${input.failure.code}" cannot be recorded with recordAttemptFailure; use cancelRun.`);
	const stage = stageById(record, attempt.stageId);
	if (stage === null) return new TransitionError("missing-stage", `Stage "${attempt.stageId}" does not exist.`);
	return applyFailure(record, attempt, stage, input.failure, input, kind, []);
}
/**
* Recovery-only: a persisted running attempt becomes failed with `interrupted`
* and follows the normal retry policy. A queued attempt, or a run without a
* running active attempt, is returned unchanged for the scheduler.
*/
function interruptRunningAttempt(record, input) {
	if (record.state !== "running") return record;
	const attempt = attemptById(record, record.activeAttemptId);
	if (attempt === null || attempt.state !== "running") return record;
	const stage = stageById(record, attempt.stageId);
	if (stage === null) return new TransitionError("missing-stage", `Stage "${attempt.stageId}" does not exist.`);
	return applyFailure(record, attempt, stage, {
		code: "interrupted",
		message: "Attempt was interrupted by a host or plugin restart."
	}, input, "transient", [{
		type: "run.recovered",
		stageId: attempt.stageId,
		attemptId: attempt.id
	}]);
}
/**
* Block a queued or running run for a pre-attempt capability/root or invariant
* failure. Clears the active attempt pointer, keeps the active stage id, records
* `run.blocked`, and clears the lease. An active queued attempt is cancelled; an
* active running attempt fails as `interrupted`.
*/
function blockRun(record, input) {
	if (record.state !== "queued" && record.state !== "running" && record.state !== "awaiting_approval") return new TransitionError("illegal-state", `blockRun requires a queued, running, or awaiting_approval run, found "${record.state}".`);
	const active = attemptById(record, record.activeAttemptId);
	const leadingEvents = [];
	let attempts = record.attempts;
	if (active !== null && active.state === "running") {
		const failed = {
			...active,
			state: "failed",
			finishedAt: input.now,
			failure: {
				code: "interrupted",
				message: input.message
			}
		};
		attempts = replaceAttempt(attempts, failed);
		leadingEvents.push({
			type: "attempt.failed",
			stageId: active.stageId,
			attemptId: active.id,
			code: "interrupted",
			message: input.message
		});
	} else if (active !== null && active.state === "queued") {
		const cancelled = {
			...active,
			state: "cancelled",
			finishedAt: input.now,
			failure: {
				code: "cancelled",
				message: "Run blocked before the attempt started."
			}
		};
		attempts = replaceAttempt(attempts, cancelled);
		leadingEvents.push({
			type: "attempt.cancelled",
			stageId: active.stageId,
			attemptId: active.id
		});
	}
	return {
		...record,
		revision: record.revision + 1,
		state: "blocked",
		finishedAt: input.now,
		activeAttemptId: null,
		attempts,
		tasks: record.tasks === void 0 ? void 0 : blockedTaskRecords(record.tasks, input.now, input.message),
		taskAttempts: record.taskAttempts === void 0 ? void 0 : settledTaskAttempts(record.taskAttempts, input.now, input.message),
		events: appendEvents(record, input.now, [...leadingEvents, {
			type: "run.blocked",
			code: input.code,
			message: input.message
		}]),
		blocked: {
			code: input.code,
			message: input.message
		},
		lease: null
	};
}
/**
* Cancel a queued, running, or blocked run. A queued/running active attempt
* becomes cancelled; active pointers, the blocked reason, and the lease are
* cleared. Terminal runs are returned unchanged.
*/
function cancelRun$1(record, input) {
	if (record.state !== "queued" && record.state !== "running" && record.state !== "blocked" && record.state !== "awaiting_approval") return record;
	const active = attemptById(record, record.activeAttemptId);
	const leadingEvents = [];
	let attempts = record.attempts;
	if (active !== null && (active.state === "queued" || active.state === "running")) {
		const cancelled = {
			...active,
			state: "cancelled",
			finishedAt: input.now,
			failure: {
				code: "cancelled",
				message: "Run cancelled."
			}
		};
		attempts = replaceAttempt(attempts, cancelled);
		leadingEvents.push({
			type: "attempt.cancelled",
			stageId: active.stageId,
			attemptId: active.id
		});
	}
	const taskAttempts = (record.taskAttempts ?? []).map((attempt) => {
		if (attempt.state !== "queued" && attempt.state !== "running") return attempt;
		const startedAt = attempt.startedAt ?? attempt.createdAt;
		return {
			...attempt,
			state: "cancelled",
			finishedAt: input.now,
			failure: {
				code: "cancelled",
				message: "Run cancelled."
			},
			durationMs: Math.max(0, input.now - startedAt)
		};
	});
	const tasks = (record.tasks ?? []).map((task) => {
		if (task.state === "passed" && task.merge.state === "merged") return task;
		if (task.state === "cancelled") return task;
		return {
			...task,
			state: "cancelled",
			merge: {
				state: "none",
				commitId: task.merge.state === "merged" ? task.merge.commitId : null
			},
			finishedAt: input.now
		};
	});
	const plan = record.plan === null || record.plan === void 0 ? record.plan : {
		...record.plan,
		requestId: null,
		requestedAt: null
	};
	return {
		...record,
		revision: record.revision + 1,
		state: "cancelled",
		finishedAt: input.now,
		activeStageId: null,
		activeAttemptId: null,
		attempts,
		tasks: record.tasks === void 0 ? void 0 : tasks,
		taskAttempts: record.taskAttempts === void 0 ? void 0 : taskAttempts,
		plan,
		events: appendEvents(record, input.now, [...leadingEvents, { type: "run.cancelled" }]),
		blocked: null,
		lease: null
	};
}
/**
* Recovery lease takeover: replace an active (queued or running) run's lease
* with the next epoch for `owner` (`previous + 1`). Terminal and blocked runs
* keep their lease (`null`) and are returned unchanged. The revision and
* journal are untouched; callers that persist the lease alongside a recovery
* event add their own revision bump.
*/
function takeLease(record, input) {
	if (!isActiveRunState(record.state)) return record;
	return {
		...record,
		lease: {
			owner: input.owner,
			epoch: (record.lease?.epoch ?? 0) + 1
		}
	};
}
/**
* Pure classification of what the engine should do next. A queued run should be
* started; a running run with a queued active attempt either waits for
* `notBefore` or promotes it; anything else has no scheduled action.
*/
function nextScheduledAction(record, now) {
	if (record.state === "queued") return { type: "start-run" };
	if (record.state !== "running") return { type: "none" };
	const attempt = attemptById(record, record.activeAttemptId);
	if (attempt === null) return { type: "none" };
	if (attempt.state !== "queued") return { type: "none" };
	if (now < attempt.notBefore) return {
		type: "wait-until",
		at: attempt.notBefore
	};
	return {
		type: "promote-attempt",
		attemptId: attempt.id
	};
}
function initialTaskRecords(graph) {
	return graph.tasks.map((task) => ({
		id: task.id,
		state: "pending",
		attemptIds: [],
		acceptedAttemptId: null,
		acceptedCommitId: null,
		branch: null,
		worktree: null,
		baseCommit: null,
		dependsOnCommits: {},
		merge: {
			state: "none",
			commitId: null
		},
		feedback: null,
		attempts: 0,
		repairRounds: 0,
		startedAt: null,
		finishedAt: null
	}));
}
/**
* Re-arm a graph stage's task records so a repair runs implementation again.
* Prior attempts stay in history for evidence; every task returns to pending
* and carries the repair feedback into its next attempt prompt.
*/
function rearmedTaskRecords(record, feedback) {
	const graph = record.plan === null || record.plan === void 0 ? null : record.plan.graph;
	const previous = record.tasks ?? [];
	if (graph === null) return previous;
	return graph.tasks.map((task) => {
		const before = previous.find((candidate) => candidate.id === task.id);
		return {
			id: task.id,
			state: "pending",
			attemptIds: before?.attemptIds ?? [],
			acceptedAttemptId: null,
			acceptedCommitId: null,
			branch: null,
			worktree: null,
			baseCommit: null,
			dependsOnCommits: {},
			merge: {
				state: "none",
				commitId: null
			},
			feedback: truncateFeedback(feedback, "gate-failed"),
			attempts: before?.attempts ?? 0,
			repairRounds: (before?.repairRounds ?? 0) + 1,
			startedAt: null,
			finishedAt: null
		};
	});
}
/**
* Mark every non-final task terminal when its run blocks. Tasks that already
* passed and merged stay as evidence; a task that failed keeps its failure
* state. Sibling tasks that were pending, running, or merely passed (never
* merged) can no longer make progress, so they become blocked with their
* worktree/branch/merge evidence cleared.
*/
function blockedTaskRecords(tasks, now, message) {
	return tasks.map((task) => {
		if (task.state === "passed" && task.merge.state === "merged") return task;
		const terminal = task.state === "failed" || task.state === "blocked" || task.state === "cancelled";
		return {
			...task,
			state: terminal ? task.state : "blocked",
			merge: {
				state: "none",
				commitId: null
			},
			worktree: null,
			branch: null,
			feedback: task.feedback ?? message,
			finishedAt: task.finishedAt ?? now
		};
	});
}
/**
* Stop sibling task attempts in the same record update that blocks/cancels a
* run. Running/queued attempts become cancelled with a bounded duration and
* reason; settled attempts are left untouched.
*/
function settledTaskAttempts(attempts, now, message) {
	return attempts.map((attempt) => {
		if (attempt.state !== "queued" && attempt.state !== "running") return attempt;
		const startedAt = attempt.startedAt ?? attempt.createdAt;
		return {
			...attempt,
			state: "cancelled",
			finishedAt: now,
			failure: {
				code: "cancelled",
				message
			},
			durationMs: Math.max(0, now - startedAt)
		};
	});
}
/**
* Re-open the graph's unfinished tasks for a retried graph stage attempt.
* Completed (passed and merged) tasks stay done; everything else becomes
* pending with stale worktree/merge evidence cleared so the scheduler can pick
* it up again. Prior attempt history is preserved.
*/
function resumedTaskRecords(record, feedback) {
	return (record.tasks ?? []).map((task) => {
		if (task.state === "passed" && task.merge.state === "merged") return task;
		if (task.state === "passed") return task;
		return {
			...task,
			state: "pending",
			merge: {
				state: "none",
				commitId: null
			},
			worktree: null,
			branch: null,
			baseCommit: null,
			dependsOnCommits: {},
			feedback: task.feedback ?? truncateFeedback(feedback, "gate-failed"),
			startedAt: null,
			finishedAt: null
		};
	});
}
function replaceTaskRecord(tasks, updated) {
	return tasks.map((task) => task.id === updated.id ? updated : task);
}
function replaceTaskAttempt(attempts, updated) {
	return attempts.map((attempt) => attempt.id === updated.id ? updated : attempt);
}
function taskAttemptById(record, attemptId) {
	return (record.taskAttempts ?? []).find((attempt) => attempt.id === attemptId) ?? null;
}
function taskNodeFor(record, taskId) {
	return record.plan?.graph.tasks.find((task) => task.id === taskId) ?? null;
}
function graphStageFor(record) {
	if (record.activeStageId === null) return null;
	const stage = stageById(record, record.activeStageId);
	return stage !== null && stage.graph !== null && stage.graph !== void 0 ? stage : null;
}
function taskAttemptLimit(record, taskId) {
	const node = taskNodeFor(record, taskId);
	const stage = graphStageFor(record);
	if (node === null) return 0;
	return node.limits?.maxAttempts ?? stage?.graph?.maxAttempts ?? taskLimits(node).maxAttempts;
}
function taskAttemptMaxMs(record, taskId) {
	const node = taskNodeFor(record, taskId);
	const stage = graphStageFor(record);
	if (node === null) return stage?.graph?.maxAttemptMs ?? 9e5;
	return node.limits?.maxAttemptMs ?? stage?.graph?.maxAttemptMs ?? taskLimits(node).maxAttemptMs;
}
function taskCapMessage(record, taskId) {
	return `Task "${taskId}" reached its attempt limit of ${taskAttemptLimit(record, taskId)}.`;
}
function blockTaskRun(record, tasks, taskAttempts, code, message, now, leadingEvents) {
	const settledTasks = blockedTaskRecords(tasks, now, message);
	const settledAttempts = settledTaskAttempts(taskAttempts, now, message);
	return {
		...record,
		revision: record.revision + 1,
		state: "blocked",
		finishedAt: now,
		activeAttemptId: null,
		tasks: settledTasks,
		taskAttempts: settledAttempts,
		events: appendEvents(record, now, [...leadingEvents, {
			type: "run.blocked",
			code,
			message
		}]),
		blocked: {
			code,
			message
		},
		lease: null
	};
}
/**
* Record one human plan decision bound to the open request. Approve queues the
* Implement stage, request_changes re-runs the planner (bounded), reject
* cancels the run. A stale/duplicate/older-plan decision is refused.
*/
function recordPlanDecision(record, input) {
	if (record.state !== "awaiting_approval") return new TransitionError("illegal-state", `recordPlanDecision requires an awaiting_approval run, found "${record.state}".`);
	const plan = record.plan;
	if (plan === null || plan === void 0 || plan.requestId === null) return new TransitionError("stale-plan", "The run has no open plan approval request.");
	if (input.requestId !== plan.requestId || input.planRevision !== plan.revision || input.planHash !== plan.planHash) return new TransitionError("stale-plan", "The plan decision does not match the open request, revision, and plan hash.");
	const outcome = input.outcome;
	if (outcome !== "approve" && outcome !== "request_changes" && outcome !== "reject") return new TransitionError("invalid-input", `Unknown plan decision outcome "${String(outcome)}".`);
	const rawMessage = input.message ?? null;
	const trimmed = rawMessage === null ? "" : rawMessage.trim();
	if (outcome !== "approve" && trimmed.length === 0) return new TransitionError("invalid-input", `A "${outcome}" decision requires a non-empty message.`);
	const message = rawMessage === null || rawMessage.length === 0 ? void 0 : truncateFeedback(rawMessage, "gate-failed");
	const baseDecision = {
		requestId: input.requestId,
		runId: record.id,
		planRevision: plan.revision,
		planHash: plan.planHash,
		outcome,
		actor: "human",
		decidedAt: input.now
	};
	const decision = message === void 0 ? baseDecision : {
		...baseDecision,
		message
	};
	const decidedPlan = {
		...plan,
		requestId: null,
		requestedAt: null,
		decisions: [...plan.decisions, decision]
	};
	const decidedEvent = {
		type: "plan.decided",
		requestId: input.requestId,
		planRevision: plan.revision,
		planHash: plan.planHash,
		outcome,
		actor: "human"
	};
	if (outcome === "reject") return {
		...record,
		revision: record.revision + 1,
		state: "cancelled",
		finishedAt: input.now,
		activeStageId: null,
		activeAttemptId: null,
		plan: decidedPlan,
		lease: null,
		blocked: null,
		events: appendEvents(record, input.now, [decidedEvent, { type: "run.cancelled" }])
	};
	const fromStage = stageById(record, record.activeStageId ?? "");
	if (fromStage === null) return new TransitionError("missing-stage", "The awaiting run has no active planning stage.");
	if (outcome === "approve") {
		if (fromStage.onPass === null) return new TransitionError("invalid-plan", `Plan stage "${fromStage.id}" has no successor stage.`);
		const successor = stageById(record, fromStage.onPass);
		if (successor === null) return new TransitionError("successor-missing", `Stage "${fromStage.id}" continues to unknown stage "${fromStage.onPass}".`);
		const idError = checkNewAttemptId(record, input.nextAttemptId);
		if (idError !== null) return idError;
		const tokenError = checkFencingToken(record, input.fencingToken);
		if (tokenError !== null) return tokenError;
		const inputRefs = resolveInputs(successor, record.artifacts);
		if (inputRefs instanceof TransitionError) return inputRefs;
		const nextNumber = record.attempts.filter((candidate) => candidate.stageId === successor.id).length + 1;
		const nextAttempt = withCycleStart(record, {
			id: input.nextAttemptId,
			stageId: successor.id,
			number: nextNumber,
			fencingToken: input.fencingToken,
			state: "queued",
			inputRefs,
			feedback: null,
			notBefore: input.now,
			createdAt: input.now,
			startedAt: null,
			deadlineAt: null,
			finishedAt: null,
			result: null,
			gateResults: [],
			failure: null
		}, input.now);
		return {
			...record,
			revision: record.revision + 1,
			state: "running",
			activeStageId: successor.id,
			activeAttemptId: input.nextAttemptId,
			attempts: [...record.attempts, nextAttempt],
			plan: {
				...decidedPlan,
				approvedAt: input.now,
				approvalSource: "human"
			},
			tasks: record.tasks !== void 0 && record.tasks.length > 0 ? record.tasks : initialTaskRecords(plan.graph),
			taskAttempts: record.taskAttempts ?? [],
			events: appendEvents(record, input.now, [decidedEvent, {
				type: "attempt.queued",
				stageId: successor.id,
				attemptId: input.nextAttemptId
			}]),
			nextFencingToken: input.fencingToken + 1
		};
	}
	if (plan.revision >= 3) return {
		...blockAfterFailure(record, fromStage.id, record.attempts, [decidedEvent], "plan-revision-limit", `The plan reached its revision limit of 3; no further planner revision is allowed.`, input.now),
		plan: decidedPlan
	};
	const planAttempts = record.attempts.filter((candidate) => candidate.stageId === fromStage.id).length;
	if (planAttempts >= fromStage.retry.maxAttempts) return {
		...blockAfterFailure(record, fromStage.id, record.attempts, [decidedEvent], "attempt-limit", `Plan stage "${fromStage.id}" reached its attempt limit of ${fromStage.retry.maxAttempts}.`, input.now),
		plan: decidedPlan
	};
	const idError = checkNewAttemptId(record, input.nextAttemptId);
	if (idError !== null) return idError;
	const tokenError = checkFencingToken(record, input.fencingToken);
	if (tokenError !== null) return tokenError;
	const artifacts = supersedeArtifactsFromStage(record, fromStage.id);
	const inputRefs = resolveInputs(fromStage, artifacts);
	if (inputRefs instanceof TransitionError) return inputRefs;
	const nextAttempt = withCycleStart(record, {
		id: input.nextAttemptId,
		stageId: fromStage.id,
		number: planAttempts + 1,
		fencingToken: input.fencingToken,
		state: "queued",
		inputRefs,
		feedback: truncateFeedback(message ?? "Planner revision requested.", "gate-failed"),
		notBefore: input.now,
		createdAt: input.now,
		startedAt: null,
		deadlineAt: null,
		finishedAt: null,
		result: null,
		gateResults: [],
		failure: null
	}, input.now);
	return {
		...record,
		revision: record.revision + 1,
		state: "running",
		activeStageId: fromStage.id,
		activeAttemptId: input.nextAttemptId,
		attempts: [...record.attempts, nextAttempt],
		artifacts,
		plan: decidedPlan,
		events: appendEvents(record, input.now, [decidedEvent, {
			type: "attempt.queued",
			stageId: fromStage.id,
			attemptId: input.nextAttemptId
		}]),
		nextFencingToken: input.fencingToken + 1
	};
}
/**
* Update the pending plan's role→model mapping before approval. Only legal while
* awaiting approval and only for the open request, revision, and hash.
*/
function updatePlanRoleModels(record, input) {
	if (record.state !== "awaiting_approval") return new TransitionError("illegal-state", "Role models can only change while awaiting approval.");
	const plan = record.plan;
	if (plan === null || plan === void 0 || plan.requestId === null) return new TransitionError("stale-plan", "The run has no open plan approval request.");
	if (input.requestId !== plan.requestId || input.planRevision !== plan.revision || input.planHash !== plan.planHash) return new TransitionError("stale-plan", "The role-model update targets a stale plan revision.");
	if (input.nextPlanHash.length === 0) return new TransitionError("invalid-plan", "The updated plan needs a hash.");
	const roleIds = plan.graph.roles.map((role) => role.id).sort();
	const keys = Object.keys(input.roleModels).sort();
	if (roleIds.length !== keys.length || roleIds.some((id, index) => id !== keys[index])) return new TransitionError("invalid-plan", "Role-model selections must cover exactly the roles in the plan graph.");
	return {
		...record,
		revision: record.revision + 1,
		plan: {
			...plan,
			roleModels: { ...input.roleModels },
			planHash: input.nextPlanHash
		},
		events: appendEvents(record, input.now, [{
			type: "plan.models_changed",
			planRevision: plan.revision,
			planHash: input.nextPlanHash
		}])
	};
}
/** Reserve one ready task attempt: pending → running, with a fresh attempt id. */
function reserveTaskAttempt(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `reserveTaskAttempt requires a running run, found "${record.state}".`);
	const plan = record.plan;
	if (plan === null || plan === void 0 || plan.approvedAt === null) return new TransitionError("invalid-plan", "No approved plan is available for task dispatch.");
	const stage = graphStageFor(record);
	if (stage === null || stage.graph === null || stage.graph === void 0) return new TransitionError("illegal-state", "No active Implement stage can execute tasks.");
	const tasks = record.tasks ?? [];
	const task = tasks.find((candidate) => candidate.id === input.taskId);
	if (task === void 0) return new TransitionError("missing-task", `Task "${input.taskId}" does not exist.`);
	if (task.state !== "pending") return new TransitionError("task-not-ready", `Task "${input.taskId}" is ${task.state}, not pending.`);
	if (!readyTaskIds({
		graph: plan.graph,
		tasks: tasks.map((candidate) => ({
			id: candidate.id,
			state: candidate.state,
			merged: candidate.merge.state === "merged"
		})),
		capacity: stage.graph.maxConcurrency
	}).some((id) => id === input.taskId)) return new TransitionError("task-not-ready", `Task "${input.taskId}" is not ready (dependencies, overlapping scope, or capacity).`);
	const tokenError = checkFencingToken(record, input.fencingToken);
	if (tokenError !== null) return tokenError;
	if ((record.taskAttempts ?? []).some((attempt) => attempt.id === input.attemptId) || record.attempts.some((attempt) => attempt.id === input.attemptId)) return new TransitionError("duplicate-attempt-id", `Attempt id "${input.attemptId}" is already used in this run.`);
	const node = plan.graph.tasks.find((candidate) => candidate.id === input.taskId);
	if (node === void 0) return new TransitionError("missing-task", `Task "${input.taskId}" is missing from the plan graph.`);
	const model = plan.roleModels[node.role];
	if (model === void 0) return new TransitionError("invalid-plan", `Role "${node.role}" has no selected model.`);
	const baseCommit = record.headCommit ?? record.worktree?.baseCommit ?? null;
	if (baseCommit === null) return new TransitionError("invalid-plan", "No base commit is available for a task attempt.");
	const dependsOnCommits = {};
	for (const dependency of node.dependsOn) {
		const dependencyTask = tasks.find((candidate) => candidate.id === dependency);
		if (dependencyTask?.acceptedCommitId != null) dependsOnCommits[dependency] = dependencyTask.acceptedCommitId;
	}
	const attempt = {
		id: input.attemptId,
		taskId: input.taskId,
		number: task.attempts + 1,
		fencingToken: input.fencingToken,
		state: "queued",
		roleId: node.role,
		model,
		baseCommit,
		worktree: null,
		feedback: task.feedback,
		createdAt: input.now,
		startedAt: null,
		deadlineAt: null,
		finishedAt: null,
		summary: null,
		failure: null,
		gateResults: [],
		commitId: null,
		childSessionId: null,
		durationMs: 0,
		usage: null
	};
	const updatedTask = {
		...task,
		state: "running",
		attemptIds: [...task.attemptIds, input.attemptId],
		attempts: task.attempts + 1,
		baseCommit,
		dependsOnCommits,
		feedback: null,
		startedAt: task.startedAt ?? input.now,
		finishedAt: null
	};
	return {
		...record,
		revision: record.revision + 1,
		tasks: replaceTaskRecord(tasks, updatedTask),
		taskAttempts: [...record.taskAttempts ?? [], attempt],
		events: appendEvents(record, input.now, [{
			type: "task.dispatched",
			taskId: input.taskId,
			attemptId: input.attemptId,
			roleId: node.role,
			model
		}]),
		nextFencingToken: input.fencingToken + 1
	};
}
/** Mark a reserved task attempt running once its own worktree exists. */
function startTaskAttempt(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `startTaskAttempt requires a running run, found "${record.state}".`);
	const attempt = taskAttemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-task-attempt", `Task attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "queued") return new TransitionError("illegal-state", `Task attempt "${attempt.id}" is ${attempt.state}, not queued.`);
	const tasks = record.tasks ?? [];
	const task = tasks.find((candidate) => candidate.id === attempt.taskId);
	if (task === void 0) return new TransitionError("missing-task", `Task "${attempt.taskId}" does not exist.`);
	const updatedAttempt = {
		...attempt,
		state: "running",
		worktree: input.worktree,
		startedAt: input.now,
		deadlineAt: input.now + taskAttemptMaxMs(record, attempt.taskId),
		childSessionId: input.childSessionId ?? null
	};
	const updatedTask = {
		...task,
		state: "running",
		worktree: input.worktree,
		branch: input.branch
	};
	return {
		...record,
		revision: record.revision + 1,
		tasks: replaceTaskRecord(tasks, updatedTask),
		taskAttempts: replaceTaskAttempt(record.taskAttempts ?? [], updatedAttempt),
		events: appendEvents(record, input.now, [{
			type: "task.started",
			taskId: attempt.taskId,
			attemptId: attempt.id
		}])
	};
}
/** Record the fresh child session that executes one running task attempt. */
function attachTaskChild(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `attachTaskChild requires a running run, found "${record.state}".`);
	const attempt = taskAttemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-task-attempt", `Task attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "running") return new TransitionError("illegal-state", `Task attempt "${attempt.id}" is ${attempt.state}, not running.`);
	if (attempt.childSessionId !== null) return record;
	return {
		...record,
		revision: record.revision + 1,
		taskAttempts: replaceTaskAttempt(record.taskAttempts ?? [], {
			...attempt,
			childSessionId: input.childSessionId
		})
	};
}
/** Accept a task attempt: the task commit is ready for the integration queue. */
function passTaskAttempt(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `passTaskAttempt requires a running run, found "${record.state}".`);
	const attempt = taskAttemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-task-attempt", `Task attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "running") return new TransitionError("illegal-state", `Task attempt "${attempt.id}" is ${attempt.state}, not running.`);
	const tasks = record.tasks ?? [];
	const task = tasks.find((candidate) => candidate.id === attempt.taskId);
	if (task === void 0) return new TransitionError("missing-task", `Task "${attempt.taskId}" does not exist.`);
	if (input.commitId.length === 0) return new TransitionError("invalid-input", "An accepted task attempt needs a commit id.");
	const finishedAt = input.now;
	const startedAt = attempt.startedAt ?? attempt.createdAt;
	const updatedAttempt = {
		...attempt,
		state: "passed",
		finishedAt,
		summary: input.summary,
		gateResults: input.gateResults,
		failure: null,
		commitId: input.commitId,
		durationMs: Math.max(0, finishedAt - startedAt),
		usage: input.usage ?? attempt.usage ?? null
	};
	const updatedTask = {
		...task,
		state: "passed",
		acceptedAttemptId: attempt.id,
		acceptedCommitId: input.commitId,
		merge: {
			state: "pending",
			commitId: null
		},
		feedback: null,
		finishedAt
	};
	return {
		...record,
		revision: record.revision + 1,
		tasks: replaceTaskRecord(tasks, updatedTask),
		taskAttempts: replaceTaskAttempt(record.taskAttempts ?? [], updatedAttempt),
		events: appendEvents(record, input.now, [{
			type: "task.passed",
			taskId: task.id,
			attemptId: attempt.id,
			commitId: input.commitId
		}])
	};
}
/**
* Fail a task attempt. A retry returns the task to pending with feedback for a
* fresh subagent; the attempt cap (or an immediate producer block) blocks the
* run as needs-human.
*/
function failTaskAttempt(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `failTaskAttempt requires a running run, found "${record.state}".`);
	const attempt = taskAttemptById(record, input.attemptId);
	if (attempt === null) return new TransitionError("missing-task-attempt", `Task attempt "${input.attemptId}" does not exist.`);
	if (attempt.state !== "running" && attempt.state !== "queued") return new TransitionError("illegal-state", `Task attempt "${attempt.id}" is ${attempt.state}, not queued or running.`);
	const tasks = record.tasks ?? [];
	const task = tasks.find((candidate) => candidate.id === attempt.taskId);
	if (task === void 0) return new TransitionError("missing-task", `Task "${attempt.taskId}" does not exist.`);
	const code = input.failure.code;
	const message = truncateFeedback(input.failure.message, code);
	const startedAt = attempt.startedAt ?? attempt.createdAt;
	const updatedAttempt = {
		...attempt,
		state: "failed",
		finishedAt: input.now,
		failure: {
			code,
			message
		},
		durationMs: Math.max(0, input.now - startedAt),
		usage: input.usage ?? attempt.usage ?? null
	};
	const taskAttempts = replaceTaskAttempt(record.taskAttempts ?? [], updatedAttempt);
	const failedEvent = {
		type: "task.failed",
		taskId: task.id,
		attemptId: attempt.id,
		code,
		message
	};
	const immediateBlock = code === "producer-needs-input" || code === "producer-blocked";
	const exhausted = task.attempts >= taskAttemptLimit(record, task.id);
	if (immediateBlock || exhausted) return blockTaskRun(record, replaceTaskRecord(tasks, {
		...task,
		state: immediateBlock ? "blocked" : "failed",
		worktree: null,
		branch: null,
		feedback: message,
		finishedAt: input.now
	}), taskAttempts, immediateBlock ? code : "task-attempt-limit", immediateBlock ? message : taskCapMessage(record, task.id), input.now, [failedEvent]);
	const retryTask = {
		...task,
		state: "pending",
		worktree: null,
		branch: null,
		feedback: message
	};
	return {
		...record,
		revision: record.revision + 1,
		tasks: replaceTaskRecord(tasks, retryTask),
		taskAttempts,
		events: appendEvents(record, input.now, [failedEvent])
	};
}
/** Start integrating one passed task into the run's integration branch. */
function startTaskMerge(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `startTaskMerge requires a running run, found "${record.state}".`);
	const tasks = record.tasks ?? [];
	const task = tasks.find((candidate) => candidate.id === input.taskId);
	if (task === void 0) return new TransitionError("missing-task", `Task "${input.taskId}" does not exist.`);
	if (task.state !== "passed" || task.merge.state !== "pending") return new TransitionError("illegal-state", `Task "${input.taskId}" is not awaiting integration (state ${task.state}, merge ${task.merge.state}).`);
	if (tasks.some((candidate) => candidate.merge.state === "merging")) return new TransitionError("illegal-state", "An integration merge is already in progress.");
	return {
		...record,
		revision: record.revision + 1,
		tasks: replaceTaskRecord(tasks, {
			...task,
			merge: {
				state: "merging",
				commitId: null
			}
		})
	};
}
/** Finish integrating a task: advance the run's integration head. */
function completeTaskMerge(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `completeTaskMerge requires a running run, found "${record.state}".`);
	const tasks = record.tasks ?? [];
	const task = tasks.find((candidate) => candidate.id === input.taskId);
	if (task === void 0) return new TransitionError("missing-task", `Task "${input.taskId}" does not exist.`);
	if (task.merge.state !== "merging") return new TransitionError("illegal-state", `Task "${input.taskId}" is not merging.`);
	return {
		...record,
		revision: record.revision + 1,
		headCommit: input.mergedCommitId,
		tasks: replaceTaskRecord(tasks, {
			...task,
			merge: {
				state: "merged",
				commitId: input.mergedCommitId
			}
		}),
		events: appendEvents(record, input.now, [{
			type: "task.merged",
			taskId: task.id,
			commitId: input.mergedCommitId
		}])
	};
}
/**
* Integration failed (conflict or a failed combined retest). Repair inside the
* approved scope with a fresh attempt, or block when the task's attempt cap is
* reached. Dependents never started because the task is not merged yet.
*/
function failTaskMerge(record, input) {
	if (record.state !== "running") return new TransitionError("illegal-state", `failTaskMerge requires a running run, found "${record.state}".`);
	const tasks = record.tasks ?? [];
	const task = tasks.find((candidate) => candidate.id === input.taskId);
	if (task === void 0) return new TransitionError("missing-task", `Task "${input.taskId}" does not exist.`);
	if (task.merge.state !== "merging") return new TransitionError("illegal-state", `Task "${input.taskId}" is not merging.`);
	const message = truncateFeedback(input.message, "gate-failed");
	if (task.attempts >= taskAttemptLimit(record, task.id)) return blockTaskRun(record, replaceTaskRecord(tasks, {
		...task,
		state: "failed",
		merge: {
			state: "none",
			commitId: null
		},
		feedback: message,
		worktree: null,
		branch: null,
		finishedAt: input.now
	}), record.taskAttempts ?? [], input.code, `Task "${task.id}" integration failed and its attempt limit is reached: ${message}`, input.now, []);
	const retryTask = {
		...task,
		state: "pending",
		acceptedAttemptId: null,
		acceptedCommitId: null,
		merge: {
			state: "none",
			commitId: null
		},
		feedback: message,
		worktree: null,
		branch: null,
		repairRounds: task.repairRounds + 1,
		startedAt: null,
		finishedAt: null
	};
	return {
		...record,
		revision: record.revision + 1,
		tasks: replaceTaskRecord(tasks, retryTask),
		events: appendEvents(record, input.now, [{
			type: "task.invalidated",
			taskId: task.id,
			reason: message
		}])
	};
}
/**
* Recovery: interrupt every queued/running task attempt and re-arm the task for
* a fresh attempt. A merge in progress returns to pending. Exhausted tasks
* block the run instead of spinning.
*/
function interruptTaskAttempts(record, input) {
	if (record.state !== "running") return record;
	const tasks = record.tasks ?? [];
	const attempts = record.taskAttempts ?? [];
	if (tasks.length === 0 && attempts.length === 0) return record;
	const events = [];
	let changed = false;
	const nextAttempts = attempts.map((attempt) => {
		if (attempt.state !== "running" && attempt.state !== "queued") return attempt;
		changed = true;
		events.push({
			type: "task.failed",
			taskId: attempt.taskId,
			attemptId: attempt.id,
			code: "interrupted",
			message: "Task attempt was interrupted by a host or plugin restart."
		});
		const startedAt = attempt.startedAt ?? attempt.createdAt;
		return {
			...attempt,
			state: "failed",
			finishedAt: input.now,
			failure: {
				code: "interrupted",
				message: "Task attempt was interrupted by a host or plugin restart."
			},
			durationMs: Math.max(0, input.now - startedAt)
		};
	});
	let exhaustedTask = null;
	let nextTasks = tasks.map((task) => {
		if (task.state === "running") {
			changed = true;
			if (task.attempts >= taskAttemptLimit(record, task.id)) {
				exhaustedTask = task.id;
				return {
					...task,
					state: "failed",
					worktree: null,
					branch: null,
					finishedAt: input.now
				};
			}
			return {
				...task,
				state: "pending",
				worktree: null,
				branch: null
			};
		}
		if (task.merge.state === "merging") {
			changed = true;
			return {
				...task,
				merge: {
					state: "pending",
					commitId: null
				}
			};
		}
		return task;
	});
	if (!changed) return record;
	if (exhaustedTask !== null) return blockTaskRun(record, nextTasks, nextAttempts, "task-attempt-limit", taskCapMessage(record, exhaustedTask), input.now, events);
	return {
		...record,
		revision: record.revision + 1,
		tasks: nextTasks,
		taskAttempts: nextAttempts,
		events: appendEvents(record, input.now, events)
	};
}
// src/factory/execution/engine.ts
/**
* The execution engine (plan section 5).
*
* The engine is the only writer of run records. Every mutation of one run is
* serialized through that run's queue and committed with the revision the
* engine read; no queue is held while awaiting a model, a command, or a root
* creation. Result validation, gates, hashing, and blob storage run outside
* the run queue; only the final transition and its CAS write are serialized.
* Gates are always re-evaluated by the engine, a `completed` producer status
* never skips a gate, and no record field is ever mutated in place.
*/
const MAX_CAS_ATTEMPTS = 5;
const MAX_GATE_REASON_CHARS = 2e3;
const MAX_COMMAND_EXCERPT_CHARS = 1e3;
const MAX_GATE_EVIDENCE_CHARS = 8e3;
/** Prior evidence attached to retries, in the order the next attempt should read it. */
const RETRY_EVIDENCE_NAMES = [
	"review.md",
	"implementation.md",
	"test-report.md",
	"implement.diff"
];
/**
* The bound workspace's subdirectory relative to the repository root, in POSIX
* form. Host path separators are normalized only to compute this prefix; file
* identities from git are never rewritten.
*/
function worktreeSubdirectory(binding) {
	const normalize = (value) => value.replace(/\\/g, "/").replace(/\/+$/, "");
	const path = normalize(binding.path);
	const root = normalize(binding.workspaceRoot ?? binding.path);
	if (root === path) return "";
	if (root.startsWith(`${path}/`)) return root.slice(path.length + 1);
	return "";
}
/**
* Protected paths are workspace-relative; changed-file paths are repo-relative.
* Prefix them with the workspace subdirectory so a nested workspace still
* protects its `.factory` and CI paths.
*/
function workspaceProtectedPaths(binding, protectedPaths) {
	if (binding === null || binding === void 0) return protectedPaths;
	const prefix = worktreeSubdirectory(binding);
	if (prefix.length === 0) return protectedPaths;
	return protectedPaths.map((protectedPath) => `${prefix}/${protectedPath}`);
}
var EngineError = class extends Error {
	code;
	/** Set for field-specific `invalid-input` errors. */
	field;
	constructor(code, message, field = null) {
		super(message);
		this.name = "EngineError";
		this.code = code;
		this.field = field;
	}
};
function truncateCodePoints(text, maxChars) {
	const chars = [...text];
	if (chars.length <= maxChars) return text;
	return chars.slice(0, maxChars).join("");
}
function truncateUtf8Bytes(text, maxBytes) {
	if (utf8ByteLength(text) <= maxBytes) return text;
	const parts = [];
	let bytes = 0;
	for (const char of text) {
		const charBytes = utf8ByteLength(char);
		if (bytes + charBytes > maxBytes) break;
		parts.push(char);
		bytes += charBytes;
	}
	return parts.join("");
}
/**
* A capture's byte budget bounds the evidence stored for later stages, not
* whether the stage itself succeeded. Oversized captured content is truncated
* with a visible notice so readers know to inspect the commit/worktree for the
* complete change.
*/
function boundCapturedContent(name, content, commitId, maxBytes) {
	const bytes = utf8ByteLength(content);
	if (bytes <= maxBytes) return content;
	const notice = `[${name} truncated: the full change is ${bytes} bytes; the ${maxBytes}-byte evidence budget keeps the excerpt below. The complete change is in commit ${commitId}; inspect the worktree files for the rest.]\n\n`;
	const noticeBytes = utf8ByteLength(notice);
	if (noticeBytes >= maxBytes) return truncateUtf8Bytes(notice, maxBytes);
	return `${notice}${truncateUtf8Bytes(content, maxBytes - noticeBytes)}`;
}
/** Generated reports must fit the same artifact gate the stage has to pass. */
function reportByteBudget(stage, name) {
	for (const gate of stage.gates) if (gate.type === "artifact" && gate.artifact === name) return gate.checks.maxBytes;
	return 65536;
}
function boundReport(content, name, maxBytes) {
	const bytes = utf8ByteLength(content);
	if (bytes <= maxBytes) return content;
	const notice = `\n\n[${name} truncated: the generated report is ${bytes} bytes; the ${maxBytes}-byte artifact gate keeps only this excerpt. Reduce the number of tasks or commands, or shorten their titles or output.]`;
	const noticeBytes = utf8ByteLength(notice);
	if (noticeBytes >= maxBytes) return truncateUtf8Bytes(`[${name} truncated]\n`, maxBytes);
	return `${truncateUtf8Bytes(content, maxBytes - noticeBytes)}${notice}`;
}
const MAX_PR_TITLE_CHARS$1 = 120;
const MAX_PR_BODY_CHARS$1 = 6e4;
function pullRequestTitle(record) {
	const fromDelivery = record.delivery?.title?.trim();
	const firstPromptLine = record.prompt.split("\n").map((line) => line.trim()).find((line) => line.length > 0);
	return truncateCodePoints((fromDelivery !== void 0 && fromDelivery.length > 0 ? fromDelivery : firstPromptLine ?? `Software Factory run ${record.number}`).replace(/\s+/g, " "), MAX_PR_TITLE_CHARS$1);
}
function gateFailureMessage(failedGates) {
	const parts = [];
	for (const failed of failedGates) {
		const reasons = failed.reasons.length > 0 ? failed.reasons.join("; ") : "no reason given";
		parts.push(`Gate "${failed.gateId}" failed: ${reasons}`);
	}
	return truncateCodePoints(parts.join(" | "), MAX_FEEDBACK_CHARS);
}
function commandOutputExcerpt(result) {
	const stderr = result.stderr.trim();
	const stdout = result.stdout.trim();
	const source = stderr.length > 0 ? stderr : stdout;
	if (source.length === 0) return "";
	return ` Output: ${truncateCodePoints(source, MAX_COMMAND_EXCERPT_CHARS)}`;
}
function commandGateReasons(gate, result) {
	const prefix = `Command gate "${gate.id}"`;
	const excerpt = commandOutputExcerpt(result);
	let reason = null;
	if (result.spawnError !== void 0) reason = `${prefix} could not start: ${result.spawnError}.`;
	else if (result.timedOut) reason = `${prefix} timed out after ${gate.timeoutMs} ms.`;
	else if (result.signal !== null) reason = `${prefix} was terminated by signal ${result.signal}.`;
	else if (result.exitCode === null) reason = `${prefix} exited without a status.`;
	else if (result.exitCode !== 0) reason = `${prefix} exited with code ${result.exitCode}.`;
	if (reason === null) return [];
	return [truncateCodePoints(`${reason}${excerpt}`, MAX_GATE_REASON_CHARS)];
}
function commandEvidence(gate, cwd, result) {
	const parts = [
		`argv ${JSON.stringify(gate.argv)}`,
		`cwd ${cwd}`,
		`exitCode ${result.exitCode === null ? "null" : String(result.exitCode)}`,
		`signal ${result.signal === null ? "null" : result.signal}`,
		`timedOut ${result.timedOut ? "true" : "false"}`,
		`truncated ${result.truncated ? "true" : "false"}`
	];
	if (result.spawnError !== void 0) parts.push(`spawnError ${result.spawnError}`);
	parts.push(`stdout ${JSON.stringify(result.stdout)}`, `stderr ${JSON.stringify(result.stderr)}`);
	return truncateUtf8Bytes(parts.join("; "), gate.maxOutputBytes);
}
const REPORT_OUTPUT_EXCERPT_CHARS = 2e3;
function buildTestReport(record, stage, gates, results, passed) {
	const lines = [
		"# Test report",
		"",
		"## Summary",
		"",
		`- Run: ${record.id}`,
		`- Stage: ${stage.id}`,
		`- Implementation commit: ${record.headCommit ?? "none"}`,
		`- Commands: ${gates.length} (passed ${passed}, failed ${gates.length - passed})`,
		"",
		"## Commands"
	];
	for (const gate of gates) {
		const entry = results.get(gate.id);
		const result = entry?.result;
		const gateResult = entry?.gateResult;
		const output = result === void 0 ? "" : result.stderr.trim() || result.stdout.trim();
		lines.push("", `### ${gate.id}`, "", `- argv: ${JSON.stringify(gate.argv)}`, `- exitCode: ${result?.exitCode === null || result?.exitCode === void 0 ? "null" : String(result.exitCode)}`, `- signal: ${result?.signal ?? "null"}`, `- timedOut: ${result?.timedOut === true ? "true" : "false"}`, `- truncated: ${result?.truncated === true ? "true" : "false"}`, `- status: ${gateResult?.status ?? "fail"}`, "", "~~~~text", truncateCodePoints(output, REPORT_OUTPUT_EXCERPT_CHARS), "~~~~");
	}
	return boundReport(`${lines.join("\n")}\n`, "test-report.md", reportByteBudget(stage, "test-report.md"));
}
function buildDeliveryReport(record, stage) {
	const active = record.artifacts.filter(isActiveArtifact);
	const attemptsFor = (stageId) => record.attempts.filter((attempt) => attempt.stageId === stageId);
	const latestReview = attemptsFor("review").at(-1);
	const reviewOutcome = latestReview === void 0 ? "No independent review (Light has none by design)." : latestReview.state === "passed" ? "pass" : latestReview.state === "needs_revision" ? "needs_revision" : latestReview.state;
	const lines = [
		"# Delivery",
		"",
		"## Summary",
		"",
		`- Run: ${record.id}`,
		`- Template: ${record.templateId} (version ${record.templateVersion})`,
		`- Branch: ${record.worktree?.branch ?? "not recorded"}`,
		`- Base commit: ${record.worktree?.baseCommit ?? record.headCommit ?? "not recorded"}`,
		`- Implementation commit: ${record.headCommit ?? "not recorded"}`,
		`- Repair rounds: ${record.repairRounds ?? 0}`,
		`- Stage: ${stage.id}`,
		"",
		"## Verification",
		"",
		`- Review outcome: ${reviewOutcome}`
	];
	if (record.verification !== null && record.verification !== void 0) for (const command of record.verification) lines.push(`- Verification command ${command.id}: ${JSON.stringify(command.argv)}`);
	lines.push("", "## Artifacts", "");
	for (const artifact of active) lines.push(`- ${artifact.name}: sha256 ${artifact.sha256}, ${artifact.bytes} bytes`);
	return `${lines.join("\n")}\n`;
}
function buildTaskImplementationReport(record, plan, stage) {
	const lines = [
		"# Implementation",
		"",
		"## Summary",
		"",
		`- Run: ${record.id}`,
		`- Stage: ${stage.id}`,
		`- Plan revision: ${plan.revision}`,
		`- Plan hash: ${plan.planHash}`,
		`- Integration head: ${record.headCommit ?? "not recorded"}`,
		`- Tasks: ${plan.graph.tasks.length}`,
		"",
		"## Tasks"
	];
	const tasks = record.tasks ?? [];
	for (const node of plan.graph.tasks) {
		const task = tasks.find((candidate) => candidate.id === node.id);
		const role = plan.graph.roles.find((candidate) => candidate.id === node.role);
		const model = plan.roleModels[node.role] ?? "not recorded";
		const attempts = (record.taskAttempts ?? []).filter((attempt) => attempt.taskId === node.id);
		lines.push("", `### ${node.id} — ${node.title}`, "", `- Role: ${role?.name ?? node.role} (${node.role})`, `- Selected model: ${model}`, `- Attempts: ${attempts.length}`, `- Accepted attempt: ${task?.acceptedAttemptId ?? "none"}`, `- Accepted commit: ${task?.acceptedCommitId ?? "none"}`, `- Merged commit: ${task?.merge.commitId ?? "none"}`, `- Title: ${node.title}`);
		if (task?.feedback != null && task.feedback.length > 0) lines.push(`- Last failure feedback: ${truncateCodePoints(task.feedback, 500)}`);
	}
	return boundReport(`${lines.join("\n")}\n`, "implementation.md", reportByteBudget(stage, "implementation.md"));
}
/** A recovered record that takes a new lease epoch and appends `run.recovered`. */
function recoveredRecord(record, owner, now) {
	const leased = takeLease(record, { owner });
	const event = {
		type: "run.recovered",
		stageId: record.activeStageId,
		attemptId: null,
		seq: record.events.length + 1,
		at: now,
		runId: record.id
	};
	return {
		...leased,
		revision: record.revision + 1,
		events: [...record.events, event]
	};
}
var ExecutionEngine = class {
	ports;
	templates;
	diagnose;
	cache = /* @__PURE__ */ new Map();
	contexts = /* @__PURE__ */ new Map();
	activity = /* @__PURE__ */ new Map();
	controllers = /* @__PURE__ */ new Map();
	taskControllers = /* @__PURE__ */ new Map();
	runTaskControllers = /* @__PURE__ */ new Map();
	stageDeadlineCancels = /* @__PURE__ */ new Map();
	accepting = /* @__PURE__ */ new Set();
	liveRoots = /* @__PURE__ */ new Set();
	ownedRunIds = /* @__PURE__ */ new Set();
	recoveredRunIds = /* @__PURE__ */ new Set();
	finalizedRunIds = /* @__PURE__ */ new Set();
	inFlight = /* @__PURE__ */ new Set();
	idleWaiters = [];
	pendingTimers = 0;
	disposed = false;
	disposePromise = null;
	loaded = false;
	loading = null;
	startTail = Promise.resolve();
	constructor(options) {
		this.ports = options.ports;
		this.templates = options.templates ?? [LIGHT_TEMPLATE_V4, FULL_TEMPLATE_V4];
		this.diagnose = options.onDiagnostic ?? (() => void 0);
	}
	/** Validate and create a queued run, then drive it. Never creates a record on failure. */
	start(input) {
		return this.track(this.startInternal(input));
	}
	/**
	* Cancel a queued, running, or blocked run. `expectedRevision` is checked
	* against the current record before any write; terminal runs are returned
	* unchanged only when the revision still matches.
	*/
	cancel(input) {
		return this.track(this.cancelInternal(input));
	}
	/**
	* Record one human plan decision (approve / request changes / reject) bound
	* to the open request, revision, plan hash, and run revision.
	*/
	decidePlan(input) {
		return this.track(this.decidePlanInternal(input));
	}
	/** Update the pending plan's role→model mapping while awaiting approval. */
	setPlanRoleModels(input) {
		return this.track(this.setPlanRoleModelsInternal(input));
	}
	/** Host plan-role support (presets, model catalog, default route). */
	async planSupport() {
		const support = this.ports.agent.listPlanSupport;
		if (support === void 0) throw new EngineError("capability-unavailable", "The host does not expose plan-role support.");
		return support.call(this.ports.agent);
	}
	/** Validate requested workflow-role model keys against the live host catalog. */
	async validateStartRoleModels(roleModels) {
		if (roleModels === void 0) return;
		const entries = Object.entries(roleModels);
		if (entries.length === 0) return;
		const supportFunction = this.ports.agent.listPlanSupport;
		if (supportFunction === void 0) throw new EngineError("capability-unavailable", "Workflow role model selection needs the host model catalog.");
		let support;
		try {
			support = await supportFunction.call(this.ports.agent);
		} catch (error) {
			throw new EngineError("capability-unavailable", `The host model catalog could not be read: ${error instanceof Error ? error.message : String(error)}`);
		}
		const modelKeys = new Set(support.models.map((model) => `${model.provider}/${model.model}`));
		const allowedRoles = /* @__PURE__ */ new Set([
			"planner",
			"implementer",
			"reviewer"
		]);
		for (const [role, key] of entries) {
			if (!allowedRoles.has(role)) throw new EngineError("invalid-input", `Unknown workflow role "${role}".`, `roleModels.${role}`);
			if (!modelKeys.has(key)) throw new EngineError("invalid-input", `Model "${key}" for workflow role "${role}" is not in the host catalog.`, `roleModels.${role}`);
		}
	}
	/** Load persisted runs and recover every non-terminal queued/running run. */
	recover() {
		return this.track(this.recoverInternal());
	}
	/**
	* The single entry point for an attempt result. It returns `accepted` only
	* for the first acceptance that commits; duplicate and stale envelopes never
	* write, never bump the revision, and never change the cached record object.
	*/
	acceptExecutionResult(attemptId, envelope) {
		return this.track(this.acceptInternal(attemptId, envelope));
	}
	/** Resolve when no tracked engine work and no scheduled engine timer remain. */
	whenIdle() {
		if (this.inFlight.size === 0 && this.pendingTimers === 0) return Promise.resolve();
		return new Promise((resolve) => {
			this.idleWaiters.push(resolve);
		});
	}
	/**
	* Stop timers and activations and release live roots without writing terminal
	* state, so the next load recovers the same interruption.
	*/
	dispose() {
		if (this.disposePromise === null) this.disposePromise = this.disposeInternal();
		return this.disposePromise;
	}
	async get(runId) {
		await this.ensureLoaded();
		return this.cache.get(runId) ?? null;
	}
	async list(workspaceId) {
		await this.ensureLoaded();
		const all = [...this.cache.values()];
		return workspaceId === void 0 ? all : all.filter((record) => record.workspaceId === workspaceId);
	}
	/** Read one accepted artifact's exact bytes through the artifact port. */
	async readArtifact(ref) {
		return this.ports.artifacts.get(ref);
	}
	/** Resolve a workspace through the workspace port (used by read routes). */
	async resolveWorkspace(workspaceId) {
		return this.ports.workspaces.resolve(workspaceId);
	}
	/** GitHub availability (gh/auth/remote/branches) for one linked workspace. */
	async githubAvailability(workspaceId) {
		this.requireNonEmpty(workspaceId, "workspaceId");
		const github = this.ports.github;
		if (github === void 0) throw new EngineError("github-unavailable", "The host does not expose GitHub integration.");
		const workspace = await this.ports.workspaces.resolve(workspaceId);
		if (workspace === null) throw new EngineError("workspace-not-found", `Workspace "${workspaceId}" was not found.`);
		return github.availability(workspace.path);
	}
	/** Retry push/PR delivery for an already completed GitHub delivery run. */
	async retryDelivery(runId) {
		if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
		this.requireNonEmpty(runId, "runId");
		await this.ensureLoaded();
		const record = this.cache.get(runId);
		if (record === void 0) throw new EngineError("run-not-found", `Run "${runId}" was not found.`);
		if (record.state !== "completed" || record.delivery?.mode !== "github-pr") throw new EngineError("invalid-input", "Only a completed GitHub pull request run can retry delivery.");
		if (this.ports.github === void 0) throw new EngineError("github-unavailable", "The host does not expose GitHub integration.");
		await this.deliverGitHubRun(record);
		return this.cache.get(runId) ?? record;
	}
	async startInternal(input) {
		if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
		this.requireNonEmpty(input.workspaceId, "workspaceId");
		this.requireNonEmpty(input.workItemId, "workItemId");
		if (input.prompt.trim().length === 0) throw new EngineError("invalid-input", "prompt must be a non-empty string.", "prompt");
		const support = checkStartSupport({
			templateId: input.templateId,
			approvalMode: input.approvalMode,
			sessionMode: input.sessionMode
		});
		if (!support.ok) throw new EngineError(support.code, support.message);
		const template = this.templates.find((candidate) => candidate.id === input.templateId);
		if (template === void 0) throw new EngineError("unsupported-template", `Workflow template "${input.templateId}" is not configured in this engine.`);
		if (template.version === 2 && input.roleModels !== void 0) throw new EngineError("invalid-input", "Legacy Plan runs do not accept workflow role model selections.", "roleModels");
		await this.validateStartRoleModels(input.roleModels);
		const record = await this.withStartGate(async () => {
			if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
			const workspace = await this.ports.workspaces.resolve(input.workspaceId);
			if (workspace === null) throw new EngineError("workspace-not-found", `Workspace "${input.workspaceId}" was not found.`);
			await this.ensureLoaded();
			if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
			let highestNumber = 0;
			let activeConflict = false;
			for (const existing of this.cache.values()) {
				if (existing.workspaceId !== input.workspaceId) continue;
				if (existing.workItemId !== input.workItemId) continue;
				if (isActiveRunState(existing.state)) activeConflict = true;
				if (existing.number > highestNumber) highestNumber = existing.number;
			}
			if (activeConflict) throw new EngineError("active-run-conflict", `Work item "${input.workItemId}" already has an active run in workspace "${input.workspaceId}".`);
			const preparedGitHub = template.version === 2 ? {
				delivery: void 0,
				github: void 0
			} : await this.preflightGitHubStart(input, workspace.path);
			const runId = this.ports.ids.nextRunId();
			let worktree = null;
			let verification = null;
			let skipHooks = false;
			let createdTemplate = template;
			if (template.version !== 2) {
				const prepared = await this.prepareV3Start(template, workspace.path, runId);
				worktree = prepared.worktree;
				verification = prepared.verification;
				skipHooks = prepared.skipHooks === true;
				if (template.version === 4) createdTemplate = {
					...template,
					stages: prepared.stages
				};
				else createdTemplate = {
					...template,
					stages: prepared.stages
				};
			}
			const created = newRunRecord({
				workspaceId: input.workspaceId,
				workspacePath: workspace.path,
				number: highestNumber + 1,
				workItemId: input.workItemId,
				prompt: input.prompt
			}, createdTemplate, {
				runId,
				owner: this.ports.ids.owner()
			}, this.ports.clock.now(), {
				worktree,
				verification,
				skipHooks,
				agentModels: input.roleModels,
				delivery: preparedGitHub.delivery,
				approvalMode: input.approvalMode === "human" ? "human" : "auto"
			});
			try {
				await this.ports.records.create(created);
			} catch (error) {
				if (worktree !== null) await this.discardStartWorktree(worktree, workspace.path);
				throw new EngineError("storage-failed", `Run record "${created.id}" could not be created: ${error instanceof Error ? error.message : String(error)}`);
			}
			this.cache.set(created.id, created);
			this.ownedRunIds.add(created.id);
			return created;
		});
		if (!this.disposed) this.kick(record.id);
		return record;
	}
	/**
	* v3 start preflight: available write-capable child, a clean git repository,
	* a valid committed verification config, then one branch + worktree for the
	* run. Any failure throws a typed EngineError and leaves no new worktree.
	*/
	/**
	* Validate GitHub pull-request delivery before any worktree or snapshot is
	* created. Pull-request mode requires a clean, checked-out branch with a
	* detected remote.
	*/
	async preflightGitHubStart(input, workspacePath) {
		const requestedMode = input.delivery?.mode;
		if (requestedMode !== void 0 && requestedMode !== "local" && requestedMode !== "github-pr") throw new EngineError("invalid-input", `Delivery mode must be "local" or "github-pr", found "${requestedMode}".`, "delivery.mode");
		const mode = requestedMode === "github-pr" ? "github-pr" : "local";
		const needsGitHub = mode === "github-pr";
		const rawTitle = input.title?.trim();
		const title = rawTitle !== void 0 && rawTitle.length > 0 ? rawTitle : void 0;
		if (!needsGitHub) {
			if (requestedMode !== "local") return { delivery: void 0 };
			return { delivery: title === void 0 ? { mode: "local" } : {
				mode: "local",
				title
			} };
		}
		const github = this.ports.github;
		if (github === void 0) throw new EngineError("github-unavailable", "The host does not expose GitHub integration.");
		const worktreePort = this.ports.worktree;
		if (mode === "github-pr") {
			if (worktreePort === void 0) throw new EngineError("github-unavailable", "Pull request delivery needs git worktree support.");
			const git = await worktreePort.inspect(workspacePath);
			if (!git.isRepository || !git.clean || git.headCommit === null) throw new EngineError("github-preflight", "Pull request delivery requires a clean git workspace with a commit; commit or clean the working tree and try again.");
		}
		let availability;
		try {
			availability = await github.availability(workspacePath);
		} catch (error) {
			throw new EngineError("github-unavailable", `GitHub availability could not be read: ${error instanceof Error ? error.message : String(error)}`);
		}
		if (availability.repository === null) throw new EngineError("github-preflight", "No GitHub remote was detected for this workspace.");
		if (!availability.gh.installed) throw new EngineError("github-unavailable", availability.gh.message ?? "The gh CLI is not installed.");
		if (!availability.gh.authenticated) throw new EngineError("github-unavailable", availability.gh.message ?? "The gh CLI is not authenticated; run \"gh auth login\" and check again.");
		if (availability.branch === null) throw new EngineError("github-preflight", "Pull request delivery requires a checked-out branch, not a detached HEAD.");
		const baseBranch = input.delivery?.baseBranch?.trim() || availability.branch;
		if (baseBranch === null || baseBranch === void 0 || baseBranch.length === 0 || !availability.branches.includes(baseBranch)) throw new EngineError("github-preflight", `The pull request base branch "${baseBranch ?? ""}" is not available in this repository.`);
		const requestedRemote = input.delivery?.remote?.trim();
		if (requestedRemote !== void 0 && requestedRemote.length > 0 && requestedRemote !== availability.repository.remote) throw new EngineError("github-preflight", `Remote "${requestedRemote}" was not detected; the configured remote is "${availability.repository.remote}".`);
		const deliveryBase = {
			mode: "github-pr",
			draft: input.delivery?.draft === true,
			baseBranch,
			remote: availability.repository.remote
		};
		return { delivery: title === void 0 ? deliveryBase : {
			...deliveryBase,
			title
		} };
	}
	async prepareV3Start(template, workspacePath, runId) {
		const worktreePort = this.ports.worktree;
		const configPort = this.ports.config;
		if (worktreePort === void 0 || configPort === void 0) throw new EngineError("capability-unavailable", "Light and Full runs need git worktree and verification-config support from the host.");
		const capabilities = this.ports.agent.checkCapabilities();
		if (!capabilities.ok) throw new EngineError("capability-unavailable", capabilities.message);
		const writeCapabilities = this.ports.agent.checkWriteCapabilities?.();
		if (writeCapabilities !== void 0 && !writeCapabilities.ok) throw new EngineError("capability-unavailable", writeCapabilities.message);
		if (template.version === 4) {
			const modelCapabilities = this.ports.agent.checkModelCapabilities?.();
			if (modelCapabilities !== void 0 && !modelCapabilities.ok) throw new EngineError("capability-unavailable", modelCapabilities.message);
			const support = this.ports.agent.listPlanSupport;
			if (support === void 0) throw new EngineError("capability-unavailable", "Light and Full v4 runs need host plan-role support (role presets and a model catalog).");
			const planSupport = await support.call(this.ports.agent);
			const modelKeys = new Set(planSupport.models.map((model) => `${model.provider}/${model.model}`));
			if (planSupport.presets.length === 0) throw new EngineError("capability-unavailable", "Light and Full v4 runs need at least one supported role preset on the host.");
			if (!modelKeys.has(planSupport.defaultModel)) throw new EngineError("capability-unavailable", "The host default model is not in the advertised model catalog for Light and Full v4 runs.");
		}
		const git = await worktreePort.inspect(workspacePath);
		let baseCommit = git.isRepository && git.clean ? git.headCommit : null;
		let startedFromSnapshot = false;
		if (baseCommit === null) {
			const snapshot = worktreePort.snapshot;
			if (snapshot === void 0) {
				if (!git.isRepository) throw new EngineError("workspace-not-git", `Workspace "${workspacePath}" is not a git repository; Light and Full runs need a git worktree.`);
				if (git.headCommit === null) throw new EngineError("workspace-not-git", `Workspace "${workspacePath}" has no commit to start a run from.`);
				throw new EngineError("workspace-dirty", `Workspace "${workspacePath}" has uncommitted changes; commit or ignore them before starting a run.`);
			}
			try {
				baseCommit = await snapshot.call(worktreePort, workspacePath);
			} catch (error) {
				throw new EngineError("worktree-unavailable", `The workspace could not be prepared for a run: ${error instanceof Error ? error.message : String(error)}`);
			}
			if (baseCommit.length === 0) throw new EngineError("worktree-unavailable", `Workspace "${workspacePath}" produced no snapshot commit to start a run from.`);
			startedFromSnapshot = true;
		}
		let worktree;
		try {
			worktree = await worktreePort.create({
				workspacePath,
				runId,
				baseCommit,
				snapshot: startedFromSnapshot
			});
		} catch (error) {
			throw new EngineError("worktree-unavailable", `A run worktree could not be created: ${error instanceof Error ? error.message : String(error)}`);
		}
		const read = await configPort.readVerificationConfig(worktree.workspaceRoot ?? worktree.path);
		if (read.kind === "invalid") {
			await this.discardStartWorktree(worktree, workspacePath);
			throw new EngineError("verification-config-invalid", read.message);
		}
		const commands = read.kind === "ok" ? read.commands : [];
		const skipHooks = read.kind === "ok" && read.skipHooks === true;
		const worstCaseMs = commands.reduce((total, command) => total + command.timeoutMs, 0);
		for (const stage of template.stages) {
			if (stage.kind !== "checks") continue;
			if (worstCaseMs > stage.limits.maxAttemptMs) {
				await this.discardStartWorktree(worktree, workspacePath);
				throw new EngineError("verification-config-invalid", `The verification commands can take up to ${worstCaseMs} ms in the worst case, which exceeds the "${stage.name}" stage attempt limit of ${stage.limits.maxAttemptMs} ms. Reduce command timeouts or the number of commands.`);
			}
		}
		const resolved = {
			stages: resolveRunStages(template.stages, commands),
			worktree,
			verification: commands
		};
		return skipHooks ? {
			...resolved,
			skipHooks: true
		} : resolved;
	}
	/** Remove a start-only worktree and its unused branch; failures are ignored. */
	async discardStartWorktree(binding, workspacePath) {
		const port = this.ports.worktree;
		if (port === void 0) return;
		await port.remove(binding, workspacePath, {
			force: true,
			deleteBranch: true
		}).catch(() => void 0);
	}
	requireNonEmpty(value, field) {
		if (value.length === 0) throw new EngineError("invalid-input", `${field} must be a non-empty string.`, field);
	}
	async withStartGate(work) {
		const previous = this.startTail;
		let release = () => void 0;
		this.startTail = new Promise((resolve) => {
			release = () => resolve();
		});
		await previous;
		try {
			return await work();
		} finally {
			release();
		}
	}
	async cancelInternal(input) {
		if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
		this.requireNonEmpty(input.runId, "runId");
		if (!Number.isInteger(input.expectedRevision)) throw new EngineError("invalid-input", "expectedRevision must be an integer.", "expectedRevision");
		await this.ensureLoaded();
		return this.withRunQueue(input.runId, async () => {
			for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
				if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
				const current = await this.currentRecord(input.runId);
				if (current === null || input.workspaceId !== void 0 && current.workspaceId !== input.workspaceId) throw new EngineError("run-not-found", `Run "${input.runId}" was not found.`);
				if (current.revision !== input.expectedRevision) throw new EngineError("stale-revision", `Run "${input.runId}" is at revision ${current.revision}; the expected revision ${input.expectedRevision} is stale.`);
				const next = cancelRun$1(current, { now: this.ports.clock.now() });
				if (next === current) return current;
				const previousActive = current.activeAttemptId;
				try {
					await this.ports.records.update(current, next);
				} catch (error) {
					const reloaded = await this.reloadRecord(input.runId);
					if (reloaded === null || input.workspaceId !== void 0 && reloaded.workspaceId !== input.workspaceId) throw new EngineError("run-not-found", `Run "${input.runId}" was not found.`);
					if (reloaded.revision === current.revision) throw new EngineError("storage-failed", `Run "${input.runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`);
					this.cache.set(reloaded.id, reloaded);
					this.afterCommit(reloaded);
					continue;
				}
				this.cache.set(next.id, next);
				this.afterCommit(next);
				if (previousActive !== null) this.abortAttempt(previousActive);
				this.abortRunTaskAttempts(next);
				return next;
			}
			throw new EngineError("storage-failed", `Run "${input.runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`);
		});
	}
	async decidePlanInternal(input) {
		if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
		this.requireNonEmpty(input.runId, "runId");
		this.requireNonEmpty(input.requestId, "requestId");
		if (!Number.isInteger(input.expectedRevision)) throw new EngineError("invalid-input", "expectedRevision must be an integer.", "expectedRevision");
		await this.ensureLoaded();
		return this.withRunQueue(input.runId, async () => {
			for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
				if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
				const current = await this.currentRecord(input.runId);
				if (current === null || input.workspaceId !== void 0 && current.workspaceId !== input.workspaceId) throw new EngineError("run-not-found", `Run "${input.runId}" was not found.`);
				if (current.revision !== input.expectedRevision) throw new EngineError("stale-revision", `Run "${input.runId}" is at revision ${current.revision}; the expected revision ${input.expectedRevision} is stale.`);
				if (input.outcome !== "reject") await this.ensureRootResumed(current);
				const next = recordPlanDecision(current, {
					requestId: input.requestId,
					planRevision: input.planRevision,
					planHash: input.planHash,
					outcome: input.outcome,
					message: input.message ?? null,
					now: this.ports.clock.now(),
					nextAttemptId: this.ports.ids.nextAttemptId(),
					fencingToken: current.nextFencingToken
				});
				if (isTransitionError(next)) {
					if (next.code === "stale-plan" || next.code === "illegal-state" && current.state !== "awaiting_approval") throw new EngineError("stale-plan", next.message);
					throw new EngineError("invalid-input", next.message);
				}
				try {
					await this.ports.records.update(current, next);
				} catch (error) {
					const reloaded = await this.reloadRecord(input.runId);
					if (reloaded === null) throw new EngineError("run-not-found", `Run "${input.runId}" was not found.`);
					if (reloaded.revision === current.revision) throw new EngineError("storage-failed", `Run "${input.runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`);
					this.cache.set(reloaded.id, reloaded);
					this.afterCommit(reloaded);
					continue;
				}
				this.cache.set(next.id, next);
				this.afterCommit(next);
				if (next.state === "running") this.kick(next.id);
				return next;
			}
			throw new EngineError("storage-failed", `Run "${input.runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`);
		});
	}
	/**
	* Make the run root live before a transition starts a stage child. A root
	* that cannot resume refuses the action with a typed error and leaves the
	* record untouched, so the human decision stays open.
	*/
	async ensureRootResumed(record) {
		const rootId = record.session.mainSessionId;
		if (rootId === null || this.liveRoots.has(rootId)) return;
		let resumed;
		try {
			resumed = await this.ports.agent.resumeRoot(rootId);
		} catch (error) {
			this.report("Run root resume failed.", record.id, null, error instanceof Error ? error.message : String(error));
			resumed = "unavailable";
		}
		if (resumed !== "resumed") throw new EngineError("root-unavailable", `Run root session "${rootId}" could not be resumed; the run cannot continue until it is available.`);
		this.liveRoots.add(rootId);
	}
	async setPlanRoleModelsInternal(input) {
		if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
		this.requireNonEmpty(input.runId, "runId");
		this.requireNonEmpty(input.requestId, "requestId");
		if (!Number.isInteger(input.expectedRevision)) throw new EngineError("invalid-input", "expectedRevision must be an integer.", "expectedRevision");
		await this.ensureLoaded();
		const support = await this.planSupport();
		return this.withRunQueue(input.runId, async () => {
			for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
				if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
				const current = await this.currentRecord(input.runId);
				if (current === null || input.workspaceId !== void 0 && current.workspaceId !== input.workspaceId) throw new EngineError("run-not-found", `Run "${input.runId}" was not found.`);
				if (current.revision !== input.expectedRevision) throw new EngineError("stale-revision", `Run "${input.runId}" is at revision ${current.revision}; the expected revision ${input.expectedRevision} is stale.`);
				const plan = current.plan;
				if (plan === null || plan === void 0) throw new EngineError("stale-plan", "The run has no plan.");
				const verificationIds = (current.verification ?? []).map((command) => command.id);
				const issues = validatePlanForSupport(plan.graph, input.roleModels, support, verificationIds);
				if (issues.length > 0) throw new EngineError("invalid-input", `Role models were rejected: ${issues.map((issue) => issue.message).join("; ")}`, "roleModels");
				const nextPlanHash = await this.ports.hash.sha256Hex(canonicalPlanPayload({
					graph: plan.graph,
					roleModels: input.roleModels,
					spec: plan.spec
				}));
				const next = updatePlanRoleModels(current, {
					requestId: input.requestId,
					planRevision: input.planRevision,
					planHash: input.planHash,
					roleModels: input.roleModels,
					nextPlanHash,
					now: this.ports.clock.now()
				});
				if (isTransitionError(next)) {
					if (next.code === "stale-plan" || next.code === "illegal-state" && current.state !== "awaiting_approval") throw new EngineError("stale-plan", next.message);
					throw new EngineError("invalid-input", next.message);
				}
				try {
					await this.ports.records.update(current, next);
				} catch (error) {
					const reloaded = await this.reloadRecord(input.runId);
					if (reloaded === null) throw new EngineError("run-not-found", `Run "${input.runId}" was not found.`);
					if (reloaded.revision === current.revision) throw new EngineError("storage-failed", `Run "${input.runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`);
					this.cache.set(reloaded.id, reloaded);
					this.afterCommit(reloaded);
					continue;
				}
				this.cache.set(next.id, next);
				this.afterCommit(next);
				return next;
			}
			throw new EngineError("storage-failed", `Run "${input.runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`);
		});
	}
	async recoverInternal() {
		if (this.disposed) throw new EngineError("engine-disposed", "The run engine has been disposed.");
		await this.ensureLoaded();
		const candidates = [...this.cache.values()].filter((record) => isActiveRunState(record.state) && !this.ownedRunIds.has(record.id) && !this.recoveredRunIds.has(record.id)).sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
		for (const record of candidates) {
			if (this.disposed) return;
			await this.recoverRun(record.id);
			this.recoveredRunIds.add(record.id);
		}
		for (const record of candidates) {
			if (this.disposed) return;
			const current = this.cache.get(record.id);
			if (current !== void 0 && isActiveRunState(current.state)) this.kick(record.id);
		}
		for (const record of this.cache.values()) if (record.state === "completed" && record.templateVersion >= 3) {
			if (record.delivery?.mode === "github-pr") {
				const status = record.github?.delivery?.status;
				if (status !== "failed" && status !== "succeeded") await this.deliverGitHubRun(record);
			} else await this.publishCompletedRun(record);
			await this.removeRunWorktree(record);
		}
	}
	async recoverRun(runId) {
		const initial = this.cache.get(runId);
		if (initial === void 0 || !isActiveRunState(initial.state)) return;
		if (initial.state === "awaiting_approval") return;
		const rootId = initial.session.mainSessionId;
		let resumedRoot = false;
		if (rootId !== null) {
			let resumed;
			try {
				resumed = await this.ports.agent.resumeRoot(rootId);
			} catch (error) {
				this.report("Run root resume failed.", runId, null, error instanceof Error ? error.message : String(error));
				resumed = "unavailable";
			}
			if (resumed !== "resumed") {
				const message = `Run root session "${rootId}" could not be resumed; the run was blocked instead of creating a replacement root.`;
				const blocked = await this.applyTransition(runId, (current) => isActiveRunState(current.state) ? blockRun(current, {
					code: "root-unavailable",
					message,
					now: this.ports.clock.now()
				}) : current);
				if (blocked.kind === "rejected") this.report("Root-unavailable block was refused.", runId, null, blocked.error.message);
				return;
			}
			resumedRoot = true;
			this.liveRoots.add(rootId);
		}
		const outcome = await this.applyTransition(runId, (current) => this.buildRecoveredRecord(current));
		if (outcome.kind === "rejected") {
			const error = outcome.error;
			this.report("Recovery transition was refused.", runId, null, error.message);
			await this.applyTransition(runId, (current) => isActiveRunState(current.state) ? blockRun(current, {
				code: "invalid-state",
				message: truncateCodePoints(`Recovery could not continue the run: ${error.message}`, MAX_FEEDBACK_CHARS),
				now: this.ports.clock.now()
			}) : current);
		}
		if (resumedRoot && rootId !== null && (outcome.kind === "noop" || outcome.kind === "stale")) {
			const current = this.cache.get(runId);
			if (current !== void 0 && !isActiveRunState(current.state)) this.releaseRootSession(rootId);
		}
	}
	buildRecoveredRecord(current) {
		if (!isActiveRunState(current.state)) return current;
		const now = this.ports.clock.now();
		const owner = this.ports.ids.owner();
		if (current.state === "running") {
			const active = current.attempts.find((candidate) => candidate.id === current.activeAttemptId);
			if (active === void 0) return new TransitionError("illegal-state", "A running run has no active attempt.");
			if (active.state === "running") {
				const activeStage = current.stages.find((stage) => stage.id === active.stageId);
				if (activeStage?.graph !== null && activeStage?.graph !== void 0) {
					const interrupted = interruptTaskAttempts(current, { now });
					if (isTransitionError(interrupted)) return interrupted;
					if (interrupted.state === "blocked") return interrupted;
					if (interrupted === current) return recoveredRecord(current, owner, now);
					const leased = takeLease(interrupted, { owner });
					const recovered = {
						type: "run.recovered",
						stageId: current.activeStageId,
						attemptId: null,
						seq: interrupted.events.length + 1,
						at: now,
						runId: current.id
					};
					return {
						...leased,
						events: [...interrupted.events, recovered]
					};
				}
				const interrupted = interruptRunningAttempt(current, {
					now,
					nextAttemptId: this.ports.ids.nextAttemptId(),
					fencingToken: current.nextFencingToken
				});
				if (isTransitionError(interrupted)) return interrupted;
				if (interrupted === current) return new TransitionError("illegal-state", "Recovery could not interrupt the active attempt.");
				return interrupted.state === "running" ? takeLease(interrupted, { owner }) : interrupted;
			}
			if (active.state === "queued") return recoveredRecord(current, owner, now);
			return new TransitionError("illegal-state", `The active attempt is "${active.state}" and cannot be recovered.`);
		}
		return recoveredRecord(current, owner, now);
	}
	async acceptInternal(attemptId, envelope) {
		if (this.disposed) return "stale";
		if (!this.loaded) await this.ensureLoaded();
		if (this.disposed) return "stale";
		const found = this.findAttempt(attemptId);
		if (found === null) return "stale";
		const initial = this.classifyResult(found.record, attemptId, this.accepting.has(attemptId));
		if (initial !== "accept") return initial;
		this.accepting.add(attemptId);
		try {
			const runId = found.record.id;
			const attempt = found.attempt;
			const stage = found.record.stages.find((candidate) => candidate.id === attempt.stageId);
			if (stage === void 0) {
				this.report("The active attempt has no stage contract.", runId, attemptId, null);
				return "stale";
			}
			const controller = this.controllerFor(attemptId);
			const effective = this.effectiveEnvelope(attempt, envelope);
			let outcome;
			try {
				outcome = await this.computeOutcome(found.record, stage, attempt, effective, controller.signal);
			} catch (error) {
				outcome = this.failure("execution-failed", `Attempt result processing failed: ${error instanceof Error ? error.message : String(error)}`);
			}
			if (this.disposed) return "stale";
			const committed = await this.commitOutcome(runId, attemptId, outcome);
			if (committed === "accepted") {
				this.releaseActivity(attemptId);
				controller.abort();
				await this.notifyAttemptOutcome(runId, attemptId, outcome);
				this.kick(runId);
			}
			return committed;
		} finally {
			this.accepting.delete(attemptId);
		}
	}
	findAttempt(attemptId) {
		let fallback = null;
		for (const record of this.cache.values()) {
			const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
			if (attempt === void 0) continue;
			if (record.activeAttemptId === attemptId) return {
				record,
				attempt
			};
			if (fallback === null) fallback = {
				record,
				attempt
			};
		}
		return fallback;
	}
	/**
	* Classify an envelope against the record without writing. Only an active
	* running attempt that is not already being accepted can proceed. An attempt
	* cancelled or interrupted (by recovery) is stale; an attempt settled by a
	* result, and any concurrent duplicate while it is being accepted, is a
	* duplicate; an unknown or never-started attempt is stale.
	*/
	classifyResult(record, attemptId, accepting) {
		const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
		if (attempt === void 0) return "stale";
		if (record.activeAttemptId === attemptId) {
			if (attempt.state !== "running") return "stale";
			return accepting ? "duplicate" : "accept";
		}
		if (attempt.state === "queued") return "stale";
		if (attempt.state === "cancelled") return "stale";
		if (attempt.state === "failed" && attempt.failure !== null && attempt.failure.code === "interrupted") return "stale";
		if (attempt.state === "passed" || attempt.state === "failed" || attempt.state === "blocked" || attempt.state === "needs_revision") return "duplicate";
		return "stale";
	}
	effectiveEnvelope(attempt, envelope) {
		if (envelope.timedOut === true) return { kind: "timeout" };
		const activity = this.activity.get(attempt.id);
		const deadline = activity === void 0 ? attempt.deadlineAt : activity.effectiveDeadline;
		if (deadline !== null && this.ports.clock.now() >= deadline) return { kind: "timeout" };
		if (envelope.error !== void 0) return {
			kind: "error",
			message: envelope.error.length > 0 ? envelope.error : "The stage activation failed."
		};
		return {
			kind: "result",
			stopReason: envelope.stopReason ?? "",
			structured: envelope.structured,
			diagnostic: envelope.diagnostic
		};
	}
	async computeOutcome(record, stage, attempt, effective, signal) {
		if (effective.kind === "timeout") return this.failure("execution-timeout", `Attempt "${attempt.id}" exceeded its deadline.`);
		if (effective.kind === "error") return this.failure("execution-failed", effective.message);
		if (effective.stopReason !== "completed") {
			const diagnostic = effective.diagnostic === void 0 || effective.diagnostic.length === 0 ? "" : ` Diagnostic: ${effective.diagnostic}`;
			return this.failure("execution-failed", `Stage activation stopped with reason "${effective.stopReason}".${diagnostic}`);
		}
		const validation = validateResultDraft(effective.structured, {
			runId: record.id,
			stage,
			attemptId: attempt.id
		});
		if (!validation.ok || validation.draft === null) return this.failure("invalid-result", `Structured result was rejected: ${validation.reasons.join("; ")}`);
		const draft = validation.draft;
		if (draft.producerStatus !== "completed") {
			const reason = draft.reason ?? draft.summary;
			if (draft.producerStatus === "needs_input") return this.failure("producer-needs-input", reason);
			if (draft.producerStatus === "blocked") return this.failure("producer-blocked", reason);
			return this.failure("producer-failed", reason);
		}
		const contents = /* @__PURE__ */ new Map();
		for (const output of draft.outputs) contents.set(output.name, {
			content: output.content,
			format: "markdown"
		});
		const outputContents = [];
		for (const output of stage.outputs) {
			const staged = contents.get(output.name);
			if (staged === void 0) continue;
			outputContents.push({
				name: output.name,
				bytes: utf8ByteLength(staged.content),
				sha256: await this.ports.hash.sha256Hex(staged.content),
				content: staged.content
			});
		}
		let planSubmission;
		if (stage.plan !== null && stage.plan !== void 0 && stage.plan.producesGraph === true) {
			const parsed = parseTaskGraph(draft.plan);
			if (!parsed.ok || parsed.graph === null) return this.failure("invalid-result", `Plan graph was rejected: ${parsed.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ")}`);
			const contractProtectedPaths = record.stages.find((candidate) => candidate.graph !== null && candidate.graph !== void 0)?.graph?.protectedPaths ?? PROTECTED_TASK_PATHS;
			const mappedProtectedPaths = workspaceProtectedPaths(record.worktree, contractProtectedPaths);
			for (const taskNode of parsed.graph.tasks) {
				const covered = protectedScopeCoverage(taskNode.writeScope, mappedProtectedPaths);
				if (covered.length > 0) return this.failure("invalid-result", `Task "${taskNode.id}" write scope covers a protected path: ${covered.join(", ")}.`);
			}
			const support = this.ports.agent.listPlanSupport;
			if (support === void 0) return this.failure("execution-failed", "The host does not expose plan-role support.");
			let planSupport;
			try {
				planSupport = await support.call(this.ports.agent);
			} catch (error) {
				return this.failure("execution-failed", `Plan-role support could not be read: ${error instanceof Error ? error.message : String(error)}`);
			}
			const roleModels = this.defaultRoleModels(parsed.graph, planSupport);
			const verificationIds = (record.verification ?? []).map((command) => command.id);
			const issues = validatePlanForSupport(parsed.graph, roleModels, planSupport, verificationIds);
			if (issues.length > 0) return this.failure("invalid-result", `Plan roles/models were rejected: ${issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ")}`);
			const defaultTaskAttemptMs = record.stages.find((candidate) => candidate.graph !== null && candidate.graph !== void 0)?.graph?.maxAttemptMs ?? 9e5;
			const verificationById = new Map((record.verification ?? []).map((command) => [command.id, command]));
			for (const taskNode of parsed.graph.tasks) {
				const worstCaseMs = taskNode.checks.reduce((total, checkId) => total + (verificationById.get(checkId)?.timeoutMs ?? 0), 0);
				const budgetMs = taskNode.limits?.maxAttemptMs ?? defaultTaskAttemptMs;
				if (worstCaseMs > budgetMs) return this.failure("invalid-result", `Task "${taskNode.id}" checks can take up to ${worstCaseMs} ms in the worst case, which exceeds its attempt budget of ${budgetMs} ms. Raise the task's maxAttemptMs or reduce the checks' timeouts.`);
			}
			const spec = this.planSpecArtifacts(record, stage.id);
			const planHash = await this.ports.hash.sha256Hex(canonicalPlanPayload({
				graph: parsed.graph,
				roleModels,
				spec
			}));
			const revision = (record.plan?.revision ?? 0) + 1;
			planSubmission = {
				graph: parsed.graph,
				roleModels,
				planHash,
				spec,
				requestId: record.approvalMode === "human" ? `plan-request-${record.id}-${revision}` : null
			};
		}
		const gateResults = [];
		const failedGates = [];
		const cwd = this.stageCwd(record);
		for (const gate of stage.gates) {
			if (gate.type !== "artifact") continue;
			const staged = contents.get(gate.artifact);
			if (gate.required === false && staged === void 0) continue;
			const content = staged?.content ?? "";
			const hash = {
				sha256: await this.ports.hash.sha256Hex(content),
				bytes: utf8ByteLength(content)
			};
			const result = this.evaluateArtifactGate(gate, content, hash);
			gateResults.push(result);
			if (result.status === "fail") failedGates.push({
				gateId: gate.id,
				reasons: result.reasons
			});
		}
		for (const gate of stage.gates) {
			if (gate.type !== "command") continue;
			const result = await this.evaluateCommandGate(gate, cwd, signal);
			gateResults.push(result);
			if (result.status === "fail") failedGates.push({
				gateId: gate.id,
				reasons: result.reasons
			});
		}
		if (failedGates.length > 0) return this.failure("gate-failed", gateFailureMessage(failedGates));
		let commitId = record.headCommit ?? null;
		const captures = stage.captures ?? [];
		if (captures.length > 0) {
			const captured = await this.captureGitDiff(record, stage, attempt, captures);
			if ("error" in captured) return this.failure("gate-failed", captured.error);
			commitId = captured.commitId;
			for (const capture of captured.contents) contents.set(capture.name, {
				content: capture.content,
				format: "text"
			});
		}
		try {
			const artifacts = await this.storeArtifacts(stage, attempt, contents, commitId);
			if (stage.review !== null && stage.review !== void 0 && draft.decision === "needs_revision") {
				const reviewText = [...contents.values()].map((staged) => staged.content).join("\n\n");
				return {
					kind: "needs_revision",
					summary: draft.summary,
					feedback: truncateCodePoints(`${draft.summary}\n\n${reviewText}`, MAX_FEEDBACK_CHARS),
					artifacts,
					gateResults,
					commitId,
					outputContents
				};
			}
			const passed = {
				kind: "pass",
				summary: draft.summary,
				artifacts,
				gateResults,
				commitId,
				outputContents
			};
			return planSubmission === void 0 ? passed : {
				...passed,
				plan: planSubmission
			};
		} catch (error) {
			return this.failure("execution-failed", `Accepted artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	/** Default role models: role profile default, else the host default route. */
	defaultRoleModels(graph, support) {
		const models = {};
		for (const role of graph.roles) models[role.id] = role.defaultModel ?? support.defaultModel;
		return models;
	}
	/** Accepted planning artifacts that define the specification for this plan. */
	planSpecArtifacts(record, planStageId) {
		const planIndex = record.stages.findIndex((stage) => stage.id === planStageId);
		if (planIndex <= 0) return [];
		const spec = [];
		for (const artifact of record.artifacts) {
			if (!isActiveArtifact(artifact)) continue;
			const index = record.stages.findIndex((stage) => stage.id === artifact.stageId);
			if (index < 0 || index >= planIndex) continue;
			spec.push({
				name: artifact.name,
				sha256: artifact.sha256
			});
		}
		return spec;
	}
	/**
	* v3 capture: commit the worktree onto the run branch and capture its diff
	* against the run's base commit. A stage that produced no change fails its
	* capture gate. A diff over the declared evidence budget is bounded with a
	* notice instead of failing the stage.
	*/
	async captureGitDiff(record, stage, attempt, captures) {
		const binding = record.worktree;
		const port = this.ports.worktree;
		if (binding === null || binding === void 0 || port === void 0) return { error: `Stage "${stage.id}" needs a run worktree to capture its diff.` };
		let commitId;
		try {
			const committed = await port.commit({
				binding,
				message: `factory(${record.id}): ${stage.id} attempt ${attempt.number}`,
				skipHooks: record.skipHooks === true
			});
			commitId = committed.commitId;
			if (commitId === null) {
				const previous = record.headCommit ?? binding.baseCommit;
				if (committed.headCommit === previous) return { error: `Stage "${stage.id}" produced no changes to commit.` };
				commitId = committed.headCommit;
			}
		} catch (error) {
			return { error: `Stage "${stage.id}" worktree could not be committed: ${error instanceof Error ? error.message : String(error)}` };
		}
		let diff;
		try {
			diff = await port.diff({
				binding,
				fromCommit: binding.baseCommit,
				toCommit: commitId
			});
		} catch (error) {
			return { error: `Stage "${stage.id}" diff could not be captured: ${error instanceof Error ? error.message : String(error)}` };
		}
		if (diff.trim().length === 0) return { error: `Stage "${stage.id}" produced an empty diff.` };
		return {
			commitId,
			contents: captures.map((capture) => ({
				name: capture.name,
				content: boundCapturedContent(capture.name, diff, commitId, capture.maxBytes)
			}))
		};
	}
	/**
	* v3 engine-owned stages: checks run the snapshotted verification command
	* gates and write test-report.md; report writes delivery.md from the accepted
	* record. Neither spawns a role.
	*/
	async computeEngineOutcome(record, stage, attempt, signal) {
		if (stage.kind === "checks") return this.computeChecksOutcome(record, stage, attempt, signal);
		if (stage.kind === "report") return this.computeReportOutcome(record, stage, attempt);
		return this.failure("execution-failed", `Stage "${stage.id}" is not engine-owned.`);
	}
	async computeChecksOutcome(record, stage, attempt, signal) {
		const cwd = this.stageCwd(record);
		const commandGates = stage.gates.filter((gate) => gate.type === "command");
		const commandResults = /* @__PURE__ */ new Map();
		let passed = 0;
		for (const gate of commandGates) {
			let result;
			try {
				result = await this.ports.commands.run({
					argv: gate.argv,
					cwd,
					timeoutMs: gate.timeoutMs,
					maxOutputBytes: gate.maxOutputBytes,
					signal
				});
			} catch (error) {
				const message = `Command gate "${gate.id}" could not run: ${error instanceof Error ? error.message : String(error)}`;
				const gateResult = {
					gateId: gate.id,
					type: "command",
					status: "fail",
					reasons: [truncateCodePoints(message, MAX_GATE_REASON_CHARS)],
					evidence: [{
						kind: "command",
						detail: truncateUtf8Bytes(`argv ${JSON.stringify(gate.argv)}; cwd ${cwd}; error ${error instanceof Error ? error.message : String(error)}`, gate.maxOutputBytes)
					}],
					evaluatedAt: this.ports.clock.now()
				};
				commandResults.set(gate.id, {
					gate,
					result: {
						exitCode: null,
						signal: null,
						timedOut: false,
						stdout: "",
						stderr: "",
						truncated: false,
						spawnError: message
					},
					gateResult
				});
				continue;
			}
			const reasons = commandGateReasons(gate, result);
			const gateResult = {
				gateId: gate.id,
				type: "command",
				status: reasons.length === 0 ? "pass" : "fail",
				reasons,
				evidence: [{
					kind: "command",
					detail: commandEvidence(gate, cwd, result)
				}],
				evaluatedAt: this.ports.clock.now()
			};
			if (gateResult.status === "pass") passed += 1;
			commandResults.set(gate.id, {
				gate,
				result,
				gateResult
			});
		}
		const output = stage.outputs[0];
		const reportContent = buildTestReport(record, stage, commandGates, commandResults, passed);
		const contents = /* @__PURE__ */ new Map();
		if (output !== void 0) contents.set(output.name, {
			content: reportContent,
			format: "markdown"
		});
		const gateResults = [];
		const failedGates = [];
		for (const gate of stage.gates) {
			if (gate.type === "command") {
				const entry = commandResults.get(gate.id);
				if (entry === void 0) continue;
				gateResults.push(entry.gateResult);
				if (entry.gateResult.status === "fail") failedGates.push({
					gateId: gate.id,
					reasons: entry.gateResult.reasons
				});
				continue;
			}
			const staged = contents.get(gate.artifact);
			if (gate.required === false && staged === void 0) continue;
			const content = staged?.content ?? "";
			const hash = {
				sha256: await this.ports.hash.sha256Hex(content),
				bytes: utf8ByteLength(content)
			};
			const result = this.evaluateArtifactGate(gate, content, hash);
			gateResults.push(result);
			if (result.status === "fail") failedGates.push({
				gateId: gate.id,
				reasons: result.reasons
			});
		}
		if (failedGates.length > 0) return this.failure("gate-failed", gateFailureMessage(failedGates));
		const commitId = record.headCommit ?? null;
		try {
			const artifacts = await this.storeArtifacts(stage, attempt, contents, commitId);
			const outputContents = [];
			if (output !== void 0) outputContents.push({
				name: output.name,
				bytes: utf8ByteLength(reportContent),
				sha256: await this.ports.hash.sha256Hex(reportContent),
				content: reportContent
			});
			return {
				kind: "pass",
				summary: `Verification ran ${commandGates.length} command(s); all ${passed} passed.`,
				artifacts,
				gateResults,
				commitId,
				outputContents
			};
		} catch (error) {
			return this.failure("execution-failed", `Accepted artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	async computeReportOutcome(record, stage, attempt) {
		const output = stage.outputs[0];
		if (output === void 0) return this.failure("execution-failed", `Stage "${stage.id}" declares no report output.`);
		const reportContent = buildDeliveryReport(record, stage);
		const contents = /* @__PURE__ */ new Map([[output.name, {
			content: reportContent,
			format: "markdown"
		}]]);
		const gateResults = [];
		const failedGates = [];
		for (const gate of stage.gates) {
			if (gate.type !== "artifact") continue;
			const content = contents.get(gate.artifact)?.content ?? "";
			const hash = {
				sha256: await this.ports.hash.sha256Hex(content),
				bytes: utf8ByteLength(content)
			};
			const result = this.evaluateArtifactGate(gate, content, hash);
			gateResults.push(result);
			if (result.status === "fail") failedGates.push({
				gateId: gate.id,
				reasons: result.reasons
			});
		}
		if (failedGates.length > 0) return this.failure("gate-failed", gateFailureMessage(failedGates));
		const commitId = record.headCommit ?? null;
		try {
			const artifacts = await this.storeArtifacts(stage, attempt, contents, commitId);
			return {
				kind: "pass",
				summary: `Delivery report written for run "${record.id}".`,
				artifacts,
				gateResults,
				commitId,
				outputContents: [{
					name: output.name,
					bytes: utf8ByteLength(reportContent),
					sha256: await this.ports.hash.sha256Hex(reportContent),
					content: reportContent
				}]
			};
		} catch (error) {
			return this.failure("execution-failed", `Accepted artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	evaluateArtifactGate(gate, content, hash) {
		const checked = checkArtifactContent(content, gate.checks);
		const chars = countNonWhitespaceChars(content);
		const bytes = utf8ByteLength(content);
		const sections = scanMarkdownSections(content);
		const sectionsOk = gate.checks.requiredSections.every((required) => {
			const found = findMarkdownSection(sections, required.heading);
			return found !== null && found.bodyChars >= required.minChars;
		});
		const checks = [
			`nonEmpty=${chars > 0 ? "pass" : "fail"}`,
			`maxBytes=${bytes <= gate.checks.maxBytes ? "pass" : "fail"}`,
			`minChars=${chars >= gate.checks.minChars ? "pass" : "fail"}`,
			`sections=${sectionsOk ? "pass" : "fail"}`
		].join(" ");
		const base = `artifact ${gate.artifact}; sha256 ${hash.sha256}; bytes ${hash.bytes}; checks ${checks}; status ${checked.ok ? "pass" : "fail"}`;
		const detail = checked.ok ? base : truncateCodePoints(`${base}; reasons: ${checked.reasons.join("; ")}`, MAX_GATE_EVIDENCE_CHARS);
		return {
			gateId: gate.id,
			type: "artifact",
			status: checked.ok ? "pass" : "fail",
			reasons: checked.ok ? [] : [...checked.reasons],
			evidence: [{
				kind: "artifact",
				detail
			}],
			evaluatedAt: this.ports.clock.now()
		};
	}
	async evaluateCommandGate(gate, cwd, signal) {
		const evaluatedAt = this.ports.clock.now();
		let result;
		try {
			result = await this.ports.commands.run({
				argv: gate.argv,
				cwd,
				timeoutMs: gate.timeoutMs,
				maxOutputBytes: gate.maxOutputBytes,
				signal
			});
		} catch (error) {
			const message = `Command gate "${gate.id}" could not run: ${error instanceof Error ? error.message : String(error)}`;
			return {
				gateId: gate.id,
				type: "command",
				status: "fail",
				reasons: [truncateCodePoints(message, MAX_GATE_REASON_CHARS)],
				evidence: [{
					kind: "command",
					detail: truncateUtf8Bytes(`argv ${JSON.stringify(gate.argv)}; cwd ${cwd}; error ${error instanceof Error ? error.message : String(error)}`, gate.maxOutputBytes)
				}],
				evaluatedAt
			};
		}
		const reasons = commandGateReasons(gate, result);
		return {
			gateId: gate.id,
			type: "command",
			status: reasons.length === 0 ? "pass" : "fail",
			reasons,
			evidence: [{
				kind: "command",
				detail: commandEvidence(gate, cwd, result)
			}],
			evaluatedAt
		};
	}
	async storeArtifacts(stage, attempt, contents, commitId) {
		const acceptedAt = this.ports.clock.now();
		const refs = [];
		const declared = [];
		for (const output of stage.outputs) declared.push({
			name: output.name,
			format: "markdown"
		});
		for (const capture of stage.captures ?? []) declared.push({
			name: capture.name,
			format: "text"
		});
		for (const output of declared) {
			const staged = contents.get(output.name);
			if (staged === void 0) throw new Error(`Declared output "${output.name}" has no accepted content.`);
			const hash = {
				sha256: await this.ports.hash.sha256Hex(staged.content),
				bytes: utf8ByteLength(staged.content)
			};
			const stored = await this.ports.artifacts.put({
				name: output.name,
				content: staged.content
			});
			const attachmentId = `sha256:${hash.sha256}`;
			if (stored.sha256 !== hash.sha256 || stored.bytes !== hash.bytes || stored.attachmentId !== attachmentId) throw new Error(`Artifact store verification failed for "${output.name}": stored ${stored.sha256} (${stored.bytes} bytes, ${stored.attachmentId}), expected ${hash.sha256} (${hash.bytes} bytes, ${attachmentId}).`);
			const ref = {
				id: artifactIdFromIdentityHash(await this.ports.hash.sha256Hex(artifactIdentityPayload({
					stageId: stage.id,
					name: output.name,
					contentSha256: hash.sha256
				}))),
				name: output.name,
				format: output.format,
				sha256: hash.sha256,
				bytes: hash.bytes,
				attachmentId,
				stageId: stage.id,
				attemptId: attempt.id,
				acceptedAt
			};
			refs.push(commitId === null ? ref : {
				...ref,
				commitId
			});
		}
		return refs;
	}
	failure(code, message) {
		return {
			kind: "failure",
			code,
			message: truncateCodePoints(message.length > 0 ? message : `Attempt failed with ${code}.`, MAX_FEEDBACK_CHARS)
		};
	}
	async commitOutcome(runId, attemptId, outcome) {
		const built = await this.commitWithCas(runId, (current) => {
			const attempt = current.attempts.find((candidate) => candidate.id === attemptId);
			if (attempt === void 0 || current.activeAttemptId !== attemptId || attempt.state !== "running") {
				const classification = this.classifyResult(current, attemptId, false);
				return {
					kind: "nothing",
					classification: classification === "accept" ? "stale" : classification
				};
			}
			const now = this.ports.clock.now();
			let next;
			if (outcome.kind === "failure") {
				const lastActivityAt = this.activity.get(attemptId)?.lastActivityAt ?? null;
				const failureInput = {
					attemptId,
					failure: {
						code: outcome.code,
						message: outcome.message
					},
					now,
					nextAttemptId: this.ports.ids.nextAttemptId(),
					fencingToken: current.nextFencingToken
				};
				next = lastActivityAt === null ? recordAttemptFailure(current, failureInput) : recordAttemptFailure(current, {
					...failureInput,
					stageActivityAt: lastActivityAt
				});
			} else if (outcome.kind === "needs_revision") next = recordAttemptNeedsRevision(current, {
				attemptId,
				result: {
					producerStatus: "completed",
					summary: outcome.summary
				},
				artifacts: outcome.artifacts,
				gateResults: outcome.gateResults,
				feedback: outcome.feedback,
				now,
				nextAttemptId: this.ports.ids.nextAttemptId(),
				fencingToken: current.nextFencingToken,
				commitId: outcome.commitId
			});
			else {
				const passInput = {
					attemptId,
					result: {
						producerStatus: "completed",
						summary: outcome.summary
					},
					artifacts: outcome.artifacts,
					gateResults: outcome.gateResults,
					now,
					nextAttemptId: this.ports.ids.nextAttemptId(),
					fencingToken: current.nextFencingToken,
					commitId: outcome.commitId
				};
				next = outcome.plan === void 0 ? recordAttemptPass(current, passInput) : recordAttemptPass(current, {
					...passInput,
					plan: outcome.plan
				});
			}
			if (isTransitionError(next)) return {
				kind: "rejected",
				error: next
			};
			if (next === current) {
				const classification = this.classifyResult(current, attemptId, false);
				return {
					kind: "nothing",
					classification: classification === "accept" ? "stale" : classification
				};
			}
			return {
				kind: "write",
				record: next
			};
		});
		if (built.kind === "write") {
			this.controllers.delete(attemptId);
			return "accepted";
		}
		if (built.kind === "nothing") return built.classification;
		if (built.kind === "noop") return "stale";
		const refused = built.error;
		this.report("Attempt result transition was refused.", runId, attemptId, refused.message);
		if ((await this.applyTransition(runId, (current) => blockRun(current, {
			code: "invalid-state",
			message: truncateCodePoints(`The engine could not commit the attempt outcome: ${refused.message}`, 8e3),
			now: this.ports.clock.now()
		}))).kind === "committed") {
			const controller = this.controllers.get(attemptId);
			this.controllers.delete(attemptId);
			controller?.abort();
			return "accepted";
		}
		return "stale";
	}
	envelopeFromResult(result) {
		const envelope = { stopReason: result.stopReason };
		if (result.structured !== void 0) envelope.structured = result.structured;
		if (result.diagnostic !== void 0) envelope.diagnostic = result.diagnostic;
		return envelope;
	}
	kick(runId) {
		if (this.disposed) return;
		const ctx = this.contextFor(runId);
		if (ctx.driving) {
			ctx.driveRequested = true;
			return;
		}
		ctx.driving = true;
		ctx.driveRequested = false;
		const operation = (async () => {
			try {
				for (;;) {
					if (this.disposed) return;
					ctx.driveRequested = false;
					await this.driveOnce(runId);
					if (this.disposed || !ctx.driveRequested) return;
				}
			} finally {
				ctx.driving = false;
				if (ctx.driveRequested && !this.disposed) {
					ctx.driveRequested = false;
					this.kick(runId);
				}
			}
		})().catch((error) => {
			this.report("Run drive failed.", runId, null, error instanceof Error ? error.message : String(error));
		});
		this.track(operation);
	}
	async driveOnce(runId) {
		for (;;) {
			if (this.disposed) return;
			const record = this.cache.get(runId);
			if (record === void 0) return;
			const action = nextScheduledAction(record, this.ports.clock.now());
			if (action.type === "start-run") {
				this.clearRunTimer(runId);
				if (await this.startRunDrive(runId) === "stop") return;
				continue;
			}
			if (action.type === "wait-until") {
				this.scheduleWaitTimer(runId, action.at);
				return;
			}
			if (action.type === "promote-attempt") {
				this.clearRunTimer(runId);
				const promoted = await this.applyTransition(runId, (current) => promoteAttempt(current, {
					attemptId: action.attemptId,
					now: this.ports.clock.now()
				}));
				if (promoted.kind === "rejected") {
					const error = promoted.error;
					const attempt = this.cache.get(runId)?.attempts.find((candidate) => candidate.id === action.attemptId);
					if (error.code === "not-before" && attempt !== void 0) {
						this.scheduleWaitTimer(runId, attempt.notBefore);
						return;
					}
					this.report("Attempt promotion was refused.", runId, action.attemptId, error.message);
					await this.applyTransition(runId, (currentRecord) => blockRun(currentRecord, {
						code: "invalid-state",
						message: truncateCodePoints(`The engine could not promote attempt "${action.attemptId}": ${error.message}`, MAX_FEEDBACK_CHARS),
						now: this.ports.clock.now()
					}));
					return;
				}
				if (promoted.kind === "committed") await this.runAttemptStart(runId, action.attemptId);
				continue;
			}
			if (await this.driveGraphStage(runId)) continue;
			return;
		}
	}
	async startRunDrive(runId) {
		const pre = await this.withRunQueue(runId, async () => {
			if (this.disposed) return { kind: "stop" };
			const record = await this.currentRecord(runId);
			if (record === null || record.state !== "queued") return { kind: "stop" };
			const capabilities = this.ports.agent.checkCapabilities();
			if (!capabilities.ok) return {
				kind: "block",
				code: "capability-unavailable",
				message: capabilities.message
			};
			if (record.templateVersion >= 3) {
				const writeCapabilities = this.ports.agent.checkWriteCapabilities?.();
				if (writeCapabilities !== void 0 && !writeCapabilities.ok) return {
					kind: "block",
					code: "capability-unavailable",
					message: writeCapabilities.message
				};
			}
			if (await this.ports.workspaces.resolve(record.workspaceId) === null) return {
				kind: "block",
				code: "capability-unavailable",
				message: `Workspace "${record.workspaceId}" is no longer available.`
			};
			return {
				kind: "create",
				record,
				sessionId: this.ports.ids.nextRootSessionId()
			};
		});
		if (pre.kind === "stop") return "stop";
		if (pre.kind === "block") {
			const code = pre.code;
			const message = pre.message;
			await this.applyTransition(runId, (current) => current.state === "queued" ? blockRun(current, {
				code,
				message,
				now: this.ports.clock.now()
			}) : current);
			return "stop";
		}
		if (this.disposed) return "stop";
		try {
			await this.ports.agent.createRoot({
				sessionId: pre.sessionId,
				workspaceId: pre.record.workspaceId,
				cwd: pre.record.workspacePath
			});
		} catch (error) {
			const message = truncateCodePoints(`Run root could not be created: ${error instanceof Error ? error.message : String(error)}`, MAX_FEEDBACK_CHARS);
			await this.applyTransition(runId, (current) => current.state === "queued" ? blockRun(current, {
				code: "root-unavailable",
				message,
				now: this.ports.clock.now()
			}) : current);
			return "stop";
		}
		if (this.disposed) {
			await this.releaseRootHandle(pre.sessionId);
			return "stop";
		}
		this.liveRoots.add(pre.sessionId);
		const outcome = await this.applyTransition(runId, (current) => {
			if (current.state !== "queued") return current;
			return beginExecution(current, {
				rootSessionId: pre.sessionId,
				attemptId: this.ports.ids.nextAttemptId(),
				fencingToken: current.nextFencingToken,
				now: this.ports.clock.now()
			});
		});
		if (outcome.kind === "committed") {
			this.notifyCaptain(outcome.record, buildCaptainKickoff(outcome.record));
			return "continue";
		}
		if (outcome.kind === "rejected") {
			const refused = outcome.error;
			this.report("Run start transition was refused.", runId, null, refused.message);
			await this.applyTransition(runId, (current) => current.state === "queued" ? blockRun(current, {
				code: "invalid-state",
				message: truncateCodePoints(`The engine could not begin the run: ${refused.message}`, MAX_FEEDBACK_CHARS),
				now: this.ports.clock.now()
			}) : current);
		}
		await this.releaseRootHandle(pre.sessionId);
		return "stop";
	}
	stageCwd(record) {
		return record.worktree?.workspaceRoot ?? record.worktree?.path ?? record.workspacePath;
	}
	async ensureWorktreeFor(record) {
		if (record.templateVersion < 3) return;
		const binding = record.worktree;
		if (binding === null || binding === void 0) throw new EngineError("capability-unavailable", "A Light/Full run has no worktree binding; refusing to fall back to the main working tree.");
		const port = this.ports.worktree;
		if (port === void 0) throw new EngineError("capability-unavailable", "Git worktree support is not available from the host.");
		await port.ensure(binding, record.workspacePath);
	}
	/** Execute an engine-owned checks/report attempt without spawning a child. */
	startEngineStage(runId, attemptId, record, stage) {
		const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
		if (attempt === void 0 || attempt.state !== "running") return;
		const controller = this.controllerFor(attemptId);
		const cancelDeadline = this.armDeadline(runId, attemptId, attempt.deadlineAt);
		const operation = (async () => {
			let outcome;
			try {
				await this.ensureWorktreeFor(record);
				if (this.disposed || controller.signal.aborted) return;
				outcome = await this.computeEngineOutcome(record, stage, attempt, controller.signal);
			} catch (error) {
				if (this.disposed || controller.signal.aborted) return;
				outcome = this.failure("execution-failed", `Stage execution failed: ${error instanceof Error ? error.message : String(error)}`);
			} finally {
				cancelDeadline();
			}
			if (this.disposed || controller.signal.aborted) return;
			if (await this.commitOutcome(runId, attemptId, outcome) === "accepted") {
				controller.abort();
				await this.notifyAttemptOutcome(runId, attemptId, outcome);
				this.kick(runId);
			}
		})();
		this.track(operation);
	}
	async runAttemptStart(runId, attemptId) {
		if (this.disposed) return;
		const record = this.cache.get(runId);
		if (record === void 0) return;
		const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
		if (attempt === void 0 || attempt.state !== "running") return;
		const stage = record.stages.find((candidate) => candidate.id === attempt.stageId);
		if (stage === void 0) {
			await this.acceptExecutionResult(attemptId, { error: `Stage "${attempt.stageId}" has no executable contract.` });
			return;
		}
		if (stage.graph !== null && stage.graph !== void 0) {
			const cancelDeadline = this.armDeadline(runId, attemptId, attempt.deadlineAt);
			this.stageDeadlineCancels.set(attemptId, cancelDeadline);
			this.startGraphStage(runId, attemptId, record, stage);
			return;
		}
		if (stage.kind === "checks" || stage.kind === "report" || stage.producer === "engine") {
			this.startEngineStage(runId, attemptId, record, stage);
			return;
		}
		const role = stage.role === null ? void 0 : record.roles.find((candidate) => candidate.id === stage.role);
		if (role === void 0) {
			await this.acceptExecutionResult(attemptId, { error: `Stage "${attempt.stageId}" has no executable role contract.` });
			return;
		}
		if (record.templateVersion >= 3 && stage.isolation.mode === "workspace") {
			const writeCapabilities = this.ports.agent.checkWriteCapabilities?.();
			if (writeCapabilities !== void 0 && !writeCapabilities.ok) {
				await this.applyTransition(runId, (current) => current.state === "running" ? blockRun(current, {
					code: "capability-unavailable",
					message: writeCapabilities.message,
					now: this.ports.clock.now()
				}) : current);
				return;
			}
		}
		const controller = this.controllerFor(attemptId);
		const cancelDeadline = this.armDeadline(runId, attemptId, attempt.deadlineAt);
		let activation = null;
		try {
			try {
				await this.ensureWorktreeFor(record);
			} catch (error) {
				cancelDeadline();
				if (this.disposed || controller.signal.aborted) return;
				await this.acceptExecutionResult(attemptId, { error: `The run worktree is not available: ${error instanceof Error ? error.message : String(error)}` });
				return;
			}
			if (this.disposed || controller.signal.aborted) {
				cancelDeadline();
				return;
			}
			let inputs;
			let retryContext;
			let prompt;
			let outputSchema;
			try {
				retryContext = await this.readAttemptContext(record, stage, attempt);
				inputs = await this.readInputs(attempt);
				prompt = buildStagePrompt({
					run: record,
					stage,
					attempt,
					role,
					inputs,
					retryContext: retryContext ?? void 0
				});
				outputSchema = buildResultSchema({
					runId: record.id,
					stage,
					attemptId
				});
			} catch (error) {
				cancelDeadline();
				if (this.disposed || controller.signal.aborted) return;
				await this.acceptExecutionResult(attemptId, { error: `Stage preparation failed: ${error instanceof Error ? error.message : String(error)}` });
				return;
			}
			if (this.disposed || controller.signal.aborted) {
				cancelDeadline();
				return;
			}
			try {
				activation = await this.ports.agent.startStage({
					rootSessionId: record.session.mainSessionId ?? "",
					attemptId,
					stageId: stage.id,
					cwd: this.stageCwd(record),
					rolePreset: role.preset,
					model: record.agentModels?.[role.id],
					prompt,
					outputSchema,
					signal: controller.signal
				});
			} catch (error) {
				cancelDeadline();
				if (this.disposed || controller.signal.aborted) return;
				await this.acceptExecutionResult(attemptId, { error: `Stage activation could not start: ${error instanceof Error ? error.message : String(error)}` });
				return;
			}
			if (this.disposed || controller.signal.aborted) {
				cancelDeadline();
				await this.disposeActivation(activation);
				return;
			}
			const started = activation;
			if (this.attachActivity(runId, attempt, started.childSessionId, stage.limits.maxAttemptMs)) cancelDeadline();
			const completion = (async () => {
				const settled = await this.raceActivation(started, controller.signal);
				cancelDeadline();
				try {
					if (settled.kind === "result") await this.acceptExecutionResult(attemptId, this.envelopeFromResult(settled.result));
					else if (settled.kind === "rejected") await this.acceptExecutionResult(attemptId, { error: `Stage activation failed: ${settled.message}` });
				} catch (error) {
					this.report("Attempt result processing failed.", runId, attemptId, error instanceof Error ? error.message : String(error));
				} finally {
					this.releaseActivity(attemptId);
					await this.disposeActivation(started);
				}
			})();
			this.track(completion);
		} finally {
			if (activation === null) cancelDeadline();
		}
	}
	armDeadline(runId, attemptId, deadlineAt) {
		if (deadlineAt === null) return () => void 0;
		const delay = Math.max(0, deadlineAt - this.ports.clock.now());
		return this.armTimer(delay, async () => {
			const record = this.cache.get(runId);
			if (record === void 0 || record.activeAttemptId !== attemptId) return;
			const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
			if (attempt === void 0 || attempt.state !== "running") return;
			await this.acceptExecutionResult(attemptId, { timedOut: true });
		});
	}
	/**
	* Subscribe to child-session activity for one running attempt and switch it
	* to an activity-aware deadline. `attempt.deadlineAt` seeds the deadline, so
	* an inherited stage anchor still applies before the first activity. Returns
	* false when the port has no watcher (or it cannot be attached), leaving the
	* preparation wall-clock timer in place.
	*/
	attachActivity(runId, attempt, childSessionId, maxAttemptMs) {
		const agent = this.ports.agent;
		if (agent.watchActivity === void 0) return false;
		let unsubscribe;
		try {
			unsubscribe = agent.watchActivity(childSessionId, () => {
				this.handleAttemptActivity(attempt.id);
			});
		} catch (error) {
			this.report("Stage activity watcher could not be attached.", runId, attempt.id, error instanceof Error ? error.message : String(error));
			return false;
		}
		const state = {
			attemptId: attempt.id,
			runId,
			maxAttemptMs,
			effectiveDeadline: attempt.deadlineAt,
			lastActivityAt: null,
			lastPersistedAt: this.ports.clock.now(),
			unsubscribe,
			timerCancel: null
		};
		this.activity.set(attempt.id, state);
		this.armActivityTimer(state);
		return true;
	}
	armActivityTimer(state) {
		const previous = state.timerCancel;
		state.timerCancel = null;
		previous?.();
		const deadline = state.effectiveDeadline;
		if (deadline === null) return;
		state.timerCancel = this.armTimer(Math.max(0, deadline - this.ports.clock.now()), () => this.onActivityDeadline(state.attemptId));
	}
	/** Extend the in-memory deadline and persist the anchor at a bounded rate. */
	handleAttemptActivity(attemptId) {
		const state = this.activity.get(attemptId);
		if (state === void 0) return;
		const record = this.cache.get(state.runId);
		if (record === void 0 || record.activeAttemptId !== attemptId) return;
		const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
		if (attempt === void 0 || attempt.state !== "running") return;
		const now = this.ports.clock.now();
		const previousDeadline = state.effectiveDeadline;
		const nextDeadline = now + state.maxAttemptMs;
		state.effectiveDeadline = nextDeadline;
		state.lastActivityAt = now;
		if (previousDeadline === null || nextDeadline > previousDeadline) this.armActivityTimer(state);
		const throttleMs = Math.min(3e4, state.maxAttemptMs / 4);
		if (now - state.lastPersistedAt < throttleMs) return;
		state.lastPersistedAt = now;
		this.track(this.persistActivity(attemptId, now));
	}
	/**
	* Persist one activity observation through the normal CAS path. A committed
	* write may carry a newer deadline than the in-memory estimate, so re-arm
	* from it. No journal event is appended by the transition.
	*/
	async persistActivity(attemptId, now) {
		const state = this.activity.get(attemptId);
		if (state === void 0) return;
		const runId = state.runId;
		try {
			const outcome = await this.applyTransition(runId, (current) => recordAttemptActivity(current, {
				attemptId,
				now
			}));
			if (outcome.kind !== "committed") return;
			const live = this.activity.get(attemptId);
			if (live === void 0) return;
			const deadline = outcome.record.attempts.find((candidate) => candidate.id === attemptId)?.deadlineAt ?? null;
			if (deadline !== null && (live.effectiveDeadline === null || deadline > live.effectiveDeadline)) {
				live.effectiveDeadline = deadline;
				this.armActivityTimer(live);
			}
		} catch (error) {
			this.report("Attempt activity could not be persisted.", runId, attemptId, error instanceof Error ? error.message : String(error));
		}
	}
	/**
	* Activity-aware deadline timer. Activity that raced the timer re-arms it;
	* otherwise the attempt times out through the existing result path.
	*/
	async onActivityDeadline(attemptId) {
		const state = this.activity.get(attemptId);
		if (state === void 0) return;
		const record = this.cache.get(state.runId);
		if (record === void 0 || record.activeAttemptId !== attemptId) return;
		const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
		if (attempt === void 0 || attempt.state !== "running") return;
		if (state.effectiveDeadline !== null && state.effectiveDeadline > this.ports.clock.now()) {
			this.armActivityTimer(state);
			return;
		}
		await this.acceptExecutionResult(attemptId, { timedOut: true });
	}
	/** Detach the watcher, cancel its timer, and forget the attempt's state. */
	releaseActivity(attemptId) {
		const state = this.activity.get(attemptId);
		if (state === void 0) return;
		this.activity.delete(attemptId);
		const cancel = state.timerCancel;
		state.timerCancel = null;
		cancel?.();
		try {
			state.unsubscribe();
		} catch (error) {
			this.report("Stage activity watcher could not be released.", state.runId, attemptId, error instanceof Error ? error.message : String(error));
		}
	}
	raceActivation(activation, signal) {
		return new Promise((resolve) => {
			let settled = false;
			let onAbort = null;
			const finish = (value) => {
				if (settled) return;
				settled = true;
				if (onAbort !== null) signal.removeEventListener("abort", onAbort);
				resolve(value);
			};
			if (signal.aborted) {
				finish({ kind: "aborted" });
				return;
			}
			onAbort = () => finish({ kind: "aborted" });
			signal.addEventListener("abort", onAbort, { once: true });
			activation.result.then((result) => finish({
				kind: "result",
				result
			}), (error) => finish({
				kind: "rejected",
				message: error instanceof Error ? error.message : String(error)
			}));
		});
	}
	async readPromptArtifact(ref) {
		const decoder = new TextDecoder("utf-8", { fatal: true });
		const bytes = await this.ports.artifacts.get(ref);
		if (bytes.length !== ref.bytes) throw new Error(`Input artifact "${ref.name}" has ${bytes.length} bytes; expected ${ref.bytes}.`);
		if (await this.ports.hash.sha256Hex(bytes) !== ref.sha256) throw new Error(`Input artifact "${ref.name}" does not match its accepted SHA-256 digest.`);
		return {
			ref,
			content: decoder.decode(bytes)
		};
	}
	async readInputs(attempt) {
		const inputs = [];
		for (const ref of attempt.inputRefs) inputs.push(await this.readPromptArtifact(ref));
		return inputs;
	}
	retryAttemptContext(record, attempt) {
		const stage = record.stages.find((candidate) => candidate.id === attempt.stageId);
		return {
			stageId: attempt.stageId,
			stageName: stage?.name ?? attempt.stageId,
			number: attempt.number,
			state: attempt.state,
			failureCode: attempt.failure?.code ?? null,
			summary: attempt.result?.summary ?? null,
			failureMessage: attempt.failure?.message ?? null
		};
	}
	latestSupersededArtifact(record, name) {
		let latest;
		for (const artifact of record.artifacts) {
			if (artifact.name !== name || artifact.superseded !== true) continue;
			if (latest === void 0 || artifact.acceptedAt >= latest.acceptedAt) latest = artifact;
		}
		return latest;
	}
	retryDiffMetadata(ref, baseCommit) {
		const commit = ref.commitId ?? "not recorded";
		const inspection = ref.commitId === void 0 ? "The producing commit was not recorded; inspect the run worktree to read the complete diff." : `Inspect commit ${ref.commitId} or the worktree to read the complete diff.`;
		const lines = [
			"The full diff body is omitted from this retry context. This is metadata only and cannot satisfy any gate.",
			"",
			`- Commit: ${commit}`
		];
		if (baseCommit !== null && ref.commitId !== void 0) lines.push(`- Range: ${baseCommit}..${ref.commitId}`);
		lines.push(`- Captured bytes: ${ref.bytes}`, `- SHA-256: ${ref.sha256}`, "", inspection);
		return lines.join("\n");
	}
	/**
	* Build the retry handoff from the existing record, accepted artifacts, and
	* the worktree HEAD. The run record is never extended and no previous child
	* transcript is read. Missing worktree/artifact data becomes a prompt note,
	* never a stage failure.
	*/
	async readAttemptContext(record, stage, attempt) {
		if (attempt.number <= 1) return null;
		const attemptIndex = record.attempts.findIndex((candidate) => candidate.id === attempt.id);
		const prior = attemptIndex < 0 ? record.attempts.filter((candidate) => candidate.id !== attempt.id) : record.attempts.slice(0, attemptIndex);
		let trigger = null;
		for (const candidate of prior) if (candidate.failure !== null) trigger = candidate;
		const history = prior.filter((candidate) => candidate.stageId === stage.id || candidate.id === trigger?.id).map((candidate) => this.retryAttemptContext(record, candidate));
		const notes = [];
		const evidence = [];
		const acceptedNames = new Set(attempt.inputRefs.map((ref) => ref.name));
		for (const name of RETRY_EVIDENCE_NAMES) {
			if (acceptedNames.has(name)) continue;
			const ref = this.latestSupersededArtifact(record, name);
			if (ref === void 0) continue;
			if (name === "implement.diff") {
				evidence.push({
					ref,
					content: this.retryDiffMetadata(ref, record.worktree?.baseCommit ?? null)
				});
				continue;
			}
			try {
				evidence.push(await this.readPromptArtifact(ref));
			} catch (error) {
				notes.push(`Previous artifact "${name}" could not be loaded for retry context and was omitted: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
		let worktree = null;
		const binding = record.worktree;
		if (binding !== null && binding !== void 0) {
			let headCommit = null;
			const port = this.ports.worktree;
			if (port === void 0) notes.push("The run worktree HEAD could not be read because worktree support is unavailable.");
			else {
				try {
					headCommit = await port.head(binding);
				} catch (error) {
					notes.push(`The run worktree HEAD could not be read: ${error instanceof Error ? error.message : String(error)}. Inspect the worktree before editing.`);
				}
				if (headCommit === null) notes.push("The run worktree HEAD was not available; its current commit is unknown.");
			}
			worktree = {
				branch: binding.branch,
				baseCommit: binding.baseCommit,
				headCommit
			};
		}
		let immediateFeedback = null;
		if (trigger !== null) {
			if (trigger.state === "needs_revision" || trigger.failure?.code === "needs-revision") {
				const summary = trigger.result?.summary;
				immediateFeedback = evidence.some((item) => item.ref.name === "review.md") && summary !== void 0 && summary.length > 0 ? `${summary}\n\nSee review.md under "# Prior attempt evidence (context only)" for the full findings.` : trigger.failure?.message ?? summary ?? null;
			} else immediateFeedback = trigger.failure?.message ?? trigger.result?.summary ?? null;
		}
		if (immediateFeedback === null && attempt.feedback !== null && attempt.feedback.length > 0) immediateFeedback = attempt.feedback;
		return {
			trigger: trigger === null ? null : this.retryAttemptContext(record, trigger),
			previousAttempts: history,
			worktree,
			immediateFeedback,
			priorEvidence: evidence,
			notes
		};
	}
	async disposeActivation(activation) {
		try {
			await activation.dispose();
		} catch (error) {
			this.report("Stage activation dispose failed.", null, null, error instanceof Error ? error.message : String(error));
		}
	}
	taskControllerFor(attemptId) {
		let controller = this.taskControllers.get(attemptId);
		if (controller === void 0) {
			controller = new AbortController();
			this.taskControllers.set(attemptId, controller);
		}
		return controller;
	}
	abortTaskAttempt(attemptId) {
		const controller = this.taskControllers.get(attemptId);
		this.taskControllers.delete(attemptId);
		controller?.abort();
	}
	abortRunTaskAttempts(record) {
		for (const attempt of record.taskAttempts ?? []) if (attempt.state === "running" || attempt.state === "queued") this.abortTaskAttempt(attempt.id);
	}
	startGraphStage(runId, attemptId, record, stage) {
		const plan = record.plan;
		if (plan === null || plan === void 0 || plan.approvedAt === null || plan.requestId !== null) {
			this.acceptExecutionResult(attemptId, { error: `Stage "${stage.id}" has no approved plan to execute.` });
			return;
		}
		if (record.tasks === void 0 || record.tasks.length === 0) {
			this.acceptExecutionResult(attemptId, { error: `Stage "${stage.id}" has no task records for its approved plan.` });
			return;
		}
		this.kick(runId);
	}
	/**
	* One deterministic scheduler turn: merge accepted tasks one at a time,
	* dispatch ready tasks within the concurrency/write-scope budget, or finish
	* the Implement stage when every task is merged. Returns true when it made a
	* state change that the drive loop should re-evaluate.
	*/
	async driveGraphStage(runId) {
		const record = this.cache.get(runId);
		if (record === void 0 || record.state !== "running") return false;
		const stage = record.activeStageId === null ? void 0 : record.stages.find((candidate) => candidate.id === record.activeStageId);
		if (stage === void 0 || stage.graph === null || stage.graph === void 0) return false;
		const attempt = record.attempts.find((candidate) => candidate.id === record.activeAttemptId);
		if (attempt === void 0 || attempt.state !== "running") return false;
		if (attempt.deadlineAt !== null && this.ports.clock.now() >= attempt.deadlineAt) {
			await this.acceptExecutionResult(attempt.id, { timedOut: true });
			return false;
		}
		const plan = record.plan;
		if (plan === null || plan === void 0 || plan.approvedAt === null) return false;
		const graph = stage.graph;
		const tasks = record.tasks ?? [];
		if (tasks.some((task) => task.merge.state === "merging")) return false;
		if (tasks.length > 0 && tasks.every((task) => task.state === "passed" && task.merge.state === "merged")) {
			await this.finishGraphStage(runId, attempt.id, stage, plan);
			return false;
		}
		const pendingMerge = tasks.find((task) => task.state === "passed" && task.merge.state === "pending");
		if (pendingMerge !== void 0) {
			const started = await this.applyTransition(runId, (current) => startTaskMerge(current, {
				taskId: pendingMerge.id,
				now: this.ports.clock.now()
			}));
			if (started.kind === "committed") {
				this.launchTaskMerge(runId, pendingMerge.id);
				return true;
			}
			if (started.kind === "rejected") this.report("Task merge could not start.", runId, null, started.error.message);
			return false;
		}
		const ready = readyTaskIds({
			graph: plan.graph,
			tasks: tasks.map((task) => ({
				id: task.id,
				state: task.state,
				merged: task.merge.state === "merged"
			})),
			capacity: graph.maxConcurrency
		});
		let dispatched = false;
		for (const taskId of ready) {
			if (this.disposed) return false;
			const attemptId = this.ports.ids.nextAttemptId();
			const outcome = await this.applyTransition(runId, (current) => reserveTaskAttempt(current, {
				taskId,
				attemptId,
				now: this.ports.clock.now(),
				fencingToken: current.nextFencingToken
			}));
			if (outcome.kind === "committed") {
				this.launchTaskAttempt(runId, taskId, attemptId, outcome.record);
				dispatched = true;
			} else if (outcome.kind === "rejected") this.report("Task dispatch was refused.", runId, attemptId, outcome.error.message);
		}
		if (dispatched) return true;
		if (!tasks.some((task) => task.state === "running")) {
			const failed = tasks.find((task) => task.state === "failed" || task.state === "blocked");
			const message = failed === void 0 ? `The task graph has no runnable task while stage "${stage.id}" is active.` : `Task "${failed.id}" did not complete, so no dependent task can start.`;
			await this.applyTransition(runId, (current) => current.state === "running" ? blockRun(current, {
				code: failed === void 0 ? "invalid-state" : "task-failed",
				message,
				now: this.ports.clock.now()
			}) : current);
		}
		return false;
	}
	launchTaskAttempt(runId, taskId, attemptId, record) {
		const operation = this.runTaskAttempt(runId, taskId, attemptId, record).catch(async (error) => {
			const detail = error instanceof Error ? error.message : String(error);
			this.report("Task attempt operation failed.", runId, attemptId, detail);
			try {
				await this.failTaskAttemptNow(runId, attemptId, {
					code: "execution-failed",
					message: `Task attempt "${attemptId}" failed unexpectedly: ${detail}`
				});
			} catch (failureError) {
				this.report("Task attempt could not be marked failed.", runId, attemptId, failureError instanceof Error ? failureError.message : String(failureError));
			}
		});
		this.track(operation);
	}
	async runTaskAttempt(runId, taskId, attemptId, record) {
		const worktreePort = this.ports.worktree;
		const attempt = record.taskAttempts?.find((candidate) => candidate.id === attemptId);
		const plan = record.plan;
		const stage = record.activeStageId === null ? void 0 : record.stages.find((candidate) => candidate.id === record.activeStageId);
		const node = plan?.graph.tasks.find((candidate) => candidate.id === taskId);
		const role = node === void 0 ? void 0 : plan?.graph.roles.find((candidate) => candidate.id === node.role);
		const baseCommit = attempt?.baseCommit ?? null;
		if (worktreePort?.createTask === void 0 || attempt === void 0 || plan === null || plan === void 0 || stage === void 0 || node === void 0 || role === void 0 || baseCommit === null) {
			await this.failTaskAttemptNow(runId, attemptId, {
				code: "execution-failed",
				message: "Task attempt prerequisites (role, plan, worktree port, or base commit) are unavailable."
			});
			return;
		}
		const controller = this.taskControllerFor(attemptId);
		let binding;
		try {
			binding = await worktreePort.createTask({
				workspacePath: record.workspacePath,
				runId,
				taskId,
				attemptId,
				attemptNumber: attempt.number,
				baseCommit
			});
		} catch (error) {
			await this.failTaskAttemptNow(runId, attemptId, {
				code: "execution-failed",
				message: `Task worktree could not be created: ${error instanceof Error ? error.message : String(error)}`
			});
			return;
		}
		const started = await this.applyTransition(runId, (current) => startTaskAttempt(current, {
			attemptId,
			worktree: binding,
			branch: binding.branch,
			now: this.ports.clock.now()
		}));
		if (started.kind !== "committed") {
			if (started.kind === "rejected") this.report("Task attempt could not start.", runId, attemptId, started.error.message);
			await this.discardTaskWorktree(binding, record.workspacePath, true);
			this.taskControllers.delete(attemptId);
			return;
		}
		const startedAttempt = started.record.taskAttempts?.find((candidate) => candidate.id === attemptId);
		let timedOut = false;
		let timerCancel = () => void 0;
		if (startedAttempt?.deadlineAt != null) timerCancel = this.armTimer(Math.max(0, startedAttempt.deadlineAt - this.ports.clock.now()), () => {
			timedOut = true;
			controller.abort();
		});
		try {
			let prompt;
			try {
				const stageAttempt = started.record.attempts.find((candidate) => candidate.id === started.record.activeAttemptId);
				const inputs = stageAttempt === void 0 ? [] : await this.readInputs(stageAttempt);
				prompt = buildTaskPrompt({
					run: started.record,
					stage,
					task: node,
					role,
					model: attempt.model,
					baseCommit,
					dependsOnCommits: attempt.number > 0 ? this.taskDependencyCommits(started.record, taskId) : {},
					feedback: attempt.feedback,
					inputs
				});
			} catch (error) {
				await this.failTaskAttemptNow(runId, attemptId, {
					code: "execution-failed",
					message: `Task prompt could not be built: ${error instanceof Error ? error.message : String(error)}`
				});
				return;
			}
			let activation;
			try {
				activation = await this.ports.agent.startStage({
					rootSessionId: started.record.session.mainSessionId ?? "",
					attemptId,
					stageId: `${stage.id}-${taskId}`,
					cwd: binding.workspaceRoot ?? binding.path,
					rolePreset: role.preset,
					model: attempt.model,
					prompt,
					outputSchema: null,
					summaryText: true,
					signal: controller.signal
				});
			} catch (error) {
				await this.failTaskAttemptNow(runId, attemptId, {
					code: "execution-failed",
					message: `Task activation could not start: ${error instanceof Error ? error.message : String(error)}`
				});
				return;
			}
			const attached = await this.applyTransition(runId, (current) => attachTaskChild(current, {
				attemptId,
				childSessionId: activation.childSessionId,
				now: this.ports.clock.now()
			}));
			if (attached.kind === "rejected") this.report("Task child session could not be recorded.", runId, attemptId, attached.error.message);
			const settled = await this.raceActivation(activation, controller.signal);
			await this.disposeActivation(activation);
			if (this.disposed) return;
			if (controller.signal.aborted && !timedOut) return;
			const usage = settled.kind === "result" ? settled.result.usage ?? null : null;
			if (timedOut) {
				await this.failTaskAttemptNow(runId, attemptId, {
					code: "execution-timeout",
					message: `Task attempt "${attemptId}" exceeded its deadline.`
				}, usage);
				return;
			}
			if (settled.kind === "rejected") {
				await this.failTaskAttemptNow(runId, attemptId, {
					code: "execution-failed",
					message: `Task activation failed: ${settled.message}`
				});
				return;
			}
			if (settled.kind === "aborted") return;
			if (settled.result.stopReason !== "completed") {
				const diagnostic = settled.result.diagnostic === void 0 || settled.result.diagnostic.length === 0 ? "" : ` Diagnostic: ${settled.result.diagnostic}`;
				await this.failTaskAttemptNow(runId, attemptId, {
					code: "execution-failed",
					message: `Task activation stopped with reason "${settled.result.stopReason}".${diagnostic}`
				}, usage);
				return;
			}
			const outcome = await this.computeTaskAttemptOutcome(runId, started.record, stage, node, binding, attempt, settled.result, controller.signal);
			if (this.disposed) return;
			if (outcome.kind === "failure") await this.failTaskAttemptNow(runId, attemptId, outcome, usage);
			else if (startedAttempt?.deadlineAt != null && this.ports.clock.now() >= startedAttempt.deadlineAt) await this.failTaskAttemptNow(runId, attemptId, {
				code: "execution-timeout",
				message: `Task attempt "${attemptId}" exceeded its deadline.`
			}, usage);
			else {
				const committed = await this.applyTransition(runId, (current) => passTaskAttempt(current, {
					attemptId,
					summary: outcome.summary,
					commitId: outcome.commitId,
					gateResults: outcome.gateResults,
					usage,
					now: this.ports.clock.now()
				}));
				if (committed.kind === "rejected") this.report("Task attempt pass was refused.", runId, attemptId, committed.error.message);
			}
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			this.report("Task attempt failed unexpectedly.", runId, attemptId, detail);
			try {
				await this.failTaskAttemptNow(runId, attemptId, {
					code: "execution-failed",
					message: `Task attempt "${attemptId}" failed unexpectedly: ${detail}`
				});
			} catch (failureError) {
				this.report("Task attempt could not be marked failed.", runId, attemptId, failureError instanceof Error ? failureError.message : String(failureError));
			}
		} finally {
			timerCancel();
			this.taskControllers.delete(attemptId);
			try {
				await this.discardTaskWorktree(binding, record.workspacePath, false);
			} catch (error) {
				this.report("Task worktree cleanup failed.", runId, attemptId, error instanceof Error ? error.message : String(error));
			}
		}
		if (!this.disposed) this.kick(runId);
	}
	taskDependencyCommits(record, taskId) {
		return (record.tasks?.find((candidate) => candidate.id === taskId))?.dependsOnCommits ?? {};
	}
	async computeTaskAttemptOutcome(runId, record, stage, node, binding, attempt, result, signal) {
		const port = this.ports.worktree;
		const roleProfile = record.plan?.graph.roles.find((role) => role.id === node.role);
		const baseCommit = attempt.baseCommit ?? binding.baseCommit;
		let commitId;
		try {
			const committed = await port?.commit({
				binding,
				message: `factory(${runId}): task ${node.id} attempt ${attempt.number}`,
				skipHooks: record.skipHooks === true
			});
			if (committed === void 0) return {
				kind: "failure",
				code: "execution-failed",
				message: "No worktree port to commit the task."
			};
			commitId = committed.commitId;
			if (commitId === null) {
				if (committed.headCommit === baseCommit) {
					if (roleProfile?.capability === "readOnly" && node.writeScope.length === 0) commitId = baseCommit;
					else return {
						kind: "failure",
						code: "gate-failed",
						message: `Task "${node.id}" produced no changes to commit.`
					};
				} else commitId = committed.headCommit;
			}
		} catch (error) {
			return {
				kind: "failure",
				code: "execution-failed",
				message: `Task worktree could not be committed: ${error instanceof Error ? error.message : String(error)}`
			};
		}
		if (port?.changedFiles === void 0) return {
			kind: "failure",
			code: "execution-failed",
			message: "The host cannot list changed files, so the task write-scope gate cannot run."
		};
		let changed;
		try {
			changed = await port.changedFiles({
				binding,
				fromCommit: baseCommit,
				toCommit: commitId
			});
		} catch (error) {
			return {
				kind: "failure",
				code: "execution-failed",
				message: `Task changed files could not be listed: ${error instanceof Error ? error.message : String(error)}`
			};
		}
		const protectedPaths = workspaceProtectedPaths(binding, stage.graph?.protectedPaths !== void 0 && stage.graph.protectedPaths.length > 0 ? stage.graph.protectedPaths : PROTECTED_TASK_PATHS);
		const violations = [];
		for (const file of changed) if (isProtectedTaskPath(file, protectedPaths)) violations.push(`Protected path "${file}" cannot be written by a task.`);
		else if (!writeScopeAllows(node.writeScope, file)) violations.push(`Changed file "${file}" is outside the approved write scope.`);
		const gateResults = [{
			gateId: `task.${node.id}.scope`,
			type: "artifact",
			status: violations.length === 0 ? "pass" : "fail",
			reasons: violations.map((violation) => truncateCodePoints(violation, MAX_GATE_REASON_CHARS)),
			evidence: [{
				kind: "artifact",
				detail: truncateUtf8Bytes(`changed ${JSON.stringify(changed)}; writeScope ${JSON.stringify(node.writeScope)}; commit ${commitId}`, MAX_GATE_EVIDENCE_CHARS)
			}],
			evaluatedAt: this.ports.clock.now()
		}];
		if (violations.length > 0) return {
			kind: "failure",
			code: "gate-failed",
			message: truncateCodePoints(`Task "${node.id}" write-scope gate failed: ${violations.join("; ")}`, MAX_FEEDBACK_CHARS)
		};
		const checks = (record.verification ?? []).filter((command) => node.checks.includes(command.id));
		const checkFailures = [];
		const cwd = binding.workspaceRoot ?? binding.path;
		for (const command of checks) {
			const gate = {
				id: `task-check.${command.id}`,
				type: "command",
				required: true,
				argv: command.argv,
				timeoutMs: command.timeoutMs,
				maxOutputBytes: command.maxOutputBytes
			};
			const gateResult = await this.evaluateCommandGate(gate, cwd, signal);
			gateResults.push(gateResult);
			if (gateResult.status === "fail") checkFailures.push(`Task check "${command.id}" failed: ${gateResult.reasons.join("; ") || "no reason given"}`);
		}
		if (checkFailures.length > 0) return {
			kind: "failure",
			code: "gate-failed",
			message: truncateCodePoints(`Task "${node.id}" checks failed: ${checkFailures.join(" | ")}`, MAX_FEEDBACK_CHARS)
		};
		const text = result.text?.trim() ?? "";
		return {
			kind: "pass",
			summary: text.length > 0 ? truncateCodePoints(text, MAX_FEEDBACK_CHARS) : `Task "${node.id}" completed.`,
			commitId,
			gateResults
		};
	}
	async failTaskAttemptNow(runId, attemptId, failure, usage) {
		const failureInput = usage === void 0 || usage === null ? {
			attemptId,
			failure,
			now: this.ports.clock.now()
		} : {
			attemptId,
			failure,
			usage,
			now: this.ports.clock.now()
		};
		const outcome = await this.applyTransition(runId, (current) => failTaskAttempt(current, failureInput));
		if (outcome.kind === "rejected") this.report("Task attempt failure was refused.", runId, attemptId, outcome.error.message);
		if (!this.disposed) this.kick(runId);
	}
	launchTaskMerge(runId, taskId) {
		const operation = this.runTaskMerge(runId, taskId).catch((error) => {
			this.report("Task integration failed.", runId, null, error instanceof Error ? error.message : String(error));
		});
		this.track(operation);
	}
	async runTaskMerge(runId, taskId) {
		const controller = this.runTaskControllerFor(runId);
		try {
			await this.runTaskMergeInner(runId, taskId, controller);
		} finally {
			if (this.runTaskControllers.get(runId) === controller) this.runTaskControllers.delete(runId);
		}
	}
	runTaskControllerFor(runId) {
		const existing = this.runTaskControllers.get(runId);
		if (existing !== void 0 && !existing.signal.aborted) return existing;
		const controller = new AbortController();
		this.runTaskControllers.set(runId, controller);
		return controller;
	}
	async runTaskMergeInner(runId, taskId, controller) {
		if (controller.signal.aborted || this.disposed) return;
		const record = this.cache.get(runId);
		const port = this.ports.worktree;
		const binding = record?.worktree ?? null;
		const task = record?.tasks?.find((candidate) => candidate.id === taskId);
		if (record === void 0 || port?.merge === void 0 || binding === null || binding === void 0 || task === void 0) {
			await this.failTaskMergeNow(runId, taskId, "merge-failed", "Task integration prerequisites are unavailable.");
			return;
		}
		if (task.branch === null) {
			await this.failTaskMergeNow(runId, taskId, "merge-failed", `Task "${taskId}" has no task branch.`);
			return;
		}
		const previousHead = record.headCommit ?? binding.baseCommit;
		let merged;
		try {
			const result = await port.merge({
				binding,
				branch: task.branch,
				message: `factory(${runId}): merge task ${taskId}`,
				signal: controller.signal,
				skipHooks: record.skipHooks === true
			});
			if (controller.signal.aborted || this.disposed) return;
			if (result.status === "conflict") {
				await this.failTaskMergeNow(runId, taskId, "merge-failed", result.message);
				return;
			}
			merged = result;
		} catch (error) {
			if (controller.signal.aborted || this.disposed) return;
			await this.failTaskMergeNow(runId, taskId, "merge-failed", `Merging task "${taskId}" failed: ${error instanceof Error ? error.message : String(error)}`);
			return;
		}
		const failures = [];
		for (const command of record.verification ?? []) {
			const gate = {
				id: `integration.${command.id}`,
				type: "command",
				required: true,
				argv: command.argv,
				timeoutMs: command.timeoutMs,
				maxOutputBytes: command.maxOutputBytes
			};
			const result = await this.evaluateCommandGate(gate, this.stageCwd(record), controller.signal);
			if (controller.signal.aborted || this.disposed) return;
			if (result.status === "fail") failures.push(`Integration check "${command.id}" failed: ${result.reasons.join("; ") || "no reason given"}`);
		}
		if (failures.length > 0) {
			if (controller.signal.aborted || this.disposed) return;
			if (port.reset === void 0) {
				await this.applyTransition(runId, (current) => current.state === "running" ? blockRun(current, {
					code: "merge-failed",
					message: `Integration verification failed and the host cannot reset the integration branch: ${failures.join(" | ")}`,
					now: this.ports.clock.now()
				}) : current);
				return;
			}
			try {
				await port.reset({
					binding,
					commitId: previousHead
				});
			} catch (error) {
				await this.applyTransition(runId, (current) => current.state === "running" ? blockRun(current, {
					code: "merge-failed",
					message: `Integration verification failed and the branch could not be reset: ${error instanceof Error ? error.message : String(error)}`,
					now: this.ports.clock.now()
				}) : current);
				return;
			}
			if (controller.signal.aborted || this.disposed) return;
			await this.failTaskMergeNow(runId, taskId, "gate-failed", `Integration verification failed after merging task "${taskId}": ${failures.join(" | ")}`);
			return;
		}
		if (controller.signal.aborted || this.disposed) return;
		const completed = await this.applyTransition(runId, (current) => completeTaskMerge(current, {
			taskId,
			mergedCommitId: merged.commitId,
			now: this.ports.clock.now()
		}));
		if (completed.kind === "rejected") this.report("Task merge completion was refused.", runId, null, completed.error.message);
		if (!this.disposed) this.kick(runId);
	}
	async failTaskMergeNow(runId, taskId, code, message) {
		const outcome = await this.applyTransition(runId, (current) => failTaskMerge(current, {
			taskId,
			code,
			message,
			now: this.ports.clock.now()
		}));
		if (outcome.kind === "rejected") this.report("Task merge failure was refused.", runId, null, outcome.error.message);
		if (!this.disposed) this.kick(runId);
	}
	async finishGraphStage(runId, attemptId, stage, plan) {
		const record = this.cache.get(runId);
		const attempt = record?.attempts.find((candidate) => candidate.id === attemptId);
		const port = this.ports.worktree;
		const binding = record?.worktree ?? null;
		const head = record?.headCommit ?? binding?.baseCommit ?? null;
		const base = binding?.baseCommit ?? null;
		if (record === void 0 || attempt === void 0 || port?.diff === void 0 || binding === null || binding === void 0 || head === null || base === null) {
			if (attempt !== void 0) await this.acceptExecutionResult(attemptId, { error: `Implement stage "${stage.id}" cannot finalize: verifiable integration state is unavailable.` });
			return;
		}
		let diff;
		try {
			diff = await port.diff({
				binding,
				fromCommit: base,
				toCommit: head
			});
		} catch (error) {
			await this.acceptExecutionResult(attemptId, { error: `Implement stage "${stage.id}" diff could not be captured: ${error instanceof Error ? error.message : String(error)}` });
			return;
		}
		const reportContent = buildTaskImplementationReport(record, plan, stage);
		const contents = /* @__PURE__ */ new Map([["implementation.md", {
			content: reportContent,
			format: "markdown"
		}]]);
		for (const capture of stage.captures ?? []) contents.set(capture.name, {
			content: boundCapturedContent(capture.name, diff.trim().length === 0 ? "No integrated changes were captured.\n" : diff, head, capture.maxBytes),
			format: "text"
		});
		const gateResults = [];
		const failedGates = [];
		for (const gate of stage.gates) {
			if (gate.type !== "artifact") continue;
			const content = contents.get(gate.artifact)?.content ?? "";
			const hash = {
				sha256: await this.ports.hash.sha256Hex(content),
				bytes: utf8ByteLength(content)
			};
			const result = this.evaluateArtifactGate(gate, content, hash);
			gateResults.push(result);
			if (result.status === "fail") failedGates.push({
				gateId: gate.id,
				reasons: result.reasons
			});
		}
		let outcome;
		if (attempt.deadlineAt !== null && this.ports.clock.now() >= attempt.deadlineAt) outcome = this.failure("execution-timeout", `Attempt "${attemptId}" exceeded its deadline.`);
		else if (failedGates.length > 0) outcome = this.failure("gate-failed", gateFailureMessage(failedGates));
		else try {
			const artifacts = await this.storeArtifacts(stage, attempt, contents, head);
			const outputContents = [{
				name: "implementation.md",
				bytes: utf8ByteLength(reportContent),
				sha256: await this.ports.hash.sha256Hex(reportContent),
				content: reportContent
			}];
			outcome = {
				kind: "pass",
				summary: `Task graph completed: ${plan.graph.tasks.length} task(s) merged and verified.`,
				artifacts,
				gateResults,
				commitId: head,
				outputContents
			};
		} catch (error) {
			outcome = this.failure("execution-failed", `Implement stage artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`);
		}
		if (await this.commitOutcome(runId, attemptId, outcome) === "accepted") {
			this.controllerFor(attemptId).abort();
			await this.notifyAttemptOutcome(runId, attemptId, outcome);
			this.kick(runId);
		}
	}
	async discardTaskWorktree(binding, workspacePath, deleteBranch) {
		const port = this.ports.worktree;
		if (port === void 0) return;
		try {
			await port.remove(binding, workspacePath, {
				force: true,
				deleteBranch
			});
		} catch (error) {
			this.report("Task worktree cleanup failed.", null, null, error instanceof Error ? error.message : String(error));
		}
	}
	async applyTransition(runId, build) {
		const built = await this.commitWithCas(runId, (current) => {
			const next = build(current);
			if (isTransitionError(next)) return {
				kind: "rejected",
				error: next
			};
			if (next === current) return {
				kind: "noop",
				record: current
			};
			return {
				kind: "write",
				record: next
			};
		});
		if (built.kind === "write") return {
			kind: "committed",
			record: built.record
		};
		if (built.kind === "noop") return {
			kind: "noop",
			record: built.record
		};
		if (built.kind === "rejected") return {
			kind: "rejected",
			error: built.error
		};
		return { kind: "stale" };
	}
	async commitWithCas(runId, build) {
		return this.withRunQueue(runId, async () => {
			for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
				if (this.disposed) return {
					kind: "nothing",
					classification: "stale"
				};
				const current = await this.currentRecord(runId);
				if (current === null) return {
					kind: "nothing",
					classification: "stale"
				};
				const built = build(current);
				if (built.kind !== "write") return built;
				const next = built.record;
				if (next.id !== current.id || next.revision !== current.revision + 1) {
					this.report("A transition did not advance the revision by exactly one.", runId, null, `current ${current.revision}, next ${next.revision}`);
					return {
						kind: "rejected",
						error: new TransitionError("invalid-input", "A transition must advance the revision by exactly one.")
					};
				}
				try {
					await this.ports.records.update(current, next);
				} catch (error) {
					const reloaded = await this.reloadRecord(runId);
					if (reloaded === null) {
						this.report("A run record disappeared during an update.", runId, null, error instanceof Error ? error.message : String(error));
						return {
							kind: "nothing",
							classification: "stale"
						};
					}
					if (reloaded.revision === current.revision) throw new EngineError("storage-failed", `Run "${runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`);
					this.cache.set(reloaded.id, reloaded);
					this.afterCommit(reloaded);
					continue;
				}
				this.cache.set(next.id, next);
				this.afterCommit(next);
				return built;
			}
			throw new EngineError("storage-failed", `Run "${runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`);
		});
	}
	async withRunQueue(runId, work) {
		const ctx = this.contextFor(runId);
		const previous = ctx.tail;
		let release = () => void 0;
		ctx.tail = new Promise((resolve) => {
			release = () => resolve();
		});
		await previous;
		try {
			return await work();
		} finally {
			release();
		}
	}
	contextFor(runId) {
		let ctx = this.contexts.get(runId);
		if (ctx === void 0) {
			ctx = {
				tail: Promise.resolve(),
				driving: false,
				driveRequested: false,
				timerCancel: null,
				timerAt: null
			};
			this.contexts.set(runId, ctx);
		}
		return ctx;
	}
	async currentRecord(runId) {
		const cached = this.cache.get(runId);
		if (cached !== void 0) return cached;
		return this.reloadRecord(runId);
	}
	async reloadRecord(runId) {
		const found = (await this.ports.records.loadAll()).find((record) => record.id === runId) ?? null;
		if (found !== null) this.cache.set(found.id, found);
		return found;
	}
	async ensureLoaded() {
		if (this.loaded) return;
		if (this.loading !== null) {
			await this.loading;
			return;
		}
		const loading = (async () => {
			const records = await this.ports.records.loadAll();
			for (const record of records) this.cache.set(record.id, record);
			this.loaded = true;
		})().finally(() => {
			this.loading = null;
		});
		this.loading = loading;
		await loading;
	}
	controllerFor(attemptId) {
		let controller = this.controllers.get(attemptId);
		if (controller === void 0) {
			controller = new AbortController();
			this.controllers.set(attemptId, controller);
		}
		return controller;
	}
	abortAttempt(attemptId) {
		const controller = this.controllers.get(attemptId);
		this.controllers.delete(attemptId);
		this.releaseActivity(attemptId);
		controller?.abort();
	}
	afterCommit(record) {
		this.abortSettledTaskControllers(record);
		this.cancelSettledStageDeadlines(record);
		if (!(record.tasks ?? []).some((task) => task.merge.state === "merging")) {
			const mergeController = this.runTaskControllers.get(record.id);
			if (mergeController !== void 0) {
				this.runTaskControllers.delete(record.id);
				mergeController.abort();
			}
		}
		if (record.state !== "blocked" && !isTerminalRunState(record.state)) return;
		this.clearRunTimer(record.id);
		this.track(this.finalizeRun(record));
	}
	abortSettledTaskControllers(record) {
		for (const attempt of record.taskAttempts ?? []) {
			if (attempt.state === "running" || attempt.state === "queued") continue;
			const controller = this.taskControllers.get(attempt.id);
			if (controller === void 0) continue;
			this.taskControllers.delete(attempt.id);
			controller.abort();
		}
	}
	cancelSettledStageDeadlines(record) {
		for (const [attemptId, cancel] of this.stageDeadlineCancels) {
			const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
			if (attempt === void 0) continue;
			if (attempt.state === "running" && record.activeAttemptId === attemptId) continue;
			this.stageDeadlineCancels.delete(attemptId);
			cancel();
		}
	}
	/**
	* Send the Captain its final coordination notice. The Captain session stays
	* live (and therefore inspectable in DSH) until the engine/plugin is
	* disposed; releasing the root at run end would remove the live session from
	* the UI as soon as the user tried to read it.
	*/
	async finalizeRun(record) {
		if (this.finalizedRunIds.has(record.id)) return;
		this.finalizedRunIds.add(record.id);
		const rootSessionId = record.session.mainSessionId;
		try {
			if (rootSessionId !== null && this.liveRoots.has(rootSessionId)) {
				const finalArtifact = await this.captainFinalArtifact(record);
				this.notifyCaptain(record, buildCaptainFinal(record, finalArtifact));
			}
		} catch (error) {
			this.report("Captain final notice could not be prepared.", record.id, null, error instanceof Error ? error.message : String(error));
		}
		if (record.state === "completed") {
			if (record.delivery?.mode === "github-pr") {
				const status = record.github?.delivery?.status;
				if (status !== "failed" && status !== "succeeded") await this.deliverGitHubRun(record);
			} else await this.publishCompletedRun(record);
			await this.removeRunWorktree(record);
		}
	}
	/**
	* Land a completed run's files in the main working tree when the run branch
	* is a safe fast-forward of the branch the workspace started on. The branch
	* is retained either way; refusals and failures are diagnostics only.
	*/
	async publishCompletedRun(record) {
		const binding = record.worktree;
		const port = this.ports.worktree;
		if (binding === null || binding === void 0 || port === void 0) return;
		if (port.publish === void 0) return;
		const commitId = record.headCommit ?? null;
		if (commitId === null) return;
		try {
			const result = await port.publish({
				binding,
				workspacePath: record.workspacePath,
				commitId
			});
			if (result.status === "skipped") this.report("Completed run was not published into its workspace.", record.id, null, result.reason);
		} catch (error) {
			this.report("Completed run could not be published into its workspace.", record.id, null, error instanceof Error ? error.message : String(error));
		}
	}
	/** Build a bounded, plain-text pull request body from the accepted record. */
	async buildPullRequestBody(record) {
		const active = record.artifacts.filter(isActiveArtifact);
		const lines = [
			"## Summary",
			"",
			truncateCodePoints(record.prompt.trim(), 2e3),
			"",
			"## Run facts",
			"",
			`- Run: ${record.id}`,
			`- Template: ${record.templateId} (v${record.templateVersion})`,
			`- Branch: ${record.worktree?.branch ?? "not recorded"}`,
			`- Head commit: ${record.headCommit ?? "not recorded"}`,
			""
		];
		const excerptNames = [
			"implementation.md",
			"test-report.md",
			"review.md",
			"plan.md"
		];
		let remaining = 4e4;
		for (const name of excerptNames) {
			if (remaining <= 0) break;
			const artifact = active.find((candidate) => candidate.name === name);
			if (artifact === void 0) continue;
			let content = "";
			try {
				content = new TextDecoder("utf-8", { fatal: false }).decode(await this.ports.artifacts.get(artifact));
			} catch {
				content = "";
			}
			const excerpt = truncateCodePoints(content, Math.min(4e3, remaining));
			if (excerpt.length === 0) continue;
			remaining -= excerpt.length;
			lines.push(`## ${name}`, "", excerpt, "");
		}
		if (active.length > 0) {
			lines.push("## Accepted artifacts", "");
			for (const artifact of active) lines.push(`- ${artifact.name} (${artifact.bytes} bytes)`);
			lines.push("");
		}
		if ((record.verification ?? []).length > 0) {
			lines.push("## Verification executed", "");
			for (const command of record.verification ?? []) lines.push(`- \`${command.argv.join(" ")}\``);
			lines.push("");
		}
		return truncateCodePoints(`${lines.join("\n")}\n`, MAX_PR_BODY_CHARS$1);
	}
	async applyRunDelivery(runId, input) {
		const outcome = await this.applyTransition(runId, (current) => {
			if (current.state !== "completed") return current;
			const base = {
				status: input.status,
				message: input.message ?? null,
				now: this.ports.clock.now()
			};
			return recordRunDelivery(current, input.pullRequest === void 0 ? base : {
				...base,
				pullRequest: input.pullRequest
			});
		});
		return outcome.kind === "committed" ? outcome.record : null;
	}
	/**
	* Push the retained run branch and open/update its pull request. Delivery is
	* best-effort after the code run completes: failures are recorded on the
	* completed record and never change the code-run outcome.
	*/
	async deliverGitHubRun(record) {
		const github = this.ports.github;
		const binding = record.worktree;
		const branch = binding?.branch;
		const baseBranch = record.delivery?.baseBranch ?? binding?.targetBranch ?? null;
		const remote = record.delivery?.remote ?? null;
		if (github === void 0) {
			await this.applyRunDelivery(record.id, {
				status: "failed",
				message: "The host does not expose GitHub integration."
			});
			return;
		}
		if (binding === null || binding === void 0 || branch === void 0 || baseBranch === null || baseBranch === void 0 || remote === null || remote === void 0) {
			await this.applyRunDelivery(record.id, {
				status: "failed",
				message: "The run cannot be delivered: its branch, base branch, or remote is not recorded."
			});
			return;
		}
		const current = await this.applyRunDelivery(record.id, {
			status: "pending",
			message: null
		}) ?? this.cache.get(record.id) ?? record;
		const title = pullRequestTitle(current);
		const body = await this.buildPullRequestBody(current);
		let outcome;
		try {
			outcome = await github.deliver({
				workspacePath: current.workspacePath,
				repositoryRoot: binding.repositoryRoot,
				runId: current.id,
				branch,
				baseBranch,
				remote,
				title,
				body,
				draft: current.delivery?.draft === true,
				pullRequest: current.github?.pullRequest ?? null
			});
		} catch (error) {
			outcome = {
				status: "failed",
				message: error instanceof Error ? error.message : String(error),
				pullRequest: current.github?.pullRequest ?? null
			};
		}
		const pullRequest = outcome.pullRequest ?? current.github?.pullRequest ?? null;
		await this.applyRunDelivery(current.id, {
			status: outcome.status,
			message: outcome.message,
			pullRequest
		});
		if (outcome.status === "failed") this.report("Completed run could not be delivered as a pull request.", current.id, null, outcome.message);
	}
	/**
	* A completed v3 run retains its branch but removes its worktree after the
	* publish attempt. A failed cleanup is a diagnostic only; the run result is
	* already committed.
	*/
	async removeRunWorktree(record) {
		const binding = record.worktree;
		if (binding === null || binding === void 0) return;
		const port = this.ports.worktree;
		if (port === void 0) return;
		try {
			await port.remove(binding, record.workspacePath, { force: true });
		} catch (error) {
			this.report("Completed run worktree could not be removed.", record.id, null, error instanceof Error ? error.message : String(error));
		}
	}
	/** The accepted completion artifact, shown to the Captain for its sign-off. */
	async captainFinalArtifact(record) {
		if (record.state !== "completed") return null;
		const ref = record.artifacts.find((artifact) => artifact.name === record.completion.artifact);
		if (ref === void 0) return null;
		const [artifact] = await this.captainArtifacts([ref]);
		return artifact ?? null;
	}
	/** A settled attempt that did not end the run is reported to the Captain. */
	async notifyAttemptOutcome(runId, attemptId, outcome) {
		const record = this.cache.get(runId);
		if (record === void 0) return;
		if (record.state === "blocked" || isTerminalRunState(record.state)) return;
		const attempt = record.attempts.find((candidate) => candidate.id === attemptId);
		if (attempt === void 0) return;
		if (attempt.state === "passed") {
			const artifacts = outcome.kind === "pass" ? outcome.outputContents : [];
			this.notifyCaptain(record, buildCaptainStagePassed(record, attempt, artifacts));
		} else if (attempt.state === "failed" || attempt.state === "blocked" || attempt.state === "needs_revision") this.notifyCaptain(record, buildCaptainStageFailed(record, attempt));
	}
	/** Read accepted artifacts as Markdown for the Captain's coordination messages. */
	async captainArtifacts(refs) {
		const decoder = new TextDecoder("utf-8", { fatal: true });
		const artifacts = [];
		for (const ref of refs) {
			let content;
			try {
				content = decoder.decode(await this.ports.artifacts.get(ref));
			} catch (error) {
				this.report("Accepted artifact content could not be read for the Captain.", null, null, error instanceof Error ? error.message : String(error));
				content = "[The engine could not read this accepted artifact for display.]";
			}
			artifacts.push({
				name: ref.name,
				bytes: ref.bytes,
				sha256: ref.sha256,
				content
			});
		}
		return artifacts;
	}
	/** Best-effort delivery; Captain availability never gates the run. */
	notifyCaptain(record, message) {
		const rootSessionId = record.session.mainSessionId;
		if (rootSessionId === null || !this.liveRoots.has(rootSessionId)) return;
		try {
			this.ports.agent.wakeCaptain({
				rootSessionId,
				message
			});
		} catch (error) {
			this.report("Captain notification failed.", record.id, null, error instanceof Error ? error.message : String(error));
		}
	}
	releaseRootSession(sessionId) {
		if (!this.liveRoots.has(sessionId)) return;
		this.liveRoots.delete(sessionId);
		this.track((async () => {
			await this.releaseRootHandle(sessionId);
		})());
	}
	async releaseRootHandle(sessionId) {
		this.liveRoots.delete(sessionId);
		try {
			await this.ports.agent.releaseRoot(sessionId);
		} catch (error) {
			this.report("Run root release failed.", null, null, error instanceof Error ? error.message : String(error));
		}
	}
	armTimer(delayMs, onFire) {
		this.pendingTimers += 1;
		let settled = false;
		const cancelClock = this.ports.clock.setTimeout(() => {
			if (settled) return;
			settled = true;
			this.pendingTimers -= 1;
			const operation = (async () => {
				try {
					await onFire();
				} catch (error) {
					this.report("Scheduled engine work failed.", null, null, error instanceof Error ? error.message : String(error));
				}
			})();
			this.track(operation);
			this.checkIdle();
		}, Math.max(0, delayMs));
		return () => {
			if (settled) return;
			settled = true;
			cancelClock();
			this.pendingTimers -= 1;
			this.checkIdle();
		};
	}
	scheduleWaitTimer(runId, at) {
		this.clearRunTimer(runId);
		const ctx = this.contextFor(runId);
		ctx.timerAt = at;
		ctx.timerCancel = this.armTimer(Math.max(0, at - this.ports.clock.now()), () => {
			ctx.timerCancel = null;
			ctx.timerAt = null;
			this.kick(runId);
		});
	}
	clearRunTimer(runId) {
		const ctx = this.contexts.get(runId);
		if (ctx === void 0) return;
		const cancel = ctx.timerCancel;
		ctx.timerCancel = null;
		ctx.timerAt = null;
		cancel?.();
	}
	async disposeInternal() {
		this.disposed = true;
		for (const ctx of this.contexts.values()) {
			const cancel = ctx.timerCancel;
			ctx.timerCancel = null;
			ctx.timerAt = null;
			cancel?.();
		}
		for (const controller of this.controllers.values()) controller.abort();
		this.controllers.clear();
		for (const controller of this.taskControllers.values()) controller.abort();
		this.taskControllers.clear();
		for (const controller of this.runTaskControllers.values()) controller.abort();
		this.runTaskControllers.clear();
		for (const cancel of this.stageDeadlineCancels.values()) cancel();
		this.stageDeadlineCancels.clear();
		for (const attemptId of Array.from(this.activity.keys())) this.releaseActivity(attemptId);
		while (this.inFlight.size > 0) await Promise.allSettled(this.inFlight);
		await Promise.allSettled(Array.from(this.liveRoots).map((sessionId) => this.releaseRootHandle(sessionId)));
		this.checkIdle();
	}
	track(promise) {
		const marker = promise.then(() => void 0, () => void 0);
		this.inFlight.add(marker);
		marker.then(() => {
			this.inFlight.delete(marker);
			this.checkIdle();
		});
		return promise;
	}
	checkIdle() {
		if (this.inFlight.size > 0 || this.pendingTimers > 0) return;
		if (this.idleWaiters.length === 0) return;
		const waiters = this.idleWaiters;
		this.idleWaiters = [];
		for (const resolve of waiters) resolve();
	}
	report(message, runId, attemptId, detail) {
		this.diagnose({
			message,
			runId,
			attemptId,
			detail
		});
	}
};
/** Convenience factory for the engine with its ports. */
function createEngine(ports, options = {}) {
	return new ExecutionEngine({
		ports,
		templates: options.templates,
		onDiagnostic: options.onDiagnostic
	});
}
// src/factory/app/errors.ts
const STATUS_BY_CODE = {
	"invalid-input": 400,
	"invalid-json": 400,
	"unsupported-template": 422,
	"unsupported-session": 422,
	"unsupported-approval": 422,
	"capability-unavailable": 422,
	"root-unavailable": 409,
	"workspace-not-git": 422,
	"workspace-dirty": 409,
	"verification-config-missing": 422,
	"verification-config-invalid": 422,
	"worktree-unavailable": 422,
	"github-preflight": 422,
	"github-unavailable": 422,
	"github-auth-required": 401,
	"github-insufficient-permission": 403,
	"github-repo-not-found": 404,
	"github-remote-conflict": 409,
	"github-not-git-repo": 422,
	"github-clone-destination-exists": 409,
	"github-clone-failed": 422,
	"github-rate-limited": 429,
	"github-flow-expired": 410,
	"github-flow-denied": 403,
	"github-device-flow-unavailable": 422,
	"github-credential-store-unavailable": 503,
	"github-flow-not-found": 404,
	"active-run-conflict": 409,
	"stale-revision": 409,
	"stale-plan": 409,
	"workspace-not-found": 404,
	"run-not-found": 404,
	"artifact-not-found": 404,
	forbidden: 403,
	"not-found": 404,
	internal: 500
};
const INTERNAL_MESSAGE = "The run service could not complete the request.";
var AppError = class extends Error {
	code;
	status;
	/** Set for field-addressed input errors such as `invalid-input`. */
	field;
	constructor(code, message, field = null, options) {
		super(message, options);
		this.name = "AppError";
		this.code = code;
		this.status = STATUS_BY_CODE[code];
		this.field = field;
	}
};
/** Serialize one typed app error to the route error envelope. */
function appErrorEnvelope(error) {
	if (error.field === null) return { error: {
		code: error.code,
		message: error.message
	} };
	return { error: {
		code: error.code,
		message: error.message,
		field: error.field
	} };
}
/** Status plus envelope for one typed app error; the route layer writes both. */
function appErrorResponse(error) {
	return {
		status: error.status,
		body: appErrorEnvelope(error)
	};
}
const ENGINE_CODES = {
	"invalid-input": "invalid-input",
	"unsupported-template": "unsupported-template",
	"unsupported-session": "unsupported-session",
	"unsupported-approval": "unsupported-approval",
	"capability-unavailable": "capability-unavailable",
	"root-unavailable": "root-unavailable",
	"workspace-not-git": "workspace-not-git",
	"workspace-dirty": "workspace-dirty",
	"verification-config-missing": "verification-config-missing",
	"verification-config-invalid": "verification-config-invalid",
	"worktree-unavailable": "worktree-unavailable",
	"github-preflight": "github-preflight",
	"github-unavailable": "github-unavailable",
	"active-run-conflict": "active-run-conflict",
	"workspace-not-found": "workspace-not-found",
	"run-not-found": "run-not-found",
	"stale-revision": "stale-revision",
	"stale-plan": "stale-plan",
	"engine-disposed": "internal",
	"storage-failed": "internal"
};
/**
* Translate a typed engine failure into a route-facing app error. Mapping is
* by `EngineError.code`, never by message text.
*/
function engineErrorToAppError(error) {
	const code = ENGINE_CODES[error.code];
	if (code !== "internal") return new AppError(code, error.message, error.field, { cause: error });
	if (error.code === "engine-disposed") return new AppError("internal", "The run service is unavailable.", null, { cause: error });
	return new AppError("internal", "The run store is unavailable.", null, { cause: error });
}
/** Safe internal error for failures that are not typed engine/app errors. */
function internalAppError(cause) {
	if (cause === void 0) return new AppError("internal", INTERNAL_MESSAGE);
	return new AppError("internal", INTERNAL_MESSAGE, null, { cause });
}
// src/factory/execution/projection.ts
function attemptsForStage(record, stageId) {
	return record.attempts.filter((attempt) => attempt.stageId === stageId);
}
function mapAttemptState(state) {
	switch (state) {
		case "queued": return "queued";
		case "running": return "running";
		case "passed": return "passed";
		case "failed":
		case "needs_revision": return "failed";
		case "blocked": return "blocked";
		case "cancelled": return "cancelled";
	}
}
/**
* A stage shows `passed` once it has a passed attempt. Otherwise a cancelled
* run shows `cancelled` for every non-passed stage, and an active stage shows
* its active attempt's state. Otherwise a blocking run shows `blocked`, a
* failed last attempt shows `failed`, and the rest are `queued`.
*/
function stageViewState(record, stageId, attempts) {
	if (record.templateVersion >= 3 && stageId === record.activeStageId && record.activeAttemptId !== null) {
		const active = attempts.find((attempt) => attempt.id === record.activeAttemptId);
		if (active !== void 0) return mapAttemptState(active.state);
	}
	if (attempts.some((attempt) => attempt.state === "passed")) return "passed";
	if (record.state === "cancelled") return "cancelled";
	if (stageId === record.activeStageId && record.activeAttemptId !== null) {
		const active = attempts.find((attempt) => attempt.id === record.activeAttemptId);
		if (active !== void 0) return mapAttemptState(active.state);
	}
	if (record.state === "blocked") return "blocked";
	const last = attempts[attempts.length - 1];
	if (last !== void 0 && last.state === "failed") return "failed";
	return "queued";
}
/** Stage steps for the detail view; one per frozen stage, in template order. */
function projectStageViews(record) {
	return record.stages.map((stage) => {
		const attempts = attemptsForStage(record, stage.id);
		return {
			id: stage.id,
			name: stage.name,
			description: stage.description,
			output: stage.outputs[0]?.name ?? "",
			kind: stage.kind,
			state: stageViewState(record, stage.id, attempts),
			attemptCount: attempts.length
		};
	});
}
function reviewOutcomeOf(record) {
	const reviewStage = record.stages.find((stage) => stage.review !== null && stage.review !== void 0);
	if (reviewStage === void 0) return {
		reviewRequired: false,
		reviewOutcome: null
	};
	const attempts = record.attempts.filter((attempt) => attempt.stageId === reviewStage.id);
	const latest = attempts[attempts.length - 1];
	if (latest === void 0) return {
		reviewRequired: true,
		reviewOutcome: null
	};
	switch (latest.state) {
		case "passed": return {
			reviewRequired: true,
			reviewOutcome: "pass"
		};
		case "needs_revision": return {
			reviewRequired: true,
			reviewOutcome: "needs_revision"
		};
		case "failed":
		case "blocked": return {
			reviewRequired: true,
			reviewOutcome: "failed"
		};
		case "queued":
		case "running":
		case "cancelled": return {
			reviewRequired: true,
			reviewOutcome: "pending"
		};
	}
}
function summaryFrom(record, stages) {
	const review = reviewOutcomeOf(record);
	return {
		id: record.id,
		number: record.number,
		workItemId: record.workItemId,
		templateId: record.templateId,
		templateVersion: record.templateVersion,
		state: record.state,
		activeStageId: record.activeStageId,
		createdAt: record.createdAt,
		finishedAt: record.finishedAt,
		revision: record.revision,
		blocked: record.blocked,
		stageCount: record.stages.length,
		passedStageCount: stages.filter((stage) => stage.state === "passed").length,
		branch: record.worktree?.branch ?? null,
		baseCommit: record.worktree?.baseCommit ?? null,
		headCommit: record.headCommit ?? null,
		repairRounds: record.repairRounds ?? 0,
		reviewRequired: review.reviewRequired,
		reviewOutcome: review.reviewOutcome
	};
}
/** The list row for one run; never includes prompt, session, attempts, or artifacts. */
function projectRunSummary(record) {
	return summaryFrom(record, projectStageViews(record));
}
/** The detail view: summary fields plus prompt, session, stages, attempts, and artifacts. */
function projectRunDetail(record) {
	const stages = projectStageViews(record);
	let detail = {
		...summaryFrom(record, stages),
		prompt: record.prompt,
		approvalMode: record.approvalMode,
		session: record.session,
		stages,
		attempts: record.attempts,
		artifacts: record.artifacts,
		verification: record.verification ?? [],
		plan: record.plan ?? null,
		tasks: record.tasks ?? [],
		taskAttempts: record.taskAttempts ?? []
	};
	if (record.delivery !== void 0) detail = {
		...detail,
		delivery: record.delivery
	};
	if (record.github !== void 0) detail = {
		...detail,
		github: record.github
	};
	if (record.agentModels !== void 0) detail = {
		...detail,
		agentModels: record.agentModels
	};
	return detail;
}
/**
* Newest-first list helper. Orders by `createdAt` descending, then run `number`
* descending, then `id` descending so equal timestamps are deterministic. The
* input array is not mutated.
*/
function projectRunSummaryList(records) {
	return [...records].sort((left, right) => {
		if (left.createdAt !== right.createdAt) return right.createdAt - left.createdAt;
		if (left.number !== right.number) return right.number - left.number;
		if (left.id === right.id) return 0;
		return left.id < right.id ? 1 : -1;
	}).map((record) => projectRunSummary(record));
}
// src/factory/app/factory-service.ts
/**
* Pure application service over the execution engine (plan T1.7).
*
* It maps route-shaped commands to engine calls, validates the M1 start
* preconditions with `checkStartSupport` and workspace resolution, projects
* records through the read model, and turns engine failures into typed
* `AppError`s for the route layer. No DSH, Node, DOM, or framework imports.
*/
async function callEngine(work) {
	try {
		return await work();
	} catch (error) {
		if (error instanceof EngineError) throw engineErrorToAppError(error);
		if (error instanceof Error) throw internalAppError(error);
		throw internalAppError();
	}
}
function requireNonEmpty(value, field) {
	if (value.length === 0) throw new AppError("invalid-input", `${field} must be a non-empty string.`, field);
}
var FactoryService = class {
	engine;
	github;
	constructor(engine, github = null) {
		this.engine = engine;
		this.github = github;
	}
	requireGitHub() {
		if (this.github === null) throw new AppError("github-unavailable", "GitHub account and repository support is unavailable on this host.");
		return this.github;
	}
	/**
	* Validate the start request (support matrix, workspace), map its session
	* `{ mode }` to the engine's `sessionMode`, and return the new run summary.
	*/
	async startRun(workspaceId, request) {
		requireNonEmpty(workspaceId, "workspaceId");
		requireNonEmpty(request.workItemId, "workItemId");
		if (request.prompt.trim().length === 0) throw new AppError("invalid-input", "prompt must be a non-empty string.", "prompt");
		const support = checkStartSupport({
			templateId: request.templateId,
			approvalMode: request.approvalMode,
			sessionMode: request.session.mode
		});
		if (!support.ok) throw new AppError(support.code, support.message);
		if (await callEngine(() => this.engine.resolveWorkspace(workspaceId)) === null) throw new AppError("workspace-not-found", `Workspace "${workspaceId}" was not found.`);
		let startInput = {
			workspaceId,
			workItemId: request.workItemId,
			prompt: request.prompt,
			templateId: request.templateId,
			approvalMode: request.approvalMode,
			sessionMode: request.session.mode
		};
		if (request.delivery !== void 0) startInput = {
			...startInput,
			delivery: request.delivery
		};
		if (request.title !== void 0) startInput = {
			...startInput,
			title: request.title
		};
		if (request.roleModels !== void 0) startInput = {
			...startInput,
			roleModels: request.roleModels
		};
		return projectRunSummary(await callEngine(() => this.engine.start(startInput)));
	}
	/** Runs for one workspace, newest first; an unknown workspace is a 404. */
	async listRuns(workspaceId) {
		requireNonEmpty(workspaceId, "workspaceId");
		if (await callEngine(() => this.engine.resolveWorkspace(workspaceId)) === null) throw new AppError("workspace-not-found", `Workspace "${workspaceId}" was not found.`);
		return projectRunSummaryList(await callEngine(() => this.engine.list(workspaceId)));
	}
	/** Run detail for one workspace; an unknown or wrong-workspace run is a 404. */
	async getRun(workspaceId, runId) {
		const record = await callEngine(() => this.engine.get(runId));
		if (record === null || record.workspaceId !== workspaceId) throw new AppError("run-not-found", `Run "${runId}" was not found.`);
		const detail = projectRunDetail(record);
		if (record.templateVersion !== 4 && (record.plan === null || record.plan === void 0)) return detail;
		try {
			const planSupport = await callEngine(() => this.engine.planSupport());
			return {
				...detail,
				planSupport
			};
		} catch {
			return {
				...detail,
				planSupport: null
			};
		}
	}
	/** Record one human plan decision bound to the open plan request. */
	async decidePlan(workspaceId, runId, input) {
		return projectRunSummary(await callEngine(() => this.engine.decidePlan({
			...input,
			runId,
			workspaceId
		})));
	}
	/** Update the pending plan's role→model mapping before approval. */
	async setPlanRoleModels(workspaceId, runId, input) {
		return projectRunSummary(await callEngine(() => this.engine.setPlanRoleModels({
			...input,
			runId,
			workspaceId
		})));
	}
	/** Cancel one run with an expected-revision check scoped to its workspace. */
	async cancelRun(workspaceId, runId, expectedRevision) {
		return projectRunSummary(await callEngine(() => this.engine.cancel({
			runId,
			expectedRevision,
			workspaceId
		})));
	}
	/** GitHub availability (gh/auth/remote/branches) for one workspace. */
	async githubAvailability(workspaceId) {
		requireNonEmpty(workspaceId, "workspaceId");
		return callEngine(() => this.engine.githubAvailability(workspaceId));
	}
	/** Signed-in GitHub account status (never the token). */
	async githubAuthStatus() {
		return this.requireGitHub().authStatus();
	}
	/** Start a GitHub device-flow sign-in. */
	async startGitHubDeviceFlow() {
		return this.requireGitHub().startDeviceFlow();
	}
	/** Poll one sign-in flow's host-side state. */
	async githubDeviceFlowStatus(flowId) {
		requireNonEmpty(flowId, "flowId");
		return this.requireGitHub().deviceFlowStatus(flowId);
	}
	/** Stop polling one sign-in flow. */
	async cancelGitHubDeviceFlow(flowId) {
		requireNonEmpty(flowId, "flowId");
		return this.requireGitHub().cancelDeviceFlow(flowId);
	}
	/** Validate and store a personal access token, never echoing it. */
	async signInGitHubPat(token) {
		if (token.trim().length === 0) throw new AppError("invalid-input", "A personal access token is required.", "token");
		return this.requireGitHub().signInWithPat(token);
	}
	/** Delete the stored GitHub credential. */
	async disconnectGitHub() {
		return this.requireGitHub().disconnect();
	}
	/** One page of accessible GitHub repositories. */
	async listGitHubRepositories(page) {
		if (!Number.isInteger(page) || page < 1) throw new AppError("invalid-input", "page must be a positive integer.", "page");
		return this.requireGitHub().listRepositories(page);
	}
	/** Create one personal GitHub repository. */
	async createGitHubRepository(input) {
		return this.requireGitHub().createRepository(input);
	}
	/** Current link + git state for one workspace. */
	async githubConnection(workspaceId) {
		requireNonEmpty(workspaceId, "workspaceId");
		return this.requireGitHub().connection(workspaceId);
	}
	/** Connect (or re-connect) the workspace to a repository. */
	async connectGitHub(workspaceId, input) {
		requireNonEmpty(workspaceId, "workspaceId");
		return this.requireGitHub().connect(workspaceId, input);
	}
	/** Forget a workspace's repository link; git state is untouched. */
	async unlinkGitHub(workspaceId) {
		requireNonEmpty(workspaceId, "workspaceId");
		return this.requireGitHub().unlink(workspaceId);
	}
	/** Start cloning a repository into a new workspace. */
	async startGitHubClone(input) {
		return this.requireGitHub().startClone(input);
	}
	/** Read one clone job's state. */
	async githubCloneJob(jobId) {
		requireNonEmpty(jobId, "jobId");
		return this.requireGitHub().cloneJob(jobId);
	}
	/** Host model/preset catalog for New Run role selection. */
	async agentSupport(workspaceId) {
		requireNonEmpty(workspaceId, "workspaceId");
		if (await callEngine(() => this.engine.resolveWorkspace(workspaceId)) === null) throw new AppError("workspace-not-found", `Workspace "${workspaceId}" was not found.`);
		return callEngine(() => this.engine.planSupport());
	}
	/** Retry push/PR delivery for a completed GitHub-delivery run. */
	async retryDelivery(workspaceId, runId) {
		requireNonEmpty(workspaceId, "workspaceId");
		requireNonEmpty(runId, "runId");
		const record = await callEngine(() => this.engine.get(runId));
		if (record === null || record.workspaceId !== workspaceId) throw new AppError("run-not-found", `Run "${runId}" was not found.`);
		return projectRunSummary(await callEngine(() => this.engine.retryDelivery(runId)));
	}
	/**
	* Read one artifact only if its ref belongs to the run in this workspace.
	* Missing blobs map to `artifact-not-found`; other read faults are internal.
	*/
	async readArtifact(workspaceId, runId, artifactId) {
		const record = await callEngine(() => this.engine.get(runId));
		if (record === null || record.workspaceId !== workspaceId) throw new AppError("run-not-found", `Run "${runId}" was not found.`);
		const ref = record.artifacts.find((artifact) => artifact.id === artifactId);
		if (ref === void 0) throw new AppError("artifact-not-found", `Artifact "${artifactId}" was not found for run "${runId}".`);
		let data;
		try {
			data = await this.engine.readArtifact(ref);
		} catch (error) {
			if (error instanceof AppError) throw error;
			if (error instanceof Error && "code" in error && error.code === "artifact-not-found") throw new AppError("artifact-not-found", `Artifact "${artifactId}" is not available.`, null, { cause: error });
			if (error instanceof Error) throw internalAppError(error);
			throw internalAppError();
		}
		return {
			ref,
			data
		};
	}
};
function createFactoryService(engine, github = null) {
	return new FactoryService(engine, github);
}
// src/host/agents.ts
/**
* DSH-backed agent port for the execution engine.
*
* Run roots are real DSH Agents owned through `ctx.agents`; stage children are
* caller-delivery `spawn` activations under a live root. The root is the run's
* Captain session: it is composed under the Captain preset and receives the
* engine's coordination messages. All DSH packages are imported type-only so
* the host bundle stays self-contained.
*/
const SPAWN_PROVIDER = "spawn";
const ROLE_MAX_DEPTH = 1;
/**
* How long a released root waits for its Captain turn to settle. The engine
* releases retained roots concurrently, so unload is bounded by this window.
*/
const CAPTAIN_RELEASE_WAIT_MS = 5e3;
/** Capabilities the stage child needs from the spawn provider. */
const REQUIRED_CAPABILITIES = ["agentPreset", "depthLimit"];
/** Additional capability needed when an attempt pins a provider/model route. */
const MODEL_CAPABILITY = "agentOptions";
/** Join only visible text blocks from the child's final assistant output. */
function finalText(output) {
	if (!Array.isArray(output)) return null;
	const parts = [];
	for (const block of output) if (block.type === "text") parts.push(block.text);
	const text = parts.join("").trim();
	return text.length === 0 ? null : text;
}
/**
* Read the engine result from a child's final assistant output.
*
* DSH 0.4 removed the structured-output tool and `SubagentResult.structured`;
* a child returns its result as its final assistant output. The engine keeps
* the same strict draft validation, so only a complete JSON object in the
* final message is a candidate result. A single surrounding `json`/plain code
* fence is tolerated (models commonly add one); prose around the object, a
* partial object, or any other non-JSON text yields no structured result and
* becomes an invalid-result attempt.
*/
function extractStructuredOutput(output) {
	let text = finalText(output);
	if (text === null) return void 0;
	if (text.startsWith("```")) {
		const fenced = /^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/.exec(text);
		if (fenced === null) return void 0;
		text = (fenced[1] ?? "").trim();
	}
	try {
		const parsed = JSON.parse(text);
		if (Object.prototype.toString.call(parsed) !== "[object Object]") return void 0;
		return parsed;
	} catch {
		return;
	}
}
/**
* Build the DSH-backed agent port from the host context. The adapter owns live
* root handles in memory (keyed by root session id); it never hard-codes a
* provider or model and never passes per-run model overrides.
*/
function createAgentAdapter(ctx, options = {}) {
	const roots = /* @__PURE__ */ new Map();
	/** Give a root session the Captain preset while it has no turn yet. */
	async function ensureCaptainPreset(handle) {
		if (options.captainPresetId === void 0) return;
		if (ctx.agentPresets.presetForSession(handle.agent.session) === options.captainPresetId) return;
		await ctx.agentPresets.select(handle.agent, options.captainPresetId);
	}
	/**
	* Re-mount the Captain preset on a resumed root. A resume opens a fresh
	* Agent scope, so a recorded preset is not composed automatically; mounting
	* it again preserves the no-tools boundary without recording a new choice.
	*/
	async function restoreCaptainPreset(handle) {
		if (options.captainPresetId === void 0) return;
		const recorded = ctx.agentPresets.presetForSession(handle.agent.session);
		if (recorded !== null && recorded !== options.captainPresetId) throw new Error(`Run root session "${handle.agent.id}" is composed under "${recorded}", not the Captain preset.`);
		await ctx.agentPresets.recompose(handle.agent.ctx, options.captainPresetId);
	}
	/** Wait a bounded time for the Captain's queued turn to finish before teardown. */
	async function settleCaptain(handle) {
		let timer;
		try {
			await Promise.race([handle.agent.whenIdle().catch(() => void 0), new Promise((resolve) => {
				const timeout = setTimeout(resolve, CAPTAIN_RELEASE_WAIT_MS);
				timeout.unref();
				timer = timeout;
			})]);
		} finally {
			if (timer !== void 0) clearTimeout(timer);
		}
	}
	function providerFailure() {
		const provider = ctx.subagents.getProvider(SPAWN_PROVIDER);
		if (provider === void 0) return `Subagent provider "${SPAWN_PROVIDER}" is not available.`;
		const missing = REQUIRED_CAPABILITIES.filter((name) => !provider.capabilities[name]);
		if (missing.length > 0) return `Subagent provider "${SPAWN_PROVIDER}" lacks required capabilities: ${missing.join(", ")}.`;
		return null;
	}
	function writeCapabilityFailure() {
		const base = providerFailure();
		if (base !== null) return base;
		if (ctx.get("permissionPresets") === void 0 || ctx.get("sandboxPolicy") === void 0) return "The host does not provide the permissionPresets and sandboxPolicy services needed for a write-capable stage child.";
		return null;
	}
	/**
	* Phase 0: delegation pins approval to "never"; the run root must explicitly
	* run under workspace-write so a stage child inherits a sandbox rooted at its
	* worktree cwd instead of the deployment default. Services may be absent on a
	* legacy-only host; then the recorded deployment default applies.
	*/
	function applyWorkspaceWrite(handle) {
		const permissions = ctx.get("permissionPresets");
		if (permissions !== void 0) permissions.set(handle.agent.session, "workspace-write");
		const policy = ctx.get("sandboxPolicy")?.resolve({ session: handle.agent.session });
		if (policy !== void 0 && policy.mode !== "workspace-write") throw new Error(`The run root resolved sandbox mode "${policy.mode}", not "workspace-write".`);
	}
	function rootHandle(sessionId) {
		const handle = roots.get(sessionId);
		if (handle === void 0) throw new Error(`Run root "${sessionId}" is not available.`);
		return handle;
	}
	return {
		async createRoot(input) {
			if (roots.has(input.sessionId)) throw new Error(`Run root "${input.sessionId}" is already live.`);
			const sessionId = input.sessionId;
			const agentOptions = ctx.agentDefaultModel.currentSelection();
			const handle = await ctx.agents.create({
				sessionId,
				meta: { cwd: input.cwd },
				agentOptions
			});
			try {
				await ensureCaptainPreset(handle);
				applyWorkspaceWrite(handle);
			} catch (error) {
				await handle.dispose().catch(() => void 0);
				throw error;
			}
			const workspace = ctx.workspaceRegistry.get(input.workspaceId);
			if (workspace === void 0) {
				await handle.dispose().catch(() => void 0);
				throw new Error(`Workspace "${input.workspaceId}" is not available for the run root.`);
			}
			try {
				await workspace.attachSession(sessionId);
			} catch (error) {
				await handle.dispose().catch(() => void 0);
				throw error;
			}
			roots.set(input.sessionId, handle);
		},
		async resumeRoot(sessionId) {
			if (ctx.workspaceRegistry.archivedSessionIds.some((id) => id === sessionId)) return "unavailable";
			if (roots.has(sessionId)) return "resumed";
			try {
				const persistedId = sessionId;
				const agentOptions = ctx.agentDefaultModel.currentSelection();
				const handle = await ctx.agents.resume({
					resumeSessionId: persistedId,
					agentOptions
				});
				try {
					await restoreCaptainPreset(handle);
					applyWorkspaceWrite(handle);
				} catch {
					await handle.dispose().catch(() => void 0);
					return "unavailable";
				}
				roots.set(sessionId, handle);
				return "resumed";
			} catch {
				return "unavailable";
			}
		},
		async releaseRoot(sessionId) {
			const handle = roots.get(sessionId);
			if (handle === void 0) return;
			roots.delete(sessionId);
			await settleCaptain(handle);
			await handle.dispose();
		},
		wakeCaptain(input) {
			const handle = rootHandle(input.rootSessionId);
			const message = {
				id: randomUUID(),
				role: "user",
				content: [{
					type: "text",
					text: input.message
				}],
				source: { kind: "user" }
			};
			handle.agent.followup(message);
		},
		checkCapabilities() {
			const message = providerFailure();
			return message === null ? { ok: true } : {
				ok: false,
				message
			};
		},
		async listPlanSupport() {
			const presets = [{
				preset: IMPLEMENTER_PRESET_ID,
				capability: "workspace"
			}, {
				preset: REVIEWER_PRESET_ID,
				capability: "readOnly"
			}];
			const usable = new Set((await ctx.agentPresets.list()).filter((entry) => entry.broken === void 0).map((entry) => entry.id));
			const availablePresets = presets.filter((entry) => usable.has(entry.preset));
			const models = [];
			const llm = ctx.get("llm");
			if (llm !== void 0) for (const provider of llm.listProviders()) try {
				const listed = await llm.listModels(provider.id);
				for (const model of listed) models.push({
					provider: model.provider,
					model: model.id,
					name: model.name
				});
			} catch {}
			const selection = ctx.agentDefaultModel.currentSelection();
			return {
				presets: availablePresets,
				models,
				defaultModel: modelKey(selection.provider, selection.model)
			};
		},
		checkWriteCapabilities() {
			const message = writeCapabilityFailure();
			return message === null ? { ok: true } : {
				ok: false,
				message
			};
		},
		checkModelCapabilities() {
			const provider = ctx.subagents.getProvider(SPAWN_PROVIDER);
			if (provider === void 0) return {
				ok: false,
				message: `Subagent provider "${SPAWN_PROVIDER}" is not available.`
			};
			if (!provider.capabilities[MODEL_CAPABILITY]) return {
				ok: false,
				message: `Subagent provider "${SPAWN_PROVIDER}" cannot pin a model route (missing ${MODEL_CAPABILITY}).`
			};
			return { ok: true };
		},
		async startStage(input) {
			const failure = providerFailure();
			if (failure !== null) throw new Error(failure);
			const root = rootHandle(input.rootSessionId);
			let agentOptions;
			if (input.model !== void 0) {
				const parsed = parseModelKey(input.model);
				if (parsed === null) throw new Error(`Selected model "${input.model}" is not a provider/model route.`);
				const provider = ctx.subagents.getProvider(SPAWN_PROVIDER);
				if (provider !== void 0 && !provider.capabilities[MODEL_CAPABILITY]) throw new Error(`Subagent provider "${SPAWN_PROVIDER}" cannot pin a per-attempt model.`);
				agentOptions = {
					provider: parsed.provider,
					model: parsed.model
				};
			}
			const prompt = [{
				type: "text",
				text: input.prompt
			}];
			const activationRequest = {
				provider: SPAWN_PROVIDER,
				label: `factory-${input.stageId}`,
				delivery: "caller",
				parent: root.agent,
				agentPreset: input.rolePreset,
				maxDepth: ROLE_MAX_DEPTH,
				cwd: input.cwd,
				prompt,
				signal: input.signal
			};
			const activation = agentOptions === void 0 ? await ctx.subagents.startActivation(activationRequest) : await ctx.subagents.startActivation({
				...activationRequest,
				agentOptions
			});
			let usage = null;
			let detached = false;
			const listenUsage = () => ctx.on("session/event", (session, event) => {
				if (session.id !== activation.childId) return;
				if (event === void 0 || event.type !== "assistant/message") return;
				const reported = event.data.usage;
				if (reported === void 0) return;
				const previous = usage;
				const reportedTotal = reported.totalTokens;
				const totalTokens = reportedTotal === void 0 ? previous?.totalTokens ?? null : (previous?.totalTokens ?? 0) + reportedTotal;
				usage = {
					inputTokens: (previous?.inputTokens ?? 0) + reported.inputTokens,
					outputTokens: (previous?.outputTokens ?? 0) + reported.outputTokens,
					totalTokens
				};
			});
			const detachUsage = input.summaryText === true ? listenUsage() : () => void 0;
			const detach = () => {
				if (detached) return;
				detached = true;
				detachUsage();
			};
			const result = activation.result.then((settled) => {
				detach();
				const wrapped = { stopReason: settled.stopReason };
				if (usage !== null) wrapped.usage = usage;
				if (settled.stopReason === "completed") {
					const structured = extractStructuredOutput(settled.output);
					if (structured !== void 0) wrapped.structured = structured;
					else if (input.summaryText === true) {
						const text = finalText(settled.output);
						if (text !== null) wrapped.text = text;
					}
				}
				if (settled.diagnostic !== void 0) wrapped.diagnostic = settled.diagnostic;
				return wrapped;
			}, (error) => {
				detach();
				throw error;
			});
			return {
				childSessionId: activation.childId,
				result,
				dispose: async () => {
					detach();
					await activation.dispose();
				}
			};
		},
		watchActivity(childSessionId, listener) {
			return ctx.on("session/event", (session) => {
				if (session.id === childSessionId) listener();
			});
		}
	};
}
// src/host/hash.ts
/** Node SHA-256 hashing for run artifacts, gate evidence, and content ids. */
const encoder$2 = new TextEncoder();
/** Hex SHA-256 of the exact bytes, or of a string's UTF-8 encoding. */
async function sha256Hex(input) {
	const bytes = input instanceof Uint8Array ? input : encoder$2.encode(input);
	return createHash("sha256").update(bytes).digest("hex");
}
function createHashAdapter() {
	return { sha256Hex };
}
// src/host/artifacts.ts
const encoder$1 = new TextEncoder();
/** The bounded read size for one artifact blob (the engine's total content cap). */
const MAX_ARTIFACT_READ_BYTES = MAX_RESULT_CONTENT_BYTES;
/** Typed artifact storage failure; missing and corrupt blobs are distinct codes. */
var ArtifactAdapterError = class extends Error {
	code;
	constructor(code, message, options) {
		super(message, options);
		this.name = "ArtifactAdapterError";
		this.code = code;
	}
};
function createArtifactsAdapter(ctx) {
	return {
		async put(input) {
			const data = encoder$1.encode(input.content);
			const bytes = data.byteLength;
			const sha256 = await sha256Hex(data);
			let stored;
			try {
				stored = await ctx.attachments.saveFile({
					data,
					name: input.name
				});
			} catch (error) {
				throw new ArtifactAdapterError("artifact-write-failed", `Artifact "${input.name}" could not be stored.`, { cause: error });
			}
			if (stored.attachmentId !== `sha256:${sha256}`) throw new ArtifactAdapterError("artifact-hash-mismatch", `Stored artifact "${input.name}" does not match its SHA-256 digest.`);
			if (stored.bytes !== bytes) throw new ArtifactAdapterError("artifact-hash-mismatch", `Stored artifact "${input.name}" has ${stored.bytes} bytes; expected ${bytes}.`);
			return {
				sha256,
				bytes,
				attachmentId: stored.attachmentId
			};
		},
		async get(ref) {
			if (ref.bytes > MAX_ARTIFACT_READ_BYTES) throw new ArtifactAdapterError("artifact-too-large", `Artifact "${ref.name}" is ${ref.bytes} bytes; the read limit is ${MAX_ARTIFACT_READ_BYTES} bytes.`);
			const fileRef = {
				attachmentId: ref.attachmentId,
				name: ref.name,
				bytes: ref.bytes
			};
			const chunks = [];
			let total = 0;
			try {
				for await (const chunk of ctx.attachments.readFileStream(fileRef)) {
					total += chunk.byteLength;
					if (total > MAX_ARTIFACT_READ_BYTES) throw new ArtifactAdapterError("artifact-too-large", `Artifact "${ref.name}" exceeds the ${MAX_ARTIFACT_READ_BYTES}-byte read limit.`);
					chunks.push(chunk);
				}
			} catch (error) {
				if (error instanceof ArtifactAdapterError) throw error;
				if (error instanceof Error && "code" in error) {
					if (error.code === "ATTACHMENT_NOT_FOUND") throw new ArtifactAdapterError("artifact-not-found", `Artifact "${ref.name}" is missing.`, { cause: error });
					if (error.code === "ATTACHMENT_CORRUPT") throw new ArtifactAdapterError("artifact-corrupt", `Artifact "${ref.name}" failed integrity verification.`, { cause: error });
				}
				throw new ArtifactAdapterError("artifact-read-failed", `Artifact "${ref.name}" could not be read.`, { cause: error });
			}
			if (total !== ref.bytes) throw new ArtifactAdapterError("artifact-corrupt", `Artifact "${ref.name}" yielded ${total} bytes; expected ${ref.bytes}.`);
			const bytes = new Uint8Array(total);
			let offset = 0;
			for (const chunk of chunks) {
				bytes.set(chunk, offset);
				offset += chunk.byteLength;
			}
			return bytes;
		}
	};
}
// src/host/clock.ts
function createClockAdapter() {
	return {
		now: () => Date.now(),
		setTimeout(run, ms) {
			const timer = setTimeout(run, ms);
			return () => {
				clearTimeout(timer);
			};
		}
	};
}
// src/host/commands.ts
/** Termination grace after an abort signal; the gate timeout owns the deadline. */
const COMMAND_GRACE_MS = 1e3;
function collectedStreams(handle) {
	const stdout = handle.collected.stdout?.readFrom(0);
	const stderr = handle.collected.stderr?.readFrom(0);
	return {
		stdout: stdout?.text ?? "",
		stderr: stderr?.text ?? "",
		truncated: (stdout?.lossy ?? false) || (stderr?.lossy ?? false)
	};
}
function failedResult(spawnError, timedOut, streams) {
	return {
		exitCode: null,
		signal: null,
		timedOut,
		stdout: streams.stdout,
		stderr: streams.stderr,
		truncated: streams.truncated,
		spawnError
	};
}
const EMPTY_STREAMS = {
	stdout: "",
	stderr: "",
	truncated: false
};
function createCommandsAdapter(ctx) {
	return { async run(input) {
		if (input.argv.length === 0) return failedResult("Command argv must not be empty.", false, EMPTY_STREAMS);
		if (!Number.isFinite(input.timeoutMs) || input.timeoutMs <= 0) return failedResult("Command timeout must be a positive finite number.", false, EMPTY_STREAMS);
		if (input.timeoutMs > 2147483647) return failedResult(`Command timeout ${input.timeoutMs} ms exceeds the ${MAX_TIMER_MS} ms timer bound.`, false, EMPTY_STREAMS);
		if (!Number.isFinite(input.maxOutputBytes) || input.maxOutputBytes <= 0) return failedResult("Command output limit must be a positive finite number.", false, EMPTY_STREAMS);
		const timeout = new AbortController();
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			timeout.abort();
		}, input.timeoutMs);
		let handle;
		try {
			handle = ctx.subprocess.spawn({
				argv: [...input.argv],
				cwd: input.cwd,
				stdio: {
					stdin: "ignore",
					stdout: { maxBytes: input.maxOutputBytes },
					stderr: { maxBytes: input.maxOutputBytes }
				},
				graceMs: COMMAND_GRACE_MS,
				signal: AbortSignal.any([input.signal, timeout.signal])
			});
			const outcome = await handle.done;
			clearTimeout(timer);
			const streams = collectedStreams(handle);
			return {
				exitCode: outcome.exitCode,
				signal: outcome.signal,
				timedOut,
				stdout: streams.stdout,
				stderr: streams.stderr,
				truncated: streams.truncated
			};
		} catch (error) {
			clearTimeout(timer);
			const streams = handle === void 0 ? EMPTY_STREAMS : collectedStreams(handle);
			return failedResult(error instanceof Error ? error.message : String(error), timedOut, streams);
		}
	} };
}
// src/host/domain.ts
/**
* The `software_factory` storage domain declaration and its run-record schema.
*
* The zod schema mirrors the pure `RunRecord` shape from
* `src/factory/execution/records.ts`; a compile-time equality check keeps the
* two from drifting. `defineDomain`/`domainTable` from DSH are identity helpers
* that validate at module load, so the plain spec below is equivalent (the host
* bundle must keep DSH imports type-only).
*
* Write-time validation lives in `records.ts`: the DSH domain validates stored
* records only at open (S2), so `create`/`update` parse the complete record
* before any table call. `invalidRecords` is deliberately not set: well-formed
* documents that fail this schema reject at open rather than being skipped.
*
* Accepted M1 limit (S2): the `storage-json` per-record backend reads malformed
* JSON and documents with an unaccepted version as absent records; open
* succeeds, the files remain on disk, and there is no separate integrity layer.
*/
const SOFTWARE_FACTORY_DOMAIN_NAME = "software_factory";
const SOFTWARE_FACTORY_RUNS_TABLE = "runs";
const SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE = "github_connections";
/** Per-record keys must match this backend rule; the adapter validates before any table call. */
const RUNS_KEY_PATTERN = /^[a-zA-Z0-9_-]+$/;
var InvalidRunKeyError = class extends Error {
	code = "invalid-run-key";
	key;
	constructor(key) {
		super(`Run record key "${key}" must match ${String(RUNS_KEY_PATTERN)}.`);
		this.name = "InvalidRunKeyError";
		this.key = key;
	}
};
/** Compose the safe `<workspaceId>_<runId>` per-record key. */
function runsKey(workspaceId, runId) {
	const key = `${workspaceId}_${runId}`;
	if (workspaceId.length === 0 || runId.length === 0 || !RUNS_KEY_PATTERN.test(key)) throw new InvalidRunKeyError(key);
	return key;
}
const RUN_STATES$1 = [
	"queued",
	"running",
	"awaiting_approval",
	"awaiting_decision",
	"blocked",
	"completed",
	"failed",
	"cancelled"
];
const STAGE_ATTEMPT_STATES = [
	"queued",
	"running",
	"passed",
	"failed",
	"needs_revision",
	"blocked",
	"cancelled"
];
const ATTEMPT_FAILURE_CODES = [
	"invalid-result",
	"gate-failed",
	"execution-failed",
	"execution-timeout",
	"producer-failed",
	"producer-needs-input",
	"producer-blocked",
	"needs-revision",
	"interrupted",
	"cancelled"
];
const RUN_BLOCK_CODES = [
	...ATTEMPT_FAILURE_CODES,
	"attempt-limit",
	"stage-time-limit",
	"capability-unavailable",
	"root-unavailable",
	"repair-limit",
	"invalid-state",
	"plan-invalid",
	"plan-revision-limit",
	"task-attempt-limit",
	"task-failed",
	"merge-failed"
];
const runStateSchema = _enum(RUN_STATES$1);
const stageAttemptStateSchema = _enum(STAGE_ATTEMPT_STATES);
const attemptFailureCodeSchema = _enum(ATTEMPT_FAILURE_CODES);
const runBlockCodeSchema = _enum(RUN_BLOCK_CODES);
const templateIdSchema = _enum([
	"plan",
	"full",
	"light"
]);
const gateTypeSchema = _enum(["artifact", "command"]);
const gateStatusSchema = _enum(["pass", "fail"]);
const attemptFailureSchema = strictObject({
	code: attemptFailureCodeSchema,
	message: string()
});
const artifactRefSchema = strictObject({
	id: string(),
	name: string(),
	format: _enum(["markdown", "text"]),
	sha256: string(),
	bytes: number(),
	attachmentId: string(),
	stageId: string(),
	attemptId: string(),
	acceptedAt: number(),
	commitId: string().optional(),
	superseded: boolean().optional()
});
const acceptedResultSchema = strictObject({
	attemptId: string(),
	producerStatus: literal("completed"),
	summary: string(),
	outputs: array(artifactRefSchema),
	acceptedAt: number()
});
const gateEvidenceSchema = strictObject({
	kind: gateTypeSchema,
	detail: string()
});
const gateResultSchema = strictObject({
	gateId: string(),
	type: gateTypeSchema,
	status: gateStatusSchema,
	reasons: array(string()),
	evidence: array(gateEvidenceSchema),
	evaluatedAt: number()
});
const stageAttemptSchema = strictObject({
	id: string(),
	stageId: string(),
	number: number(),
	fencingToken: number(),
	state: stageAttemptStateSchema,
	inputRefs: array(artifactRefSchema),
	feedback: string().nullable(),
	notBefore: number(),
	createdAt: number(),
	startedAt: number().nullable(),
	deadlineAt: number().nullable(),
	finishedAt: number().nullable(),
	result: acceptedResultSchema.nullable(),
	gateResults: array(gateResultSchema),
	failure: attemptFailureSchema.nullable(),
	commitId: string().nullable().optional(),
	stageCycleStartedAt: number().nullable().optional(),
	stageActivityAt: number().nullable().optional()
});
const requiredSectionSchema = strictObject({
	heading: string(),
	minChars: number()
});
const artifactChecksSchema = strictObject({
	nonEmpty: literal(true),
	maxBytes: number(),
	minChars: number(),
	requiredSections: array(requiredSectionSchema)
});
const gateSpecSchema = discriminatedUnion("type", [strictObject({
	id: string(),
	type: literal("artifact"),
	required: boolean(),
	artifact: string(),
	checks: artifactChecksSchema
}), strictObject({
	id: string(),
	type: literal("command"),
	required: boolean(),
	argv: array(string()),
	timeoutMs: number(),
	maxOutputBytes: number()
})]);
const outputContractSchema = strictObject({
	name: string(),
	format: literal("markdown"),
	required: literal(true)
});
const captureSpecSchema = strictObject({
	name: string(),
	kind: literal("git-diff"),
	format: literal("text"),
	maxBytes: number()
});
const reviewContractSchema = strictObject({ decisions: array(_enum(["pass", "needs_revision"])) });
const repairPolicySchema = strictObject({
	targetStageId: string(),
	maxRounds: number()
});
const stageSpecSchema = strictObject({
	id: string(),
	name: string(),
	description: string(),
	kind: _enum([
		"agent",
		"checks",
		"report"
	]),
	pattern: literal("single"),
	role: string().nullable(),
	inputs: array(string()),
	outputs: array(outputContractSchema),
	gates: array(gateSpecSchema),
	onPass: string().nullable(),
	retry: strictObject({
		maxAttempts: number(),
		backoffMs: array(number())
	}),
	limits: strictObject({
		maxAttemptMs: number(),
		maxStageMs: number()
	}),
	isolation: strictObject({ mode: _enum(["readOnly", "workspace"]) }),
	producer: _enum(["agent", "engine"]).optional(),
	captures: array(captureSpecSchema).optional(),
	review: reviewContractSchema.nullable().optional(),
	repair: repairPolicySchema.nullable().optional(),
	plan: strictObject({ producesGraph: literal(true) }).nullable().optional(),
	graph: strictObject({
		maxConcurrency: number(),
		maxAttempts: number(),
		maxAttemptMs: number(),
		protectedPaths: array(string())
	}).nullable().optional()
});
const roleProfileSchema = strictObject({
	id: string(),
	preset: string(),
	instructions: string()
});
const completionSpecSchema = strictObject({
	stageId: string(),
	artifact: string()
});
const eventEnvelope = {
	seq: number(),
	at: number(),
	runId: string()
};
const journalEventSchema = discriminatedUnion("type", [
	strictObject({
		...eventEnvelope,
		type: literal("run.created")
	}),
	strictObject({
		...eventEnvelope,
		type: literal("run.started"),
		rootSessionId: string(),
		stageId: string(),
		attemptId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("run.recovered"),
		stageId: string().nullable(),
		attemptId: string().nullable()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("run.blocked"),
		code: runBlockCodeSchema,
		message: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("run.completed"),
		artifactId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("run.delivery"),
		status: _enum([
			"pending",
			"succeeded",
			"failed",
			"skipped"
		]),
		message: string().nullable()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("run.cancelled")
	}),
	strictObject({
		...eventEnvelope,
		type: literal("attempt.queued"),
		stageId: string(),
		attemptId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("attempt.started"),
		stageId: string(),
		attemptId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("attempt.passed"),
		stageId: string(),
		attemptId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("attempt.failed"),
		stageId: string(),
		attemptId: string(),
		code: attemptFailureCodeSchema,
		message: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("attempt.blocked"),
		stageId: string(),
		attemptId: string(),
		code: attemptFailureCodeSchema,
		message: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("attempt.cancelled"),
		stageId: string(),
		attemptId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("attempt.needs_revision"),
		stageId: string(),
		attemptId: string(),
		targetStageId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("gate.evaluated"),
		stageId: string(),
		attemptId: string(),
		gateId: string(),
		status: gateStatusSchema
	}),
	strictObject({
		...eventEnvelope,
		type: literal("artifact.accepted"),
		stageId: string(),
		attemptId: string(),
		artifactId: string(),
		name: string(),
		sha256: string(),
		bytes: number()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("plan.submitted"),
		planRevision: number(),
		planHash: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("plan.approval_requested"),
		requestId: string(),
		planRevision: number(),
		planHash: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("plan.decided"),
		requestId: string(),
		planRevision: number(),
		planHash: string(),
		outcome: _enum([
			"approve",
			"request_changes",
			"reject"
		]),
		actor: _enum(["human", "auto"])
	}),
	strictObject({
		...eventEnvelope,
		type: literal("plan.models_changed"),
		planRevision: number(),
		planHash: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("task.dispatched"),
		taskId: string(),
		attemptId: string(),
		roleId: string(),
		model: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("task.started"),
		taskId: string(),
		attemptId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("task.passed"),
		taskId: string(),
		attemptId: string(),
		commitId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("task.failed"),
		taskId: string(),
		attemptId: string(),
		code: attemptFailureCodeSchema,
		message: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("task.merged"),
		taskId: string(),
		commitId: string()
	}),
	strictObject({
		...eventEnvelope,
		type: literal("task.invalidated"),
		taskId: string(),
		reason: string()
	})
]);
const sessionSchema = strictObject({
	mode: literal("new"),
	mainSessionId: string().nullable()
});
const blockedSchema = strictObject({
	code: runBlockCodeSchema,
	message: string()
});
const leaseSchema = strictObject({
	owner: string(),
	epoch: number()
});
const worktreeBindingSchema = strictObject({
	path: string(),
	workspaceRoot: string().optional(),
	branch: string(),
	baseCommit: string(),
	repositoryRoot: string(),
	targetBranch: string().nullable().optional(),
	startedFromSnapshot: boolean().optional()
});
const githubIssueSnapshotSchema = strictObject({
	reference: string(),
	repository: string(),
	number: number(),
	title: string(),
	body: string(),
	url: string(),
	state: string(),
	fetchedAt: number()
});
const githubPullRequestSchema = strictObject({
	number: number(),
	url: string(),
	state: string(),
	baseBranch: string(),
	headBranch: string(),
	updatedAt: number()
});
const githubDeliverySchema = strictObject({
	status: _enum([
		"pending",
		"succeeded",
		"failed",
		"skipped"
	]),
	message: string().nullable(),
	at: number()
});
const runDeliverySchema = strictObject({
	mode: _enum(["local", "github-pr"]),
	draft: boolean().optional(),
	baseBranch: string().nullable().optional(),
	remote: string().nullable().optional(),
	title: string().optional()
});
const runGitHubSchema = strictObject({
	issue: githubIssueSnapshotSchema.nullable().optional(),
	pullRequest: githubPullRequestSchema.nullable().optional(),
	delivery: githubDeliverySchema.nullable().optional()
});
const verificationCommandSchema$1 = strictObject({
	id: string(),
	argv: array(string()),
	timeoutMs: number(),
	maxOutputBytes: number()
});
const taskNodeSchema = strictObject({
	id: string(),
	title: string(),
	description: string(),
	dependsOn: array(string()),
	writeScope: array(string()),
	acceptance: array(string()),
	checks: array(string()),
	role: string(),
	limits: strictObject({
		maxAttempts: number(),
		maxAttemptMs: number()
	}).optional()
});
const planRoleProfileSchema = strictObject({
	id: string(),
	name: string(),
	description: string(),
	preset: string(),
	instructions: string(),
	capability: _enum(["workspace", "readOnly"]),
	defaultModel: string().optional()
});
const planSpecArtifactSchema = strictObject({
	name: string(),
	sha256: string()
});
const planDecisionSchema = strictObject({
	requestId: string(),
	runId: string(),
	planRevision: number(),
	planHash: string(),
	outcome: _enum([
		"approve",
		"request_changes",
		"reject"
	]),
	message: string().optional(),
	actor: literal("human"),
	decidedAt: number()
});
const planStateSchema = strictObject({
	revision: number(),
	graph: strictObject({
		tasks: array(taskNodeSchema),
		roles: array(planRoleProfileSchema)
	}),
	roleModels: record(string(), string()),
	planHash: string(),
	requestId: string().nullable(),
	requestedAt: number().nullable(),
	approvedAt: number().nullable(),
	approvalSource: _enum(["human", "auto"]).nullable(),
	decisions: array(planDecisionSchema),
	spec: array(planSpecArtifactSchema)
});
const taskRecordSchema = strictObject({
	id: string(),
	state: _enum([
		"pending",
		"ready",
		"running",
		"passed",
		"failed",
		"blocked",
		"cancelled"
	]),
	attemptIds: array(string()),
	acceptedAttemptId: string().nullable(),
	acceptedCommitId: string().nullable(),
	branch: string().nullable(),
	worktree: worktreeBindingSchema.nullable(),
	baseCommit: string().nullable(),
	dependsOnCommits: record(string(), string()),
	merge: strictObject({
		state: _enum([
			"none",
			"pending",
			"merging",
			"merged"
		]),
		commitId: string().nullable()
	}),
	feedback: string().nullable(),
	attempts: number(),
	repairRounds: number(),
	startedAt: number().nullable(),
	finishedAt: number().nullable()
});
const taskAttemptSchema = strictObject({
	id: string(),
	taskId: string(),
	number: number(),
	fencingToken: number(),
	state: stageAttemptStateSchema,
	roleId: string(),
	model: string(),
	baseCommit: string().nullable(),
	worktree: worktreeBindingSchema.nullable(),
	feedback: string().nullable(),
	createdAt: number(),
	startedAt: number().nullable(),
	deadlineAt: number().nullable(),
	finishedAt: number().nullable(),
	summary: string().nullable(),
	failure: attemptFailureSchema.nullable(),
	gateResults: array(gateResultSchema),
	commitId: string().nullable(),
	childSessionId: string().nullable(),
	durationMs: number(),
	usage: strictObject({
		inputTokens: number(),
		outputTokens: number(),
		totalTokens: number().nullable()
	}).nullable()
});
const runRecordObjectSchema = strictObject({
	workspaceId: string(),
	workspacePath: string(),
	id: string(),
	number: number(),
	workItemId: string(),
	prompt: string(),
	templateId: templateIdSchema,
	templateVersion: union([
		literal(2),
		literal(3),
		literal(4)
	]),
	approvalMode: _enum(["auto", "human"]),
	session: sessionSchema,
	stages: array(stageSpecSchema),
	roles: array(roleProfileSchema),
	completion: completionSpecSchema,
	createdAt: number(),
	state: runStateSchema,
	revision: number(),
	startedAt: number().nullable(),
	finishedAt: number().nullable(),
	activeStageId: string().nullable(),
	activeAttemptId: string().nullable(),
	attempts: array(stageAttemptSchema),
	artifacts: array(artifactRefSchema),
	events: array(journalEventSchema),
	blocked: blockedSchema.nullable(),
	lease: leaseSchema.nullable(),
	nextFencingToken: number(),
	worktree: worktreeBindingSchema.nullable().optional(),
	headCommit: string().nullable().optional(),
	verification: array(verificationCommandSchema$1).nullable().optional(),
	skipHooks: boolean().optional(),
	agentModels: record(string(), string()).optional(),
	repairRounds: number().optional(),
	plan: planStateSchema.nullable().optional(),
	tasks: array(taskRecordSchema).optional(),
	taskAttempts: array(taskAttemptSchema).optional(),
	delivery: runDeliverySchema.optional(),
	github: runGitHubSchema.optional()
});
const githubConnectionRepositorySchema = strictObject({
	id: number(),
	owner: string(),
	repo: string(),
	fullName: string(),
	htmlUrl: string(),
	defaultBranch: string(),
	private: boolean()
});
/** One project↔repository link; no token, account, or filesystem path. */
const githubConnectionSchema = strictObject({
	workspaceId: string(),
	repository: githubConnectionRepositorySchema,
	remote: strictObject({
		name: literal("origin"),
		url: string()
	}),
	createdAt: number(),
	updatedAt: number()
});
/** Boundary schema mirroring `RunRecord` (strict: unknown fields reject). */
const runRecordSchema = runRecordObjectSchema;
/**
* Domain spec: version 2 adds the `github_connections` table; version 1 data
* keeps loading because the runs schema is unchanged.
*/
const SOFTWARE_FACTORY_DOMAIN_SPEC = {
	name: SOFTWARE_FACTORY_DOMAIN_NAME,
	version: 2,
	compatibleVersions: [1],
	layout: "per-record",
	tables: {
		runs: { valueSchema: runRecordSchema },
		github_connections: { valueSchema: githubConnectionSchema }
	}
};
/**
* Open the run domain. The caller owns the returned handle and closes it on
* unload; a failed open disables the host runs service (T2.5/T2.8).
*/
async function openSoftwareFactoryDomain(ctx) {
	return ctx.storageDomain.open(SOFTWARE_FACTORY_DOMAIN_SPEC);
}
// src/host/ids.ts
/**
* Host run, attempt, root-session, and engine-owner identifiers.
*
* Run ids carry the `run-` prefix so they can never collide with legacy
* browser-local ids (`run-work-item-<n>-<m>`). The root session id is a plain
* DSH session UUID; the owner id is stable for one adapter (one engine).
*/
function createIdsAdapter() {
	const ownerId = `owner-${randomUUID()}`;
	return {
		nextRunId: () => `run-${randomUUID()}`,
		nextAttemptId: () => `attempt-${randomUUID()}`,
		nextRootSessionId: () => randomUUID(),
		owner: () => ownerId
	};
}
/** Plugin identifier recorded in every `.factory` document. */
const FACTORY_PLUGIN = "dsh-agentic-software-factory";
/** Directory name at the workspace root. */
const FACTORY_DIRECTORY = ".factory";
/** Project identity file, relative to the workspace root. */
const PROJECT_RECORD_FILE = `${FACTORY_DIRECTORY}/project.json`;
/** Per-run directory name prefix. */
const RUNS_DIRECTORY = "runs";
/** Manifest file name inside one run directory. */
const RUN_MANIFEST_FILE = "manifest.json";
/** Accepted artifact directory name inside one run directory. */
const ARTIFACTS_DIRECTORY = "artifacts";
/** Generated project ids are `prj_` plus a UUID. */
const FACTORY_PROJECT_ID_PATTERN = /^prj_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Artifact and run path segments: one safe, non-hidden path component. */
const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
/** Windows device names cannot be used as a file or directory name. */
const WINDOWS_RESERVED_PATTERN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RUN_STATES = [
	"queued",
	"running",
	"awaiting_approval",
	"awaiting_decision",
	"blocked",
	"completed",
	"failed",
	"cancelled"
];
const STAGE_VIEW_STATES = [
	"queued",
	"running",
	"passed",
	"failed",
	"blocked",
	"cancelled"
];
const STOPPED_RUN_STATES = /* @__PURE__ */ new Set([
	"blocked",
	"completed",
	"failed",
	"cancelled"
]);
/** Typed pure-module failure; the host turns it into a diagnostic. */
var ProjectRecordError = class extends Error {
	code;
	value;
	constructor(code, message, value = null) {
		super(message);
		this.name = "ProjectRecordError";
		this.code = code;
		this.value = value;
	}
};
/**
* Mint a project id from a host-provided UUID (`crypto.randomUUID()`). Kept
* here so the id format has one definition; the UUID itself is passed in
* because the pure module imports no Node API.
*/
function factoryProjectIdFromUuid(uuid) {
	const normalized = uuid.toLowerCase();
	if (!UUID_PATTERN.test(normalized)) throw new ProjectRecordError("invalid-project-record", `Cannot mint a project id from "${uuid}".`);
	return `prj_${normalized}`;
}
const projectRecordSchema = strictObject({
	schemaVersion: literal(1),
	factoryProjectId: string().regex(FACTORY_PROJECT_ID_PATTERN),
	plugin: literal(FACTORY_PLUGIN),
	pluginVersion: string().min(1),
	createdAt: datetime()
});
/** Build and validate one new project identity document. */
function buildProjectRecord(input) {
	const date = input.now instanceof Date ? input.now : new Date(input.now);
	if (Number.isNaN(date.getTime())) throw new ProjectRecordError("invalid-project-record", "The project record needs a valid creation time.");
	const candidate = {
		schemaVersion: 1,
		factoryProjectId: input.factoryProjectId,
		plugin: FACTORY_PLUGIN,
		pluginVersion: input.pluginVersion,
		createdAt: date.toISOString()
	};
	const parsed = projectRecordSchema.safeParse(candidate);
	if (!parsed.success) throw new ProjectRecordError("invalid-project-record", `The project record is invalid: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
	return parsed.data;
}
/** Parse `.factory/project.json` text; malformed or foreign content is rejected. */
function parseProjectRecordJson(text) {
	let raw;
	try {
		raw = JSON.parse(text.replace(/^\uFEFF/, ""));
	} catch {
		throw new ProjectRecordError("invalid-project-record", "The project record is not valid JSON.");
	}
	const parsed = projectRecordSchema.safeParse(raw);
	if (!parsed.success) throw new ProjectRecordError("invalid-project-record", `The project record is invalid: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
	return parsed.data;
}
const runManifestRunSchema = strictObject({
	id: string().min(1),
	workspaceId: string().min(1),
	workItemId: string(),
	templateId: _enum([
		"plan",
		"full",
		"light"
	]),
	templateVersion: union([
		literal(2),
		literal(3),
		literal(4)
	]),
	approvalMode: _enum(["auto", "human"]),
	state: _enum(RUN_STATES),
	revision: number().int().nonnegative(),
	createdAt: datetime(),
	finishedAt: datetime().nullable(),
	branch: string().nullable().optional(),
	baseCommit: string().nullable().optional(),
	headCommit: string().nullable().optional(),
	repairRounds: number().int().nonnegative().optional(),
	reviewRequired: boolean().optional(),
	reviewOutcome: _enum([
		"pass",
		"needs_revision",
		"failed",
		"pending"
	]).nullable().optional(),
	verification: array(strictObject({
		id: string().min(1),
		argv: array(string()),
		timeoutMs: number(),
		maxOutputBytes: number()
	})).optional()
});
const runManifestStageSchema = strictObject({
	id: string().min(1),
	name: string(),
	state: _enum(STAGE_VIEW_STATES)
});
const runManifestGateSchema = strictObject({
	stageId: string().min(1),
	attemptId: string().min(1),
	gateId: string().min(1),
	type: _enum(["artifact", "command"]),
	status: _enum(["pass", "fail"])
});
const runManifestArtifactSchema = strictObject({
	id: string().min(1),
	name: string().min(1),
	format: _enum(["markdown", "text"]),
	stageId: string().min(1),
	attemptId: string().min(1),
	sha256: string().regex(/^[0-9a-f]{64}$/),
	bytes: number().int().nonnegative(),
	path: string().min(1),
	acceptedAt: datetime(),
	commitId: string().min(1).optional()
});
const runManifestSchema = strictObject({
	schemaVersion: literal(1),
	factoryProjectId: string().regex(FACTORY_PROJECT_ID_PATTERN),
	plugin: literal(FACTORY_PLUGIN),
	pluginVersion: string().min(1),
	run: runManifestRunSchema,
	stages: array(runManifestStageSchema),
	gates: array(runManifestGateSchema),
	artifacts: array(runManifestArtifactSchema)
});
function isoFromEpochMs(ms, field) {
	if (!Number.isFinite(ms)) throw new ProjectRecordError("invalid-project-record", `Run field "${field}" is not a valid timestamp.`);
	return new Date(ms).toISOString();
}
/**
* Build the deterministic manifest snapshot for one run.
*
* Only accepted artifacts (`record.artifacts`) are listed, and only gate
* outcomes appear; the prompt, session, workspace path, attempt results,
* journal, gate reasons, and gate evidence are never included. Stage order is
* the run's declared stage order, artifact order is acceptance order, and gate
* order is attempt order.
*/
function buildRunManifest(record, options) {
	const activeArtifacts = record.artifacts.filter(isActiveArtifact);
	const paths = validateExportPaths(record.id, activeArtifacts.map((artifact) => artifact.name));
	const artifactPaths = new Map(paths.artifacts.map((artifact) => [artifact.name, artifact.path]));
	const stages = projectStageViews(record).map((stage) => ({
		id: stage.id,
		name: stage.name,
		state: stage.state
	}));
	const gates = record.attempts.flatMap((attempt) => attempt.gateResults.map((gate) => ({
		stageId: attempt.stageId,
		attemptId: attempt.id,
		gateId: gate.gateId,
		type: gate.type,
		status: gate.status
	})));
	const artifacts = activeArtifacts.map((artifact) => {
		const entry = {
			id: artifact.id,
			name: artifact.name,
			format: artifact.format,
			stageId: artifact.stageId,
			attemptId: artifact.attemptId,
			sha256: artifact.sha256,
			bytes: artifact.bytes,
			path: artifactPaths.get(artifact.name),
			acceptedAt: isoFromEpochMs(artifact.acceptedAt, "artifacts.acceptedAt")
		};
		return artifact.commitId === void 0 ? entry : {
			...entry,
			commitId: artifact.commitId
		};
	});
	const baseRun = {
		id: record.id,
		workspaceId: record.workspaceId,
		workItemId: record.workItemId,
		templateId: record.templateId,
		templateVersion: record.templateVersion,
		approvalMode: record.approvalMode,
		state: record.state,
		revision: record.revision,
		createdAt: isoFromEpochMs(record.createdAt, "createdAt"),
		finishedAt: record.finishedAt === null ? null : isoFromEpochMs(record.finishedAt, "finishedAt")
	};
	const summary = projectRunSummary(record);
	const run = record.templateVersion >= 3 ? {
		...baseRun,
		branch: summary.branch,
		baseCommit: summary.baseCommit,
		headCommit: summary.headCommit,
		repairRounds: summary.repairRounds,
		reviewRequired: summary.reviewRequired,
		reviewOutcome: summary.reviewOutcome,
		verification: record.verification ?? []
	} : baseRun;
	const candidate = {
		schemaVersion: 1,
		factoryProjectId: options.factoryProjectId,
		plugin: FACTORY_PLUGIN,
		pluginVersion: options.pluginVersion,
		run,
		stages,
		gates,
		artifacts
	};
	const parsed = runManifestSchema.safeParse(candidate);
	if (!parsed.success) throw new ProjectRecordError("invalid-project-record", `The run manifest is invalid: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
	return parsed.data;
}
function assertSafeSegment(value, what) {
	if (value.length === 0) throw new ProjectRecordError("unsafe-export-path", `${what} must not be empty.`, value);
	if (value === "." || value === "..") throw new ProjectRecordError("unsafe-export-path", `${what} "${value}" is not a safe path segment.`, value);
	if (value.includes("/") || value.includes("\\") || value.includes("\0")) throw new ProjectRecordError("unsafe-export-path", `${what} "${value}" must be one path segment.`, value);
	if (!SAFE_SEGMENT_PATTERN.test(value)) throw new ProjectRecordError("unsafe-export-path", `${what} "${value}" must match ${String(SAFE_SEGMENT_PATTERN)}.`, value);
	if (value.endsWith(".")) throw new ProjectRecordError("unsafe-export-path", `${what} "${value}" must not end with a dot.`, value);
	if (WINDOWS_RESERVED_PATTERN.test(value)) throw new ProjectRecordError("unsafe-export-path", `${what} "${value}" is a reserved Windows device name.`, value);
	return value;
}
/**
* Validate the run id and accepted artifact names and return the safe relative
* paths for the export. Separators, traversal, absolute paths, hidden segments,
* duplicate names, and unsafe ids are rejected.
*/
function validateExportPaths(runId, artifactNames) {
	const safeRunId = assertSafeSegment(runId, "runId");
	const seen = /* @__PURE__ */ new Set();
	const artifacts = [];
	const runDirectory = `${FACTORY_DIRECTORY}/${RUNS_DIRECTORY}/${safeRunId}`;
	for (const rawName of artifactNames) {
		const name = assertSafeSegment(rawName, "artifact name");
		const folded = name.toLowerCase();
		if (seen.has(folded)) throw new ProjectRecordError("unsafe-export-path", `Artifact name "${name}" is duplicated.`, name);
		seen.add(folded);
		artifacts.push({
			name,
			path: `${ARTIFACTS_DIRECTORY}/${name}`,
			filePath: `${runDirectory}/${ARTIFACTS_DIRECTORY}/${name}`
		});
	}
	return {
		runId: safeRunId,
		projectDirectory: FACTORY_DIRECTORY,
		projectFile: PROJECT_RECORD_FILE,
		runDirectory,
		manifestPath: `${runDirectory}/${RUN_MANIFEST_FILE}`,
		artifactDirectory: `${runDirectory}/${ARTIFACTS_DIRECTORY}`,
		artifacts
	};
}
/** Stable, human-readable JSON with a trailing newline. */
function serializeFactoryJson(value) {
	return `${JSON.stringify(value, null, 2)}\n`;
}
/** True for the `blocked`/`completed`/`failed`/`cancelled` run states. */
function isStoppedRunState(state) {
	return STOPPED_RUN_STATES.has(state);
}
/**
* Trigger rule for a committed run-record update: export when the accepted
* artifact set grew or the run reached a stopped state. Artifact acceptance
* during a running/blocked run is exported immediately so a live `.factory`
* record tracks accepted outputs.
*/
function shouldExportRunUpdate(previous, next) {
	if (manifestStateSignature(previous) !== manifestStateSignature(next)) return true;
	return next.state !== previous.state && isStoppedRunState(next.state);
}
/** Stable projection of every run/stage/gate/artifact field the manifest prints. */
function manifestStateSignature(record) {
	const summary = projectRunSummary(record);
	const stages = projectStageViews(record).map((stage) => [stage.id, stage.state]);
	const artifacts = record.artifacts.filter(isActiveArtifact).map((artifact) => [
		artifact.id,
		artifact.name,
		artifact.stageId,
		artifact.attemptId,
		artifact.sha256,
		artifact.bytes,
		artifact.acceptedAt,
		artifact.commitId ?? ""
	]).sort();
	const gates = record.attempts.flatMap((attempt) => attempt.gateResults.map((gate) => [
		attempt.stageId,
		attempt.id,
		gate.gateId,
		gate.type,
		gate.status
	])).sort();
	return JSON.stringify({
		state: summary.state,
		finishedAt: summary.finishedAt,
		branch: summary.branch,
		baseCommit: summary.baseCommit,
		headCommit: summary.headCommit,
		repairRounds: summary.repairRounds,
		reviewRequired: summary.reviewRequired,
		reviewOutcome: summary.reviewOutcome,
		verification: record.verification ?? [],
		stages,
		gates,
		artifacts
	});
}
/**
* Startup backfill rule: every stopped run (even one with no accepted
* artifacts yet) and every live run that already has accepted artifacts gets
* its `.factory` snapshot repaired.
*/
function shouldBackfillRun(record) {
	return record.artifacts.length > 0 || isStoppedRunState(record.state);
}
// src/host/project-export.ts
/**
* Host-side `.factory` exporter.
*
* DSH storage stays the authoritative run history; this module writes the
* derived, human-readable project record next to the selected workspace:
*
*   <workspace>/.factory/project.json
*   <workspace>/.factory/runs/<runId>/manifest.json
*   <workspace>/.factory/runs/<runId>/artifacts/<name>
*
* The writer sits behind a small filesystem port (the Node adapter uses
* `node:fs/promises`) so a later slice can swap in `ctx.fs` or a remote
* environment. Exports are serialized per workspace, idempotent, atomic
* (temp file in the destination directory, then rename; manifests last), and
* best-effort: every failure becomes a diagnostic and never rejects the run
* commit or changes run state.
*/
const encoder = new TextEncoder();
const decoder = new TextDecoder();
/** Internal abort; the outer queue turns it into a diagnostic. */
var ProjectExportError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "ProjectExportError";
	}
};
function errorHasCode(error, code) {
	return "code" in error && error.code === code;
}
/** Create the Node filesystem adapter used by the live host. */
function createNodeProjectFiles() {
	let tempSequence = 0;
	const tempPathFor = (target) => join(dirname(target), `.factory-tmp-${process.pid}-${tempSequence += 1}-${randomUUID()}`);
	return {
		async read(path) {
			try {
				return await readFile(path);
			} catch (error) {
				if (error instanceof Error && errorHasCode(error, "ENOENT")) return null;
				throw error;
			}
		},
		async writeAtomic(path, bytes) {
			const directory = dirname(path);
			await mkdir(directory, { recursive: true });
			const temp = tempPathFor(path);
			try {
				await writeFile(temp, bytes);
				await rename(temp, path);
			} catch (error) {
				await rm(temp, { force: true }).catch(() => void 0);
				throw error;
			}
		},
		async writeExclusive(path, bytes) {
			const directory = dirname(path);
			await mkdir(directory, { recursive: true });
			const temp = tempPathFor(path);
			try {
				await writeFile(temp, bytes);
				try {
					await link(temp, path);
					return "created";
				} catch (error) {
					if (!(error instanceof Error)) throw error;
					if (errorHasCode(error, "EEXIST")) return "exists";
					if (errorHasCode(error, "EPERM") || errorHasCode(error, "ENOTSUP") || errorHasCode(error, "EOPNOTSUPP")) try {
						await writeFile(path, bytes, { flag: "wx" });
						return "created";
					} catch (fallbackError) {
						if (fallbackError instanceof Error && errorHasCode(fallbackError, "EEXIST")) return "exists";
						throw fallbackError;
					}
					throw error;
				}
			} finally {
				await rm(temp, { force: true }).catch(() => void 0);
			}
		},
		async realpath(path) {
			try {
				return await realpath(path);
			} catch (error) {
				if (error instanceof Error && (errorHasCode(error, "ENOENT") || errorHasCode(error, "ENOTDIR"))) return null;
				throw error;
			}
		}
	};
}
function sameBytes(left, right) {
	if (left.byteLength !== right.byteLength) return false;
	for (let index = 0; index < left.byteLength; index += 1) if (left[index] !== right[index]) return false;
	return true;
}
/**
* Resolve a validated relative path under `root`, refusing anything that would
* leave it (defense in depth beside `validateExportPaths`).
*/
function resolveContained(root, relativePath) {
	const target = resolve(root, relativePath);
	const rel = relative(root, target);
	if (rel.length === 0 || rel.startsWith("..") || isAbsolute(rel)) throw new ProjectExportError(`Refusing to write outside the workspace: "${relativePath}".`);
	return target;
}
/**
* Real-path containment: walk to the nearest existing ancestor and verify its
* canonical path stays inside the canonical workspace. A symlinked `.factory`
* or `.factory/runs/<id>` can therefore never redirect reads or writes outside.
*/
async function assertRealContained(files, workspaceRoot, absolute) {
	const realRoot = await files.realpath(workspaceRoot);
	if (realRoot === null) throw new ProjectExportError(`Workspace "${workspaceRoot}" cannot be resolved.`);
	let probe = absolute;
	for (;;) {
		const real = await files.realpath(probe);
		if (real !== null) {
			const rel = relative(realRoot, real);
			if (rel.length > 0 && (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))) throw new ProjectExportError(`Refusing to export through a path outside the workspace: "${absolute}".`);
			return;
		}
		const parent = dirname(probe);
		if (parent === probe) return;
		probe = parent;
	}
}
function createProjectExporter(options) {
	const files = options.files;
	const newUuid = options.newUuid ?? randomUUID;
	const now = options.now ?? (() => /* @__PURE__ */ new Date());
	const onDiagnostic = options.onDiagnostic ?? (() => void 0);
	const tails = /* @__PURE__ */ new Map();
	const inFlight = /* @__PURE__ */ new Set();
	const scheduledRevisions = /* @__PURE__ */ new Map();
	let stopped = false;
	const report = (runId, message) => {
		onDiagnostic({
			runId,
			message
		});
	};
	const parseProjectRecord = (bytes) => {
		try {
			return parseProjectRecordJson(decoder.decode(bytes)).factoryProjectId;
		} catch (error) {
			if (error instanceof ProjectRecordError) throw new ProjectExportError(`The project record ".factory/project.json" is invalid and was left untouched: ${error.message}`);
			throw error;
		}
	};
	const ensureProjectIdentity = async (workspaceRoot, projectFile) => {
		const absolute = resolveContained(workspaceRoot, projectFile);
		await assertRealContained(files, workspaceRoot, absolute);
		const existing = await files.read(absolute);
		if (existing !== null) return parseProjectRecord(existing);
		const created = buildProjectRecord({
			factoryProjectId: factoryProjectIdFromUuid(newUuid()),
			pluginVersion: options.pluginVersion,
			now: now()
		});
		if (await files.writeExclusive(absolute, encoder.encode(serializeFactoryJson(created))) === "created") return created.factoryProjectId;
		const raced = await files.read(absolute);
		if (raced === null) throw new ProjectExportError("The project record disappeared while its identity was being claimed.");
		return parseProjectRecord(raced);
	};
	const writeIfChanged = async (workspaceRoot, absolute, bytes) => {
		await assertRealContained(files, workspaceRoot, absolute);
		const existing = await files.read(absolute);
		if (existing !== null && sameBytes(existing, bytes)) return;
		await files.writeAtomic(absolute, bytes);
	};
	const exportInternal = async (record) => {
		const workspace = await options.workspaces.resolve(record.workspaceId);
		if (workspace === null || workspace.path.length === 0) throw new ProjectExportError(`Workspace "${record.workspaceId}" is not available; the project export was skipped.`);
		const workspaceRoot = resolve(workspace.path);
		const activeArtifacts = record.artifacts.filter(isActiveArtifact);
		const paths = validateExportPaths(record.id, activeArtifacts.map((artifact) => artifact.name));
		const artifactPaths = new Map(paths.artifacts.map((artifact) => [artifact.name, artifact]));
		const payloads = [];
		for (const ref of activeArtifacts) {
			const artifactPath = artifactPaths.get(ref.name);
			if (artifactPath === void 0) throw new ProjectExportError(`Artifact "${ref.name}" has no validated export path.`);
			let bytes;
			try {
				bytes = await options.artifacts.get(ref);
			} catch (error) {
				throw new ProjectExportError(`Artifact "${ref.name}" could not be read for export: ${error instanceof Error ? error.message : String(error)}`);
			}
			if (bytes.byteLength !== ref.bytes) throw new ProjectExportError(`Artifact "${ref.name}" has ${bytes.byteLength} bytes; the record declares ${ref.bytes}.`);
			const digest = await sha256Hex(bytes);
			if (digest !== ref.sha256) throw new ProjectExportError(`Artifact "${ref.name}" digest "${digest}" does not match the record's "${ref.sha256}".`);
			payloads.push({
				absolute: resolveContained(workspaceRoot, artifactPath.filePath),
				bytes
			});
		}
		const manifest = buildRunManifest(record, {
			factoryProjectId: await ensureProjectIdentity(workspaceRoot, paths.projectFile),
			pluginVersion: options.pluginVersion
		});
		const manifestPath = resolveContained(workspaceRoot, paths.manifestPath);
		for (const payload of payloads) await writeIfChanged(workspaceRoot, payload.absolute, payload.bytes);
		await writeIfChanged(workspaceRoot, manifestPath, encoder.encode(serializeFactoryJson(manifest)));
	};
	const exportRun = (record) => {
		if (stopped) return Promise.resolve();
		const scheduled = scheduledRevisions.get(record.id);
		if (scheduled !== void 0 && record.revision < scheduled) return Promise.resolve();
		scheduledRevisions.set(record.id, record.revision);
		const tracked = (tails.get(record.workspaceId) ?? Promise.resolve()).then(() => exportInternal(record)).catch((error) => {
			report(record.id, `The .factory export for run "${record.id}" failed: ${error instanceof Error ? error.message : String(error)}`);
		}).then(() => void 0);
		tails.set(record.workspaceId, tracked);
		inFlight.add(tracked);
		tracked.then(() => {
			inFlight.delete(tracked);
			if (tails.get(record.workspaceId) === tracked) tails.delete(record.workspaceId);
		});
		return tracked;
	};
	return {
		exportRun,
		async reconcile(records) {
			if (stopped) return;
			const tasks = [];
			for (const record of records) if (shouldBackfillRun(record)) tasks.push(exportRun(record));
			await Promise.all(tasks);
		},
		async whenIdle() {
			while (inFlight.size > 0) await Promise.all(inFlight);
		},
		dispose() {
			stopped = true;
		}
	};
}
// src/host/plugin-version.ts
/**
* Host-only plugin version lookup.
*
* The `.factory` documents record the installed plugin version. It is read
* once at activation through the package's public `./package.json` export
* (self-reference resolution), so it works from both `src/` in tests and the
* prebuilt `lib/` host bundle in an installed profile, and never goes stale
* when the package version changes without rebuilding.
*/
const PACKAGE_NAME = "dsh-agentic-software-factory";
const packageManifestSchema = object({ version: string().min(1) });
function readPluginVersion() {
	let manifestPath;
	try {
		manifestPath = createRequire(import.meta.url).resolve(`${PACKAGE_NAME}/package.json`);
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(`The plugin version could not be resolved from "${PACKAGE_NAME}/package.json": ${detail}`);
	}
	let manifest;
	try {
		manifest = packageManifestSchema.parse(JSON.parse(readFileSync(manifestPath, "utf8")));
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(`The plugin manifest "${manifestPath}" has no valid version: ${detail}`);
	}
	return manifest.version;
}
// src/host/records.ts
var RunRecordExistsError = class extends Error {
	code = "run-already-exists";
	key;
	constructor(key) {
		super(`A run record already exists for key "${key}".`);
		this.name = "RunRecordExistsError";
		this.key = key;
	}
};
var StaleRunRecordError = class extends Error {
	code = "stale-revision";
	key;
	expectedRevision;
	storedRevision;
	constructor(key, expectedRevision, storedRevision) {
		super(`Run record "${key}" is at revision ${storedRevision}; expected ${expectedRevision}.`);
		this.name = "StaleRunRecordError";
		this.key = key;
		this.expectedRevision = expectedRevision;
		this.storedRevision = storedRevision;
	}
};
var RunRecordIdentityError = class extends Error {
	code = "run-identity-mismatch";
	constructor() {
		super("An updated run record must keep the same workspaceId and id as the current record.");
		this.name = "RunRecordIdentityError";
	}
};
function createRecordsAdapter(table) {
	let createQueue = Promise.resolve();
	return {
		async loadAll() {
			const records = [];
			for (const [, value] of table.entries()) records.push(runRecordSchema.parse(value));
			return records;
		},
		async create(record) {
			const parsed = runRecordSchema.parse(record);
			const key = runsKey(parsed.workspaceId, parsed.id);
			const attempt = createQueue.then(async () => {
				if (table.get(key) !== void 0) throw new RunRecordExistsError(key);
				await table.put(key, parsed);
			});
			createQueue = attempt.catch(() => void 0);
			await attempt;
		},
		async update(current, next) {
			const parsedCurrent = runRecordSchema.parse(current);
			const parsedNext = runRecordSchema.parse(next);
			if (parsedNext.workspaceId !== parsedCurrent.workspaceId || parsedNext.id !== parsedCurrent.id) throw new RunRecordIdentityError();
			const key = runsKey(parsedCurrent.workspaceId, parsedCurrent.id);
			await table.update(key, (stored) => {
				if (stored.revision !== parsedCurrent.revision) throw new StaleRunRecordError(key, parsedCurrent.revision, stored.revision);
				return parsedNext;
			});
		}
	};
}
/**
* Wrap a records port so every committed update can schedule a best-effort
* `.factory` export. `loadAll`/`create` delegate unchanged; `update` delegates
* first and only schedules after the CAS write succeeded, when the accepted
* artifact set grew or the run reached a stopped state. Export failures are
* swallowed here (the exporter logs its own diagnostics), so an export problem
* can never reject the run commit or change run state.
*/
function createExportingRecordsAdapter(base, exports) {
	return {
		loadAll: () => base.loadAll(),
		create: (record) => base.create(record),
		async update(current, next) {
			await base.update(current, next);
			if (!shouldExportRunUpdate(current, next)) return;
			try {
				Promise.resolve(exports.exportRun(next)).catch(() => void 0);
			} catch {}
		}
	};
}
// src/host/workspaces.ts
function mainDirectory(ctx, workspaceId) {
	try {
		const workspace = ctx.workspaceRegistry.get(workspaceId);
		if (workspace === void 0) return null;
		return ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId);
	} catch {
		return null;
	}
}
function createWorkspacesAdapter(ctx) {
	return {
		async resolve(workspaceId) {
			const path = mainDirectory(ctx, workspaceId);
			return path === null ? null : { path };
		},
		async register(path, title) {
			const workspace = await ctx.workspaceRegistry.create(path, title);
			return {
				workspaceId: workspace.id,
				title: workspace.title
			};
		},
		async list() {
			const entries = [];
			for (const workspace of ctx.workspaceRegistry.list()) {
				const path = mainDirectory(ctx, workspace.id);
				if (path !== null) entries.push({ path });
			}
			return entries;
		}
	};
}
// src/host/worktree.ts
/**
* Direct git worktree adapter for Light/Full runs (Phase 0 spike, section 2).
*
* Each run gets one branch `factory/<runId>` and one linked worktree under
* `<repository>/.agents/worktrees/<runId>`. The pool directory carries a
* self-ignoring `.gitignore` (`*`), so the main working tree stays clean
* during implementation. A completed run may publish by fast-forwarding the
* branch it started on (the main tree is only updated when that is safe). The
* adapter keeps a run branch on normal completion/cleanup, and only deletes a
* branch while discarding a start that created no run.
*/
/** The pool directory (inside the repository) that holds run worktrees. */
const WORKTREE_POOL_RELATIVE = join(".agents", "worktrees");
/** Branch name prefix for every run branch. */
const RUN_BRANCH_PREFIX = "factory/";
/** Maximum captured diff size the adapter returns to the engine. */
const DIFF_MAX_BUFFER_BYTES = 16777216;
/** Generous buffer for status/name-only output so a large change set is not a failure. */
const GIT_OUTPUT_MAX_BUFFER_BYTES = 16777216;
/** Bound the diagnostic text carried by a git error. */
const MAX_GIT_ERROR_DETAIL_CHARS = 4e3;
/** Redact credentials embedded in URLs before a git diagnostic leaves the adapter. */
function redactCredentials(text) {
	return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, "$1[redacted]@");
}
/** Typed failure of one host-driven git command. */
var GitCommandError = class extends Error {
	operation;
	exitCode;
	constructor(operation, exitCode, detail) {
		const bounded = redactCredentials(detail).slice(0, MAX_GIT_ERROR_DETAIL_CHARS);
		super(`git ${operation} failed (exit ${exitCode})${bounded.length > 0 ? `: ${bounded}` : ""}.`);
		this.name = "GitCommandError";
		this.operation = operation;
		this.exitCode = exitCode;
	}
};
const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const TASK_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/**
* A safe branch/path segment for a planner-provided task id. A short digest of
* the exact id keeps ids that clean to the same text (for example `api/v1` and
* `api-v1`) on different branches and paths.
*/
function taskSlug(taskId) {
	const cleaned = taskId.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[^A-Za-z0-9]+/, "");
	const readable = TASK_SEGMENT_PATTERN.test(cleaned) ? cleaned : cleaned.length === 0 ? "task" : cleaned.slice(0, 64);
	const digest = createHash("sha256").update(taskId).digest("hex").slice(0, 8);
	return `${readable.slice(0, 48)}-${digest}`;
}
/** Inherited `GIT_*` variables would point git at the wrong repository. */
const GIT_ENV_KEYS = [
	"GIT_DIR",
	"GIT_WORK_TREE",
	"GIT_INDEX_FILE",
	"GIT_COMMON_DIR",
	"GIT_PREFIX",
	"GIT_OBJECT_DIRECTORY",
	"GIT_ALTERNATE_OBJECT_DIRECTORIES"
];
function sanitizedGitEnv$1(extra) {
	const env = { ...process.env };
	for (const key of GIT_ENV_KEYS) delete env[key];
	return extra === void 0 ? env : {
		...env,
		...extra
	};
}
function runGit(args, cwd, maxBuffer = 1048576, env, signal) {
	return new Promise((resolvePromise) => {
		const baseOptions = {
			cwd,
			encoding: "utf8",
			maxBuffer,
			windowsHide: true,
			env: sanitizedGitEnv$1(env)
		};
		const options = signal === void 0 ? baseOptions : {
			...baseOptions,
			signal
		};
		execFile("git", [...args], options, (error, stdout, stderr) => {
			if (error === null) {
				resolvePromise({
					exitCode: 0,
					stdout,
					stderr
				});
				return;
			}
			const codeNumber = error.code === void 0 ? 1 : Number(error.code);
			resolvePromise({
				exitCode: Number.isFinite(codeNumber) && codeNumber !== 0 ? codeNumber : 1,
				stdout: stdout ?? "",
				stderr: stderr ?? ""
			});
		});
	});
}
/** `..` or `../x`, but not a legitimate name such as `..cache`. */
function isParentRelative(linked) {
	return linked === ".." || linked.startsWith(`..${sep}`) || linked.startsWith("../");
}
function gitFailure(action, result) {
	const detail = result.stderr.trim() || result.stdout.trim();
	return new GitCommandError(action, result.exitCode, detail);
}
async function pathExists(path) {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}
async function ensurePool(repositoryRoot) {
	const pool = join(resolve(repositoryRoot), WORKTREE_POOL_RELATIVE);
	const ignorePath = join(pool, ".gitignore");
	await mkdir(pool, { recursive: true });
	let existing = null;
	try {
		existing = await readFile(ignorePath, "utf8");
	} catch (error) {
		if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
	}
	if (existing === null) {
		try {
			await writeFile(ignorePath, "*\n", { flag: "wx" });
		} catch (error) {
			if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") throw error;
		}
		return;
	}
	if (existing.split(/\r?\n/).some((line) => line.trim() === "*")) return;
	await writeFile(ignorePath, `${existing.trimEnd()}\n*\n`);
}
async function repositoryRootOf(workspacePath) {
	const result = await runGit(["rev-parse", "--show-toplevel"], workspacePath);
	if (result.exitCode !== 0 || result.stdout.trim().length === 0) throw new Error(`Workspace "${workspacePath}" is not inside a git work tree.`);
	return resolve(result.stdout.trim());
}
/** The branch checked out in `repositoryRoot`, or null for a detached HEAD. */
async function currentBranch(repositoryRoot) {
	const branch = await runGit([
		"symbolic-ref",
		"--quiet",
		"--short",
		"HEAD"
	], repositoryRoot);
	if (branch.exitCode !== 0 || branch.stdout.trim().length === 0) return null;
	return branch.stdout.trim();
}
function branchFor(runId) {
	if (!RUN_ID_PATTERN.test(runId)) throw new Error(`Run id "${runId}" is not a safe branch/path segment.`);
	return `${RUN_BRANCH_PREFIX}${runId}`;
}
async function commitIdentityArgs(worktreePath) {
	const args = [];
	const name = await runGit([
		"config",
		"--get",
		"user.name"
	], worktreePath);
	const email = await runGit([
		"config",
		"--get",
		"user.email"
	], worktreePath);
	if (name.exitCode !== 0 || name.stdout.trim().length === 0) args.push("-c", "user.name=Software Factory");
	if (email.exitCode !== 0 || email.stdout.trim().length === 0) args.push("-c", "user.email=factory@localhost");
	return args;
}
/** True when `path` is the linked worktree at `binding.branch` itself. */
async function isExpectedWorktree(binding) {
	const top = await runGit(["rev-parse", "--show-toplevel"], binding.path);
	if (top.exitCode !== 0 || resolve(top.stdout.trim()) !== resolve(binding.path)) return false;
	const branch = await runGit([
		"rev-parse",
		"--abbrev-ref",
		"HEAD"
	], binding.path);
	return branch.exitCode === 0 && branch.stdout.trim() === binding.branch;
}
/** Build the direct git worktree port used by the host engine. */
function createWorktreeAdapter(options = {}) {
	const diffMaxBuffer = options.diffMaxBufferBytes ?? DIFF_MAX_BUFFER_BYTES;
	return {
		async inspect(workspacePath) {
			let root;
			try {
				root = await repositoryRootOf(workspacePath);
			} catch {
				return {
					isRepository: false,
					clean: false,
					headCommit: null,
					repositoryRoot: null
				};
			}
			const head = await runGit([
				"rev-parse",
				"--verify",
				"HEAD"
			], root);
			const status = await runGit([
				"status",
				"--porcelain=v1",
				"--untracked-files=normal"
			], root, GIT_OUTPUT_MAX_BUFFER_BYTES);
			return {
				isRepository: true,
				clean: status.exitCode === 0 && status.stdout.trim().length === 0,
				headCommit: head.exitCode === 0 ? head.stdout.trim() : null,
				repositoryRoot: root
			};
		},
		async head(binding) {
			const result = await runGit([
				"rev-parse",
				"--verify",
				"HEAD"
			], binding.path);
			if (result.exitCode !== 0 || result.stdout.trim().length === 0) return null;
			return result.stdout.trim();
		},
		async snapshot(workspacePath) {
			let root = await runGit(["rev-parse", "--show-toplevel"], workspacePath);
			if (root.exitCode !== 0 || root.stdout.trim().length === 0) {
				const initialized = await runGit(["init"], workspacePath);
				if (initialized.exitCode !== 0) throw gitFailure("init", initialized);
				root = await runGit(["rev-parse", "--show-toplevel"], workspacePath);
				if (root.exitCode !== 0 || root.stdout.trim().length === 0) throw new Error(`Workspace "${workspacePath}" could not be prepared as a git repository.`);
			}
			const repositoryRoot = resolve(root.stdout.trim());
			const head = await runGit([
				"rev-parse",
				"--verify",
				"HEAD"
			], repositoryRoot);
			const parent = head.exitCode === 0 ? head.stdout.trim() : null;
			const indexFile = join(tmpdir(), `factory-snapshot-index-${randomUUID()}`);
			const env = {
				...process.env,
				GIT_INDEX_FILE: indexFile
			};
			try {
				const indexed = await runGit(["read-tree", "--empty"], repositoryRoot, 1048576, env);
				if (indexed.exitCode !== 0) throw gitFailure("read-tree", indexed);
				const added = await runGit([
					"add",
					"-A",
					"--",
					".",
					":(exclude).agents/worktrees",
					":(exclude).factory/runs"
				], repositoryRoot, GIT_OUTPUT_MAX_BUFFER_BYTES, env);
				if (added.exitCode !== 0) throw gitFailure("add", added);
				const written = await runGit(["write-tree"], repositoryRoot, 1048576, env);
				if (written.exitCode !== 0) throw gitFailure("write-tree", written);
				const commitArgs = [
					...await commitIdentityArgs(repositoryRoot),
					"commit-tree",
					written.stdout.trim()
				];
				if (parent !== null) commitArgs.push("-p", parent);
				commitArgs.push("-m", "factory: snapshot of workspace for run");
				const committed = await runGit(commitArgs, repositoryRoot);
				if (committed.exitCode !== 0) throw gitFailure("commit-tree", committed);
				return committed.stdout.trim();
			} finally {
				await rm(indexFile, { force: true }).catch(() => void 0);
			}
		},
		async create(input) {
			const repositoryRoot = await repositoryRootOf(input.workspacePath);
			const branch = branchFor(input.runId);
			const path = resolve(repositoryRoot, WORKTREE_POOL_RELATIVE, input.runId);
			const linked = relative(repositoryRoot, resolve(input.workspacePath));
			const targetBranch = await currentBranch(repositoryRoot);
			if (isParentRelative(linked)) throw new Error(`Workspace "${input.workspacePath}" is outside its repository root.`);
			const workspaceRoot = linked.length === 0 ? path : resolve(path, linked);
			await ensurePool(repositoryRoot);
			const added = await runGit([
				"worktree",
				"add",
				"-b",
				branch,
				path,
				input.baseCommit
			], repositoryRoot);
			if (added.exitCode !== 0) throw gitFailure("worktree add", added);
			const binding = {
				path,
				workspaceRoot,
				branch,
				baseCommit: input.baseCommit,
				repositoryRoot,
				targetBranch
			};
			return input.snapshot === true ? {
				...binding,
				startedFromSnapshot: true
			} : binding;
		},
		async ensure(binding) {
			if ((await runGit([
				"rev-parse",
				"--verify",
				`refs/heads/${binding.branch}`
			], binding.repositoryRoot)).exitCode !== 0) throw new Error(`Run branch "${binding.branch}" no longer exists; the worktree cannot be reattached.`);
			if (await pathExists(binding.path)) {
				if (await isExpectedWorktree(binding)) return;
				const pool = resolve(binding.repositoryRoot, WORKTREE_POOL_RELATIVE);
				const target = resolve(binding.path);
				if (target === pool || !target.startsWith(`${pool}${sep}`)) throw new Error(`Refusing to remove stale path "${binding.path}" outside the worktree pool.`);
				await rm(target, {
					recursive: true,
					force: true
				});
			}
			await runGit(["worktree", "prune"], binding.repositoryRoot);
			await ensurePool(binding.repositoryRoot);
			const added = await runGit([
				"worktree",
				"add",
				binding.path,
				binding.branch
			], binding.repositoryRoot);
			if (added.exitCode !== 0) throw gitFailure("worktree add (reattach)", added);
		},
		async remove(binding, _workspacePath, removeOptions = {}) {
			if (await pathExists(binding.path)) {
				if (await isExpectedWorktree(binding)) {
					const args = ["worktree", "remove"];
					if (removeOptions.force === true) args.push("--force");
					args.push(binding.path);
					const removed = await runGit(args, binding.repositoryRoot);
					if (removed.exitCode !== 0) throw gitFailure("worktree remove", removed);
				} else {
					const pool = resolve(binding.repositoryRoot, WORKTREE_POOL_RELATIVE);
					const target = resolve(binding.path);
					if (removeOptions.force !== true || target === pool || !target.startsWith(`${pool}${sep}`)) throw new Error(`Refusing to remove "${binding.path}": it is not the worktree for branch "${binding.branch}".`);
					await rm(target, {
						recursive: true,
						force: true
					});
				}
			}
			await runGit(["worktree", "prune"], binding.repositoryRoot);
			if (removeOptions.deleteBranch === true) {
				const deleted = await runGit([
					"branch",
					"-D",
					binding.branch
				], binding.repositoryRoot);
				if (deleted.exitCode !== 0) throw gitFailure("branch -D", deleted);
			}
		},
		async commit(input) {
			if (!await isExpectedWorktree(input.binding)) {
				const current = await runGit([
					"rev-parse",
					"--abbrev-ref",
					"HEAD"
				], input.binding.path);
				throw new Error(`Refusing to commit: the run worktree "${input.binding.path}" is not on branch "${input.binding.branch}" (found "${current.stdout.trim() || "unknown"}").`);
			}
			const added = await runGit(["add", "-A"], input.binding.path);
			if (added.exitCode !== 0) throw gitFailure("add", added);
			const head = await runGit(["rev-parse", "HEAD"], input.binding.path);
			if (head.exitCode !== 0) throw gitFailure("rev-parse HEAD", head);
			const currentHead = head.stdout.trim();
			const status = await runGit(["status", "--porcelain=v1"], input.binding.path, GIT_OUTPUT_MAX_BUFFER_BYTES);
			if (status.exitCode !== 0) throw gitFailure("status", status);
			if (status.stdout.trim().length === 0) return {
				commitId: null,
				headCommit: currentHead
			};
			const committed = await runGit([
				...await commitIdentityArgs(input.binding.path),
				"commit",
				...input.skipHooks === true ? ["--no-verify"] : [],
				"-m",
				input.message
			], input.binding.path);
			if (committed.exitCode !== 0) throw gitFailure("commit", committed);
			const updated = await runGit(["rev-parse", "HEAD"], input.binding.path);
			if (updated.exitCode !== 0) throw gitFailure("rev-parse HEAD", updated);
			return {
				commitId: updated.stdout.trim(),
				headCommit: updated.stdout.trim()
			};
		},
		async diff(input) {
			const result = await runGit([
				"diff",
				"--no-ext-diff",
				"--no-textconv",
				"--no-color",
				input.fromCommit,
				input.toCommit,
				"--"
			], input.binding.path, diffMaxBuffer);
			if (result.exitCode !== 0) throw gitFailure("diff", result);
			return result.stdout;
		},
		async createTask(input) {
			if (!RUN_ID_PATTERN.test(input.runId)) throw new Error(`Run id "${input.runId}" is not a safe branch/path segment.`);
			const repositoryRoot = await repositoryRootOf(input.workspacePath);
			const slug = taskSlug(input.taskId);
			const branch = `${RUN_BRANCH_PREFIX}${input.runId}-task-${slug}-a${input.attemptNumber}`;
			const directory = `${input.runId}-task-${slug}-a${input.attemptNumber}`;
			const path = resolve(repositoryRoot, WORKTREE_POOL_RELATIVE, directory);
			const linked = relative(repositoryRoot, resolve(input.workspacePath));
			if (isParentRelative(linked)) throw new Error(`Workspace "${input.workspacePath}" is outside its repository root.`);
			const workspaceRoot = linked.length === 0 ? path : resolve(path, linked);
			await ensurePool(repositoryRoot);
			const added = await runGit([
				"worktree",
				"add",
				"-b",
				branch,
				path,
				input.baseCommit
			], repositoryRoot);
			if (added.exitCode !== 0) throw gitFailure("task worktree add", added);
			return {
				path,
				workspaceRoot,
				branch,
				baseCommit: input.baseCommit,
				repositoryRoot,
				targetBranch: null
			};
		},
		async changedFiles(input) {
			const result = await runGit([
				"diff",
				"--no-ext-diff",
				"--no-textconv",
				"--no-color",
				"--name-only",
				"-z",
				input.fromCommit,
				input.toCommit,
				"--"
			], input.binding.path, GIT_OUTPUT_MAX_BUFFER_BYTES);
			if (result.exitCode !== 0) throw gitFailure("diff --name-only", result);
			return result.stdout.split("\0").filter((path) => path.length > 0);
		},
		async merge(input) {
			if (!await isExpectedWorktree(input.binding)) throw new Error(`Refusing to merge: the run worktree "${input.binding.path}" is not on branch "${input.binding.branch}".`);
			const status = await runGit([
				"status",
				"--porcelain=v1",
				"--untracked-files=no"
			], input.binding.path, GIT_OUTPUT_MAX_BUFFER_BYTES);
			if (status.exitCode !== 0) throw gitFailure("status", status);
			if (status.stdout.trim().length > 0) throw new Error(`The integration worktree has uncommitted tracked changes before merging "${input.branch}".`);
			const before = await runGit(["rev-parse", "HEAD"], input.binding.path);
			if (before.exitCode !== 0) throw gitFailure("rev-parse HEAD", before);
			const previous = before.stdout.trim();
			const merged = await runGit([
				...await commitIdentityArgs(input.binding.path),
				"merge",
				"--no-ff",
				"--no-edit",
				...input.skipHooks === true ? ["--no-verify"] : [],
				"-m",
				input.message,
				input.branch
			], input.binding.path, GIT_OUTPUT_MAX_BUFFER_BYTES, void 0, input.signal);
			if (merged.exitCode !== 0) {
				const detail = merged.stderr.trim() || merged.stdout.trim() || `git merge exited ${merged.exitCode}`;
				const unmerged = await runGit([
					"diff",
					"--name-only",
					"--diff-filter=U"
				], input.binding.path, GIT_OUTPUT_MAX_BUFFER_BYTES);
				const conflicted = unmerged.exitCode === 0 && unmerged.stdout.trim().length > 0;
				if ((await runGit([
					"rev-parse",
					"--verify",
					"--quiet",
					"MERGE_HEAD"
				], input.binding.path)).exitCode === 0) {
					const aborted = await runGit(["merge", "--abort"], input.binding.path);
					if (aborted.exitCode !== 0) {
						const abortDetail = aborted.stderr.trim() || aborted.stdout.trim();
						throw new Error(`Merging task branch "${input.branch}" failed (${detail}) and git merge --abort also failed (${abortDetail || `exit ${aborted.exitCode}`}); the integration worktree needs manual recovery.`);
					}
				}
				if (!conflicted) throw new GitCommandError("merge", merged.exitCode, detail);
				return {
					status: "conflict",
					message: `Merging task branch "${input.branch}" conflicted: ${detail}.`
				};
			}
			const after = await runGit(["rev-parse", "HEAD"], input.binding.path);
			if (after.exitCode !== 0) throw gitFailure("rev-parse HEAD", after);
			const commitId = after.stdout.trim();
			return {
				status: commitId === previous ? "up-to-date" : "merged",
				commitId
			};
		},
		async reset(input) {
			if (!await isExpectedWorktree(input.binding)) throw new Error(`Refusing to reset: the worktree "${input.binding.path}" is not the expected worktree on branch "${input.binding.branch}".`);
			const reset = await runGit([
				"reset",
				"--hard",
				input.commitId
			], input.binding.path);
			if (reset.exitCode !== 0) throw gitFailure("reset --hard", reset);
		},
		async publish(input) {
			const { binding, workspacePath, commitId } = input;
			let workspaceRepository;
			try {
				workspaceRepository = await repositoryRootOf(workspacePath);
			} catch {
				return {
					status: "skipped",
					reason: `Workspace "${workspacePath}" is no longer a git work tree.`
				};
			}
			if (resolve(workspaceRepository) !== resolve(binding.repositoryRoot)) return {
				status: "skipped",
				reason: "The workspace now belongs to a different repository than the run."
			};
			if (binding.targetBranch === null) return {
				status: "skipped",
				reason: "The workspace was on a detached HEAD when the run started."
			};
			const branch = await currentBranch(binding.repositoryRoot);
			if (branch === null) return {
				status: "skipped",
				reason: "The workspace is not on a branch."
			};
			const startingBranch = binding.targetBranch;
			if (startingBranch !== void 0 && startingBranch !== branch) return {
				status: "skipped",
				reason: `The workspace is on "${branch}", not the run's starting branch "${startingBranch}".`
			};
			const runBranch = await runGit([
				"rev-parse",
				"--verify",
				`refs/heads/${binding.branch}`
			], binding.repositoryRoot);
			if (runBranch.exitCode !== 0 || runBranch.stdout.trim() !== commitId) return {
				status: "skipped",
				reason: "The run branch no longer points at the completed run commit."
			};
			const dirty = await runGit([
				"status",
				"--porcelain=v1",
				"--untracked-files=no"
			], binding.repositoryRoot, GIT_OUTPUT_MAX_BUFFER_BYTES);
			if (dirty.exitCode !== 0 || dirty.stdout.trim().length > 0) return {
				status: "skipped",
				reason: "The workspace has uncommitted changes to tracked files."
			};
			const head = await runGit([
				"rev-parse",
				"--verify",
				"HEAD"
			], binding.repositoryRoot);
			if (head.exitCode !== 0) {
				const staged = await runGit(["ls-files", "--cached"], binding.repositoryRoot);
				if (staged.exitCode !== 0 || staged.stdout.trim().length > 0) return {
					status: "skipped",
					reason: "The workspace has staged changes."
				};
				const indexFile = join(tmpdir(), `factory-publish-index-${randomUUID()}`);
				const env = {
					...process.env,
					GIT_INDEX_FILE: indexFile
				};
				try {
					const readTree = await runGit(["read-tree", binding.baseCommit], binding.repositoryRoot, 1048576, env);
					if (readTree.exitCode !== 0) return {
						status: "skipped",
						reason: `The run base could not be compared with the workspace: ${gitFailure("read-tree", readTree).message}`
					};
					const differences = await runGit([
						"diff",
						"--name-only",
						"--"
					], binding.repositoryRoot, 1048576, env);
					if (differences.exitCode !== 0) return {
						status: "skipped",
						reason: `Workspace files could not be compared with the run base: ${gitFailure("diff", differences).message}`
					};
					if (differences.stdout.trim().length > 0) return {
						status: "skipped",
						reason: "The workspace has file changes that differ from the run base."
					};
				} finally {
					await rm(indexFile, { force: true }).catch(() => void 0);
				}
				const added = await runGit([
					"diff",
					"--name-only",
					"-z",
					"--diff-filter=A",
					binding.baseCommit,
					commitId
				], binding.repositoryRoot, 1048576);
				if (added.exitCode !== 0) return {
					status: "skipped",
					reason: `The completed run's new files could not be checked: ${gitFailure("diff", added).message}`
				};
				for (const relativePath of added.stdout.split("\0").filter((path) => path.length > 0)) if (await pathExists(join(binding.repositoryRoot, relativePath))) return {
					status: "skipped",
					reason: `The completed run would overwrite untracked file "${relativePath}".`
				};
				const checkout = await runGit([
					"checkout",
					"-f",
					"-B",
					branch,
					commitId
				], binding.repositoryRoot);
				if (checkout.exitCode !== 0) return {
					status: "skipped",
					reason: `The completed run could not be checked out: ${gitFailure("checkout", checkout).message}`
				};
				return {
					status: "published",
					branch,
					commitId
				};
			}
			const headCommit = head.stdout.trim();
			if (headCommit === commitId) return {
				status: "up-to-date",
				branch,
				commitId
			};
			if (binding.startedFromSnapshot === true) {
				const parent = await runGit([
					"rev-parse",
					"--verify",
					`${binding.baseCommit}^`
				], binding.repositoryRoot);
				if (parent.exitCode === 0 && parent.stdout.trim() === headCommit) return {
					status: "skipped",
					reason: "The run started from a workspace snapshot commit; snapshot-based changes stay on the run branch and are not fast-forward published."
				};
			}
			if (headCommit !== binding.baseCommit) return {
				status: "skipped",
				reason: "The workspace branch has moved since the run started; merge the run branch manually."
			};
			const merged = await runGit([
				"merge",
				"--ff-only",
				commitId
			], binding.repositoryRoot);
			if (merged.exitCode !== 0) return {
				status: "skipped",
				reason: `Fast-forward was refused: ${gitFailure("merge", merged).message}`
			};
			return {
				status: "published",
				branch,
				commitId
			};
		}
	};
}
// src/factory/verification/index.ts
/**
* `.factory/config.json` parsing: the user-owned project verification contract.
*
* The host reads the file text; this module validates it with zod and resolves
* each command into the complete bounded contract snapshotted into a run. The
* factory never guesses a verification command.
*/
const verificationCommandSchema = strictObject({
	id: string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
	argv: array(string().min(1)).min(1),
	timeoutMs: number().finite().positive().max(MAX_TIMER_MS).optional(),
	maxOutputBytes: number().int().positive().max(262144).optional()
});
const verificationConfigSchema = strictObject({
	schemaVersion: literal(1),
	verify: array(verificationCommandSchema).min(1).max(16),
	/**
	* Skip git hooks for host-driven commits/merges in this project. Hooks run
	* by default (they are part of the user's trust boundary).
	*/
	skipHooks: boolean().optional()
});
function failure(reasons) {
	return {
		ok: false,
		reasons
	};
}
/**
* Parse and validate `.factory/config.json` text. Missing commands, duplicate
* ids, unknown fields, an unsupported schema version, and out-of-bound command
* contracts are all reported as reasons instead of a partial config.
*/
function parseVerificationConfigText(text) {
	let raw;
	try {
		raw = JSON.parse(text.replace(/^\uFEFF/, ""));
	} catch {
		return failure(["The verification config is not valid JSON."]);
	}
	const parsed = verificationConfigSchema.safeParse(raw);
	if (!parsed.success) return failure(parsed.error.issues.map((issue) => {
		const field = issue.path.map(String).join(".");
		return field.length === 0 ? issue.message : `${field}: ${issue.message}`;
	}));
	const seen = /* @__PURE__ */ new Set();
	const duplicates = [];
	for (const command of parsed.data.verify) if (seen.has(command.id)) duplicates.push(command.id);
	else seen.add(command.id);
	if (duplicates.length > 0) return failure(duplicates.map((id) => `verify: command id "${id}" is declared more than once.`));
	const result = {
		ok: true,
		commands: parsed.data.verify.map((command) => ({
			id: command.id,
			argv: command.argv,
			timeoutMs: command.timeoutMs ?? 6e5,
			maxOutputBytes: command.maxOutputBytes ?? 65536
		}))
	};
	return parsed.data.skipHooks === true ? {
		...result,
		skipHooks: true
	} : result;
}
// src/host/project-config.ts
/**
* Host adapter for the user-owned `.factory/config.json` verification config.
*
* The adapter only reads and parses; it never writes the file. Resolution
* returns the complete command contract the engine snapshots into a run.
*/
function createProjectConfigAdapter() {
	return { async readVerificationConfig(workspacePath) {
		let text;
		try {
			text = await readFile(join(workspacePath, VERIFICATION_CONFIG_FILE), "utf8");
		} catch (error) {
			if (error instanceof Error && "code" in error && error.code === "ENOENT") return { kind: "missing" };
			return {
				kind: "invalid",
				message: `The workspace verification config could not be read: ${error instanceof Error ? error.message : String(error)}`
			};
		}
		const parsed = parseVerificationConfigText(text);
		if (!parsed.ok) return {
			kind: "invalid",
			message: `The workspace verification config is invalid: ${parsed.reasons.join("; ")}`
		};
		if (parsed.skipHooks === true) return {
			kind: "ok",
			commands: parsed.commands,
			skipHooks: true
		};
		return {
			kind: "ok",
			commands: parsed.commands
		};
	} };
}
// src/host/github.ts
/**
* Host GitHub adapter: `gh` CLI and git remote detection.
*
* The adapter is single-user and argv-only (no shell). It never stores or logs
* tokens, never force-pushes, never deletes remote branches, and never merges
* or closes pull requests. Availability reads may fail gracefully;
* delivery failures are returned as a typed outcome so the completed code run
* stays completed and can be retried.
*/
/** Buffers are generous but bounded; diagnostic text is further shortened. */
const MAX_COMMAND_BUFFER_BYTES$1 = 16777216;
const MAX_DIAGNOSTIC_CHARS = 4e3;
const MAX_PR_TITLE_CHARS = 256;
const MAX_PR_BODY_CHARS = 6e4;
const MAX_REF_CHARS = 255;
const SAFE_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/;
const SAFE_REMOTE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SAFE_REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ghPullRequestSchema = object({
	number: number(),
	url: string(),
	state: string(),
	baseRefName: string(),
	headRefName: string()
});
const INHERITED_GIT_KEYS$1 = [
	"GIT_DIR",
	"GIT_WORK_TREE",
	"GIT_INDEX_FILE",
	"GIT_COMMON_DIR",
	"GIT_PREFIX",
	"GIT_OBJECT_DIRECTORY",
	"GIT_ALTERNATE_OBJECT_DIRECTORIES"
];
function sanitizedEnv() {
	const env = { ...process.env };
	for (const key of INHERITED_GIT_KEYS$1) delete env[key];
	return env;
}
/** Redact URL credentials and bound a diagnostic string. */
function redactGitHubDiagnostic(text) {
	return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, "$1[redacted]@").slice(0, MAX_DIAGNOSTIC_CHARS);
}
/** Default runner using `execFile` directly (no shell), with a sanitized env. */
function createGitHubRunner() {
	return (program, args, cwd) => new Promise((resolvePromise) => {
		execFile(program, [...args], {
			cwd,
			encoding: "utf8",
			maxBuffer: MAX_COMMAND_BUFFER_BYTES$1,
			windowsHide: true,
			env: sanitizedEnv()
		}, (error, stdout, stderr) => {
			if (error === null) {
				resolvePromise({
					exitCode: 0,
					stdout,
					stderr
				});
				return;
			}
			const numeric = error.code === void 0 ? 1 : Number(error.code);
			resolvePromise({
				exitCode: Number.isFinite(numeric) && numeric !== 0 ? numeric : 1,
				stdout: stdout ?? "",
				stderr: stderr ?? ""
			});
		});
	});
}
function bounded(text, maxChars) {
	const chars = [...text];
	return chars.length <= maxChars ? text : chars.slice(0, maxChars).join("");
}
function diagnostic$1(result) {
	return redactGitHubDiagnostic(result.stderr.trim() || result.stdout.trim());
}
/** Parse one remote URL into its host/owner/repo identity. */
function parseGitHubRemote(url) {
	const trimmed = url.trim();
	for (const pattern of [
		/^(?:https?:\/\/)([^/]+)\/([^/]+)\/([^/#]+?)(?:\.git)?\/?$/i,
		/^ssh:\/\/(?:[^@/]+@)?([^/]+)\/([^/]+)\/([^/#]+?)(?:\.git)?\/?$/i,
		/^(?:[^@/]+@)?([^:/]+):([^/]+)\/([^/#]+?)(?:\.git)?\/?$/i
	]) {
		const match = pattern.exec(trimmed);
		if (match === null) continue;
		const host = match[1] ?? "";
		const owner = match[2] ?? "";
		const repo = (match[3] ?? "").replace(/\.git$/i, "");
		if (host.length === 0 || owner.length === 0 || repo.length === 0) continue;
		if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) continue;
		return {
			host,
			owner,
			repo,
			url: trimmed
		};
	}
	return null;
}
function validRef(value) {
	return value.length > 0 && value.length <= MAX_REF_CHARS && SAFE_REF_PATTERN.test(value) && !value.startsWith("-") && !value.includes("..") && !value.includes("//") && !value.endsWith("/") && !value.endsWith(".");
}
function parsePullRequestJson(text) {
	let raw;
	try {
		raw = JSON.parse(text);
	} catch {
		return null;
	}
	const parsed = array(ghPullRequestSchema).safeParse(raw);
	const first = parsed.success ? parsed.data[0] : void 0;
	if (first === void 0) return null;
	return {
		number: first.number,
		url: first.url,
		state: first.state,
		baseBranch: first.baseRefName,
		headBranch: first.headRefName,
		updatedAt: Date.now()
	};
}
/** Build the live GitHub port over `gh` and git. */
function createGitHubAdapter(options = {}) {
	const run = options.runner ?? createGitHubRunner();
	const now = options.now ?? Date.now;
	const git = (args, cwd) => run("git", args, cwd);
	const gh = (args, cwd) => run("gh", args, cwd);
	const remoteIdentity = async (workspacePath) => {
		const rootResult = await git(["rev-parse", "--show-toplevel"], workspacePath);
		if (rootResult.exitCode !== 0) return null;
		const repositoryRoot = rootResult.stdout.trim();
		if (repositoryRoot.length === 0) return null;
		const remotes = (await git(["remote"], repositoryRoot)).stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
		if (remotes.length === 0) return null;
		const remote = remotes.includes("origin") ? "origin" : remotes[0];
		if (remote === void 0) return null;
		const urlResult = await git([
			"remote",
			"get-url",
			remote
		], repositoryRoot);
		if (urlResult.exitCode !== 0) return null;
		const identity = parseGitHubRemote(urlResult.stdout);
		if (identity === null) return null;
		return {
			repositoryRoot,
			remote,
			identity
		};
	};
	const readGh = async (cwd) => {
		const version = await gh(["--version"], cwd);
		if (version.exitCode !== 0) return {
			installed: false,
			authenticated: false,
			version: null,
			account: null,
			host: null,
			message: "The gh CLI is not installed. Install GitHub CLI, then run gh auth login."
		};
		const versionText = version.stdout.trim().split(/\r?\n/)[0] ?? "";
		const status = await gh(["auth", "status"], cwd);
		if (status.exitCode !== 0) return {
			installed: true,
			authenticated: false,
			version: versionText || null,
			account: null,
			host: null,
			message: "The gh CLI is not authenticated. Run gh auth login and gh auth setup-git, then check again."
		};
		const statusText = `${status.stdout}\n${status.stderr}`;
		const account = /account\s+([^\s(]+)/i.exec(statusText)?.[1] ?? null;
		const host = /Logged in to\s+([^\s]+)/i.exec(statusText)?.[1] ?? null;
		return {
			installed: true,
			authenticated: true,
			version: versionText || null,
			account,
			host,
			message: null
		};
	};
	return {
		async availability(workspacePath) {
			const rootResult = await git(["rev-parse", "--show-toplevel"], workspacePath);
			const repositoryRoot = rootResult.exitCode === 0 ? rootResult.stdout.trim() : "";
			const cwd = repositoryRoot.length > 0 ? repositoryRoot : workspacePath;
			const ghState = await readGh(cwd);
			const remote = await remoteIdentity(workspacePath);
			if (remote === null) return {
				gh: ghState,
				repository: null,
				branch: null,
				branches: [],
				message: repositoryRoot.length === 0 ? "The workspace is not a git repository." : "No GitHub remote was detected; add an origin remote."
			};
			const branchResult = await git([
				"symbolic-ref",
				"--quiet",
				"--short",
				"HEAD"
			], repositoryRoot);
			const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() || null : null;
			const localBranches = await git([
				"for-each-ref",
				"--format=%(refname:short)",
				"refs/heads"
			], repositoryRoot);
			const remoteBranches = await git([
				"for-each-ref",
				"--format=%(refname:short)",
				`refs/remotes/${remote.remote}`
			], repositoryRoot);
			const branches = /* @__PURE__ */ new Set();
			for (const line of localBranches.stdout.split(/\r?\n/)) if (line.trim().length > 0) branches.add(line.trim());
			for (const line of remoteBranches.stdout.split(/\r?\n/)) {
				const name = line.trim();
				if (name.startsWith(`${remote.remote}/`)) branches.add(name.slice(remote.remote.length + 1));
			}
			return {
				gh: ghState,
				repository: {
					remote: remote.remote,
					owner: remote.identity.owner,
					repo: remote.identity.repo,
					url: remote.identity.url
				},
				branch,
				branches: [...branches].sort(),
				message: ghState.message
			};
		},
		async deliver(input) {
			if (!validRef(input.branch) || !validRef(input.baseBranch)) return {
				status: "failed",
				message: "The run branch or base branch is not a safe git ref.",
				pullRequest: input.pullRequest
			};
			if (!SAFE_REMOTE_PATTERN.test(input.remote)) return {
				status: "failed",
				message: `The remote name "${input.remote}" is not safe.`,
				pullRequest: input.pullRequest
			};
			const title = bounded(input.title.trim() || "Software Factory run", MAX_PR_TITLE_CHARS);
			const body = bounded(input.body, MAX_PR_BODY_CHARS);
			const remote = await remoteIdentity(input.workspacePath);
			if (remote === null) return {
				status: "failed",
				message: "No GitHub remote was detected for this workspace.",
				pullRequest: input.pullRequest
			};
			const repository = `${remote.identity.owner}/${remote.identity.repo}`;
			if (!SAFE_REPOSITORY_PATTERN.test(repository)) return {
				status: "failed",
				message: "The detected repository identity is not valid.",
				pullRequest: input.pullRequest
			};
			const pushed = await git([
				"push",
				input.remote,
				`refs/heads/${input.branch}:refs/heads/${input.branch}`
			], input.repositoryRoot);
			if (pushed.exitCode !== 0) return {
				status: "failed",
				message: `The run branch could not be pushed: ${diagnostic$1(pushed) || `exit ${pushed.exitCode}`}`,
				pullRequest: input.pullRequest
			};
			const existing = await gh([
				"pr",
				"list",
				"--repo",
				repository,
				"--head",
				input.branch,
				"--json",
				"number,url,state,baseRefName,headRefName",
				"--limit",
				"1"
			], input.workspacePath);
			if (existing.exitCode !== 0) return {
				status: "failed",
				message: `Existing pull requests could not be listed: ${diagnostic$1(existing) || `exit ${existing.exitCode}`}`,
				pullRequest: input.pullRequest
			};
			const current = parsePullRequestJson(existing.stdout);
			if (current !== null) {
				const edited = await gh([
					"pr",
					"edit",
					String(current.number),
					"--repo",
					repository,
					"--title",
					title,
					"--body",
					body
				], input.workspacePath);
				if (edited.exitCode !== 0) return {
					status: "failed",
					message: `The pull request could not be updated: ${diagnostic$1(edited) || `exit ${edited.exitCode}`}`,
					pullRequest: current
				};
				return {
					status: "succeeded",
					message: null,
					pullRequest: current
				};
			}
			const created = await gh([
				"pr",
				"create",
				"--repo",
				repository,
				"--base",
				input.baseBranch,
				"--head",
				input.branch,
				"--title",
				title,
				"--body",
				body,
				...input.draft ? ["--draft"] : []
			], input.workspacePath);
			if (created.exitCode !== 0) return {
				status: "failed",
				message: `The pull request could not be created: ${diagnostic$1(created) || `exit ${created.exitCode}`}`,
				pullRequest: input.pullRequest
			};
			const url = created.stdout.trim().split(/\r?\n/).at(-1) ?? "";
			const numberMatch = /\/pull\/(\d+)(?:[/?#].*)?$/.exec(url);
			return {
				status: "succeeded",
				message: null,
				pullRequest: {
					number: numberMatch === null ? -1 : Number(numberMatch[1]),
					url,
					state: "OPEN",
					baseBranch: input.baseBranch,
					headBranch: input.branch,
					updatedAt: now()
				}
			};
		}
	};
}
// src/host/github-api.ts
/**
* Minimal GitHub REST / OAuth HTTP client.
*
* No dependency beyond the platform `fetch`. Every request carries a timeout
* and reads a bounded body; tokens are only placed in the Authorization header
* of GitHub API calls and are redacted from all diagnostics. Errors are typed
* so callers can tell rate limits, authorization faults, not-found, and
* transport failures apart without parsing text.
*/
var GitHubApiError = class extends Error {
	code;
	status;
	rateLimited;
	retryAfterSeconds;
	detail;
	constructor(code, message, options = {}) {
		super(message, { cause: options.cause });
		this.name = "GitHubApiError";
		this.code = code;
		this.status = options.status ?? null;
		this.rateLimited = options.rateLimited === true;
		this.retryAfterSeconds = options.retryAfterSeconds ?? null;
		this.detail = options.detail ?? "";
	}
};
const DEFAULT_TIMEOUT_MS = 15e3;
const DEFAULT_MAX_BODY_BYTES = 2097152;
const API_VERSION = "2022-11-28";
function parseLinkNext(link) {
	if (link === null) return null;
	for (const part of link.split(",")) {
		const match = /<([^>]+)>\s*;\s*rel="next"/.exec(part);
		if (match !== null) return match[1] ?? null;
	}
	return null;
}
function headerRecord(headers) {
	const entries = [];
	headers.forEach((value, key) => {
		entries.push([key.toLowerCase(), value]);
	});
	return Object.fromEntries(entries);
}
function retryAfterSeconds(headers) {
	const raw = headers["retry-after"];
	if (raw === void 0) return null;
	const seconds = Number(raw);
	return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}
function isRateLimited(status, headers) {
	if (status === 429) return true;
	if (status !== 403) return false;
	return headers["x-ratelimit-remaining"] === "0" || headers["retry-after"] !== void 0;
}
const messageSchema = object({ message: string() });
function detailFromData(data) {
	const parsed = messageSchema.safeParse(data);
	return parsed.success ? redactGitHubDiagnostic(parsed.data.message) : "";
}
/** Build the live HTTP client. The default fetch is resolved per request. */
function createGitHubApi(options = {}) {
	const fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
	return { async request(request) {
		const headers = new Headers({
			Accept: "application/vnd.github+json",
			"User-Agent": "dsh-agentic-software-factory",
			"X-GitHub-Api-Version": API_VERSION
		});
		for (const [name, value] of Object.entries(request.headers ?? {})) headers.set(name, value);
		const init = {
			method: request.method,
			headers
		};
		if (request.token !== void 0 && request.token !== null && request.token.length > 0) headers.set("Authorization", `Bearer ${request.token}`);
		if (request.form !== void 0) {
			headers.set("Content-Type", "application/x-www-form-urlencoded");
			init.body = new URLSearchParams(request.form).toString();
		} else if (request.body !== void 0) {
			headers.set("Content-Type", "application/json");
			init.body = JSON.stringify(request.body);
		}
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), timeoutMs);
		init.signal = controller.signal;
		let response;
		let text;
		try {
			response = await fetchImpl(request.url, init);
			text = await response.text();
		} catch (error) {
			if (controller.signal.aborted) throw new GitHubApiError("timeout", "GitHub did not answer in time.", { cause: error });
			throw new GitHubApiError("network", "GitHub could not be reached.", { cause: error });
		} finally {
			clearTimeout(timer);
		}
		if (text.length > maxBodyBytes) throw new GitHubApiError("invalid-response", "GitHub returned an oversized response.", { status: response.status });
		let data = null;
		if (text.trim().length > 0) try {
			data = JSON.parse(text);
		} catch (error) {
			throw new GitHubApiError("invalid-response", "GitHub returned invalid JSON.", {
				status: response.status,
				cause: error
			});
		}
		const headersRecord = headerRecord(response.headers);
		const linkNext = parseLinkNext(response.headers.get("link"));
		if (!response.ok) {
			const detail = detailFromData(data);
			const rateLimited = isRateLimited(response.status, headersRecord);
			throw new GitHubApiError("http", detail.length > 0 ? detail : `GitHub returned HTTP ${response.status}.`, {
				status: response.status,
				rateLimited,
				retryAfterSeconds: retryAfterSeconds(headersRecord),
				detail
			});
		}
		return {
			status: response.status,
			data,
			headers: headersRecord,
			linkNext
		};
	} };
}
const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_LOGIN_BASE = "https://github.com";
// src/host/github-auth.ts
/**
* GitHub account authentication: OAuth device flow and personal-access-token
* fallback, backed by the host credential record.
*
* Tokens and device codes live only in host memory or in the credential
* record; the views returned by this module never contain either. Pending
* device flows are in-memory only, so a host restart simply drops them.
*/
/** Credential record key inside the host credential service. */
const GITHUB_CREDENTIAL_KEY = "dsh-agentic-software-factory/github";
const DEVICE_SCOPE = "read:user repo";
const accountSchema = object({
	id: number(),
	login: string(),
	name: string().nullable().optional(),
	avatarUrl: string().nullable().optional()
});
const credentialSchema = object({
	accessToken: string().min(1),
	tokenType: string(),
	host: literal("github.com"),
	account: accountSchema,
	scopes: array(string()).nullable().optional(),
	source: _enum(["oauth", "pat"]),
	obtainedAt: number()
});
const apiAccountSchema = object({
	id: number(),
	login: string(),
	name: string().nullable().optional(),
	avatar_url: string().nullable().optional()
});
const deviceCodeSchema = object({
	device_code: string(),
	user_code: string(),
	verification_uri: string(),
	expires_in: number(),
	interval: number().optional()
});
const tokenResponseSchema = object({
	access_token: string().optional(),
	token_type: string().optional(),
	scope: string().optional(),
	error: string().optional()
});
function credentialFromRecord(record) {
	if (record === void 0 || record.kind !== "grant") return null;
	const parsed = credentialSchema.safeParse(record.payload);
	if (!parsed.success) return null;
	const value = parsed.data;
	return {
		accessToken: value.accessToken,
		tokenType: value.tokenType,
		host: "github.com",
		account: {
			id: value.account.id,
			login: value.account.login,
			name: value.account.name ?? null,
			avatarUrl: value.account.avatarUrl ?? null
		},
		scopes: value.scopes ?? null,
		source: value.source,
		obtainedAt: value.obtainedAt
	};
}
/**
* Credential-store adapter over the DSH credentials service. When the service
* is absent every operation refuses with a clear error instead of storing the
* token elsewhere.
*/
function createGitHubCredentialStore(ctx) {
	const credentials = ctx.credentials;
	const key = GITHUB_CREDENTIAL_KEY;
	const requireCredentials = () => {
		if (credentials === void 0) throw new AppError("github-credential-store-unavailable", "Credential storage is unavailable in this profile, so GitHub sign-in is disabled.");
		return credentials;
	};
	return {
		async read() {
			return credentialFromRecord(await requireCredentials().readRecord(key));
		},
		async write(record) {
			await requireCredentials().modifyRecord(key, async () => ({
				kind: "grant",
				payload: record
			}));
		},
		async delete() {
			await requireCredentials().deleteRecord(key);
		}
	};
}
/** Status-code mapping for GitHub API failures, with operation-specific wording. */
function translateGitHubApiError(error, options = {}) {
	if (error.code === "network" || error.code === "timeout" || error.code === "invalid-response") return new AppError("github-unavailable", error.message, null, { cause: error });
	if (error.status === 401) return new AppError("github-auth-required", "GitHub authorization is invalid or expired. Reconnect GitHub and try again.", null, { cause: error });
	if (error.status === 429 || error.rateLimited) return new AppError("github-rate-limited", `GitHub rate limited this request.${error.retryAfterSeconds === null ? "" : ` Try again in ${String(error.retryAfterSeconds)} seconds.`}`, null, { cause: error });
	if (error.status === 403) return new AppError("github-insufficient-permission", "The connected GitHub account does not have permission for this action.", null, { cause: error });
	if (error.status === 404) return new AppError("github-repo-not-found", options.notFoundMessage ?? "The repository was not found or the account has no access to it.", null, { cause: error });
	if (error.status === 422) return new AppError("invalid-input", error.detail.length > 0 ? error.detail : "GitHub rejected the request.", options.field ?? null, { cause: error });
	return new AppError("github-unavailable", error.detail.length > 0 ? `GitHub request failed: ${error.detail}` : "GitHub request failed.", null, { cause: error });
}
const defaultSchedule = (run, ms) => {
	const timer = setTimeout(run, ms);
	return () => {
		clearTimeout(timer);
	};
};
function scopeList(raw) {
	if (raw === void 0) return null;
	const scopes = raw.split(",").map((scope) => scope.trim()).filter((scope) => scope.length > 0);
	return scopes.length > 0 ? scopes : null;
}
function flowView(flow) {
	return {
		flowId: flow.flowId,
		state: flow.state,
		userCode: flow.userCode,
		verificationUri: flow.verificationUri,
		expiresAt: flow.expiresAt,
		intervalSeconds: flow.intervalSeconds,
		message: flow.message
	};
}
function createGitHubAuthService(options) {
	const now = options.now ?? Date.now;
	const schedule = options.schedule ?? defaultSchedule;
	const clientId = options.clientId ?? null;
	const defaultCloneParent = options.defaultCloneParent ?? "";
	const flows = /* @__PURE__ */ new Map();
	let flowSequence = 0;
	let disposed = false;
	const nextFlowId = options.newFlowId ?? (() => `gh-flow-${String(flowSequence += 1)}`);
	const readAccount = async (token) => {
		const response = await options.api.request({
			method: "GET",
			url: `${GITHUB_API_BASE}/user`,
			token
		});
		const parsed = apiAccountSchema.safeParse(response.data);
		if (!parsed.success) throw new GitHubApiError("invalid-response", "GitHub returned an unexpected account payload.");
		return {
			account: {
				id: parsed.data.id,
				login: parsed.data.login,
				name: parsed.data.name ?? null,
				avatarUrl: parsed.data.avatar_url ?? null
			},
			scopes: scopeList(response.headers["x-oauth-scopes"])
		};
	};
	const storeCredential = async (token, tokenType, source, account, scopes) => {
		await options.credentials.write({
			accessToken: token,
			tokenType,
			host: "github.com",
			account: account.account,
			scopes,
			source,
			obtainedAt: now()
		});
	};
	const finishFlow = (flow, state, message) => {
		flow.cancelTimer?.();
		flow.cancelTimer = null;
		flow.deviceCode = "";
		flow.state = state;
		flow.message = message;
	};
	const schedulePoll = (flow) => {
		if (disposed || flow.state !== "pending") return;
		flow.cancelTimer = schedule(() => {
			flow.cancelTimer = null;
			pollFlow(flow);
		}, Math.max(0, flow.intervalSeconds) * 1e3);
	};
	const pollFlow = async (flow) => {
		if (flow.state !== "pending") return;
		if (now() >= flow.expiresAt) {
			finishFlow(flow, "expired", "The sign-in code expired. Start again.");
			return;
		}
		let response;
		try {
			response = await options.api.request({
				method: "POST",
				url: `${GITHUB_LOGIN_BASE}/login/oauth/access_token`,
				headers: { Accept: "application/json" },
				form: {
					client_id: clientId ?? "",
					device_code: flow.deviceCode,
					grant_type: "urn:ietf:params:oauth:grant-type:device_code"
				}
			});
		} catch (error) {
			const detail = error instanceof GitHubApiError ? error.detail.length > 0 ? error.detail : error.message : "The sign-in request failed.";
			finishFlow(flow, "failed", `GitHub sign-in failed: ${detail}`);
			return;
		}
		const parsedData = tokenResponseSchema.safeParse(response.data);
		const data = parsedData.success ? parsedData.data : {};
		const token = data.access_token;
		if (token !== void 0 && token.length > 0) {
			try {
				const account = await readAccount(token);
				await storeCredential(token, data.token_type ?? "bearer", "oauth", account, data.scope === void 0 ? account.scopes : scopeList(data.scope));
				finishFlow(flow, "authorized", null);
			} catch (error) {
				finishFlow(flow, "failed", error instanceof GitHubApiError ? `GitHub sign-in could not be completed: ${error.message}` : "GitHub sign-in could not be completed.");
			}
			return;
		}
		const errorCode = data.error ?? "unknown";
		if (errorCode === "authorization_pending") {
			schedulePoll(flow);
			return;
		}
		if (errorCode === "slow_down") {
			flow.intervalSeconds += 5;
			schedulePoll(flow);
			return;
		}
		if (errorCode === "access_denied") {
			finishFlow(flow, "denied", "GitHub sign-in was denied.");
			return;
		}
		if (errorCode === "expired_token") {
			finishFlow(flow, "expired", "The sign-in code expired. Start again.");
			return;
		}
		finishFlow(flow, "failed", "GitHub sign-in failed. Start again.");
	};
	const auth = {
		async status() {
			const credential = await options.credentials.read();
			return {
				signedIn: credential !== null,
				account: credential === null ? null : credential.account,
				source: credential === null ? null : credential.source,
				scopes: credential === null ? null : credential.scopes,
				deviceFlowAvailable: clientId !== null && clientId.length > 0,
				defaultCloneParent
			};
		},
		async readCredential() {
			const credential = await options.credentials.read();
			if (credential === null) throw new AppError("github-auth-required", "Sign in with GitHub before choosing a repository.");
			return credential;
		},
		async invalidate() {
			await options.credentials.delete();
		},
		async startDeviceFlow() {
			if (clientId === null || clientId.length === 0) throw new AppError("github-device-flow-unavailable", "GitHub device sign-in is not configured for this installation. Use a personal access token instead.");
			for (const existing of flows.values()) if (existing.state === "pending") finishFlow(existing, "cancelled", "Replaced by a new sign-in.");
			let response;
			try {
				response = await options.api.request({
					method: "POST",
					url: `${GITHUB_LOGIN_BASE}/login/device/code`,
					headers: { Accept: "application/json" },
					form: {
						client_id: clientId,
						scope: DEVICE_SCOPE
					}
				});
			} catch (error) {
				throw translateGitHubApiError(error instanceof GitHubApiError ? error : new GitHubApiError("network", "GitHub could not be reached.", { cause: error }));
			}
			const parsed = deviceCodeSchema.safeParse(response.data);
			if (!parsed.success) throw new AppError("github-device-flow-unavailable", "GitHub returned an unexpected device-flow response.");
			const flow = {
				flowId: nextFlowId(),
				state: "pending",
				userCode: parsed.data.user_code,
				verificationUri: parsed.data.verification_uri,
				expiresAt: now() + parsed.data.expires_in * 1e3,
				intervalSeconds: parsed.data.interval !== void 0 && parsed.data.interval > 0 ? parsed.data.interval : 5,
				deviceCode: parsed.data.device_code,
				message: null,
				cancelTimer: null
			};
			flows.set(flow.flowId, flow);
			schedulePoll(flow);
			return flowView(flow);
		},
		async deviceFlowStatus(flowId) {
			const flow = flows.get(flowId);
			if (flow === void 0) throw new AppError("github-flow-not-found", "That GitHub sign-in request was not found. Start again.");
			if (flow.state === "pending" && now() >= flow.expiresAt) finishFlow(flow, "expired", "The sign-in code expired. Start again.");
			return flowView(flow);
		},
		async cancelDeviceFlow(flowId) {
			const flow = flows.get(flowId);
			if (flow === void 0) throw new AppError("github-flow-not-found", "That GitHub sign-in request was not found. Start again.");
			if (flow.state === "pending") finishFlow(flow, "cancelled", "GitHub sign-in was cancelled.");
			return flowView(flow);
		},
		async signInWithPat(token) {
			const trimmed = token.trim();
			if (trimmed.length === 0) throw new AppError("invalid-input", "A personal access token is required.", "token");
			let account;
			try {
				account = await readAccount(trimmed);
			} catch (error) {
				if (error instanceof GitHubApiError && error.status === 401) throw new AppError("github-auth-required", "GitHub rejected the personal access token. Check that it is valid and not expired.");
				throw translateGitHubApiError(error instanceof GitHubApiError ? error : new GitHubApiError("network", "GitHub could not be reached.", { cause: error }));
			}
			try {
				await storeCredential(trimmed, "pat", "pat", account, account.scopes);
			} catch (error) {
				if (error instanceof AppError) throw error;
				throw new AppError("github-credential-store-unavailable", "The GitHub credential could not be saved.", null, { cause: error });
			}
			return auth.status();
		},
		async disconnect() {
			await options.credentials.delete();
			return auth.status();
		},
		dispose() {
			disposed = true;
			for (const flow of flows.values()) {
				flow.cancelTimer?.();
				flow.cancelTimer = null;
			}
			flows.clear();
		}
	};
	return auth;
}
/**
* Run one GitHub API operation with the stored token. A 401 deletes the now
* invalid credential and reports a reconnect error; every other API failure
* maps to its typed route error.
*/
async function withGitHubToken(auth, work, options = {}) {
	const credential = await auth.readCredential();
	try {
		return await work(credential.accessToken, credential);
	} catch (error) {
		if (error instanceof AppError) throw error;
		if (error instanceof GitHubApiError) {
			if (error.status === 401) {
				await auth.invalidate();
				throw new AppError("github-auth-required", "GitHub authorization is invalid or expired. Sign in again and retry.", null, { cause: error });
			}
			throw translateGitHubApiError(error, options);
		}
		throw new AppError("github-unavailable", "The GitHub request could not be completed.", null, { cause: error });
	}
}
// src/host/github-repositories.ts
/**
* GitHub repository listing, lookup, and personal-repository creation.
*
* Only the fields the UI needs cross this boundary; pagination follows the
* GitHub Link header and is loaded only when the user asks for more.
*/
const OWNER_OR_REPO_PATTERN = /^[A-Za-z0-9_.-]+$/;
const REPOSITORIES_PER_PAGE = 100;
const repositorySchema = object({
	id: number(),
	name: string(),
	full_name: string(),
	owner: object({ login: string() }),
	private: boolean(),
	default_branch: string().nullable().optional(),
	html_url: string(),
	archived: boolean().optional(),
	permissions: object({
		push: boolean().optional(),
		admin: boolean().optional(),
		maintain: boolean().optional()
	}).optional()
});
function mapRepository(raw) {
	const canPush = raw.permissions?.push === true || raw.permissions?.admin === true || raw.permissions?.maintain === true;
	return {
		id: raw.id,
		owner: raw.owner.login,
		name: raw.name,
		fullName: raw.full_name,
		htmlUrl: raw.html_url,
		defaultBranch: raw.default_branch ?? "main",
		private: raw.private,
		archived: raw.archived === true,
		canPush
	};
}
function parseRepository(data) {
	const parsed = repositorySchema.safeParse(data);
	if (!parsed.success) throw new AppError("github-unavailable", "GitHub returned an unexpected repository payload.");
	return mapRepository(parsed.data);
}
function validateRepositoryIdentifier(value, field) {
	const trimmed = value.trim();
	if (trimmed.length === 0 || !OWNER_OR_REPO_PATTERN.test(trimmed) || trimmed.includes("..")) throw new AppError("invalid-input", `${field} is not a valid GitHub repository name.`, field);
	return trimmed;
}
function createGitHubRepositoriesService(options) {
	const { api, auth } = options;
	return {
		async list(page) {
			if (!Number.isInteger(page) || page < 1) throw new AppError("invalid-input", "page must be a positive integer.", "page");
			const url = `${GITHUB_API_BASE}/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=${String(REPOSITORIES_PER_PAGE)}&page=${String(page)}`;
			return withGitHubToken(auth, async (token) => {
				const response = await api.request({
					method: "GET",
					url,
					token
				});
				const raw = array(repositorySchema).safeParse(response.data);
				if (!raw.success) throw new AppError("github-unavailable", "GitHub returned an unexpected repository list.");
				return {
					repositories: raw.data.map(mapRepository),
					page,
					hasMore: response.linkNext !== null
				};
			});
		},
		async get(owner, repo) {
			const safeOwner = validateRepositoryIdentifier(owner, "owner");
			const safeRepo = validateRepositoryIdentifier(repo, "repo");
			return withGitHubToken(auth, async (token) => {
				return parseRepository((await api.request({
					method: "GET",
					url: `${GITHUB_API_BASE}/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}`,
					token
				})).data);
			}, { notFoundMessage: "The repository was not found or the account has no access to it." });
		},
		async create(input) {
			const name = input.name.trim();
			if (name.length === 0) throw new AppError("invalid-input", "Repository name is required.", "name");
			const description = input.description?.trim() ?? "";
			const body = {
				name,
				private: input.private,
				auto_init: false
			};
			if (description.length > 0) body.description = description;
			return withGitHubToken(auth, async (token) => {
				return parseRepository((await api.request({
					method: "POST",
					url: `${GITHUB_API_BASE}/user/repos`,
					token,
					body
				})).data);
			}, { field: "name" });
		}
	};
}
// src/host/github-clone.ts
/**
* Explicit, destination-owning repository clone with workspace registration
* and automatic project↔repository linking.
*
* The stored token reaches git only through an ephemeral `GIT_ASKPASS` helper
* in the child environment; it never appears in argv, the remote URL, or
* `.git/config`. The helper is removed in a `finally`.
*/
const GIT_ASKPASS_TOKEN_ENV = "DSH_GITHUB_ASKPASS_TOKEN";
/**
* Source of the ephemeral askpass helper for one platform. POSIX shells read
* the token from the environment; the Windows batch helper does the same.
*/
function askpassScript(platform) {
	if (platform === "win32") return [
		"@echo off",
		`echo %${GIT_ASKPASS_TOKEN_ENV}%`,
		""
	].join("\r\n");
	return `#!/bin/sh\nprintf '%s\\n' "$${GIT_ASKPASS_TOKEN_ENV}"\n`;
}
function askpassFilename(platform) {
	return platform === "win32" ? "github-askpass.cmd" : "github-askpass.sh";
}
function jobView(job) {
	return {
		jobId: job.jobId,
		state: job.state,
		repository: job.repository,
		directory: job.directory,
		workspaceId: job.workspaceId,
		workspaceTitle: job.workspaceTitle,
		error: job.error,
		startedAt: job.startedAt,
		finishedAt: job.finishedAt
	};
}
function within(parent, candidate) {
	const rel = relative(resolve(parent), resolve(candidate));
	return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
}
function safeDirectoryName(value) {
	const trimmed = value.trim();
	if (trimmed.length === 0 || trimmed.length > 120 || trimmed === "." || trimmed === ".." || trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("\0")) return null;
	return trimmed;
}
function canonicalRemoteUrl$1(repository) {
	return `https://github.com/${repository.owner}/${repository.name}.git`;
}
async function destinationState(destination) {
	try {
		if (!(await stat(destination)).isDirectory()) return "occupied";
		return (await readdir(destination)).length === 0 ? "empty-directory" : "occupied";
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === "ENOENT") return "absent";
		throw error;
	}
}
function createGitHubCloneService(options) {
	const now = options.now ?? Date.now;
	const platform = options.platform ?? process.platform;
	const newJobId = options.newJobId ?? (() => `clone-${randomUUID()}`);
	const jobs = /* @__PURE__ */ new Map();
	const activeDestinations = /* @__PURE__ */ new Set();
	let disposed = false;
	const computeDestination = (input) => {
		if (!isAbsolute(input.parentDirectory) || input.parentDirectory.includes("\0")) throw new AppError("invalid-input", "The clone parent directory must be an absolute path.", "parentDirectory");
		const directoryName = safeDirectoryName(input.directoryName ?? input.repo);
		if (directoryName === null) throw new AppError("invalid-input", "The clone folder name must be one non-empty path segment.", "directoryName");
		return { destination: resolve(input.parentDirectory, directoryName) };
	};
	const validateDestination = async (destination) => {
		const existingWorkspaces = await options.workspaces.list();
		for (const workspace of existingWorkspaces) if (within(workspace.path, destination) || within(destination, workspace.path)) throw new AppError("invalid-input", "The clone destination overlaps an existing workspace. Choose a different folder.", "parentDirectory");
		const state = await destinationState(destination);
		if (state === "occupied") throw new AppError("github-clone-destination-exists", `The clone destination "${destination}" already exists and is not empty.`, "parentDirectory");
		return state === "empty-directory";
	};
	const runClone = async (job, destination, createdByOperation, token, repository) => {
		const helperRoot = options.tempRoot === void 0 ? tmpdir() : await options.tempRoot();
		const helperDirectory = await mkdtemp(join(helperRoot, "dsh-github-askpass-"));
		const helperPath = join(helperDirectory, askpassFilename(platform));
		try {
			await writeFile(helperPath, askpassScript(platform), "utf8");
			if (platform !== "win32") await chmod(helperPath, 448);
			const result = await options.runner([
				"clone",
				"--",
				canonicalRemoteUrl$1(repository),
				destination
			], helperDirectory, {
				GIT_ASKPASS: helperPath,
				[GIT_ASKPASS_TOKEN_ENV]: token,
				GIT_TERMINAL_PROMPT: "0"
			});
			if (result.exitCode !== 0) {
				const detail = redactGitHubDiagnostic(result.stderr.trim() || result.stdout.trim() || `exit ${String(result.exitCode)}`);
				if (createdByOperation) await rm(destination, {
					recursive: true,
					force: true
				});
				job.state = "failed";
				job.error = `The repository could not be cloned: ${detail}`;
				job.finishedAt = now();
				return;
			}
		} catch (error) {
			if (createdByOperation) await rm(destination, {
				recursive: true,
				force: true
			}).catch(() => void 0);
			job.state = "failed";
			job.error = `The repository could not be cloned: ${error instanceof Error ? redactGitHubDiagnostic(error.message) : "unknown error"}`;
			job.finishedAt = now();
			return;
		} finally {
			await rm(helperDirectory, {
				recursive: true,
				force: true
			}).catch(() => void 0);
		}
		let workspace;
		try {
			workspace = await options.workspaces.register(destination, repository.name);
		} catch (error) {
			job.state = "failed";
			job.error = `The repository was cloned to "${destination}", but the workspace could not be registered: ${error instanceof Error ? redactGitHubDiagnostic(error.message) : "unknown error"}`;
			job.finishedAt = now();
			return;
		}
		job.workspaceId = workspace.workspaceId;
		const timestamp = now();
		const link = {
			workspaceId: workspace.workspaceId,
			repository: {
				id: repository.id,
				owner: repository.owner,
				repo: repository.name,
				fullName: repository.fullName,
				htmlUrl: repository.htmlUrl,
				defaultBranch: repository.defaultBranch,
				private: repository.private
			},
			remote: {
				name: "origin",
				url: canonicalRemoteUrl$1(repository)
			},
			createdAt: timestamp,
			updatedAt: timestamp
		};
		try {
			await options.connections.put(link);
		} catch (error) {
			job.state = "failed";
			job.error = `The repository was cloned to "${destination}" and registered as workspace "${workspace.title}", but the repository link could not be saved: ${error instanceof Error ? redactGitHubDiagnostic(error.message) : "unknown error"}`;
			job.finishedAt = now();
			return;
		}
		job.state = "succeeded";
		job.finishedAt = now();
	};
	return {
		async start(input) {
			const owner = validateRepositoryIdentifier(input.owner, "owner");
			const repo = validateRepositoryIdentifier(input.repo, "repo");
			const { destination } = computeDestination({
				...input,
				owner,
				repo
			});
			if (activeDestinations.has(destination)) throw new AppError("github-clone-destination-exists", "A clone to this destination is already in progress.");
			activeDestinations.add(destination);
			try {
				const existedEmpty = await validateDestination(destination);
				const repository = await options.repositories.get(owner, repo);
				const credential = await options.auth.readCredential();
				const job = {
					jobId: newJobId(),
					state: "running",
					repository: {
						owner: repository.owner,
						repo: repository.name,
						fullName: repository.fullName
					},
					directory: destination,
					workspaceTitle: repository.name,
					workspaceId: null,
					error: null,
					startedAt: now(),
					finishedAt: null
				};
				jobs.set(job.jobId, job);
				(async () => {
					let createdByOperation = false;
					try {
						if (disposed) throw new Error("The clone service was disposed.");
						if (existedEmpty) createdByOperation = false;
						else {
							await mkdir(resolve(destination, ".."), { recursive: true });
							try {
								await mkdir(destination);
								createdByOperation = true;
							} catch (error) {
								if (error instanceof Error && "code" in error && error.code === "EEXIST") throw new AppError("github-clone-destination-exists", `The clone destination "${destination}" already exists and is not empty.`);
								throw error;
							}
						}
						await runClone(job, destination, createdByOperation, credential.accessToken, repository);
					} catch (error) {
						if (createdByOperation) await rm(destination, {
							recursive: true,
							force: true
						}).catch(() => void 0);
						job.state = "failed";
						job.error = error instanceof Error ? redactGitHubDiagnostic(error.message) : "The clone failed.";
						job.finishedAt = now();
					} finally {
						activeDestinations.delete(destination);
					}
				})();
				return jobView(job);
			} catch (error) {
				activeDestinations.delete(destination);
				throw error;
			}
		},
		async get(jobId) {
			const job = jobs.get(jobId);
			if (job === void 0) {
				const timestamp = now();
				return {
					jobId,
					state: "interrupted",
					repository: {
						owner: "",
						repo: "",
						fullName: ""
					},
					directory: "",
					workspaceId: null,
					workspaceTitle: "",
					error: "The host stopped before the clone finished. Start the clone again.",
					startedAt: timestamp,
					finishedAt: timestamp
				};
			}
			return jobView(job);
		},
		dispose() {
			disposed = true;
			for (const job of jobs.values()) if (job.state === "running") {
				job.state = "interrupted";
				job.error = "The host stopped before the clone finished. Start the clone again.";
				job.finishedAt = now();
			}
		}
	};
}
// src/host/github-connection.ts
/**
* Project↔GitHub-repository connection: git inspection, origin management,
* durable link storage, and unlink.
*
* Connect only ever sets the `origin` remote; it never pushes, pulls, fetches,
* or changes branches. Unlink forgets the stored link and leaves git alone.
*/
/** Build the durable link store over the domain table (validated on write). */
function createGitHubConnectionStoreFromTable(table) {
	return {
		async get(workspaceId) {
			const raw = table.get(workspaceId);
			if (raw === void 0) return null;
			const parsed = githubConnectionSchema.safeParse(raw);
			return parsed.success ? parsed.data : null;
		},
		async put(link) {
			const parsed = githubConnectionSchema.parse(link);
			await table.put(parsed.workspaceId, parsed);
		},
		async delete(workspaceId) {
			await table.delete(workspaceId);
		}
	};
}
function diagnostic(stderr, stdout, exitCode) {
	const text = stderr.trim() || stdout.trim();
	return redactGitHubDiagnostic(text.length > 0 ? text : `exit ${String(exitCode)}`);
}
function canonicalRemoteUrl(repository) {
	return `https://github.com/${repository.owner}/${repository.repo}.git`;
}
function linkedRepository(repository) {
	return {
		id: repository.id,
		owner: repository.owner,
		repo: repository.name,
		fullName: repository.fullName,
		htmlUrl: repository.htmlUrl,
		defaultBranch: repository.defaultBranch,
		private: repository.private
	};
}
function createGitHubConnectionsService(options) {
	const now = options.now ?? Date.now;
	const { runner } = options;
	const busyWorkspaces = /* @__PURE__ */ new Set();
	const beginConnectionOperation = (workspaceId) => {
		if (busyWorkspaces.has(workspaceId)) throw new AppError("github-unavailable", "A GitHub connection operation is already running for this workspace. Wait for it to finish.");
		busyWorkspaces.add(workspaceId);
		return () => {
			busyWorkspaces.delete(workspaceId);
		};
	};
	const resolveWorkspacePath = async (workspaceId) => {
		const workspace = await options.workspaces.resolve(workspaceId);
		if (workspace === null) throw new AppError("workspace-not-found", `Workspace "${workspaceId}" was not found.`);
		return workspace.path;
	};
	const git = async (args, cwd) => runner(args, cwd);
	const inspectGit = async (workspacePath) => {
		const resolvedWorkspace = resolve(workspacePath);
		const rootResult = await git(["rev-parse", "--show-toplevel"], resolvedWorkspace);
		if (rootResult.exitCode !== 0) return {
			workspacePath: resolvedWorkspace,
			isRepository: false,
			repositoryRoot: null,
			nested: false,
			originUrl: null,
			remotes: [],
			baseBranch: null
		};
		const repositoryRoot = rootResult.stdout.trim();
		const remotesResult = await git(["remote"], repositoryRoot);
		const names = remotesResult.exitCode === 0 ? remotesResult.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0) : [];
		const remotes = [];
		for (const name of names) {
			const urlResult = await git([
				"remote",
				"get-url",
				name
			], repositoryRoot);
			if (urlResult.exitCode !== 0) continue;
			remotes.push({
				name,
				url: urlResult.stdout.trim()
			});
		}
		const origin = remotes.find((remote) => remote.name === "origin") ?? null;
		const branchResult = await git([
			"symbolic-ref",
			"--quiet",
			"--short",
			"HEAD"
		], repositoryRoot);
		const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() || null : null;
		return {
			workspacePath: resolvedWorkspace,
			isRepository: true,
			repositoryRoot,
			nested: resolve(repositoryRoot) !== resolvedWorkspace,
			originUrl: origin?.url ?? null,
			remotes,
			baseBranch: branch
		};
	};
	const buildView = async (workspaceId, link, gitState) => {
		const expectedUrl = link === null ? null : canonicalRemoteUrl(link.repository);
		return {
			workspaceId,
			link,
			git: {
				...gitState,
				baseBranch: link === null ? gitState.baseBranch : link.repository.defaultBranch ?? gitState.baseBranch
			},
			requiresInit: !gitState.isRepository,
			requiresReplaceRemote: expectedUrl !== null && gitState.isRepository && gitState.originUrl !== null && gitState.originUrl !== expectedUrl
		};
	};
	return {
		store: () => options.store,
		async view(workspaceId) {
			let workspacePath;
			try {
				workspacePath = await resolveWorkspacePath(workspaceId);
			} catch (error) {
				if (error instanceof AppError && error.code === "workspace-not-found") await options.store.delete(workspaceId);
				throw error;
			}
			const link = await options.store.get(workspaceId);
			const gitState = await inspectGit(workspacePath);
			return buildView(workspaceId, link, gitState);
		},
		async connect(workspaceId, input) {
			const done = beginConnectionOperation(workspaceId);
			try {
				const owner = validateRepositoryIdentifier(input.owner, "owner");
				const repo = validateRepositoryIdentifier(input.repo, "repo");
				const workspacePath = await resolveWorkspacePath(workspaceId);
				const repository = await options.repositories.get(owner, repo);
				const target = canonicalRemoteUrl(linkedRepository(repository));
				let gitState = await inspectGit(workspacePath);
				if (!gitState.isRepository) {
					if (input.initGit !== true) throw new AppError("github-not-git-repo", "The workspace is not a git repository. Initialize one first, or clone the repository instead.");
					const init = await git([
						"init",
						"-b",
						"main"
					], workspacePath);
					if (init.exitCode !== 0) throw new AppError("github-unavailable", `The git repository could not be initialized: ${diagnostic(init.stderr, init.stdout, init.exitCode)}`);
					gitState = await inspectGit(workspacePath);
					if (!gitState.isRepository || gitState.repositoryRoot === null) throw new AppError("github-unavailable", "The git repository could not be initialized.");
				}
				const repositoryRoot = gitState.repositoryRoot;
				if (repositoryRoot === null) throw new AppError("github-not-git-repo", "The workspace is not a git repository.");
				if (gitState.originUrl === null) {
					const added = await git([
						"remote",
						"add",
						"origin",
						target
					], repositoryRoot);
					if (added.exitCode !== 0) throw new AppError("github-unavailable", `The origin remote could not be added: ${diagnostic(added.stderr, added.stdout, added.exitCode)}`);
				} else if (gitState.originUrl !== target) {
					if (input.replaceRemote !== true) throw new AppError("github-remote-conflict", `The workspace origin is "${gitState.originUrl}"; connecting ${repository.fullName} would replace it with "${target}". Confirm replacing origin.`);
					const replaced = await git([
						"remote",
						"set-url",
						"origin",
						target
					], repositoryRoot);
					if (replaced.exitCode !== 0) throw new AppError("github-unavailable", `The origin remote could not be replaced: ${diagnostic(replaced.stderr, replaced.stdout, replaced.exitCode)}`);
				}
				const previous = await options.store.get(workspaceId);
				const timestamp = now();
				const link = {
					workspaceId,
					repository: linkedRepository(repository),
					remote: {
						name: "origin",
						url: target
					},
					createdAt: previous?.createdAt ?? timestamp,
					updatedAt: timestamp
				};
				try {
					await options.store.put(link);
				} catch (error) {
					throw new AppError("internal", "The remote was updated, but the repository link could not be saved. Retry connecting to finish.", null, { cause: error });
				}
				const updatedGit = await inspectGit(workspacePath);
				return buildView(workspaceId, link, updatedGit);
			} finally {
				done();
			}
		},
		async unlink(workspaceId) {
			const done = beginConnectionOperation(workspaceId);
			try {
				let workspacePath;
				try {
					workspacePath = await resolveWorkspacePath(workspaceId);
				} catch (error) {
					if (error instanceof AppError && error.code === "workspace-not-found") await options.store.delete(workspaceId);
					throw error;
				}
				await options.store.delete(workspaceId);
				const gitState = await inspectGit(workspacePath);
				return buildView(workspaceId, null, gitState);
			} finally {
				done();
			}
		}
	};
}
// src/host/github-service.ts
function createGitHubService(options) {
	return {
		authStatus: () => options.auth.status(),
		startDeviceFlow: () => options.auth.startDeviceFlow(),
		deviceFlowStatus: (flowId) => options.auth.deviceFlowStatus(flowId),
		cancelDeviceFlow: (flowId) => options.auth.cancelDeviceFlow(flowId),
		signInWithPat: (token) => options.auth.signInWithPat(token),
		disconnect: () => options.auth.disconnect(),
		listRepositories: (page) => options.repositories.list(page),
		createRepository: (input) => options.repositories.create(input),
		connection: (workspaceId) => options.connections.view(workspaceId),
		connect: (workspaceId, input) => options.connections.connect(workspaceId, input),
		unlink: (workspaceId) => options.connections.unlink(workspaceId),
		startClone: (input) => options.clones.start(input),
		cloneJob: (jobId) => options.clones.get(jobId)
	};
}
// src/host/git-command.ts
/** Argv-only git runner with a sanitized environment. */
const INHERITED_GIT_KEYS = [
	"GIT_DIR",
	"GIT_WORK_TREE",
	"GIT_INDEX_FILE",
	"GIT_COMMON_DIR",
	"GIT_PREFIX",
	"GIT_OBJECT_DIRECTORY",
	"GIT_ALTERNATE_OBJECT_DIRECTORIES"
];
const MAX_COMMAND_BUFFER_BYTES = 16777216;
/** Copy the process environment without inherited repository overrides. */
function sanitizedGitEnv(extra) {
	const env = {
		...process.env,
		...extra
	};
	for (const key of INHERITED_GIT_KEYS) delete env[key];
	return env;
}
/** Run one git command without a shell and with a bounded buffer. */
function createGitCommandRunner() {
	return (args, cwd, env) => new Promise((resolvePromise) => {
		execFile("git", [...args], {
			cwd,
			encoding: "utf8",
			maxBuffer: MAX_COMMAND_BUFFER_BYTES,
			windowsHide: true,
			env: sanitizedGitEnv(env)
		}, (error, stdout, stderr) => {
			if (error === null) {
				resolvePromise({
					exitCode: 0,
					stdout,
					stderr
				});
				return;
			}
			const numeric = error.code === void 0 ? 1 : Number(error.code);
			resolvePromise({
				exitCode: Number.isFinite(numeric) && numeric !== 0 ? numeric : 1,
				stdout: stdout ?? "",
				stderr: stderr ?? ""
			});
		});
	});
}
// src/host/plugin.ts
/** Preset id stage children are started with (`agentPreset`). */
const PLANNER_PRESET_ID = "software-factory-planner";
/** Preset id the run's main (Captain/Lead) session is composed under. */
const CAPTAIN_PRESET_ID = "software-factory-captain";
/** Role-boundary plugin installed in the implementer and reviewer presets. */
const ROLE_BOUNDARY_PLUGIN = "dsh-agentic-software-factory/role-boundary";
/** DSH tool packages mounted inside the write/read role presets (Phase 0). */
const TOOL_FS_PLUGIN = "@deepseek-ai/dsh-tool-fs";
const TOOL_FS_SEARCH_PLUGIN = "@deepseek-ai/dsh-tool-fs-search";
const TOOL_BASH_PLUGIN = "@deepseek-ai/dsh-tool-bash";
/** Tools the implementer child may keep (write + shell; no delegation/web). */
const IMPLEMENTER_TOOL_ALLOW = [
	"bash",
	"read",
	"write",
	"edit",
	"apply_patch",
	"glob",
	"grep",
	"read_image"
];
/** Tools the reviewer child may keep (read/search only; no mutation/shell). */
const REVIEWER_TOOL_ALLOW = [
	"read",
	"glob",
	"grep",
	"read_image"
];
/** Roster order for the implementer preset; the default preset is unaffected. */
const IMPLEMENTER_PRESET_ORDER = 80;
/** Roster order for the reviewer preset; the default preset is unaffected. */
const REVIEWER_PRESET_ORDER = 85;
/**
* The preset's only plugin, mounted by the installed package export name. It
* must never be a file URL: the preset registry resolves plugin specifiers
* against the host's installed package set (the S1b probe used a file URL;
* T2.8/T4.3 verify the installed export resolves).
*/
const PLANNER_ROLE_PLUGIN = "dsh-agentic-software-factory/planner-role";
/** Roster order for the factory's preset; the default preset is unaffected. */
const PLANNER_PRESET_ORDER = 100;
/** Roster order for the Captain preset; the default preset is unaffected. */
const CAPTAIN_PRESET_ORDER = 90;
/** Label of the single effect that owns host-service teardown. */
const HOST_SERVICE_LABEL = "dsh-agentic-software-factory: host service";
/** Include a DSH error code in diagnostics without depending on its class. */
function errorDetail(error) {
	return "code" in error ? `${error.message} (code: ${String(error.code)})` : error.message;
}
function engineLogger(logger) {
	return (diagnostic) => {
		const fields = [];
		if (diagnostic.runId !== null) fields.push(`run=${diagnostic.runId}`);
		if (diagnostic.attemptId !== null) fields.push(`attempt=${diagnostic.attemptId}`);
		const where = fields.length === 0 ? "" : ` [${fields.join(" ")}]`;
		const detail = diagnostic.detail === null ? "" : `: ${diagnostic.detail}`;
		logger.warn(`Engine diagnostic: ${diagnostic.message}${where}${detail}`);
	};
}
function projectExportLogger(logger) {
	return (diagnostic) => {
		const where = diagnostic.runId === null ? "" : ` [run=${diagnostic.runId}]`;
		logger.warn(`Project export diagnostic: ${diagnostic.message}${where}`);
	};
}
/**
* Apply the host half of the plugin. Preset registration happens first and is
* fatal; a failed preset registration, domain open, or route registration
* rejects `apply`, so Cordis does not activate the plugin and the browser's
* host requests fail instead of falling back to browser-local execution.
*/
async function applyHostPlugin(ctx, deps) {
	const logger = ctx.logger("software-factory");
	const steps = [];
	let teardownTask = null;
	const teardown = () => {
		if (teardownTask !== null) return teardownTask;
		teardownTask = (async () => {
			for (const step of [...steps].reverse()) try {
				await step.dispose();
			} catch (error) {
				const detail = error instanceof Error ? errorDetail(error) : String(error);
				logger.warn(`Teardown of ${step.label} failed: ${detail}`);
			}
		})();
		return teardownTask;
	};
	try {
		let disposePreset;
		try {
			disposePreset = await ctx.agentPresets.register({
				id: PLANNER_PRESET_ID,
				name: "Software Factory Planner",
				description: "Stage role for Software Factory runs: typed result only, no host tools.",
				order: PLANNER_PRESET_ORDER,
				plugins: [{
					id: "planner-role",
					name: PLANNER_ROLE_PLUGIN
				}]
			});
		} catch (error) {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.error(`Planner preset "${PLANNER_PRESET_ID}" could not be registered: ${detail}`);
			throw error;
		}
		steps.push({
			label: "planner preset",
			dispose: () => disposePreset()
		});
		logger.info(`Planner preset "${PLANNER_PRESET_ID}" registered with plugin "${PLANNER_ROLE_PLUGIN}".`);
		let disposeCaptain;
		try {
			disposeCaptain = await ctx.agentPresets.register({
				id: CAPTAIN_PRESET_ID,
				name: "Software Factory Captain",
				description: "Run Captain/Lead role: intent, coordination, and sign-off, with no host tools.",
				order: CAPTAIN_PRESET_ORDER,
				plugins: [{
					id: "captain-role",
					name: PLANNER_ROLE_PLUGIN
				}]
			});
		} catch (error) {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.error(`Captain preset "${CAPTAIN_PRESET_ID}" could not be registered: ${detail}`);
			throw error;
		}
		steps.push({
			label: "captain preset",
			dispose: () => disposeCaptain()
		});
		logger.info(`Captain preset "${CAPTAIN_PRESET_ID}" registered with plugin "${PLANNER_ROLE_PLUGIN}".`);
		let disposeImplementer;
		try {
			disposeImplementer = await ctx.agentPresets.register({
				id: IMPLEMENTER_PRESET_ID,
				name: "Software Factory Implementer",
				description: "Stage role for Light/Full runs: write and shell tools in the isolated run worktree, no delegation.",
				order: IMPLEMENTER_PRESET_ORDER,
				plugins: [
					{
						id: "implementer-boundary",
						name: ROLE_BOUNDARY_PLUGIN,
						config: {
							presetId: IMPLEMENTER_PRESET_ID,
							allow: [...IMPLEMENTER_TOOL_ALLOW]
						}
					},
					{
						id: "implementer-fs",
						name: TOOL_FS_PLUGIN
					},
					{
						id: "implementer-fs-search",
						name: TOOL_FS_SEARCH_PLUGIN,
						config: { sampleOverCapGlobResults: false }
					},
					{
						id: "implementer-bash",
						name: TOOL_BASH_PLUGIN
					}
				]
			});
		} catch (error) {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.error(`Implementer preset "${IMPLEMENTER_PRESET_ID}" could not be registered: ${detail}`);
			throw error;
		}
		steps.push({
			label: "implementer preset",
			dispose: () => disposeImplementer()
		});
		logger.info(`Implementer preset "${IMPLEMENTER_PRESET_ID}" registered with the role-boundary plugin.`);
		let disposeReviewer;
		try {
			disposeReviewer = await ctx.agentPresets.register({
				id: REVIEWER_PRESET_ID,
				name: "Software Factory Reviewer",
				description: "Stage role for Full runs: read-only inspection of the run worktree, no write, shell, or delegation tools.",
				order: REVIEWER_PRESET_ORDER,
				plugins: [
					{
						id: "reviewer-boundary",
						name: ROLE_BOUNDARY_PLUGIN,
						config: {
							presetId: REVIEWER_PRESET_ID,
							allow: [...REVIEWER_TOOL_ALLOW]
						}
					},
					{
						id: "reviewer-fs",
						name: TOOL_FS_PLUGIN,
						config: {
							write: false,
							edit: false,
							applyPatch: false
						}
					},
					{
						id: "reviewer-fs-search",
						name: TOOL_FS_SEARCH_PLUGIN,
						config: { sampleOverCapGlobResults: false }
					}
				]
			});
		} catch (error) {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.error(`Reviewer preset "${REVIEWER_PRESET_ID}" could not be registered: ${detail}`);
			throw error;
		}
		steps.push({
			label: "reviewer preset",
			dispose: () => disposeReviewer()
		});
		logger.info(`Reviewer preset "${REVIEWER_PRESET_ID}" registered with the role-boundary plugin.`);
		const factoryPresetIds = [
			PLANNER_PRESET_ID,
			CAPTAIN_PRESET_ID,
			IMPLEMENTER_PRESET_ID,
			REVIEWER_PRESET_ID
		];
		const brokenPresets = (await ctx.agentPresets.list()).filter((entry) => factoryPresetIds.includes(entry.id) && entry.broken !== void 0);
		if (brokenPresets.length > 0) {
			const detail = brokenPresets.map((entry) => `${entry.id} (${entry.broken ?? "unknown reason"})`).join(", ");
			logger.error(`Software Factory presets could not be composed: ${detail}`);
			throw new Error(`Software Factory presets could not be composed: ${detail}`);
		}
		let domain;
		try {
			domain = await openSoftwareFactoryDomain(ctx);
		} catch (error) {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.error(`Storage domain "${SOFTWARE_FACTORY_DOMAIN_NAME}" could not be opened: ${detail}`);
			throw error;
		}
		steps.push({
			label: "storage domain",
			dispose: () => domain.close()
		});
		logger.info(`Storage domain "${SOFTWARE_FACTORY_DOMAIN_NAME}" opened (per-record, table "runs").`);
		const artifacts = createArtifactsAdapter(ctx);
		const workspaces = createWorkspacesAdapter(ctx);
		const gitRunner = createGitCommandRunner();
		let projectExporter = null;
		try {
			const pluginVersion = readPluginVersion();
			projectExporter = createProjectExporter({
				workspaces,
				artifacts,
				files: createNodeProjectFiles(),
				pluginVersion,
				onDiagnostic: projectExportLogger(logger)
			});
			steps.push({
				label: "project exporter",
				dispose: () => projectExporter?.dispose()
			});
			logger.info(`Project export enabled for local workspaces (plugin version ${pluginVersion}).`);
		} catch (error) {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.warn(`Project export is disabled: the plugin version could not be read: ${detail}`);
		}
		const baseRecords = createRecordsAdapter(domain.table(SOFTWARE_FACTORY_RUNS_TABLE));
		const records = projectExporter === null ? baseRecords : createExportingRecordsAdapter(baseRecords, projectExporter);
		const engine = createEngine({
			clock: createClockAdapter(),
			ids: createIdsAdapter(),
			hash: createHashAdapter(),
			records,
			artifacts,
			agent: createAgentAdapter(ctx, { captainPresetId: CAPTAIN_PRESET_ID }),
			commands: createCommandsAdapter(ctx),
			workspaces,
			worktree: createWorktreeAdapter(),
			config: createProjectConfigAdapter(),
			github: createGitHubAdapter()
		}, { onDiagnostic: engineLogger(logger) });
		steps.push({
			label: "run engine",
			dispose: () => engine.dispose()
		});
		const githubApi = createGitHubApi();
		const githubAuth = createGitHubAuthService({
			api: githubApi,
			credentials: createGitHubCredentialStore(ctx),
			clientId: deps.githubClientId?.trim() || process.env.DSH_SOFTWARE_FACTORY_GITHUB_CLIENT_ID?.trim() || null,
			defaultCloneParent: join(homedir(), "GitHub")
		});
		const githubRepositories = createGitHubRepositoriesService({
			api: githubApi,
			auth: githubAuth
		});
		const githubConnectionStore = createGitHubConnectionStoreFromTable(domain.table(SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE));
		const githubConnections = createGitHubConnectionsService({
			workspaces,
			repositories: githubRepositories,
			store: githubConnectionStore,
			runner: gitRunner
		});
		const githubClones = createGitHubCloneService({
			auth: githubAuth,
			repositories: githubRepositories,
			workspaces,
			connections: githubConnectionStore,
			runner: gitRunner
		});
		const githubService = createGitHubService({
			auth: githubAuth,
			repositories: githubRepositories,
			connections: githubConnections,
			clones: githubClones
		});
		steps.push({
			label: "github sign-in",
			dispose: () => githubAuth.dispose()
		});
		steps.push({
			label: "github clone jobs",
			dispose: () => githubClones.dispose()
		});
		const service = createFactoryService(engine, githubService);
		engine.recover().catch((error) => {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.error(`Run recovery could not load persisted runs: ${detail}`);
		});
		logger.info("Run recovery started for persisted runs.");
		let backfill = Promise.resolve();
		if (projectExporter !== null) {
			const exporter = projectExporter;
			backfill = records.loadAll().then((loaded) => exporter.reconcile(loaded)).catch((error) => {
				const detail = error instanceof Error ? errorDetail(error) : String(error);
				logger.error(`Project export backfill could not load persisted runs: ${detail}`);
			});
		}
		let disposeRoutes;
		try {
			disposeRoutes = deps.registerRoutes(ctx, service);
		} catch (error) {
			const detail = error instanceof Error ? errorDetail(error) : String(error);
			logger.error(`Host route registration failed: ${detail}`);
			throw error;
		}
		steps.push({
			label: "host routes",
			dispose: disposeRoutes
		});
		logger.info("Host routes registered.");
		ctx.effect(() => teardown, HOST_SERVICE_LABEL);
		logger.info("Software Factory host service activated.");
		const exporter = projectExporter;
		return {
			engine,
			service,
			whenIdle: async () => {
				await engine.whenIdle();
				await backfill;
				if (exporter !== null) await exporter.whenIdle();
			}
		};
	} catch (error) {
		await teardown();
		throw error;
	}
}
// src/host/routes.ts
/** The one prefix route; every request under it requires a live owner peer. */
const HOST_ROUTE_PREFIX = "/software-factory";
/** Maximum accepted request body size (32 KiB, measured in UTF-8 bytes). */
const MAX_ROUTE_BODY_BYTES = 32768;
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const MARKDOWN_CONTENT_TYPE = "text/markdown; charset=utf-8";
const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";
const NO_STORE = "no-store";
const OWNER_REQUIRED_MESSAGE = "Owner access is required.";
const NOT_FOUND_MESSAGE = "The requested host route was not found.";
const INVALID_JSON_MESSAGE = "The request body must be valid JSON.";
const startRunBodySchema = strictObject({
	workItemId: string(),
	prompt: string(),
	templateId: string(),
	approvalMode: string(),
	session: strictObject({ mode: string() }),
	delivery: strictObject({
		mode: string(),
		draft: boolean().optional(),
		baseBranch: string().nullable().optional(),
		remote: string().nullable().optional()
	}).optional(),
	title: string().optional(),
	roleModels: record(string(), string()).optional()
});
const cancelRunBodySchema = strictObject({ expectedRevision: number().int() });
const planDecisionBodySchema = strictObject({
	expectedRevision: number().int(),
	requestId: string(),
	planRevision: number().int(),
	planHash: string(),
	outcome: _enum([
		"approve",
		"request_changes",
		"reject"
	]),
	message: string().nullable().optional()
});
const planModelsBodySchema = strictObject({
	expectedRevision: number().int(),
	requestId: string(),
	planRevision: number().int(),
	planHash: string(),
	roleModels: record(string(), string())
});
const githubPatBodySchema = strictObject({ token: string() });
const githubCreateRepositoryBodySchema = strictObject({
	name: string(),
	description: string().optional(),
	private: boolean().optional()
});
const githubConnectBodySchema = strictObject({
	owner: string(),
	repo: string(),
	replaceRemote: boolean().optional(),
	initGit: boolean().optional()
});
const githubCloneBodySchema = strictObject({
	owner: string(),
	repo: string(),
	parentDirectory: string(),
	directoryName: string().optional()
});
function jsonResult(status, json) {
	return {
		status,
		headers: {
			"content-type": JSON_CONTENT_TYPE,
			"cache-control": NO_STORE
		},
		json,
		text: null
	};
}
function artifactResult(text, format) {
	return {
		status: 200,
		headers: {
			"content-type": format === "text" ? TEXT_CONTENT_TYPE : MARKDOWN_CONTENT_TYPE,
			"cache-control": NO_STORE
		},
		json: null,
		text
	};
}
function errorResult(error) {
	const response = appErrorResponse(error);
	return jsonResult(response.status, response.body);
}
function notFound() {
	return errorResult(new AppError("not-found", NOT_FOUND_MESSAGE));
}
/** `JSON.parse` isolated so malformed text never escapes as an exception. */
function parseJson(text) {
	try {
		return {
			ok: true,
			value: JSON.parse(text)
		};
	} catch {
		return { ok: false };
	}
}
/** Map the first zod issue to a field-addressed `invalid-input`. */
function validationError(error) {
	const issue = error.issues[0];
	if (issue === void 0) return new AppError("invalid-input", "The request body is invalid.");
	const parent = issue.path.map(String).join(".");
	if (issue.code === "unrecognized_keys") {
		const key = issue.keys[0] ?? "";
		const field = parent.length === 0 ? key : `${parent}.${key}`;
		return new AppError("invalid-input", `Unknown field "${field}".`, field);
	}
	if (parent.length === 0) return new AppError("invalid-input", "The request body must be a JSON object.");
	if (issue.code === "invalid_type") return new AppError("invalid-input", `Field "${parent}" is invalid: expected ${issue.expected}.`, parent);
	return new AppError("invalid-input", `Field "${parent}" is invalid: ${issue.message}`, parent);
}
/** Enforce the body byte cap; `null` when the body is absent (JSON parse fails later). */
function bodySizeError(body) {
	if (body !== null && utf8ByteLength(body) > 32768) return new AppError("invalid-input", `Request body exceeds ${MAX_ROUTE_BODY_BYTES} bytes.`);
	return null;
}
/** Run one service call and translate app failures to the error envelope. */
async function call(work) {
	try {
		return await work();
	} catch (error) {
		if (error instanceof AppError) return errorResult(error);
		if (error instanceof Error) return errorResult(internalAppError(error));
		return errorResult(internalAppError());
	}
}
/** Validate one JSON body against its strict schema. */
function parseRouteBody(schema, body) {
	const sizeError = bodySizeError(body);
	if (sizeError !== null) return {
		ok: false,
		response: errorResult(sizeError)
	};
	const parsed = parseJson(body ?? "");
	if (!parsed.ok) return {
		ok: false,
		response: errorResult(new AppError("invalid-json", INVALID_JSON_MESSAGE))
	};
	const validation = schema.safeParse(parsed.value);
	if (!validation.success) return {
		ok: false,
		response: errorResult(validationError(validation.error))
	};
	return {
		ok: true,
		data: validation.data
	};
}
/** Decode the documented route shapes; anything else is not a route. */
function parsePath(path) {
	const queryAt = path.indexOf("?");
	const pathname = queryAt === -1 ? path : path.slice(0, queryAt);
	const query = queryAt === -1 ? "" : path.slice(queryAt + 1);
	if (!pathname.startsWith(`/software-factory/`)) return null;
	const rawSegments = pathname.slice(18).split("/");
	if (rawSegments.some((segment) => segment.length === 0)) return null;
	let segments;
	try {
		segments = rawSegments.map((segment) => decodeURIComponent(segment));
	} catch {
		return null;
	}
	if (segments[0] === "github") {
		if (segments[1] === "auth") {
			if (segments.length === 2) return { kind: "github-auth" };
			if (segments[2] === "device") {
				if (segments.length === 3) return { kind: "github-device-start" };
				const flowId = segments[3];
				if (flowId !== void 0 && segments.length === 4) return {
					kind: "github-device-flow",
					flowId
				};
				if (flowId !== void 0 && segments.length === 5 && segments[4] === "cancel") return {
					kind: "github-device-cancel",
					flowId
				};
			}
			if (segments[2] === "pat" && segments.length === 3) return { kind: "github-pat" };
			if (segments[2] === "disconnect" && segments.length === 3) return { kind: "github-disconnect" };
			return null;
		}
		if (segments[1] === "repos" && segments.length === 2) {
			const pageValue = new URLSearchParams(query).get("page");
			return {
				kind: "github-repos",
				page: pageValue === null || pageValue.length === 0 ? 1 : /^[0-9]+$/.test(pageValue) ? Number(pageValue) : 0
			};
		}
		if (segments[1] === "clones") {
			if (segments.length === 2) return { kind: "github-clone-start" };
			const jobId = segments[2];
			if (jobId !== void 0 && segments.length === 3) return {
				kind: "github-clone",
				jobId
			};
		}
		return null;
	}
	if (segments[0] !== "workspaces") return null;
	const workspaceId = segments[1];
	if (workspaceId === void 0) return null;
	if (segments[2] === "github") {
		if (segments.length === 3) return {
			kind: "github",
			workspaceId
		};
		if (segments.length === 4 && segments[3] === "connection") return {
			kind: "github-connection",
			workspaceId
		};
		return null;
	}
	if (segments[2] === "agent-support" && segments.length === 3) return {
		kind: "agent-support",
		workspaceId
	};
	if (segments[2] !== "runs") return null;
	const runId = segments[3];
	if (runId === void 0) return {
		kind: "runs",
		workspaceId
	};
	if (segments.length === 4) return {
		kind: "run",
		workspaceId,
		runId
	};
	if (segments.length === 5 && segments[4] === "cancel") return {
		kind: "cancel",
		workspaceId,
		runId
	};
	if (segments.length === 5 && segments[4] === "plan-decision") return {
		kind: "plan-decision",
		workspaceId,
		runId
	};
	if (segments.length === 5 && segments[4] === "plan-models") return {
		kind: "plan-models",
		workspaceId,
		runId
	};
	if (segments.length === 5 && segments[4] === "delivery") return {
		kind: "delivery",
		workspaceId,
		runId
	};
	if (segments.length === 6 && segments[4] === "artifacts") {
		const artifactId = segments[5];
		if (artifactId !== void 0) return {
			kind: "artifact",
			workspaceId,
			runId,
			artifactId
		};
	}
	return null;
}
async function startRun(service, workspaceId, body) {
	const sizeError = bodySizeError(body);
	if (sizeError !== null) return errorResult(sizeError);
	const parsed = parseJson(body ?? "");
	if (!parsed.ok) return errorResult(new AppError("invalid-json", INVALID_JSON_MESSAGE));
	const validation = startRunBodySchema.safeParse(parsed.value);
	if (!validation.success) return errorResult(validationError(validation.error));
	return call(async () => {
		return jsonResult(201, { run: await service.startRun(workspaceId, validation.data) });
	});
}
async function cancelRun(service, workspaceId, runId, body) {
	const sizeError = bodySizeError(body);
	if (sizeError !== null) return errorResult(sizeError);
	const parsed = parseJson(body ?? "");
	if (!parsed.ok) return errorResult(new AppError("invalid-json", INVALID_JSON_MESSAGE));
	const validation = cancelRunBodySchema.safeParse(parsed.value);
	if (!validation.success) return errorResult(validationError(validation.error));
	return call(async () => {
		return jsonResult(200, { run: await service.cancelRun(workspaceId, runId, validation.data.expectedRevision) });
	});
}
async function decidePlan(service, workspaceId, runId, body) {
	const sizeError = bodySizeError(body);
	if (sizeError !== null) return errorResult(sizeError);
	const parsed = parseJson(body ?? "");
	if (!parsed.ok) return errorResult(new AppError("invalid-json", INVALID_JSON_MESSAGE));
	const validation = planDecisionBodySchema.safeParse(parsed.value);
	if (!validation.success) return errorResult(validationError(validation.error));
	return call(async () => {
		return jsonResult(200, { run: await service.decidePlan(workspaceId, runId, {
			expectedRevision: validation.data.expectedRevision,
			requestId: validation.data.requestId,
			planRevision: validation.data.planRevision,
			planHash: validation.data.planHash,
			outcome: validation.data.outcome,
			message: validation.data.message ?? null
		}) });
	});
}
async function updatePlanModels(service, workspaceId, runId, body) {
	const sizeError = bodySizeError(body);
	if (sizeError !== null) return errorResult(sizeError);
	const parsed = parseJson(body ?? "");
	if (!parsed.ok) return errorResult(new AppError("invalid-json", INVALID_JSON_MESSAGE));
	const validation = planModelsBodySchema.safeParse(parsed.value);
	if (!validation.success) return errorResult(validationError(validation.error));
	return call(async () => {
		return jsonResult(200, { run: await service.setPlanRoleModels(workspaceId, runId, {
			expectedRevision: validation.data.expectedRevision,
			requestId: validation.data.requestId,
			planRevision: validation.data.planRevision,
			planHash: validation.data.planHash,
			roleModels: validation.data.roleModels
		}) });
	});
}
async function githubPat(service, body) {
	const parsed = parseRouteBody(githubPatBodySchema, body);
	if (!parsed.ok) return parsed.response;
	return call(async () => jsonResult(200, { auth: await service.signInGitHubPat(parsed.data.token) }));
}
async function githubCreateRepository(service, body) {
	const parsed = parseRouteBody(githubCreateRepositoryBodySchema, body);
	if (!parsed.ok) return parsed.response;
	return call(async () => jsonResult(201, { repository: await service.createGitHubRepository({
		name: parsed.data.name,
		description: parsed.data.description,
		private: parsed.data.private ?? true
	}) }));
}
async function githubConnect(service, workspaceId, body) {
	const parsed = parseRouteBody(githubConnectBodySchema, body);
	if (!parsed.ok) return parsed.response;
	return call(async () => jsonResult(200, { connection: await service.connectGitHub(workspaceId, {
		owner: parsed.data.owner,
		repo: parsed.data.repo,
		replaceRemote: parsed.data.replaceRemote,
		initGit: parsed.data.initGit
	}) }));
}
async function githubCloneStart(service, body) {
	const parsed = parseRouteBody(githubCloneBodySchema, body);
	if (!parsed.ok) return parsed.response;
	return call(async () => jsonResult(202, { job: await service.startGitHubClone({
		owner: parsed.data.owner,
		repo: parsed.data.repo,
		parentDirectory: parsed.data.parentDirectory,
		directoryName: parsed.data.directoryName
	}) }));
}
/**
* Handle one host route request. Owner admission is checked first: a missing
* or non-owner principal gets 403 before any path, body, or service work.
*/
async function handleRequest(service, request) {
	if (request.principalKind !== "owner") return errorResult(new AppError("forbidden", OWNER_REQUIRED_MESSAGE));
	const target = parsePath(request.path);
	if (target === null) return notFound();
	const method = request.method.toUpperCase();
	switch (target.kind) {
		case "runs":
			if (method === "GET") return call(async () => jsonResult(200, { runs: await service.listRuns(target.workspaceId) }));
			if (method === "POST") return startRun(service, target.workspaceId, request.body);
			return notFound();
		case "run":
			if (method !== "GET") return notFound();
			return call(async () => jsonResult(200, { run: await service.getRun(target.workspaceId, target.runId) }));
		case "cancel":
			if (method !== "POST") return notFound();
			return cancelRun(service, target.workspaceId, target.runId, request.body);
		case "plan-decision":
			if (method !== "POST") return notFound();
			return decidePlan(service, target.workspaceId, target.runId, request.body);
		case "plan-models":
			if (method !== "POST") return notFound();
			return updatePlanModels(service, target.workspaceId, target.runId, request.body);
		case "github":
			if (method !== "GET") return notFound();
			return call(async () => jsonResult(200, { github: await service.githubAvailability(target.workspaceId) }));
		case "github-connection":
			if (method === "GET") return call(async () => jsonResult(200, { connection: await service.githubConnection(target.workspaceId) }));
			if (method === "PUT") return githubConnect(service, target.workspaceId, request.body);
			if (method === "DELETE") return call(async () => jsonResult(200, { connection: await service.unlinkGitHub(target.workspaceId) }));
			return notFound();
		case "github-auth":
			if (method !== "GET") return notFound();
			return call(async () => jsonResult(200, { auth: await service.githubAuthStatus() }));
		case "github-device-start":
			if (method !== "POST") return notFound();
			return call(async () => jsonResult(200, { flow: await service.startGitHubDeviceFlow() }));
		case "github-device-flow":
			if (method !== "GET") return notFound();
			return call(async () => jsonResult(200, { flow: await service.githubDeviceFlowStatus(target.flowId) }));
		case "github-device-cancel":
			if (method !== "POST") return notFound();
			return call(async () => jsonResult(200, { flow: await service.cancelGitHubDeviceFlow(target.flowId) }));
		case "github-pat":
			if (method !== "POST") return notFound();
			return githubPat(service, request.body);
		case "github-disconnect":
			if (method !== "POST") return notFound();
			return call(async () => jsonResult(200, { auth: await service.disconnectGitHub() }));
		case "github-repos":
			if (method === "GET") return call(async () => {
				const result = await service.listGitHubRepositories(target.page);
				return jsonResult(200, {
					repositories: result.repositories,
					page: result.page,
					hasMore: result.hasMore
				});
			});
			if (method === "POST") return githubCreateRepository(service, request.body);
			return notFound();
		case "github-clone-start":
			if (method !== "POST") return notFound();
			return githubCloneStart(service, request.body);
		case "github-clone":
			if (method !== "GET") return notFound();
			return call(async () => jsonResult(200, { job: await service.githubCloneJob(target.jobId) }));
		case "delivery":
			if (method !== "POST") return notFound();
			return call(async () => jsonResult(200, { run: await service.retryDelivery(target.workspaceId, target.runId) }));
		case "agent-support":
			if (method !== "GET") return notFound();
			return call(async () => jsonResult(200, { agentSupport: await service.agentSupport(target.workspaceId) }));
		case "artifact":
			if (method !== "GET") return notFound();
			return call(async () => {
				const result = await service.readArtifact(target.workspaceId, target.runId, target.artifactId);
				return artifactResult(new TextDecoder().decode(result.data), result.ref.format);
			});
		default: return notFound();
	}
}
function requestPath(url) {
	const target = url ?? "/";
	const queryAt = target.indexOf("?");
	return queryAt === -1 ? target : target.slice(0, queryAt);
}
/** Read at most the body cap; the rest is drained without being buffered. */
async function readRequestBody(req) {
	const chunks = [];
	let size = 0;
	let tooLarge = false;
	try {
		for await (const chunk of req) {
			const buffer = Buffer.from(chunk);
			size += buffer.byteLength;
			if (size > 32768) {
				tooLarge = true;
				chunks.length = 0;
				continue;
			}
			chunks.push(buffer);
		}
	} catch {
		return {
			ok: false,
			tooLarge: false
		};
	}
	if (tooLarge) return {
		ok: false,
		tooLarge: true
	};
	return {
		ok: true,
		body: size === 0 ? null : Buffer.concat(chunks).toString("utf8")
	};
}
function writeRouteResponse(res, result) {
	const body = result.json === null ? result.text ?? "" : JSON.stringify(result.json);
	res.statusCode = result.status;
	for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
	res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
	res.end(body);
}
/** Node adapter: owner check, request body read, pure dispatch, response write. */
async function serveNodeRequest(service, req, res, peer) {
	if (res.destroyed) return;
	const principalKind = peer?.principal.kind ?? null;
	if (principalKind !== "owner") {
		writeRouteResponse(res, errorResult(new AppError("forbidden", OWNER_REQUIRED_MESSAGE)));
		return;
	}
	const method = req.method ?? "GET";
	const path = requestPath(req.url);
	let body = null;
	if (method.toUpperCase() === "POST" || method.toUpperCase() === "PUT") {
		const read = await readRequestBody(req);
		if (!read.ok) {
			writeRouteResponse(res, errorResult(read.tooLarge ? new AppError("invalid-input", `Request body exceeds ${MAX_ROUTE_BODY_BYTES} bytes.`) : new AppError("invalid-json", INVALID_JSON_MESSAGE)));
			return;
		}
		body = read.body;
	}
	writeRouteResponse(res, await handleRequest(service, {
		principalKind,
		method,
		path,
		body
	}));
}
const registerHostRoutes = (ctx, service) => ctx.webServer.register({
	kind: "prefix",
	path: HOST_ROUTE_PREFIX,
	auth: "required",
	handler: async (req, res, peer) => {
		await serveNodeRequest(service, req, res, peer);
	}
});
// src/index.ts
const name = "dsh-agentic-software-factory";
/** Plugin configuration; the client id is public, never a secret. */
const Config = object({ githubClientId: string().optional() }).default({});
/**
* Every DSH service the factory host needs. Cordis activates `apply` only
* while all of them are live; when one is absent the host service does not
* start, so the browser's host requests fail visibly instead of falling back
* to browser-local run execution. `agentDefaultModel` is required because the
* agent adapter passes the host default route to root create and resume.
*/
const inject = [
	"webServer",
	"workspaceRegistry",
	"agents",
	"subagents",
	"agentPresets",
	"attachments",
	"storageDomain",
	"credentials",
	"sessions",
	"subprocess",
	"agentDefaultModel",
	"llm"
];
async function apply(ctx, config = {}) {
	await applyHostPlugin(ctx, {
		registerRoutes: registerHostRoutes,
		githubClientId: config.githubClientId ?? null
	});
}
export { Config, apply, inject, name };
