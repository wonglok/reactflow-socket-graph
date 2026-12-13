import type {
  CollectionMemoryDefinition,
  KeyValueMemoryDefinition,
  ManifestMemoryDefinition,
  MemoryTypeDefinition,
  RuntimeMemory,
  RuntimeMemoryCollection,
  RuntimeMemoryKeyValue,
  RuntimeMemorySnapshot,
} from "../types/graph";

export class MemoryTypeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MemoryTypeError";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Check a value against a declared memory kind. Unknown kinds are permissive. */
export function assertMemoryKind(
  value: unknown,
  kind: string,
  path: string
): void {
  const normalized = kind.trim();

  if (normalized.endsWith("[]")) {
    if (!Array.isArray(value)) {
      throw new MemoryTypeError(`${path} must be an array of ${normalized}`);
    }
    const elementKind = normalized.slice(0, -2).trim();
    value.forEach((item, index) =>
      assertMemoryKind(item, elementKind, `${path}[${index}]`)
    );
    return;
  }

  switch (normalized) {
    case "any":
      return;
    case "string":
      if (typeof value !== "string") {
        throw new MemoryTypeError(`${path} must be a string`);
      }
      return;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new MemoryTypeError(`${path} must be a number`);
      }
      return;
    case "boolean":
      if (typeof value !== "boolean") {
        throw new MemoryTypeError(`${path} must be a boolean`);
      }
      return;
    case "json":
      if (
        value === undefined ||
        typeof value === "function" ||
        typeof value === "symbol" ||
        typeof value === "bigint"
      ) {
        throw new MemoryTypeError(`${path} must be JSON-serializable`);
      }
      return;
    case "record":
      if (!isPlainObject(value)) {
        throw new MemoryTypeError(`${path} must be an object`);
      }
      return;
    default:
      // Custom named kinds are accepted as-is; the graph's type system does
      // not know their runtime shape.
      return;
  }
}

/** Validate a scalar or object-typed memory value. */
export function assertMemoryType(
  type: MemoryTypeDefinition,
  value: unknown,
  path: string
): void {
  if (type.fields && type.fields.length > 0) {
    if (!isPlainObject(value)) {
      throw new MemoryTypeError(`${path} must be an object`);
    }
    for (const field of type.fields) {
      const hasField = Object.prototype.hasOwnProperty.call(value, field.id);
      if (!hasField) {
        if (field.required === false) continue;
        throw new MemoryTypeError(
          `${path} is missing required field "${field.id}"`
        );
      }
      assertMemoryKind(value[field.id], field.kind, `${path}.${field.id}`);
    }
    return;
  }

  if (type.kind) {
    assertMemoryKind(value, type.kind, path);
  }
}

function collectionStore(
  definition: CollectionMemoryDefinition
): RuntimeMemoryCollection {
  const items: unknown[] = [];

  const validate = (value: unknown, path: string) => {
    try {
      assertMemoryType(definition.item, value, path);
    } catch (error) {
      throw new MemoryTypeError(
        `Collection "${definition.name}": ${(error as Error).message}`
      );
    }
  };

  return {
    name: definition.name,
    get size() {
      return items.length;
    },
    insert(value) {
      validate(value, "item");
      items.push(value);
      return value;
    },
    insertMany(values) {
      values.forEach((value, index) => validate(value, `item[${index}]`));
      items.push(...values);
      return values;
    },
    all() {
      return [...items];
    },
    find(predicate) {
      return items.filter(predicate);
    },
    clear() {
      items.length = 0;
    },
  };
}

function keyValueStore(
  definition: KeyValueMemoryDefinition
): RuntimeMemoryKeyValue {
  const entries = new Map<unknown, unknown>();

  const validate = (
    type: MemoryTypeDefinition,
    value: unknown,
    path: string
  ) => {
    try {
      assertMemoryType(type, value, path);
    } catch (error) {
      throw new MemoryTypeError(
        `Key-value "${definition.name}": ${(error as Error).message}`
      );
    }
  };

  return {
    name: definition.name,
    get size() {
      return entries.size;
    },
    get(key) {
      return entries.get(key);
    },
    set(key, value) {
      validate(definition.key, key, "key");
      validate(definition.value, value, "value");
      entries.set(key, value);
    },
    has(key) {
      return entries.has(key);
    },
    delete(key) {
      return entries.delete(key);
    },
    entries() {
      return [...entries.entries()];
    },
    clear() {
      entries.clear();
    },
  };
}

/**
 * Create the typed memory declared by a manifest. Each run starts from the
 * persisted snapshot (when provided) and writes back through `snapshot()`.
 */
export function createRuntimeMemory(
  memory?: ManifestMemoryDefinition,
  initial?: RuntimeMemorySnapshot
): RuntimeMemory {
  const collections = new Map<string, RuntimeMemoryCollection>();
  const keyValues = new Map<string, RuntimeMemoryKeyValue>();

  for (const definition of memory?.collections ?? []) {
    if (collections.has(definition.name)) {
      throw new MemoryTypeError(
        `Duplicate collection memory "${definition.name}"`
      );
    }
    const stored = initial?.collections?.[definition.name];
    const items = Array.isArray(stored) ? stored : [];
    const store = collectionStore(definition);
    if (items.length > 0) {
      // Re-validate persisted items against the current manifest schema.
      store.insertMany(items);
    }
    collections.set(definition.name, store);
  }

  for (const definition of memory?.keyValues ?? []) {
    if (keyValues.has(definition.name)) {
      throw new MemoryTypeError(
        `Duplicate key-value memory "${definition.name}"`
      );
    }
    const stored = initial?.keyValues?.[definition.name];
    const entries = Array.isArray(stored) ? stored : [];
    const store = keyValueStore(definition);
    for (const entry of entries) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      store.set(entry[0], entry[1]);
    }
    keyValues.set(definition.name, store);
  }

  return {
    collections,
    keyValues,
    collection(name) {
      const store = collections.get(name);
      if (!store) {
        throw new MemoryTypeError(`No collection memory named "${name}"`);
      }
      return store;
    },
    keyValue(name) {
      const store = keyValues.get(name);
      if (!store) {
        throw new MemoryTypeError(`No key-value memory named "${name}"`);
      }
      return store;
    },
    snapshot() {
      const collectionState: Record<string, unknown[]> = {};
      for (const [name, store] of collections) {
        collectionState[name] = store.all();
      }

      const keyValueState: Record<string, Array<[unknown, unknown]>> = {};
      for (const [name, store] of keyValues) {
        keyValueState[name] = store.entries();
      }

      return { collections: collectionState, keyValues: keyValueState };
    },
  };
}
