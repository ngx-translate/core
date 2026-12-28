import {
    equals,
    getValue,
    isArray,
    isDict,
    isDefinedAndNotNull,
    isDefined,
    isObject,
    isString,
    isFunction,
    insertValue,
    mergeDeep,
} from "../lib/util";

describe("Utils", () => {
    describe("deepMerge", () => {
        it("should merge properties from source into target", () => {
            const target = { a: 1, b: 2 };
            const source = { b: 3, c: 4 };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: 1, b: 3, c: 4 });
        });

        it("should merge nested objects", () => {
            const target = { a: { b: 2 } };
            const source = { a: { c: 3 } };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: { b: 2, c: 3 } });
        });

        it("should not modify the original target object", () => {
            const target = { a: { b: 2 } };
            const source = { a: { c: 3 } };
            const result = mergeDeep(target, source);

            expect(result).not.toBe(target);
            expect(target).toEqual({ a: { b: 2 } }); // Ensure the target is unchanged
        });

        it("should handle non-object properties in source", () => {
            const target = { a: { b: 2 } };
            const source = { a: 3 };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: 3 });
        });

        it("should handle non-object properties in target", () => {
            const target = { a: 2 };
            const source = { a: { b: 3 } };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: { b: 3 } });
        });

        it("should handle merging of arrays", () => {
            const target = { a: [1, 2, 3] };
            const source = { a: [4, 5] };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: [4, 5] });
        });

        it("should merge deeply nested objects", () => {
            const target = { a: { b: { c: 1 } } };
            const source = { a: { b: { d: 2 } } };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: { b: { c: 1, d: 2 } } });
        });

        it("should add new properties from the source if they do not exist in the target", () => {
            const target = { a: 1 };
            const source = { b: 2 };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: 1, b: 2 });
        });

        it("should handle empty target object", () => {
            const target = {};
            const source = { a: 1, b: { c: 2 } };
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: 1, b: { c: 2 } });
        });

        it("should handle empty source object", () => {
            const target = { a: 1, b: 2 };
            const source = {};
            const result = mergeDeep(target, source);

            expect(result).toEqual({ a: 1, b: 2 });
        });
    });

    describe("equals", () => {
        it("should return true for strictly equal primitives", () => {
            expect(equals(1, 1)).toBeTrue();
            expect(equals("test", "test")).toBeTrue();
            expect(equals(true, true)).toBeTrue();
        });

        it("should return false for different primitives", () => {
            expect(equals(1, 2)).toBeFalse();
            expect(equals("test", "other")).toBeFalse();
            expect(equals(true, false)).toBeFalse();
        });

        it("should return true for null comparisons", () => {
            expect(equals(null, null)).toBeTrue();
        });

        it("should return false if one value is null", () => {
            expect(equals(null, 1)).toBeFalse();
            expect(equals({}, null)).toBeFalse();
        });

        it("should return true for NaN comparisons", () => {
            expect(equals(NaN, NaN)).toBeTrue();
        });

        it("should compare Dates by their timestamps", () => {
            expect(equals(new Date(0), new Date(0))).toBeTrue();
            expect(equals(new Date(0), new Date(1))).toBeFalse();
            expect(equals({ date: new Date(0) }, { date: new Date(1) })).toBeFalse();
            expect(equals(new Date(NaN), new Date(NaN))).toBeTrue();
        });

        it("should not equate Dates with other objects", () => {
            expect(equals(new Date(0), {})).toBeFalse();
            expect(equals({}, new Date(0))).toBeFalse();
        });

        it("should return true for equal arrays", () => {
            expect(equals([1, 2, 3], [1, 2, 3])).toBeTrue();
            expect(equals([], [])).toBeTrue();
        });

        it("should return false for arrays of different lengths", () => {
            expect(equals([1, 2], [1, 2, 3])).toBeFalse();
        });

        it("should return false for arrays with different elements", () => {
            expect(equals([1, 2, 3], [1, 2, 4])).toBeFalse();
        });

        it("should return true for deeply nested arrays", () => {
            expect(equals([1, [2, [3]]], [1, [2, [3]]])).toBeTrue();
        });

        it("should return true for equal objects", () => {
            expect(equals({ a: 1, b: 2 }, { a: 1, b: 2 })).toBeTrue();
        });

        it("should return false for objects with different properties", () => {
            expect(equals({ a: 1, b: 2 }, { a: 1, c: 3 })).toBeFalse();
        });

        it("should use strictly equal comparison", () => {
            expect(equals({ a: 1 }, { a: "1" })).toBeFalse();
        });

        it("should return false for objects with different property values", () => {
            expect(equals({ a: 1, b: 2 }, { a: 1, b: 3 })).toBeFalse();
        });

        it("should return true for deeply nested objects", () => {
            expect(equals({ a: { b: { c: 1 } } }, { a: { b: { c: 1 } } })).toBeTrue();
        });

        it("should return false for objects and arrays", () => {
            expect(equals({ a: 1 }, [1])).toBeFalse();
        });

        it("should return false for arrays and objects", () => {
            expect(equals([1], { 0: 1 })).toBeFalse();
        });

        it("should handle undefined properties correctly", () => {
            expect(equals({ a: 1, b: undefined }, { a: 1 })).toBeTrue();
            expect(equals({ a: 1 }, { a: 1, b: undefined })).toBeTrue();
            expect(equals({ a: 1, b: 2 }, { a: 1, b: undefined })).toBeFalse();
        });

        it("should return false when o2 has a property not present in o1", () => {
            const o1 = { a: 1, b: 2 };
            const o2 = { a: 1, b: 2, c: 3 }; // `c` is not present in `o1`

            expect(equals(o1, o2)).toBeFalse();
        });
    });

    describe("getValue()", () => {
        it("should get the addressed value", () => {
            expect(getValue({ key1: { key2: "value2" } }, "key1.key2")).toEqual("value2");
            expect(getValue({ key1: { key2: "value" } }, "keyWrong.key2")).not.toBeDefined();
            expect(getValue({ key1: { key2: { key3: "value3" } } }, "key1.key2.key3")).toEqual(
                "value3",
            );
            expect(
                getValue({ key1: { key2: { key3: "value3" } } }, "key1.keyWrong.key3"),
            ).not.toBeDefined();
            expect(
                getValue({ key1: { key2: { key3: "value3" } } }, "key1.key2.keyWrong"),
            ).not.toBeDefined();

            expect(getValue({ "key1.key2": { key3: "value3" } }, "key1.key2.key3")).toEqual(
                "value3",
            );
            expect(getValue({ key1: { "key2.key3": "value3" } }, "key1.key2.key3")).toEqual(
                "value3",
            );
            expect(getValue({ "key1.key2.key3": "value3" }, "key1.key2.key3")).toEqual("value3");
            expect(
                getValue({ "key1.key2": { key3: "value3" } }, "key1.key2.keyWrong"),
            ).not.toBeDefined();
            expect(
                getValue(
                    {
                        key1: "value1",
                        "key1.key2": "value2",
                    },
                    "key1.key2",
                ),
            ).toEqual("value2");

            expect(getValue({ "key1.key2": { key3: "value3" } }, "key1.key2")).toEqual({
                key3: "value3",
            });
        });

        it("should not resolve keys inherited from Object.prototype", () => {
            const target = { a: "x", nested: { b: "y" } };

            for (const key of ["toString", "valueOf", "constructor", "hasOwnProperty"]) {
                expect(getValue(target, key)).not.toBeDefined();
                expect(getValue(target, `nested.${key}`)).not.toBeDefined();
            }
            expect(getValue({ toString: "own" }, "toString")).toEqual("own");
        });

        it("should resolve members inherited from other prototypes", () => {
            class User {
                first = "Ann";

                get name(): string {
                    return `${this.first} Lee`;
                }
            }

            expect(getValue({ user: new User() }, "user.name")).toEqual("Ann Lee");
        });

        it("should resolve inherited members named like Object.prototype members", () => {
            class User {
                private readonly text = "x";

                get toString(): string {
                    return this.text;
                }
            }

            expect(getValue({ user: new User() }, "user.toString")).toEqual("x");
            expect(getValue({ user: Object.create({ toString: "Ann" }) }, "user.toString")).toEqual(
                "Ann",
            );
            expect(getValue({ user: Object.create(null, {}) }, "user.toString")).not.toBeDefined();
            expect(getValue({ user: {} }, "user.toString")).not.toBeDefined();
        });

        describe("objects of another realm", () => {
            let frame: HTMLIFrameElement;
            let foreign: ObjectConstructor;

            beforeEach(() => {
                frame = document.createElement("iframe");
                document.body.appendChild(frame);
                foreign = (frame.contentWindow as unknown as { Object: ObjectConstructor }).Object;
            });

            afterEach(() => {
                frame.remove();
            });

            it("should not resolve keys inherited from the foreign Object.prototype", () => {
                expect(foreign.prototype).not.toBe(Object.prototype);

                const instance = foreign.create(foreign.prototype);
                expect(Object.getPrototypeOf(instance)).toBe(foreign.prototype);

                for (const key of ["toString", "valueOf", "constructor", "hasOwnProperty"]) {
                    expect(getValue({ user: instance }, `user.${key}`)).not.toBeDefined();
                    expect(getValue(instance, key)).not.toBeDefined();
                }
            });

            it("should resolve own keys of a foreign object", () => {
                const instance = foreign.assign(foreign.create(foreign.prototype), {
                    toString: "Ann",
                });

                expect(getValue({ user: instance }, "user.toString")).toEqual("Ann");
            });

            it("should resolve every key of a null-prototype data object", () => {
                const data = foreign.create(null) as Record<string, unknown>;
                data["hasOwnProperty"] = "a";
                data["isPrototypeOf"] = "b";
                data["propertyIsEnumerable"] = "c";
                data["title"] = "Title";
                data["name"] = "Name";

                expect(getValue(data, "title")).toEqual("Title");
                expect(getValue(data, "name")).toEqual("Name");
                expect(getValue({ user: data }, "user.hasOwnProperty")).toEqual("a");
                expect(getValue({ user: data }, "user.name")).toEqual("Name");
            });
        });

        it("should resolve keys of a null-prototype data object that mimics Object.prototype members", () => {
            const data = Object.create(null) as Record<string, unknown>;
            data["hasOwnProperty"] = "a";
            data["isPrototypeOf"] = "b";
            data["propertyIsEnumerable"] = "c";
            data["title"] = "Title";
            data["name"] = "Name";
            data["constructor"] = "not a function";

            expect(getValue(data, "title")).toEqual("Title");
            expect(getValue(data, "name")).toEqual("Name");
            expect(getValue(data, "hasOwnProperty")).toEqual("a");
            expect(getValue(data, "constructor")).toEqual("not a function");
        });

        it("should handle edge cases", () => {
            // strange cases that are currently permitted but make little sense
            expect(getValue(["A", "B", "C"], "1")).toEqual("B");
            expect(getValue(["A", ["a", "b", "c"], "C"], "1.2")).toEqual("c");

            expect(getValue("test", "key")).not.toBeDefined();

            // length property on arrays — regression guard for #1609
            expect(getValue([1, 2, 3], "length")).toEqual(3);
            expect(getValue([], "length")).toEqual(0);
            expect(getValue({ matches: ["a", "b", "c"] }, "matches.length")).toEqual(3);

            // malformed numeric keys are rejected (parseInt-leading-digits loophole)
            expect(getValue([1, 2, 3], "1x")).not.toBeDefined();
            expect(getValue([1, 2, 3], "1.5")).not.toBeDefined();
            expect(getValue([1, 2, 3], "-1")).not.toBeDefined();

            // tight contract: other array properties are NOT exposed via getValue
            expect(getValue([1, 2, 3], "constructor")).not.toBeDefined();
            expect(getValue([1, 2, 3], "toString")).not.toBeDefined();
            expect(getValue([1, 2, 3], "push")).not.toBeDefined();

            // length is terminal — chaining past it returns undefined
            expect(getValue([1, 2, 3], "length.foo")).not.toBeDefined();
        });

        it("should not lose a flat sibling key shadowed by a same-prefix nested object (issue #1561)", () => {
            /* Simulates the structure produced by set('a.b.key1', ...) on flat, dot-containing keys. */
            const target = insertValue({ "a.b.key1": "v1", "a.b.key2": "v2" }, "a.b.key1", "newV1");

            expect(getValue(target, "a.b.key1")).toEqual("newV1");
            expect(getValue(target, "a.b.key2")).toEqual("v2");
        });
    });

    describe("isDict()", () => {
        it("should accept objects as dictionaries", () => {
            expect(isDict({ a: "b" })).toEqual(true);
            expect(isDict({})).toEqual(true);

            expect(isDict(null)).toEqual(false);
            expect(isDict([])).toEqual(false);
            expect(isDict(123)).toEqual(false);
            expect(isDict("asd")).toEqual(false);
        });
    });

    describe("isArray()", () => {
        it("should accept objects as dictionaries", () => {
            expect(isArray([1, 2, 3])).toEqual(true);
            expect(isArray(["a", "b", "c"])).toEqual(true);
            expect(isArray([])).toEqual(true);

            expect(isArray(null)).toEqual(false);
            expect(isArray({})).toEqual(false);
            expect(isArray({ a: 123 })).toEqual(false);
            expect(isArray(123)).toEqual(false);
            expect(isArray("asd")).toEqual(false);
        });
    });

    describe("isDefinedAndNotNull()", () => {
        it("should return true for defined and non-null values", () => {
            expect(isDefinedAndNotNull(0)).toEqual(true);
            expect(isDefinedAndNotNull("")).toEqual(true);
            expect(isDefinedAndNotNull(false)).toEqual(true);
            expect(isDefinedAndNotNull([])).toEqual(true);
            expect(isDefinedAndNotNull({})).toEqual(true);
            expect(isDefinedAndNotNull("test")).toEqual(true);
            expect(isDefinedAndNotNull(123)).toEqual(true);
        });

        it("should return false for null or undefined values", () => {
            expect(isDefinedAndNotNull(null)).toEqual(false);
            expect(isDefinedAndNotNull(undefined)).toEqual(false);
        });
    });

    describe("isDefined()", () => {
        it("should return true for defined values including null", () => {
            expect(isDefined(0)).toEqual(true);
            expect(isDefined("")).toEqual(true);
            expect(isDefined(false)).toEqual(true);
            expect(isDefined([])).toEqual(true);
            expect(isDefined({})).toEqual(true);
            expect(isDefined("test")).toEqual(true);
            expect(isDefined(123)).toEqual(true);
            expect(isDefined(null)).toEqual(true);
        });

        it("should return false for undefined values", () => {
            expect(isDefined(undefined)).toEqual(false);
        });
    });

    describe("isObject()", () => {
        it("should return true for objects", () => {
            expect(isObject({})).toEqual(true);
            expect(isObject({ a: 1 })).toEqual(true);
            expect(isObject([])).toEqual(true);
            expect(isObject([1, 2, 3])).toEqual(true);
        });

        it("should return false for non-objects", () => {
            expect(isObject(null)).toEqual(false);
            expect(isObject(undefined)).toEqual(false);
            expect(isObject("string")).toEqual(false);
            expect(isObject(123)).toEqual(false);
            expect(isObject(true)).toEqual(false);
            expect(isObject(false)).toEqual(false);
        });
    });

    describe("isString()", () => {
        it("should return true for strings", () => {
            expect(isString("")).toEqual(true);
            expect(isString("test")).toEqual(true);
            expect(isString("123")).toEqual(true);
        });

        it("should return false for non-strings", () => {
            expect(isString(123)).toEqual(false);
            expect(isString(true)).toEqual(false);
            expect(isString(false)).toEqual(false);
            expect(isString(null)).toEqual(false);
            expect(isString(undefined)).toEqual(false);
            expect(isString({})).toEqual(false);
            expect(isString([])).toEqual(false);
        });
    });

    describe("isFunction()", () => {
        it("should return true for functions", () => {
            expect(isFunction(() => "test")).toEqual(true);
            expect(
                isFunction(function () {
                    return "test";
                }),
            ).toEqual(true);
            expect(isFunction(Array.isArray)).toEqual(true);
            expect(isFunction(console.log)).toEqual(true);
        });

        it("should return false for non-functions", () => {
            expect(isFunction("string")).toEqual(false);
            expect(isFunction(123)).toEqual(false);
            expect(isFunction(true)).toEqual(false);
            expect(isFunction(null)).toEqual(false);
            expect(isFunction(undefined)).toEqual(false);
            expect(isFunction({})).toEqual(false);
            expect(isFunction([])).toEqual(false);
        });
    });

    describe("insertValue()", () => {
        it("should insert values using dot notation without modifying original", () => {
            const target = { a: { b: "existing" } };
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = insertValue(target, "a.c", "new") as any;

            expect(result.a.b).toEqual("existing");
            expect(result.a.c).toEqual("new");
            expect(target).toEqual({ a: { b: "existing" } }); // Original unchanged
        });

        it("should handle deep nesting", () => {
            const target = {};
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = insertValue(target, "a.b.c.d", "value") as any;

            expect(result.a.b.c.d).toEqual("value");
            expect(target).toEqual({}); // Original unchanged
        });

        it("should merge with existing nested objects", () => {
            const target = { a: { b: { x: 1 } } };
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = insertValue(target, "a.b.y", 2) as any;

            expect(result.a.b.x).toEqual(1);
            expect(result.a.b.y).toEqual(2);
            expect(target).toEqual({ a: { b: { x: 1 } } }); // Original unchanged
        });

        it("should handle single key", () => {
            const target = { existing: "value" };
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = insertValue(target, "new", "newValue") as any;

            expect(result.existing).toEqual("value");
            expect(result.new).toEqual("newValue");
            expect(target).toEqual({ existing: "value" }); // Original unchanged
        });

        it("should overwrite existing values", () => {
            const target = { a: { b: "old" } };
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = insertValue(target, "a.b", "new") as any;

            expect(result.a.b).toEqual("new");
            expect(target).toEqual({ a: { b: "old" } }); // Original unchanged
        });
    });
});
