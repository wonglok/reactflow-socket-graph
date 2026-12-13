export type Coercer = (val: unknown) => unknown;

export class SocketTypeSystem {
  private coercions = new Map<string, Coercer>();

  constructor() {
    this.registerCoercion("number", "string", (v) => String(v));
    this.registerCoercion("boolean", "string", (v) => String(v));
    this.registerCoercion("json", "string", (v) => JSON.stringify(v));
  }

  registerCoercion(fromKind: string, toKind: string, fn: Coercer): this {
    this.coercions.set(`${fromKind}->${toKind}`, fn);
    return this;
  }

  isCompatible(fromKind: string, toKind: string): boolean {
    if (fromKind === toKind || fromKind === "any" || toKind === "any") {
      return true;
    }
    return this.coercions.has(`${fromKind}->${toKind}`);
  }

  coerce(val: unknown, fromKind: string, toKind: string): unknown {
    if (fromKind === toKind || fromKind === "any" || toKind === "any") {
      return val;
    }
    const fn = this.coercions.get(`${fromKind}->${toKind}`);
    if (!fn) {
      throw new Error(`No coercion registered from "${fromKind}" to "${toKind}"`);
    }
    return fn(val);
  }
}
