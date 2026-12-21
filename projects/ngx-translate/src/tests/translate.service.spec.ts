import {
    Component,
    EnvironmentInjector,
    Injectable,
    Injector,
    computed,
    inject,
    signal,
} from "@angular/core";
import { fakeAsync, TestBed, tick } from "@angular/core/testing";
import { defer, EMPTY, Observable, of, throwError, timer, zip } from "rxjs";
import { first, map, take, toArray } from "rxjs/operators";
import {
    InterpolatableTranslationObject,
    InterpolatableTranslation,
    InterpolationParameters,
    InterpolationContext,
    InterpolateFunction,
    LangChangeEvent,
    provideChildTranslateService,
    provideTranslateCompiler,
    provideTranslateLoader,
    provideTranslateParser,
    provideTranslateService,
    TranslateCompiler,
    TranslateDefaultParser,
    TranslateLoader,
    TranslateParser,
    TranslatePipe,
    TranslateService,
    TranslateStore,
    Translation,
    TranslationChangeEvent,
    TranslationLookupResult,
    TranslationObject,
} from "../public-api";
import { provideTestableTranslateService, TestableTranslateService } from "./test-helpers";

let translations: TranslationObject = { TEST: "This is a test" };

interface FakeNavigator {
    languages?: string[];
    language?: string;
    browserLanguage?: string;
    userLanguage?: string;
}

class FakeLoader implements TranslateLoader {
    getTranslation(): Observable<TranslationObject> {
        return of(translations);
    }
}

export interface User {
    firstName: string;
    lastName?: string;
}

describe("TranslateService (Delayed loading)", () => {
    let translate: TestableTranslateService;

    class DelayedLoader implements TranslateLoader {
        getTranslation(lang: string): Observable<TranslationObject> {
            if (lang === "delay-10") {
                return timer(10).pipe(map(() => ({ x: "delay 10" })));
            } else if (lang === "delay-20") {
                return timer(20).pipe(map(() => ({ x: "delay 20" })));
            } else if (lang === "delay-0") {
                return of({ x: "no delay" });
            } else {
                throw new Error(`Unknown language: ${lang}`);
            }
        }
    }

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTestableTranslateService({ loader: provideTranslateLoader(DelayedLoader) }),
            ],
        });
        translate = TestBed.inject(TranslateService) as TestableTranslateService;
    });

    it("currentLang should be the language, on which use() was called last - in order", fakeAsync(() => {
        const completionOrder: string[] = [];

        translate.use("delay-0").subscribe(() => completionOrder.push("delay-0"));
        expect(translate.getCurrentLang()).toEqual("delay-0");

        translate.use("delay-10").subscribe(() => completionOrder.push("delay-10"));
        expect(translate.getCurrentLang()).toEqual("delay-0"); // stays until loaded

        translate.use("delay-20").subscribe(() => completionOrder.push("delay-20"));
        expect(translate.getCurrentLang()).toEqual("delay-0"); // stays until loaded

        tick(50);

        expect(completionOrder).toEqual(["delay-0", "delay-10", "delay-20"]);

        expect(translate.getCurrentLang()).toEqual("delay-20");
    }));

    it("currentLang should be the language, on which use() was called last - reverse order", fakeAsync(() => {
        const completionOrder: string[] = [];

        expect(translate.getCurrentLang()).toBeNull();

        translate.use("delay-20").subscribe(() => completionOrder.push("delay-20"));
        expect(translate.getCurrentLang()).toEqual("delay-20");

        translate.use("delay-10").subscribe(() => completionOrder.push("delay-10"));
        expect(translate.getCurrentLang()).toEqual("delay-20"); // stays until completed

        translate.use("delay-0").subscribe(() => completionOrder.push("delay-0"));
        expect(translate.getCurrentLang()).toEqual("delay-0"); // this one completes immediately

        tick(50);

        expect(completionOrder).toEqual(["delay-0", "delay-10", "delay-20"]);

        expect(translate.getCurrentLang()).toEqual("delay-0");
    }));
});

describe("TranslateService get() during in-flight loading", () => {
    let translate: TranslateService;

    class DelayedLoader implements TranslateLoader {
        getTranslation(lang: string): Observable<TranslationObject> {
            if (lang === "en") {
                return timer(10).pipe(map(() => ({ HELLO: "Hello" })));
            } else if (lang === "fr") {
                return timer(20).pipe(map(() => ({ HELLO: "Bonjour" })));
            }
            return of({});
        }
    }

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(DelayedLoader) })],
        });
        translate = TestBed.inject(TranslateService);
    });

    it("should not throw when get() is called during rapid use() switches", fakeAsync(() => {
        translate.use("en");
        tick(10);

        // Now en is loaded and current. Start loading fr.
        translate.use("fr");
        // At this point: lastUseLanguage="fr", getCurrentLang()="en"
        // loadingTranslations["fr"] exists, loadingTranslations["en"] does not

        // This should not throw — the bug was accessing loadingTranslations[getCurrentLang()]
        // which would be loadingTranslations["en"] = undefined → .pipe is not a function
        expect(() => {
            translate.get("HELLO").subscribe();
        }).not.toThrow();

        tick(20);
    }));

    it("should resolve to the correct translation after rapid use() switches", fakeAsync(() => {
        translate.use("en");
        tick(10);

        translate.use("fr");

        let result: Translation = "";
        translate.get("HELLO").subscribe((val) => (result = val));

        tick(20);

        expect(result).toEqual("Bonjour");
    }));

    it("get(_,_,lang) with an explicit lang should not block on an unrelated in-flight use() load", fakeAsync(() => {
        // Pre-load "de" synchronously so it's in the store before any in-flight load starts
        translate.setTranslation("de", { HELLO: "Hallo" });

        // Start loading "en" — this keeps loadingTranslations["en"] open for 10 ms
        translate.use("en");
        // lastUseLanguage is now "en", and "en" is still loading

        let result: Translation | undefined;
        // Requesting "de" explicitly should resolve immediately without waiting for "en"
        translate.get("HELLO", undefined, "de").subscribe((val) => (result = val));

        // Without the fix: result would still be undefined here because the gate
        // would block on the "en" load. With the fix: resolved synchronously.
        expect(result).toEqual("Hallo");

        // Clean up the in-flight "en" load
        tick(10);
    }));

    it("get() without explicit lang still waits on in-flight lastUseLanguage load", fakeAsync(() => {
        // Start loading "en" — keeps loadingTranslations["en"] open for 10 ms
        translate.use("en");

        let result: Translation | undefined;
        translate.get("HELLO").subscribe((val) => (result = val));

        // Should not have resolved yet — still waiting on the "en" load
        expect(result).toBeUndefined();

        tick(10);

        // Now the "en" load completed → get() resolves
        expect(result).toEqual("Hello");
    }));
});

describe("TranslateService interpolation context", () => {
    let translate: TranslateService;
    let parser: ContextCapturingParser;

    @Injectable()
    class ContextCapturingParser extends TranslateDefaultParser {
        readonly contexts: (InterpolationContext | undefined)[] = [];

        public override interpolate(
            expr: InterpolateFunction | string,
            params?: InterpolationParameters,
            context?: InterpolationContext,
        ): string | undefined {
            this.contexts.push(context);
            return super.interpolate(expr, params, context);
        }
    }

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService({
                    parser: provideTranslateParser(ContextCapturingParser),
                }),
            ],
        });
        translate = TestBed.inject(TranslateService);
        parser = TestBed.inject(TranslateParser) as ContextCapturingParser;
    });

    it("passes the current language and key to the parser", () => {
        translate.setTranslation("de", { TEST: "Hallo {{ name }}" });
        translate.use("de");
        const lookup = spyOn(
            TestBed.inject(TranslateStore),
            "getTranslationValue",
        ).and.callThrough();

        expect(translate.instant("TEST", { name: "Ada" })).toEqual("Hallo Ada");
        expect(parser.contexts.at(-1)).toEqual({ key: "TEST", lang: "de" });
        expect(lookup.calls.allArgs()).toEqual([["de", "TEST"]]);
    });

    it("passes the fallback language when fallback supplied the translation", () => {
        translate.setTranslation("de", {});
        translate.setTranslation("en", { TEST: "Hello {{ name }}" });
        translate.setFallbackLang("en");
        translate.use("de");
        const lookup = spyOn(
            TestBed.inject(TranslateStore),
            "getTranslationValue",
        ).and.callThrough();

        expect(translate.instant("TEST", { name: "Ada" })).toEqual("Hello Ada");
        expect(parser.contexts.at(-1)).toEqual({ key: "TEST", lang: "en" });
        expect(lookup.calls.allArgs()).toEqual([
            ["de", "TEST"],
            ["en", "TEST"],
        ]);
    });

    it("passes an explicitly requested language to the parser", () => {
        translate.setTranslation("de", { TEST: "Hallo {{ name }}" });
        translate.setTranslation("en", { TEST: "Hello {{ name }}" });
        translate.use("de");
        const lookup = spyOn(
            TestBed.inject(TranslateStore),
            "getTranslationValue",
        ).and.callThrough();

        expect(translate.instant("TEST", { name: "Ada" }, "en")).toEqual("Hello Ada");
        expect(parser.contexts.at(-1)).toEqual({ key: "TEST", lang: "en" });
        expect(lookup.calls.allArgs()).toEqual([["en", "TEST"]]);
    });

    it("passes the language supplied by a parent service", () => {
        translate.setTranslation("de", {});
        translate.setTranslation("en", { TEST: "Hello {{ name }}" });
        translate.setFallbackLang("en");
        translate.use("de");
        const injector = Injector.create({
            providers: [
                provideChildTranslateService({
                    parser: { provide: TranslateParser, useValue: parser },
                }),
            ],
            parent: TestBed.inject(Injector),
        });

        try {
            const child = injector.get(TranslateService);
            expect(child.instant("TEST", { name: "Ada" })).toEqual("Hello Ada");
            expect(parser.contexts.at(-1)).toEqual({ key: "TEST", lang: "en" });
        } finally {
            // Angular <20 types Injector.create() as Injector, without destroy().
            (injector as EnvironmentInjector).destroy();
        }
    });

    it("does not repeat store lookups through connected children and an ordered fallback chain", () => {
        translate.setTranslation("de", {});
        translate.setTranslation("fr", {});
        translate.setTranslation("en", { TEST: "Hello {{ name }}" });
        translate.setFallbackLangs(["fr", "en"]);
        translate.use("de");
        const childInjector = Injector.create({
            providers: [provideChildTranslateService()],
            parent: TestBed.inject(Injector),
        });
        const grandchildInjector = Injector.create({
            providers: [
                provideChildTranslateService({
                    parser: { provide: TranslateParser, useValue: parser },
                }),
            ],
            parent: childInjector,
        });

        try {
            const grandchild = grandchildInjector.get(TranslateService);
            const lookups = [
                grandchildInjector.get(TranslateStore),
                childInjector.get(TranslateStore),
                TestBed.inject(TranslateStore),
            ].map((store) => spyOn(store, "getTranslationValue").and.callThrough());

            for (const lang of [undefined, "en"]) {
                lookups.forEach((lookup) => lookup.calls.reset());

                expect(grandchild.instant("TEST", { name: "Ada" }, lang)).toEqual("Hello Ada");
                expect(parser.contexts.at(-1)).toEqual({ key: "TEST", lang: "en" });
                for (const lookup of lookups) {
                    expect(lookup.calls.allArgs()).toEqual(
                        lang
                            ? [["en", "TEST"]]
                            : [
                                  ["de", "TEST"],
                                  ["fr", "TEST"],
                                  ["en", "TEST"],
                              ],
                    );
                }
            }
        } finally {
            (grandchildInjector as EnvironmentInjector).destroy();
            (childInjector as EnvironmentInjector).destroy();
        }
    });
});

describe("TranslateService legacy lookup overrides", () => {
    @Injectable()
    class CustomTranslateService extends TranslateService {
        readonly lookups: string[] = [];

        protected override getTextToInterpolate(
            key: string,
            lang?: string,
        ): InterpolatableTranslation | undefined {
            this.lookups.push(key);
            if (key === "CUSTOM") {
                return "Custom {{ name }}";
            }
            if (key === "HIDDEN") {
                return undefined;
            }
            if (key === "NULL") {
                return null;
            }
            if (key === "EMPTY") {
                return "";
            }
            if (key === "BRITISH") {
                return super.getTextToInterpolate(key, "en-GB");
            }
            return super.getTextToInterpolate(key, lang);
        }
    }

    let translate: CustomTranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService(),
                { provide: TranslateService, useClass: CustomTranslateService },
            ],
        });
        translate = TestBed.inject(TranslateService) as CustomTranslateService;
        translate.setTranslation("en", { HIDDEN: "Hidden", TEST: "Hello {{ name }}" });
        translate.use("en");
    });

    it("uses custom lookup values consistently for existence checks, instant() and get()", () => {
        expect(translate.hasTranslationKey("CUSTOM")).toBeTrue();
        expect(translate.instant("CUSTOM", { name: "Ada" })).toEqual("Custom Ada");
        translate.get("CUSTOM", { name: "Ada" }).subscribe((value) => {
            expect(value).toEqual("Custom Ada");
        });
        expect(translate.instant("CUSTOM", { name: "Ada" }, "en")).toEqual("Custom Ada");
    });

    it("does not replace missing override results with store values", () => {
        expect(translate.hasTranslationKey("HIDDEN")).toBeFalse();
        expect(translate.instant("HIDDEN")).toEqual("HIDDEN");
    });

    it("does not replace null override results with store or fallback values", () => {
        translate.setTranslation("en", { NULL: "Stored value" }, true);
        translate.setTranslation("de", { NULL: "Fallback value" });
        translate.setFallbackLang("de");

        expect(translate.hasTranslationKey("NULL")).toBeFalse();
        expect(translate.instant("NULL")).toEqual("NULL");
    });

    it("preserves empty override results", () => {
        translate.setTranslation("en", { EMPTY: "Stored value" }, true);

        expect(translate.hasTranslationKey("EMPTY")).toBeTrue();
        expect(translate.instant("EMPTY")).toEqual("");
    });

    it("keeps legacy values without inventing language context", () => {
        const interpolate = spyOn(TestBed.inject(TranslateParser), "interpolate").and.callThrough();
        translate.setTranslation("en", { CUSTOM: "Stored value" }, true);

        expect(translate.instant("CUSTOM", { name: "Ada" })).toEqual("Custom Ada");
        expect(interpolate).toHaveBeenCalledWith(
            "Custom {{ name }}",
            { name: "Ada" },
            { key: "CUSTOM" },
        );

        expect(translate.instant("CUSTOM", { name: "Ada" }, "en")).toEqual("Custom Ada");
        expect(interpolate).toHaveBeenCalledWith(
            "Custom {{ name }}",
            { name: "Ada" },
            { key: "CUSTOM" },
        );
    });

    it("supports overrides that delegate to the default lookup", () => {
        expect(translate.instant("TEST", { name: "Ada" })).toEqual("Hello Ada");
        expect(translate.instant("MISSING")).toEqual("MISSING");
    });

    it("does not infer a legacy override's language from identical translation text", () => {
        translate.setTranslation("en-US", { BRITISH: "{{ date }}" });
        translate.setTranslation("en-GB", { BRITISH: "{{ date }}" });
        translate.use("en-US");
        const childInjector = Injector.create({
            providers: [provideChildTranslateService()],
            parent: TestBed.inject(Injector),
        });

        try {
            for (const injector of [TestBed.inject(Injector), childInjector]) {
                const service = injector.get(TranslateService);
                const interpolate = spyOn(
                    injector.get(TranslateParser),
                    "interpolate",
                ).and.callThrough();
                for (const lang of [undefined, "en-US"]) {
                    expect(service.instant("BRITISH", { date: "example" }, lang)).toEqual(
                        "example",
                    );
                    expect(interpolate.calls.mostRecent().args).toEqual([
                        "{{ date }}",
                        { date: "example" },
                        { key: "BRITISH" },
                    ]);
                }
            }
        } finally {
            (childInjector as EnvironmentInjector).destroy();
        }
    });

    it("leaves language unknown when a legacy override does not forward context", () => {
        const interpolate = spyOn(TestBed.inject(TranslateParser), "interpolate").and.callThrough();
        translate.setTranslation("de", {});
        translate.setFallbackLang("en");
        translate.use("de");
        const lookup = spyOn(
            TestBed.inject(TranslateStore),
            "getTranslationValue",
        ).and.callThrough();

        expect(translate.instant("TEST", { name: "Ada" })).toEqual("Hello Ada");
        expect(interpolate).toHaveBeenCalledWith(
            "Hello {{ name }}",
            { name: "Ada" },
            { key: "TEST" },
        );
        expect(lookup.calls.allArgs()).toEqual([
            ["de", "TEST"],
            ["en", "TEST"],
        ]);
    });

    it("honors parent lookup overrides from connected children but not isolated services", () => {
        const childInjector = Injector.create({
            providers: [provideChildTranslateService()],
            parent: TestBed.inject(Injector),
        });
        const isolatedInjector = Injector.create({
            providers: [provideTranslateService()],
            parent: TestBed.inject(Injector),
        });

        try {
            const child = childInjector.get(TranslateService);
            expect(child.hasTranslationKey("CUSTOM")).toBeTrue();
            expect(child.instant("CUSTOM", { name: "Ada" })).toEqual("Custom Ada");
            expect(child.instant("CUSTOM", { name: "Ada" }, "en")).toEqual("Custom Ada");
            expect(child.hasTranslationKey("HIDDEN")).toBeFalse();
            expect(child.instant("HIDDEN")).toEqual("HIDDEN");
            expect(isolatedInjector.get(TranslateService).instant("CUSTOM")).toEqual("CUSTOM");
        } finally {
            (childInjector as EnvironmentInjector).destroy();
            (isolatedInjector as EnvironmentInjector).destroy();
        }
    });

    it("calls each hook once when resolving through multiple delegating overrides", () => {
        translate.setTranslation("de", {});
        translate.setFallbackLang("en");
        translate.use("de");
        const childInjector = Injector.create({
            providers: [
                provideChildTranslateService(),
                { provide: TranslateService, useClass: CustomTranslateService },
            ],
            parent: TestBed.inject(Injector),
        });
        const grandchildInjector = Injector.create({
            providers: [
                provideChildTranslateService(),
                { provide: TranslateService, useClass: CustomTranslateService },
            ],
            parent: childInjector,
        });

        try {
            const child = childInjector.get(TranslateService) as CustomTranslateService;
            const grandchild = grandchildInjector.get(TranslateService) as CustomTranslateService;
            const interpolate = spyOn(
                grandchildInjector.get(TranslateParser),
                "interpolate",
            ).and.callThrough();

            for (const lang of [undefined, "en"]) {
                translate.lookups.length = 0;
                child.lookups.length = 0;
                grandchild.lookups.length = 0;

                expect(grandchild.instant("TEST", { name: "Ada" }, lang)).toEqual("Hello Ada");
                expect(translate.lookups).toEqual(["TEST"]);
                expect(child.lookups).toEqual(["TEST"]);
                expect(grandchild.lookups).toEqual(["TEST"]);
                expect(interpolate).toHaveBeenCalledWith(
                    "Hello {{ name }}",
                    { name: "Ada" },
                    { key: "TEST" },
                );
            }
        } finally {
            (grandchildInjector as EnvironmentInjector).destroy();
            (childInjector as EnvironmentInjector).destroy();
        }
    });
});

describe("TranslateService lookup context callbacks", () => {
    @Injectable()
    class ContextAwareTranslateService extends TranslateService {
        protected override getTextToInterpolate(
            key: string,
            lang?: string,
            onLookup?: (lookup: {
                translation: InterpolatableTranslation;
                context: InterpolationContext;
            }) => void,
        ): InterpolatableTranslation | undefined {
            if (key === "CUSTOM") {
                const translation = "Custom {{ name }}";
                onLookup?.({ translation, context: { key, lang: "fr" } });
                return translation;
            }
            if (key === "BRITISH") {
                return super.getTextToInterpolate(key, "en-GB", onLookup);
            }
            if (key === "ALIAS") {
                return super.getTextToInterpolate("INNER", lang, onLookup);
            }

            const translation = super.getTextToInterpolate(key, lang, onLookup);
            if (key === "REPLACED") {
                return "Custom {{ name }}";
            }
            if (key === "HIDDEN") {
                return undefined;
            }
            if (key === "NULL") {
                return null;
            }
            if (key === "OUTER") {
                this.instant("INNER");
            }
            return translation;
        }
    }

    let translate: TranslateService;
    let lookup: jasmine.Spy<TranslateStore["getTranslationValue"]>;
    let interpolate: jasmine.Spy<TranslateParser["interpolate"]>;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService(),
                { provide: TranslateService, useClass: ContextAwareTranslateService },
            ],
        });
        translate = TestBed.inject(TranslateService);
        translate.setTranslation("de", {
            TEST: "Hallo {{ name }}",
            REPLACED: "Stored value",
            HIDDEN: "Stored value",
            NULL: "Stored value",
            OUTER: "Outer value",
        });
        translate.setTranslation("en", { INNER: "Inner value" });
        translate.setFallbackLang("en");
        translate.use("de");
        lookup = spyOn(TestBed.inject(TranslateStore), "getTranslationValue").and.callThrough();
        interpolate = spyOn(TestBed.inject(TranslateParser), "interpolate").and.callThrough();
    });

    it("reuses reported context when an override forwards the callback", () => {
        expect(translate.instant("TEST", { name: "Ada" })).toEqual("Hallo Ada");
        expect(lookup.calls.allArgs()).toEqual([["de", "TEST"]]);
        expect(interpolate).toHaveBeenCalledWith(
            "Hallo {{ name }}",
            { name: "Ada" },
            { key: "TEST", lang: "de" },
        );
    });

    it("uses reported language even when another language has identical text", () => {
        translate.setTranslation("en-US", { BRITISH: "{{ date }}" });
        translate.setTranslation("en-GB", { BRITISH: "{{ date }}" });
        translate.use("en-US");
        lookup.calls.reset();

        expect(translate.instant("BRITISH", { date: "example" }, "en-US")).toEqual("example");
        expect(lookup.calls.allArgs()).toEqual([["en-GB", "BRITISH"]]);
        expect(interpolate.calls.mostRecent().args).toEqual([
            "{{ date }}",
            { date: "example" },
            { key: "BRITISH", lang: "en-GB" },
        ]);
    });

    it("preserves fallback context without repeating lookups in a forwarding override", () => {
        expect(translate.instant("INNER")).toEqual("Inner value");
        expect(lookup.calls.allArgs()).toEqual([
            ["de", "INNER"],
            ["en", "INNER"],
        ]);
        expect(interpolate).toHaveBeenCalledWith("Inner value", undefined, {
            key: "INNER",
            lang: "en",
        });
    });

    it("passes the requested key when an override redirects to a reported store hit", () => {
        expect(translate.instant("ALIAS")).toEqual("Inner value");
        expect(interpolate).toHaveBeenCalledWith("Inner value", undefined, {
            key: "ALIAS",
            lang: "en",
        });
    });

    it("accepts reported context from a custom source without looking in the store", () => {
        expect(translate.instant("CUSTOM", { name: "Ada" })).toEqual("Custom Ada");
        expect(lookup).not.toHaveBeenCalled();
        expect(interpolate).toHaveBeenCalledWith(
            "Custom {{ name }}",
            { name: "Ada" },
            { key: "CUSTOM", lang: "fr" },
        );
    });

    it("does not reuse reported context when the override replaces the translation", () => {
        expect(translate.instant("REPLACED", { name: "Ada" })).toEqual("Custom Ada");
        expect(lookup.calls.allArgs()).toEqual([["de", "REPLACED"]]);
        expect(interpolate).toHaveBeenCalledWith(
            "Custom {{ name }}",
            { name: "Ada" },
            { key: "REPLACED" },
        );
    });

    it("keeps missing override results authoritative even after a lookup was reported", () => {
        expect(translate.instant("HIDDEN")).toEqual("HIDDEN");
        expect(translate.instant("NULL")).toEqual("NULL");
        expect(translate.hasTranslationKey("HIDDEN")).toBeFalse();
        expect(translate.hasTranslationKey("NULL")).toBeFalse();
        expect(interpolate).not.toHaveBeenCalled();
    });

    it("keeps reported context local when an override performs a nested lookup", () => {
        expect(translate.instant("OUTER")).toEqual("Outer value");
        expect(lookup.calls.allArgs()).toEqual([
            ["de", "OUTER"],
            ["de", "INNER"],
            ["en", "INNER"],
        ]);
        expect(interpolate.calls.allArgs()).toEqual([
            ["Inner value", undefined, { key: "INNER", lang: "en" }],
            ["Outer value", undefined, { key: "OUTER", lang: "de" }],
        ]);
    });
});

describe("TranslateService legacy parent lookups", () => {
    /** Legacy override that answers SOURCE without reporting lookup context. */
    @Injectable()
    class SilentParentTranslateService extends TranslateService {
        readonly receivedCallback: boolean[] = [];

        protected override getTextToInterpolate(
            key: string,
            lang?: string,
            onLookup?: (lookup: TranslationLookupResult) => void,
        ): InterpolatableTranslation | undefined {
            this.receivedCallback.push(onLookup !== undefined);
            if (key === "SOURCE") {
                return "OK";
            }
            if (key === "REPORTED") {
                onLookup?.({ translation: "OK", context: { key } });
                return "OK";
            }
            return super.getTextToInterpolate(key, lang, onLookup);
        }
    }

    @Injectable()
    class LegacyRedirectingTranslateService extends TranslateService {
        protected override getTextToInterpolate(
            key: string,
            lang?: string,
            onLookup?: (lookup: TranslationLookupResult) => void,
        ): InterpolatableTranslation | undefined {
            return super.getTextToInterpolate(key === "ALIAS" ? "SOURCE" : key, lang, onLookup);
        }
    }

    /** Legacy override that does not forward the lookup callback. */
    @Injectable()
    class NonForwardingTranslateService extends TranslateService {
        protected override getTextToInterpolate(
            key: string,
            lang?: string,
        ): InterpolatableTranslation | undefined {
            return super.getTextToInterpolate(key, lang);
        }
    }

    @Injectable()
    class RedirectingTranslateService extends TranslateService {
        protected override lookupTranslation(
            key: string,
            lang?: string,
        ): TranslationLookupResult | undefined {
            if (key === "COPY") {
                const result = super.lookupTranslation("SOURCE", lang);
                return result && { ...result };
            }
            return super.lookupTranslation(key === "ALIAS" ? "SOURCE" : key, lang);
        }
    }

    @Injectable()
    class EnglishOnlyChild extends TranslateService {
        protected override lookupTranslation(
            key: string,
            lang?: string,
        ): TranslationLookupResult | undefined {
            const result = super.lookupTranslation(key, lang);
            return result?.context.lang === "en" ? result : undefined;
        }
    }

    @Injectable()
    class LegacyEnglishChild extends TranslateService {
        protected override getTextToInterpolate(
            key: string,
            lang?: string,
            onLookup?: (lookup: TranslationLookupResult) => void,
        ): InterpolatableTranslation | undefined {
            let reported: TranslationLookupResult | undefined;
            const translation = super.getTextToInterpolate(key, lang, (hit) => {
                reported = hit;
            });
            if (translation === undefined || (reported && reported.context.lang !== "en")) {
                return undefined;
            }
            onLookup?.(reported ?? { translation, context: { key, lang: "en" } });
            return translation;
        }
    }

    let parent: SilentParentTranslateService;
    let childInjector: EnvironmentInjector | undefined;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService(),
                { provide: TranslateService, useClass: SilentParentTranslateService },
            ],
        });
        parent = TestBed.inject(TranslateService) as SilentParentTranslateService;
        parent.setTranslation("en", {});
        parent.use("en");
    });

    afterEach(() => {
        childInjector?.destroy();
        childInjector = undefined;
    });

    function createChild(serviceClass?: typeof TranslateService): TranslateService {
        // Angular <20 types Injector.create() as Injector, without destroy().
        childInjector = Injector.create({
            providers: [
                provideChildTranslateService(),
                ...(serviceClass ? [{ provide: TranslateService, useClass: serviceClass }] : []),
            ],
            parent: TestBed.inject(Injector),
        }) as EnvironmentInjector;
        return childInjector.get(TranslateService);
    }

    for (const [name, serviceClass] of [
        ["legacy getTextToInterpolate", LegacyRedirectingTranslateService],
        ["lookupTranslation", RedirectingTranslateService],
    ] as const) {
        it(`passes the requested key when a ${name} child redirects to a silent legacy parent`, () => {
            const child = createChild(serviceClass);
            const interpolate = spyOn(
                childInjector!.get(TranslateParser),
                "interpolate",
            ).and.callThrough();

            expect(child.instant("ALIAS")).toEqual("OK");
            expect(interpolate).toHaveBeenCalledWith("OK", undefined, { key: "ALIAS" });
        });
    }

    for (const service of [EnglishOnlyChild, LegacyEnglishChild]) {
        it(`preserves parent context for ${service.name} during existence checks`, () => {
            parent.setTranslation("en", { TEST: "Hello" });
            parent.setTranslation("de", { TEST: "Hallo" });
            const child = createChild(service);

            expect(child.instant("TEST")).toBe("Hello");
            expect(child.hasTranslationKey("TEST")).toBeTrue();
            expect(child.hasTranslationKey("TEST", "de")).toBeFalse();
            expect(parent.receivedCallback).toEqual([true, true, true]);
        });
    }

    it("lets a legacy child supply context when the parent reports none", () => {
        const child = createChild(LegacyEnglishChild);
        const interpolate = spyOn(
            childInjector!.get(TranslateParser),
            "interpolate",
        ).and.callThrough();

        expect(child.instant("SOURCE")).toBe("OK");
        expect(interpolate).toHaveBeenCalledWith("OK", undefined, { key: "SOURCE", lang: "en" });
    });

    it("preserves silent and explicit reports across a structured intermediary", () => {
        createChild(RedirectingTranslateService);
        const grandchild = Injector.create({
            parent: childInjector,
            providers: [
                provideChildTranslateService(),
                { provide: TranslateService, useClass: LegacyEnglishChild },
            ],
        }) as EnvironmentInjector;

        try {
            const service = grandchild.get(TranslateService);
            expect(service.instant("SOURCE")).toBe("OK");
            expect(service.instant("ALIAS")).toBe("OK");
            expect(service.hasTranslationKey("ALIAS")).toBeTrue();
            expect(service.instant("COPY")).toBe("OK");
            expect(service.hasTranslationKey("COPY")).toBeTrue();
            expect(service.hasTranslationKey("REPORTED")).toBeFalse();
        } finally {
            grandchild.destroy();
        }
    });

    it("does not pass a lookup callback to a legacy override from hasTranslationKey()", () => {
        expect(parent.hasTranslationKey("SOURCE")).toBeTrue();
        expect(parent.hasTranslationKey("MISSING")).toBeFalse();
        expect(createChild().hasTranslationKey("SOURCE")).toBeTrue();
        expect(parent.receivedCallback).toEqual([false, false, false]);
    });

    it("still passes a lookup callback to a legacy override from instant()", () => {
        expect(parent.instant("SOURCE")).toEqual("OK");
        expect(createChild().instant("SOURCE")).toEqual("OK");
        expect(parent.receivedCallback).toEqual([true, true]);
    });

    it("does not pass a lookup callback to a legacy parent when the child omitted it", () => {
        expect(createChild(NonForwardingTranslateService).instant("SOURCE")).toEqual("OK");
        expect(parent.receivedCallback).toEqual([false]);
    });
});

describe("TranslateService lookupTranslation overrides", () => {
    @Injectable()
    class StructuredLookupTranslateService extends TranslateService {
        protected override lookupTranslation(
            key: string,
            lang?: string,
        ): TranslationLookupResult | undefined {
            if (key === "SAME_TEXT") {
                // Same text exists in "de", but the value is taken from "en".
                const translation = this.store.getTranslationValue("en", key);
                return translation === undefined
                    ? undefined
                    : { translation, context: { key, lang: "en" } };
            }
            if (key === "HIDDEN") {
                return undefined;
            }
            if (key === "ALIAS") {
                return super.lookupTranslation("FALLBACK", lang);
            }
            return super.lookupTranslation(key, lang);
        }
    }

    let translate: TranslateService;
    let interpolate: jasmine.Spy<TranslateParser["interpolate"]>;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService(),
                { provide: TranslateService, useClass: StructuredLookupTranslateService },
            ],
        });
        translate = TestBed.inject(TranslateService);
        translate.setTranslation("de", { SAME_TEXT: "OK", HIDDEN: "Stored", TEST: "Hallo" });
        translate.setTranslation("en", { SAME_TEXT: "OK", FALLBACK: "Fallback" });
        translate.setFallbackLang("en");
        translate.use("de");
        interpolate = spyOn(TestBed.inject(TranslateParser), "interpolate").and.callThrough();
    });

    it("uses the context returned with the translation even when texts are identical", () => {
        expect(translate.instant("SAME_TEXT")).toEqual("OK");
        expect(interpolate).toHaveBeenCalledWith("OK", undefined, {
            key: "SAME_TEXT",
            lang: "en",
        });
    });

    it("reports current and fallback languages from the default lookup", () => {
        translate.instant("TEST");
        translate.instant("FALLBACK");
        expect(interpolate.calls.allArgs()).toEqual([
            ["Hallo", undefined, { key: "TEST", lang: "de" }],
            ["Fallback", undefined, { key: "FALLBACK", lang: "en" }],
        ]);
    });

    it("passes the requested key and the supplying language when an override redirects", () => {
        expect(translate.instant("ALIAS")).toEqual("Fallback");
        expect(interpolate).toHaveBeenCalledWith("Fallback", undefined, {
            key: "ALIAS",
            lang: "en",
        });
    });

    it("treats an undefined result as missing for instant and hasTranslationKey", () => {
        expect(translate.instant("HIDDEN")).toEqual("HIDDEN");
        expect(translate.hasTranslationKey("HIDDEN")).toBeFalse();
        expect(translate.hasTranslationKey("TEST")).toBeTrue();
    });

    it("still answers the deprecated getTextToInterpolate through lookupTranslation", () => {
        const service = translate as unknown as {
            getTextToInterpolate(key: string): unknown;
        };
        expect(service.getTextToInterpolate("HIDDEN")).toBeUndefined();
        expect(service.getTextToInterpolate("TEST")).toEqual("Hallo");
    });
});

describe("TranslateService nested interpolation via parser context", () => {
    class TranslatedParam {
        constructor(public readonly key: string) {}
    }

    @Injectable()
    class NestedTranslateParser extends TranslateDefaultParser {
        private readonly injector = inject(Injector);

        protected override formatValue(
            value: unknown,
            context?: InterpolationContext,
        ): string | undefined {
            if (value instanceof TranslatedParam) {
                const translate = this.injector.get(TranslateService);
                return super.formatValue(
                    translate.instant(value.key, undefined, context?.lang),
                    context,
                );
            }

            return super.formatValue(value, context);
        }
    }

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService({
                    parser: provideTranslateParser(NestedTranslateParser),
                }),
            ],
        });
    });

    it("uses the resolved outer translation language for nested translations", () => {
        const translate = TestBed.inject(TranslateService);

        translate.setTranslation("de", { INNER: "deutscher innerer Wert" });
        translate.setTranslation("en", {
            OUTER: "Outer {{ nested }}",
            INNER: "English inner value",
        });
        translate.setFallbackLang("en");
        translate.use("de");

        expect(translate.instant("OUTER", { nested: new TranslatedParam("INNER") })).toEqual(
            "Outer English inner value",
        );
    });
});

describe("TranslateService", () => {
    let translate: TestableTranslateService;

    const fakeNavigator: FakeNavigator = window.navigator as unknown as FakeNavigator;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTestableTranslateService({ loader: provideTranslateLoader(FakeLoader) }),
            ],
        });
        translate = TestBed.inject(TranslateService) as TestableTranslateService;
    });

    afterEach(() => {
        translations = { TEST: "This is a test" };
    });

    it("is defined", () => {
        expect(TranslateService).toBeDefined();
        expect(translate).toBeDefined();
    });

    it("should be able to get translations", () => {
        translations = { TEST: "This is a test", TEST2: "This is another test" };
        translate.use("en");

        // this will request the translation from the backend because we use a static files loader for TranslateService
        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("This is a test");
        });

        // this will request the translation from downloaded translations without making a request to the backend
        translate.get("TEST2").subscribe((res: Translation) => {
            expect(res).toEqual("This is another test");
        });
    });

    it("translates text using 'default' translation Id", () => {
        translations = { default: "Default text" };
        translate.use("en");

        // this will request the translation from the backend because we use a static files loader for TranslateService
        translate.get("default").subscribe((res: Translation) => {
            expect(res).toEqual("Default text");
        });
    });

    it("should be able to get an array translations", () => {
        translations = { TEST: "This is a test", TEST2: "This is another test2" };
        translate.use("en");

        // this will request the translation from the backend because we use a static files loader for TranslateService
        translate.get(["TEST", "TEST2"]).subscribe((res: Translation) => {
            expect(res as object).toEqual(translations);
        });
    });

    it("should fallback to the default language", () => {
        translations = {};
        translate.use("fr");

        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("TEST");

            translate.setFallbackLang("nl");
            translate.setTranslation("nl", { TEST: "Dit is een test" });

            translate.get("TEST").subscribe((res2: Translation) => {
                expect(res2).toEqual("Dit is een test");
                expect(translate.getFallbackLang()).toEqual("nl");
            });
        });
    });

    it("should return fallback lang if key in current lang is null", () => {
        translations = {};
        translate.use("fr");
        translate.setFallbackLang("nl");

        translate.setTranslation("fr", { TEST: null });
        translate.setTranslation("nl", { TEST: "Dit is een test" });

        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("Dit is een test");
        });
    });

    it("should use the default language by default", () => {
        translate.setFallbackLang("nl");
        translate.setTranslation("nl", { TEST: "Dit is een test" });

        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("Dit is een test");
        });
    });

    it("should return the key when it doesn't find a translation", () => {
        translate.use("en");

        translate.get("TEST2").subscribe((res: Translation) => {
            expect(res).toEqual("TEST2");
        });
    });

    it("should return the key when you haven't defined any translation", () => {
        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("TEST");
        });
    });

    it("should return an empty value", () => {
        translate.setFallbackLang("en");
        translate.setTranslation("en", { TEST: "" });

        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("");
        });
    });

    it("should be able to get translations with params", () => {
        translations = { TEST: "This is a test {{param}}" };
        translate.use("en");

        translate.get("TEST", { param: "with param" }).subscribe((res: Translation) => {
            expect(res).toEqual("This is a test with param");
        });
    });

    it("should be able to get translations with nested params", () => {
        translations = { TEST: "This is a test {{param.value}}" };
        translate.use("en");

        translate.get("TEST", { param: { value: "with param" } }).subscribe((res: Translation) => {
            expect(res).toEqual("This is a test with param");
        });
    });

    it("Should ignore if you forget the key", () => {
        translate.use("en");

        const key: Record<string, string> = {};
        translate.get(key["x"]).subscribe((res: Translation) => {
            expect(res).toEqual("");
        });

        translate.get("").subscribe((res: Translation) => {
            expect(res).toEqual("");
        });
    });

    it("should be able to get translations with nested keys", () => {
        translations = {
            TEST: { TEST: "This is a test" },
            TEST2: { TEST2: { TEST2: "This is another test" } },
        };
        translate.use("en");

        translate.get("TEST.TEST").subscribe((res: Translation) => {
            expect(res).toEqual("This is a test");
        });

        translate.get("TEST2.TEST2.TEST2").subscribe((res: Translation) => {
            expect(res).toEqual("This is another test");
        });
    });

    it("should merge translations if option shouldMerge is true", (done: DoneFn) => {
        translations = {};
        translate.setTranslation("en", { TEST: { sub1: "value1" } }, true);
        translate.setTranslation("en", { TEST: { sub2: "value2" } }, true);
        translate.use("en");

        translate.get("TEST").subscribe((res: Translation) => {
            expect(res as object).toEqual({ sub1: "value1", sub2: "value2" });
            expect(translations as object).toEqual({});
            done();
        });
    });

    it("shouldn't call the current loader if you set the translation yourself", (done: DoneFn) => {
        translations = {};
        translate.setTranslation("en", { TEST: "This is a test" });
        translate.use("en");

        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("This is a test");
            expect(translations as object).toEqual({});
            done();
        });
    });

    describe("getStreamOnTranslationChange", () => {
        it("throws error if empty key is provided for stream", () => {
            expect(() => {
                translate.getStreamOnTranslationChange("");
            }).toThrowError('Parameter "key" is required and cannot be empty');
        });

        it("should be able to get a stream array", (done: DoneFn) => {
            const tr = { TEST: "This is a test", TEST2: "This is a test2" };
            translate.setTranslation("en", tr);
            translate.use("en");

            translate
                .getStreamOnTranslationChange(["TEST", "TEST2"])
                .subscribe((res: Translation) => {
                    expect(res as object).toEqual(tr);
                    done();
                });
        });

        it("returns a function", (done: DoneFn) => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.use("en");

            translate.getStreamOnTranslationChange(["TEST"]).subscribe((res: Translation) => {
                expect(res as object).toEqual({ TEST: "This is a test" });
                done();
            });
        });

        it("should initially return the same value for getStreamOnTranslationChange and non-streaming get", (done: DoneFn) => {
            translations = { TEST: "This is a test" };
            translate.use("en");

            zip(translate.getStreamOnTranslationChange("TEST"), translate.get("TEST")).subscribe(
                (value: Translation[]) => {
                    const [streamed, nonStreamed] = value;
                    expect(streamed).toEqual("This is a test");
                    expect(nonStreamed).toEqual("This is a test");
                    done();
                },
            );
        });

        it("should be able to stream a translation on translation change", (done: DoneFn) => {
            translations = { TEST: "This is a test" };
            translate.use("en");

            translate
                .getStreamOnTranslationChange("TEST")
                .pipe(take(3), toArray())
                .subscribe((res: Translation[]) => {
                    const expected = [
                        "This is a test",
                        "I changed the test value!",
                        "I changed it again!",
                    ];
                    expect(res).toEqual(expected);
                    done();
                });

            translate.setTranslation("en", { TEST: "I changed the test value!" });
            translate.setTranslation("en", { TEST: "I changed it again!" });
        });

        it("should interpolate the same param into each streamed value when get stream on translation change", (done: DoneFn) => {
            translations = { TEST: "This is a test {{param}}" };
            translate.use("en");

            translate
                .getStreamOnTranslationChange("TEST", { param: "with param" })
                .subscribe((res: Translation) => {
                    const expected = "This is a test with param";
                    expect(res).toEqual(expected);
                    done();
                });
        });
    });

    it("should be able to stream a translation for the current language", (done: DoneFn) => {
        translations = { TEST: "This is a test" };
        translate.use("en");

        translate.stream("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("This is a test");
            done();
        });
    });

    it("should be able to stream a translation of an array for the current language", (done: DoneFn) => {
        const tr = { TEST: "This is a test", TEST2: "This is a test2" };
        translate.setTranslation("en", tr);
        translate.use("en");

        translate.stream(["TEST", "TEST2"]).subscribe((res: Translation) => {
            expect(res as object).toEqual(tr);
            done();
        });
    });

    it("should initially return the same value for streaming and non-streaming get", (done: DoneFn) => {
        translations = { TEST: "This is a test" };
        translate.use("en");

        zip(translate.stream("TEST"), translate.get("TEST")).subscribe((value: Translation[]) => {
            const [streamed, nonStreamed] = value as string[];
            expect(streamed).toEqual("This is a test");
            expect(streamed).toEqual(nonStreamed);
            done();
        });
    });

    it("should update streaming translations on language change", (done: DoneFn) => {
        translations = { TEST: "This is a test" };
        translate.use("en");

        translate
            .stream("TEST")
            .pipe(take(3), toArray())
            .subscribe((res: Translation[]) => {
                const expected = ["This is a test", "Dit is een test", "This is a test"];
                expect(res).toEqual(expected);
                done();
            });

        translate.setTranslation("nl", { TEST: "Dit is een test" });
        translate.use("nl");
        translate.use("en");
    });

    it("should update lazy streaming translations on translation change", (done: DoneFn) => {
        translations = { TEST: "This is a test" };
        translate.use("en");

        const translation$ = translate.getStreamOnTranslationChange("TEST");

        translate.setTranslation("en", { TEST: "This is a test2" });

        translation$.pipe(first()).subscribe((res: Translation) => {
            const expected = "This is a test2";
            expect(res).toEqual(expected);
            done();
        });
    });

    it("should update lazy streaming translations on language change", (done: DoneFn) => {
        translations = { TEST: "This is a test" };
        translate.use("en");

        const translation$ = translate.stream("TEST");

        translate.setTranslation("nl", { TEST: "Dit is een test" });
        translate.use("nl");

        translation$.pipe(first()).subscribe((res: Translation) => {
            const expected = "Dit is een test";
            expect(res).toEqual(expected);
            done();
        });
    });

    it("should update streaming translations of an array on language change", (done: DoneFn) => {
        const en = { TEST: "This is a test", TEST2: "This is a test2" };
        const nl = { TEST: "Dit is een test", TEST2: "Dit is een test2" };
        translate.setTranslation("en", en);
        translate.use("en");

        translate
            .stream(["TEST", "TEST2"])
            .pipe(take(3), toArray())
            .subscribe((res: Translation[]) => {
                const expected = [en, nl, en];
                expect(res).toEqual(expected);
                done();
            });

        translate.setTranslation("nl", nl);
        translate.use("nl");
        translate.use("en");
    });

    it("should interpolate the same param into each streamed value", (done: DoneFn) => {
        translations = { TEST: "This is a test {{param}}" };
        translate.use("en");

        translate
            .stream("TEST", { param: "with param" })
            .pipe(take(3), toArray())
            .subscribe((res: Translation[]) => {
                const expected = [
                    "This is a test with param",
                    "Dit is een test with param",
                    "This is a test with param",
                ];
                expect(res).toEqual(expected);
                done();
            });

        translate.setTranslation("nl", { TEST: "Dit is een test {{param}}" });
        translate.use("nl");
        translate.use("en");
    });

    describe("instant()", () => {
        it("should treat keys named like Object.prototype members as missing", () => {
            translate.setTranslation("en", { HELLO: "Hello", GROUP: { TITLE: "Title" } });
            translate.use("en");

            for (const key of ["toString", "valueOf", "constructor", "GROUP.toString"]) {
                expect(translate.instant(key)).toEqual(key);
                expect(translate.hasTranslationKey(key)).toBeFalse();
            }
        });

        it("should accept an object for interpolation", () => {
            translate.setTranslation("en", { TEST: "user={{firstName}}" });
            translate.use("en");

            const user: User = {
                firstName: "John",
            };

            expect(translate.instant("TEST", user)).toEqual("user=John");
        });

        it("should accept a record for interpolation", () => {
            translate.setTranslation("en", { TEST: "user={{firstName}}" });
            translate.use("en");

            const values: InterpolationParameters = { firstName: "John" };

            expect(translate.instant("TEST", values)).toEqual("user=John");
        });

        it("should accept a record for interpolation", () => {
            translate.setTranslation("en", { TEST: "user={{firstName}}" });
            translate.use("en");

            expect(translate.instant("TEST", { firstName: "John" })).toEqual("user=John");
        });

        it("should be able to get instant translations", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.use("en");

            expect(translate.instant("TEST")).toEqual("This is a test");
        });

        it("should be able to get instant translations of an array", () => {
            const tr = { TEST: "This is a test", TEST2: "This is a test2" };
            translate.setTranslation("en", tr);
            translate.use("en");

            expect(translate.instant(["TEST", "TEST2"]) as object).toEqual(tr);
        });

        it("should return the key if instant translations are not available", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.use("en");

            expect(translate.instant("TEST2")).toEqual("TEST2");
        });

        it("should be able to get instant translations of an array", () => {
            const tr = { TEST: "This is a test", TEST2: "This is a test2" };
            translate.setTranslation("en", tr);
            translate.use("en");

            expect(translate.instant(["TEST", "TEST2"]) as object).toEqual(tr);
        });

        it("should be able interpolate parameters in array", () => {
            const tr = { TEST: "Hello {{value}} 1!", TEST2: "Hello {{value}} 2!" };
            translate.setTranslation("en", tr);
            translate.use("en");

            expect(translate.instant(["TEST", "TEST2"], { value: "world" }) as object).toEqual({
                TEST: "Hello world 1!",
                TEST2: "Hello world 2!",
            });
        });

        it("instantArray returns translations in key order for destructuring", () => {
            translate.setTranslation("en", {
                "general.error": "Bad luck",
                "general.denied": "No access",
            });
            translate.use("en");

            const [title, body] = translate.instantArray(["general.error", "general.denied"]);
            expect(title).toEqual("Bad luck");
            expect(body).toEqual("No access");

            expect(translate.instant(["general.error", "general.denied"]) as object).toEqual({
                "general.error": "Bad luck",
                "general.denied": "No access",
            });
        });

        it("instantArray supports interpolation, lang override, and missing keys", () => {
            translate.setTranslation("en", {
                TEST: "Hello {{value}} 1!",
                TEST2: "Hello {{value}} 2!",
            });
            translate.setTranslation("de", { TEST: "Hallo {{value}} 1!" });
            translate.use("en");

            expect(translate.instantArray(["TEST", "TEST2"], { value: "world" })).toEqual([
                "Hello world 1!",
                "Hello world 2!",
            ]);
            expect(translate.instantArray(["TEST", "MISSING"], { value: "Welt" }, "de")).toEqual([
                "Hallo Welt 1!",
                "MISSING",
            ]);
            expect(translate.instantArray([])).toEqual([]);
        });

        it("instantArray matches instant array lookup when getParsedResult is overridden", () => {
            @Injectable()
            class CustomTranslateService extends TranslateService {
                public override getParsedResult(
                    key: string | string[],
                    interpolateParams?: InterpolationParameters,
                ) {
                    if (Array.isArray(key)) {
                        const batch: TranslationObject = {};
                        for (const k of key) {
                            batch[k] = `custom:${k}`;
                        }
                        return batch;
                    }
                    return super.getParsedResult(key, interpolateParams);
                }
            }

            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    provideTranslateService(),
                    { provide: TranslateService, useClass: CustomTranslateService },
                ],
            });
            const custom = TestBed.inject(TranslateService) as CustomTranslateService;

            expect(custom.instant(["HELLO"]) as object).toEqual({ HELLO: "custom:HELLO" });
            expect(custom.instantArray(["HELLO"])).toEqual(["custom:HELLO"]);
        });

        it("should be able to return sub-trees", () => {
            const tr = { a: { b: { x: "X", y: "Y" } } };
            translate.setTranslation("en", tr);
            translate.use("en");

            expect(translate.instant("a.b") as object).toEqual({ x: "X", y: "Y" });
        });

        it("should be able to interpolate in sub-trees", () => {
            const tr = { a: { b: { x: "{{value}} 1", y: "{{value}} 2" } } };
            translate.setTranslation("en", tr);
            translate.use("en");

            expect(translate.instant("a.b", { value: "world" }) as object).toEqual({
                x: "world 1",
                y: "world 2",
            });
        });

        it("should be able to return arrays", () => {
            const tr = { a: { b: ["X", "Y"] } };
            translate.setTranslation("en", tr);
            translate.use("en");

            expect(translate.instant("a.b") as string[]).toEqual(["X", "Y"]);
        });

        it("ignores null values in nested results", () => {
            const tr = { a: { aa: "test", bb: null } };
            translate.setTranslation("en", tr);
            translate.use("en");
            expect(translate.instant("a") as object).toEqual({ aa: "test" });
        });

        it("returns key when asking for null value directly", () => {
            const tr = { a: { aa: "test", bb: null } };
            translate.setTranslation("en", tr);
            translate.use("en");
            expect(translate.instant("a.bb")).toEqual("a.bb");
        });

        it("should  interpolate in arrays", () => {
            const tr = { a: { b: ["{{value}} 1", "{{value}} 2"] } };
            translate.setTranslation("en", tr);
            translate.use("en");

            expect(translate.instant("a.b", { value: "world" }) as string[]).toEqual([
                "world 1",
                "world 2",
            ]);
        });
    });

    describe("set()", () => {
        it("should set translations with nested key (string)", () => {
            translate.setTranslation("en", { profile: "test" });
            translate.use("en");
            translate.set("profile.name", "Profile Name", "en");
            expect(translate.instant("profile.name")).toEqual("Profile Name");
        });

        it("should set translations with nested key (object)", () => {
            translate.setTranslation("en", { profile: "test" });
            translate.use("en");
            translate.set("a.b", { c: { d: "setting nested object" } }, "en");
            expect(translate.instant("a.b.c.d")).toEqual("setting nested object");
        });

        it("should trigger an event when the translation value changes", () => {
            translate.setTranslation("en", {});
            translate.onTranslationChange.subscribe((event: TranslationChangeEvent) => {
                expect(event.translations).toBeDefined();
                expect(event.translations["TEST"] as string).toEqual("This is a test");
                expect(event.lang).toBe("en");
            });
            translate.set("TEST", "This is a test", "en");
        });

        it("should set the translation of the current language", () => {
            translate.setTranslation("en", {});
            translate.use("en");

            translate.onTranslationChange.subscribe((event: TranslationChangeEvent) => {
                expect(event.translations).toBeDefined();
                expect(event.translations["TEST"] as string).toEqual("This is a test");
                expect(event.lang).toBe("en");
            });
            translate.set("TEST", "This is a test");
        });

        it("should translate 'default'", () => {
            translate.setTranslation("en", { default: "This is the default message" });
            translate.use("en");

            expect(translate.instant("default")).toEqual("This is the default message");
        });

        it("should not break sibling flat keys sharing a dotted prefix (issue #1561)", () => {
            translate.setTranslation("en", { "a.b.key1": "v1", "a.b.key2": "v2" });
            translate.use("en");

            expect(translate.instant("a.b.key1")).toEqual("v1");
            expect(translate.instant("a.b.key2")).toEqual("v2");

            translate.set("a.b.key1", "newV1", "en");

            expect(translate.instant("a.b.key1")).toEqual("newV1");
            expect(translate.instant("a.b.key2")).toEqual("v2");
        });
    });

    describe("setCompiledTranslation()", () => {
        it("stores a function-valued translation and resolves it via instant()", () => {
            translate.setCompiledTranslation("en", {
                GREETING: () => "hello",
            });
            translate.use("en");

            expect(translate.instant("GREETING")).toBe("hello");
        });

        it("passes interpolation params to function leaves", () => {
            translate.setCompiledTranslation("en", {
                GREETING: (params) => `hello ${params?.["name"] ?? ""}`.trim(),
            });
            translate.use("en");

            expect(translate.instant("GREETING", { name: "Andreas" })).toBe("hello Andreas");
        });

        it("supports mixed string and function leaves in the same object", () => {
            translate.setCompiledTranslation("en", {
                STATIC: "plain text",
                DYNAMIC: (params) => `value: ${params?.["v"]}`,
            });
            translate.use("en");

            expect(translate.instant("STATIC")).toBe("plain text");
            expect(translate.instant("DYNAMIC", { v: 42 })).toBe("value: 42");
        });

        it("supports nested objects with function leaves reached by dotted keys", () => {
            translate.setCompiledTranslation("en", {
                user: {
                    profile: {
                        greeting: (params) => `hi ${params?.["name"]}`,
                    },
                },
            });
            translate.use("en");

            expect(translate.instant("user.profile.greeting", { name: "Rook" })).toBe("hi Rook");
        });

        it("merges into existing translations when shouldMerge is true", () => {
            translate.setTranslation("en", { KEEP: "kept string" });
            translate.setCompiledTranslation("en", { ADDED: () => "added via compiled" }, true);
            translate.use("en");

            expect(translate.instant("KEEP")).toBe("kept string");
            expect(translate.instant("ADDED")).toBe("added via compiled");
        });

        it("replaces existing translations when shouldMerge is false (default)", () => {
            translate.setTranslation("en", { GONE: "will be replaced" });
            translate.setCompiledTranslation("en", {
                REPLACED: () => "new content",
            });
            translate.use("en");

            expect(translate.instant("REPLACED")).toBe("new content");
            // The original key is gone after replacement
            expect(translate.instant("GONE")).toBe("GONE");
        });

        it("emits onTranslationChange when storing compiled translations", () => {
            translate.use("en");
            const events: TranslationChangeEvent[] = [];
            const sub = translate.onTranslationChange.subscribe((event) => {
                events.push(event);
            });

            translate.setCompiledTranslation("en", {
                GREETING: () => "hi",
            });

            sub.unsubscribe();
            expect(events.length).toBe(1);
            expect(events[0].lang).toBe("en");
            expect(typeof (events[0].translations as Record<string, unknown>)["GREETING"]).toBe(
                "function",
            );
        });
    });

    describe("setCompiledTranslation() compiler bypass", () => {
        let spyTranslate: TestableTranslateService;
        let compileTranslationsSpy: jasmine.Spy;

        class SpyCompiler extends TranslateCompiler {
            compile(value: string, lang: string): string {
                void lang;
                return value;
            }
            compileTranslations(
                translations: InterpolatableTranslationObject,
                lang: string,
            ): InterpolatableTranslationObject {
                void lang;
                return translations;
            }
        }

        beforeEach(() => {
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    provideTestableTranslateService({
                        loader: provideTranslateLoader(FakeLoader),
                        compiler: provideTranslateCompiler(SpyCompiler),
                    }),
                ],
            });
            spyTranslate = TestBed.inject(TranslateService) as TestableTranslateService;
            compileTranslationsSpy = spyOn(
                spyTranslate.getCompiler() as SpyCompiler,
                "compileTranslations",
            ).and.callThrough();
        });

        it("does NOT invoke the compiler when storing compiled translations", () => {
            spyTranslate.setCompiledTranslation("en", {
                GREETING: () => "hi",
            });
            // use() short-circuits via store.hasTranslationFor, so it does NOT
            // trigger the loader/compiler path here — we're only exercising
            // setCompiledTranslation / setTranslation.
            spyTranslate.use("en");

            expect(compileTranslationsSpy).not.toHaveBeenCalled();
            expect(spyTranslate.instant("GREETING")).toBe("hi");
        });

        it("DOES invoke the compiler when setTranslation is called, as a control", () => {
            spyTranslate.setTranslation("en", { GREETING: "hi" });
            // use() short-circuits via store.hasTranslationFor, so it does NOT
            // trigger the loader/compiler path here — we're only exercising
            // setCompiledTranslation / setTranslation.
            spyTranslate.use("en");

            expect(compileTranslationsSpy).toHaveBeenCalledTimes(1);
            expect(spyTranslate.instant("GREETING")).toBe("hi");
        });
    });

    it("should trigger an event when the lang changes", () => {
        const tr: TranslationObject = { TEST: "This is a test" };
        translate.setTranslation("en", tr);
        translate.onLangChange.subscribe((event: LangChangeEvent) => {
            expect(event.lang).toBe("en");
            expect(event.translations as unknown).toEqual(tr);
        });
        translate.use("en");
    });

    it("should be able to reset a lang", (done: DoneFn) => {
        translate.use("en");

        // this will request the translation from the backend because we use a static files loader for TranslateService
        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("This is a test");

            // reset the lang as if it was never initiated
            translate.resetLang("en");

            expect(translate.instant("TEST")).toEqual("TEST");

            translate.get("TEST").subscribe((res2: Translation) => {
                expect(res2).toEqual("TEST"); // because the loader is "pristine" as if it was never called
                done();
            });
        });
    });

    it("should be able to reload a lang", () => {
        translations = {};
        translate.use("en");

        // this will request the translation from the loader
        translate.get("TEST").subscribe((res: Translation) => {
            expect(res).toEqual("TEST");

            translations = { TEST: "This is a test 2" };

            // reset the lang as if it was never initiated
            translate.reloadLang("en").subscribe(() => {
                expect(translate.instant("TEST")).toEqual("This is a test 2");
            });
        });
    });

    it("should be able to add new languages", () => {
        translate.addLangs(["pl", "es"]);
        expect(translate.getLangs()).toEqual(["pl", "es"]);
        translate.addLangs(["fr"]);
        translate.addLangs(["pl", "fr"]);
        expect(translate.getLangs()).toEqual(["pl", "es", "fr"]);

        // this will request the translation from the backend because we use a static files loader for TranslateService
        translate.use("en").subscribe(() => {
            expect(translate.getLangs()).toEqual(["pl", "es", "fr", "en"]);
            translate.addLangs(["de"]);
            expect(translate.getLangs()).toEqual(["pl", "es", "fr", "en", "de"]);
        });
    });

    it("should be able to get the browserLang", () => {
        const browserLang = translate.getBrowserLang();
        expect(browserLang).toBeDefined();
        expect(typeof browserLang === "string").toBeTruthy();
    });

    it("should be able to get the browserCultureLang", () => {
        const browserCultureLand = translate.getBrowserCultureLang();
        expect(browserCultureLand).toBeDefined();
        expect(typeof browserCultureLand === "string").toBeTruthy();
    });

    it("should not make duplicate getTranslation calls", fakeAsync(() => {
        let getTranslationCalls = 0;
        spyOn(translate.getCurrentLoader(), "getTranslation").and.callFake(() => {
            getTranslationCalls += 1;
            return timer(1000).pipe(map(() => translations));
        });
        translate.use("en");
        translate.use("en");

        tick(1001);

        expect(getTranslationCalls).toEqual(1);
    }));

    it("should subscribe to the loader just once", () => {
        let subscriptions = 0;
        spyOn(translate.getCurrentLoader(), "getTranslation").and.callFake(() => {
            return defer(() => {
                subscriptions++;
                return of(translations);
            });
        });
        translate.use("en");
        translate.use("en");
        translate.use("en").subscribe();
        translate.use("en").subscribe();

        expect(subscriptions).toEqual(1);
    });

    it("should compile translations only once, even when subscribing to translations while translations are loading", fakeAsync(() => {
        spyOn(translate.getCurrentLoader(), "getTranslation").and.callFake(() => {
            return timer(1000).pipe(map(() => translations));
        });

        let translateCompilerCallCount = 0;
        spyOn(translate.getCompiler(), "compile").and.callFake((value) => {
            ++translateCompilerCallCount;
            return value;
        });
        spyOn(translate.getCompiler(), "compileTranslations").and.callFake((value) => {
            ++translateCompilerCallCount;
            return value;
        });

        translate.setFallbackLang("en-US");
        translate.get("TEST1").subscribe();
        translate.get("TEST2").subscribe();
        translate.get("TEST3").subscribe();
        translate.get("TEST4").subscribe();

        tick(1001);

        expect(translateCompilerCallCount).toBe(1);
    }));

    it("throws error if empty key is provided for stream", () => {
        expect(() => {
            translate.stream("");
        }).toThrowError('Parameter "key" required');
    });

    describe("getBrowserLang()", () => {
        it("should return undefined when window is undefined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window, "navigator", "get").and.returnValue(void 0);
            expect(translate.getBrowserLang()).toBeUndefined();
        });

        it("should return undefined if window is undefined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window, "navigator", "get").and.returnValue(void 0);

            expect(translate.getBrowserLang()).toBeUndefined();
        });

        it("should return undefined if window.navigator is undefined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window, "navigator", "get").and.returnValue(void 0);

            expect(translate.getBrowserLang()).toBeUndefined();
        });

        it("should return the first language from window.navigator.languages", () => {
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(["fr-FR", "en-US"]);

            expect(translate.getBrowserLang()).toBe("fr");
        });

        it("should accept _ as separator in language codes", () => {
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(["fr_FR", "en_US"]);

            expect(translate.getBrowserLang()).toBe("fr");
        });

        it("should return window.navigator.language if window.navigator.languages is not defined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);
            spyOnProperty(window.navigator, "language", "get").and.returnValue("es-ES");

            expect(translate.getBrowserLang()).toBe("es");
        });

        it("should return window.navigator.browserLanguage if other properties are not defined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);

            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "language", "get").and.returnValue(undefined);
            (window.navigator as unknown as FakeNavigator).browserLanguage = "de-DE";

            expect(translate.getBrowserLang()).toBe("de");
        });

        it("should return window.navigator.userLanguage if other properties are not defined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);

            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "language", "get").and.returnValue(undefined);

            fakeNavigator.browserLanguage = undefined;
            fakeNavigator.userLanguage = "it-IT";

            expect(translate.getBrowserLang()).toBe("it");
        });

        it("should return undefined if all navigator properties are undefined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);

            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "language", "get").and.returnValue(undefined);
            fakeNavigator.browserLanguage = undefined;
            fakeNavigator.userLanguage = undefined;

            expect(translate.getBrowserLang()).toBeUndefined();
        });

        it("should handle language codes with underscores", () => {
            spyOnProperty(window.navigator, "language", "get").and.returnValue("en_US");
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(["en_US"]);

            expect(translate.getBrowserLang()).toBe("en");
        });
    });

    describe("getBrowserCultureLang", () => {
        it("should return undefined if window is undefined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window, "navigator", "get").and.returnValue(undefined);

            expect(translate.getBrowserCultureLang()).toBeUndefined();
        });

        it("should return undefined if window.navigator is undefined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window, "navigator", "get").and.returnValue(undefined);

            expect(translate.getBrowserCultureLang()).toBeUndefined();
        });

        it("should return the first language from window.navigator.languages", () => {
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(["fr-FR", "en-US"]);

            expect(translate.getBrowserCultureLang()).toBe("fr-FR");
        });

        it("should return window.navigator.language if window.navigator.languages is not defined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);
            spyOnProperty(window.navigator, "language", "get").and.returnValue("es-ES");

            expect(translate.getBrowserCultureLang()).toBe("es-ES");
        });

        it("should return window.navigator.browserLanguage if other properties are not defined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);

            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "language", "get").and.returnValue(undefined);
            fakeNavigator.browserLanguage = "de-DE";

            expect(translate.getBrowserCultureLang()).toBe("de-DE");
        });

        it("should return window.navigator.userLanguage if other properties are not defined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);

            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "language", "get").and.returnValue(undefined);
            fakeNavigator.browserLanguage = undefined;
            fakeNavigator.userLanguage = "it-IT";

            expect(translate.getBrowserCultureLang()).toBe("it-IT");
        });

        it("should return undefined if all navigator properties are undefined", () => {
            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "languages", "get").and.returnValue(undefined);

            // @ts-expect-error we simulate that the property does not exist - lint does not like this
            spyOnProperty(window.navigator, "language", "get").and.returnValue(undefined);

            fakeNavigator.browserLanguage = undefined;
            fakeNavigator.userLanguage = undefined;

            expect(translate.getBrowserCultureLang()).toBeUndefined();
        });
    });
});

describe("TranslateService (isolate)", () => {
    const translationsRoot = {
        en: { test: "en-root" },
        de: { test: "de-root" },
    };

    const translationsChild = {
        en: { test: "en-child" },
        de: { test: "de-child" },
    };

    class StaticTranslateLoader implements TranslateLoader {
        constructor(private translations: Record<string, TranslationObject>) {}

        getTranslation(lang: string): Observable<TranslationObject> {
            const translations = this.translations[lang];
            if (translations) {
                return of(translations);
            } else {
                return EMPTY;
            }
        }
    }

    @Component({
        standalone: true,
        selector: "app-isolated-child",
        template: ` <div class="isolated-child">{{ "test" | translate }}</div> `,
        imports: [TranslatePipe],
        providers: [
            provideTranslateService({
                loader: {
                    provide: TranslateLoader,
                    useFactory: () => new StaticTranslateLoader(translationsChild),
                },
            }),
        ],
    })
    class IsolatedChildComponent {
        constructor() {
            const translate = inject(TranslateService);
            translate.use("de");
        }
    }

    @Component({
        standalone: true,
        selector: "app-shared-child",
        template: ` <div class="shared-child">{{ "test" | translate }}</div> `,
        imports: [TranslatePipe],
        providers: [provideChildTranslateService()],
    })
    class SharedChildComponent {}

    @Component({
        standalone: true,
        imports: [IsolatedChildComponent, SharedChildComponent, TranslatePipe],
        selector: "app-test",
        template: `
            <div class="root">{{ "test" | translate }}</div>
            <app-isolated-child />
            <app-shared-child />
        `,
    })
    class AppTestComponent {
        constructor() {
            const translate = inject(TranslateService);
            translate.use("en");
        }
    }

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService(),
                {
                    provide: TranslateLoader,
                    useFactory: () => new StaticTranslateLoader(translationsRoot),
                },
            ],
        }).compileComponents();
    });

    it("switches root and child component independently", async () => {
        const fixture = TestBed.createComponent(AppTestComponent);

        const app = fixture.nativeElement;

        fixture.detectChanges();

        expect(app.querySelector("div.root").textContent).toEqual("en-root");
        expect(app.querySelector("div.isolated-child").textContent).toEqual("de-child");
        expect(app.querySelector("div.shared-child").textContent).toEqual("en-root");

        // switch root
        TestBed.inject(TranslateService).use("de");
        fixture.detectChanges();

        expect(app.querySelector("div.root").textContent).toEqual("de-root");
        expect(app.querySelector("div.isolated-child").textContent).toEqual("de-child");
        expect(app.querySelector("div.shared-child").textContent).toEqual("de-root");
    });
});

describe("TranslateService (Error Conditions and Recovery)", () => {
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService({
                    loader: provideTranslateLoader(FakeLoader),
                }),
            ],
        });
        translate = TestBed.inject(TranslateService);
    });

    describe("Invalid Parameter Handling", () => {
        it("should handle null parameters gracefully", () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            translate.get(null as any).subscribe((res: Translation) => {
                expect(res).toEqual("");
            });

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            translate.get(undefined as any).subscribe((res: Translation) => {
                expect(res).toEqual("");
            });

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            translate.get(123 as any).subscribe((res: Translation) => {
                expect(res).toEqual("");
            });
        });

        it("should handle array with invalid elements gracefully", (done) => {
            // With honest nullable currentLang, invalid keys no longer crash —
            // they fall through to the missing translation handler which returns the key
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            translate.get([null, undefined, ""] as any).subscribe((res: Translation) => {
                expect(res).toEqual({ null: null, undefined: undefined, "": "" });
                done();
            });
        });

        it("should handle deeply nested invalid parameters", () => {
            const invalidParams = {
                nested: {
                    value: null,
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    circular: {} as any,
                },
            };
            invalidParams.nested.circular = invalidParams;

            translate.setTranslation("en", { TEST: "Test {{nested.value}}" });
            translate.use("en");

            translate.get("TEST", invalidParams).subscribe((res: Translation) => {
                // Should handle gracefully without crashing
                expect(res).toBeDefined();
            });
        });
    });

    describe("Edge Cases", () => {
        it("should handle empty translation object", () => {
            translate.setTranslation("en", {});
            translate.use("en");

            translate.get("ANY_KEY").subscribe((res: Translation) => {
                expect(res).toEqual("ANY_KEY");
            });
        });

        it("should handle translation with circular references", () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const circularTranslation: any = { key: "value" };
            circularTranslation.self = circularTranslation;

            expect(() => {
                translate.setTranslation("en", circularTranslation);
            }).not.toThrow();
        });

        it("should handle very long translation keys", () => {
            const longKey = "a".repeat(10000);
            translate.setTranslation("en", { [longKey]: "Long key translation" });
            translate.use("en");

            translate.get(longKey).subscribe((res: Translation) => {
                expect(res).toEqual("Long key translation");
            });
        });

        it("should handle special characters in translation keys", () => {
            const specialKey = "key.with.dots-and_underscores@symbols#hash";
            translate.setTranslation("en", { [specialKey]: "Special key translation" });
            translate.use("en");

            translate.get(specialKey).subscribe((res: Translation) => {
                expect(res).toEqual("Special key translation");
            });
        });
    });

    describe("Error handling & configuration", () => {
        class ErrorLoader implements TranslateLoader {
            getTranslation(): Observable<TranslationObject> {
                return new Observable((observer) => {
                    observer.error(new Error("Load failed"));
                });
            }
        }

        it("should handle loader error in use", (done) => {
            spyOn(console, "warn");
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    provideTranslateService({
                        loader: provideTranslateLoader(ErrorLoader),
                    }),
                ],
            });

            const errorTranslate = TestBed.inject(TranslateService);

            errorTranslate.use("en").subscribe({
                next: () => {
                    // Should not reach here
                    done.fail("Expected error but got success");
                },
                error: (err) => {
                    expect(err.message).toBe("Load failed");
                    done();
                },
            });
        });

        it("should handle loader error in setFallbackLang", (done) => {
            spyOn(console, "warn");
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    provideTranslateService({
                        loader: provideTranslateLoader(ErrorLoader),
                    }),
                ],
            });

            const errorTranslate = TestBed.inject(TranslateService);

            errorTranslate.setFallbackLang("en").subscribe({
                next: () => {
                    // Should not reach here
                    done.fail("Expected error but got success");
                },
                error: (err) => {
                    expect(err.message).toBe("Load failed");
                    done();
                },
            });
        });

        it("should handle configuration with lang in constructor", () => {
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    provideTranslateService({
                        loader: provideTranslateLoader(FakeLoader),
                        lang: "en",
                    }),
                ],
            });

            const configTranslate = TestBed.inject(TranslateService);
            expect(configTranslate.getCurrentLang()).toBe("en");
        });

        it("should handle configuration with fallbackLang in constructor", () => {
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    provideTranslateService({
                        loader: provideTranslateLoader(FakeLoader),
                        fallbackLang: "en",
                    }),
                ],
            });

            const configTranslate = TestBed.inject(TranslateService);
            expect(configTranslate.getFallbackLang()).toBe("en");
        });
    });
});

describe("TranslateService.translate() Signal", () => {
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        translate = TestBed.inject(TranslateService);
    });

    describe("with static key", () => {
        it("should return a signal with the translated value", () => {
            translate.setTranslation("en", { HELLO: "Hello" });
            translate.use("en");

            const result = translate.translate("HELLO");

            expect(result()).toEqual("Hello");
        });

        it("should return key when translation is not found", () => {
            translate.setTranslation("en", {});
            translate.use("en");

            const result = translate.translate("MISSING_KEY");

            expect(result()).toEqual("MISSING_KEY");
        });

        it("should return empty string for empty key", () => {
            translate.use("en");

            const result = translate.translate("");

            expect(result()).toEqual("");
        });

        it("should handle nested keys", () => {
            translate.setTranslation("en", { page: { title: "Page Title" } });
            translate.use("en");

            const result = translate.translate("page.title");

            expect(result()).toEqual("Page Title");
        });
    });

    describe("with static params", () => {
        it("should interpolate parameters", () => {
            translate.setTranslation("en", { GREETING: "Hello, {{name}}!" });
            translate.use("en");

            const result = translate.translate("GREETING", { name: "World" });

            expect(result()).toEqual("Hello, World!");
        });

        it("should handle nested parameters", () => {
            translate.setTranslation("en", { MSG: "User: {{user.name}}" });
            translate.use("en");

            const result = translate.translate("MSG", { user: { name: "John" } });

            expect(result()).toEqual("User: John");
        });

        it("should handle multiple parameters", () => {
            translate.setTranslation("en", { MSG: "{{first}} and {{second}}" });
            translate.use("en");

            const result = translate.translate("MSG", { first: "One", second: "Two" });

            expect(result()).toEqual("One and Two");
        });
    });

    describe("with reactive key (Signal)", () => {
        it("should update when key signal changes", () => {
            translate.setTranslation("en", {
                KEY1: "Value 1",
                KEY2: "Value 2",
            });
            translate.use("en");

            const keySignal = signal("KEY1");
            const result = translate.translate(keySignal);

            expect(result()).toEqual("Value 1");

            keySignal.set("KEY2");
            expect(result()).toEqual("Value 2");
        });

        it("should handle dynamic key with params", () => {
            translate.setTranslation("en", {
                HELLO: "Hello, {{name}}!",
                BYE: "Goodbye, {{name}}!",
            });
            translate.use("en");

            const keySignal = signal("HELLO");
            const result = translate.translate(keySignal, { name: "User" });

            expect(result()).toEqual("Hello, User!");

            keySignal.set("BYE");
            expect(result()).toEqual("Goodbye, User!");
        });
    });

    describe("with reactive params (Signal)", () => {
        it("should update when params signal changes", () => {
            translate.setTranslation("en", { GREETING: "Hello, {{name}}!" });
            translate.use("en");

            const paramsSignal = signal<Record<string, string>>({ name: "Alice" });
            const result = translate.translate("GREETING", paramsSignal);

            expect(result()).toEqual("Hello, Alice!");

            paramsSignal.set({ name: "Bob" });
            expect(result()).toEqual("Hello, Bob!");
        });

        it("should handle undefined params signal value", () => {
            translate.setTranslation("en", { MSG: "Message: {{value}}" });
            translate.use("en");

            const paramsSignal = signal<Record<string, string> | undefined>(undefined);
            const result = translate.translate("MSG", paramsSignal);

            expect(result()).toEqual("Message: {{value}}");

            paramsSignal.set({ value: "test" });
            expect(result()).toEqual("Message: test");
        });
    });

    describe("with both reactive key and params", () => {
        it("should update when either signal changes", () => {
            translate.setTranslation("en", {
                HELLO: "Hello, {{name}}!",
                BYE: "Goodbye, {{name}}!",
            });
            translate.use("en");

            const keySignal = signal("HELLO");
            const paramsSignal = signal<Record<string, string>>({ name: "User" });
            const result = translate.translate(keySignal, paramsSignal);

            expect(result()).toEqual("Hello, User!");

            // Change params
            paramsSignal.set({ name: "Friend" });
            expect(result()).toEqual("Hello, Friend!");

            // Change key
            keySignal.set("BYE");
            expect(result()).toEqual("Goodbye, Friend!");
        });
    });

    describe("reactivity to language changes", () => {
        it("should update when language changes", () => {
            translate.setTranslation("en", { TEST: "English" });
            translate.setTranslation("de", { TEST: "German" });
            translate.use("en");

            const result = translate.translate("TEST");

            expect(result()).toEqual("English");

            translate.use("de");
            expect(result()).toEqual("German");
        });

        it("should update with params when language changes", () => {
            translate.setTranslation("en", { GREETING: "Hello, {{name}}!" });
            translate.setTranslation("de", { GREETING: "Hallo, {{name}}!" });
            translate.use("en");

            const result = translate.translate("GREETING", { name: "World" });

            expect(result()).toEqual("Hello, World!");

            translate.use("de");
            expect(result()).toEqual("Hallo, World!");
        });
    });

    describe("reactivity to translation changes", () => {
        it("should update when translations are modified", () => {
            translate.setTranslation("en", { TEST: "Original" });
            translate.use("en");

            const result = translate.translate("TEST");

            expect(result()).toEqual("Original");

            translate.setTranslation("en", { TEST: "Updated" });
            expect(result()).toEqual("Updated");
        });

        it("should update when using set()", () => {
            translate.setTranslation("en", { TEST: "Original" });
            translate.use("en");

            const result = translate.translate("TEST");

            expect(result()).toEqual("Original");

            translate.set("TEST", "Modified", "en");
            expect(result()).toEqual("Modified");
        });
    });

    describe("reactivity to fallback language changes", () => {
        it("should update when fallback language changes", () => {
            translate.setTranslation("en", {});
            translate.setTranslation("de", { TEST: "German fallback" });
            translate.setTranslation("fr", { TEST: "French fallback" });
            translate.use("en");
            translate.setFallbackLang("de");

            const result = translate.translate("TEST");

            expect(result()).toEqual("German fallback");

            translate.setFallbackLang("fr");
            expect(result()).toEqual("French fallback");
        });
    });

    describe("with array keys", () => {
        it("should return an object with multiple translations", () => {
            translate.setTranslation("en", {
                KEY1: "Value 1",
                KEY2: "Value 2",
            });
            translate.use("en");

            const result = translate.translate(["KEY1", "KEY2"] as unknown as string);

            expect(result()).toEqual({ KEY1: "Value 1", KEY2: "Value 2" });
        });
    });

    describe("edge cases", () => {
        it("should handle rapid signal changes", () => {
            translate.setTranslation("en", {
                A: "Alpha",
                B: "Beta",
                C: "Charlie",
            });
            translate.use("en");

            const keySignal = signal("A");
            const result = translate.translate(keySignal);

            keySignal.set("B");
            keySignal.set("C");
            keySignal.set("A");
            keySignal.set("B");

            expect(result()).toEqual("Beta");
        });

        it("should work with computed signals as key", () => {
            translate.setTranslation("en", {
                "greeting.formal": "Good day",
                "greeting.casual": "Hey",
            });
            translate.use("en");

            const isFormal = signal(true);
            const keySignal = computed(() => (isFormal() ? "greeting.formal" : "greeting.casual"));
            const result = translate.translate(keySignal);

            expect(result()).toEqual("Good day");

            isFormal.set(false);
            expect(result()).toEqual("Hey");
        });

        it("should work with computed signals as params", () => {
            translate.setTranslation("en", { MSG: "Count: {{count}}" });
            translate.use("en");

            const count = signal(0);
            const paramsSignal = computed(() => ({ count: count() }));
            const result = translate.translate("MSG", paramsSignal);

            expect(result()).toEqual("Count: 0");

            count.set(5);
            expect(result()).toEqual("Count: 5");

            count.set(100);
            expect(result()).toEqual("Count: 100");
        });
    });

    describe("with function-form key", () => {
        it("should accept an arrow function returning a plain key", () => {
            translate.setTranslation("en", { HELLO: "Hello" });
            translate.use("en");

            const result = translate.translate(() => "HELLO");

            expect(result()).toEqual("Hello");
        });

        it("should react to signal reads inside an arrow-function key", () => {
            translate.setTranslation("en", {
                KEY1: "Value 1",
                KEY2: "Value 2",
            });
            translate.use("en");

            const wrapper = signal<{ label: string }>({ label: "KEY1" });
            const result = translate.translate(() => wrapper().label);

            expect(result()).toEqual("Value 1");

            wrapper.set({ label: "KEY2" });
            expect(result()).toEqual("Value 2");
        });
    });

    describe("with array key", () => {
        it("should accept a plain string array as key", () => {
            translate.setTranslation("en", {
                KEY1: "Value 1",
                KEY2: "Value 2",
            });
            translate.use("en");

            const result = translate.translate(["KEY1", "KEY2"]);

            expect(result()).toEqual({
                KEY1: "Value 1",
                KEY2: "Value 2",
            });
        });

        it("should accept an arrow function returning a string array", () => {
            translate.setTranslation("en", {
                KEY1: "Value 1",
                KEY2: "Value 2",
            });
            translate.use("en");

            const result = translate.translate(() => ["KEY1", "KEY2"]);

            expect(result()).toEqual({
                KEY1: "Value 1",
                KEY2: "Value 2",
            });
        });
    });

    describe("with function-form params", () => {
        it("should react to signal reads inside an arrow-function params", () => {
            translate.setTranslation("en", { GREETING: "Hello, {{name}}!" });
            translate.use("en");

            const userName = signal("Alice");
            const result = translate.translate("GREETING", () => ({ name: userName() }));

            expect(result()).toEqual("Hello, Alice!");

            userName.set("Bob");
            expect(result()).toEqual("Hello, Bob!");
        });
    });

    describe("with function-form lang", () => {
        it("should react to signal reads inside an arrow-function lang", () => {
            translate.setTranslation("en", { HELLO: "Hello" });
            translate.setTranslation("fr", { HELLO: "Bonjour" });
            translate.use("en");

            const langSel = signal<"en" | "fr">("en");
            const result = translate.translate("HELLO", undefined, () => langSel());

            expect(result()).toEqual("Hello");

            langSel.set("fr");
            expect(result()).toEqual("Bonjour");
        });
    });
});

describe("TranslateService.onTranslationRefresh", () => {
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        translate = TestBed.inject(TranslateService);
    });

    it("should emit when language changes", (done) => {
        translate.setTranslation("en", { TEST: "English" });
        translate.setTranslation("fr", { TEST: "French" });
        translate.use("en");

        translate.onTranslationRefresh.subscribe(() => {
            expect(translate.getCurrentLang()).toEqual("fr");
            done();
        });

        translate.use("fr");
    });

    it("should emit when current language translations are updated", (done) => {
        translate.setTranslation("en", { TEST: "Original" });
        translate.use("en");

        translate.onTranslationRefresh.subscribe(() => {
            expect(translate.instant("TEST")).toEqual("Updated");
            done();
        });

        translate.setTranslation("en", { TEST: "Updated" });
    });

    it("should emit when fallback language translations are updated", (done) => {
        translate.setTranslation("en", {});
        translate.setTranslation("de", { TEST: "German" });
        translate.use("en");
        translate.setFallbackLang("de");

        // Skip initial emissions, wait for translation update
        let emitCount = 0;
        translate.onTranslationRefresh.subscribe(() => {
            emitCount++;
            if (emitCount === 1) {
                expect(translate.instant("TEST")).toEqual("Updated German");
                done();
            }
        });

        translate.setTranslation("de", { TEST: "Updated German" });
    });

    it("should emit when fallback language changes", (done) => {
        translate.setTranslation("en", {});
        translate.setTranslation("de", { TEST: "German" });
        translate.setTranslation("fr", { TEST: "French" });
        translate.use("en");
        translate.setFallbackLang("de");

        translate.onTranslationRefresh.subscribe(() => {
            expect(translate.getFallbackLang()).toEqual("fr");
            done();
        });

        translate.setFallbackLang("fr");
    });

    it("should NOT emit when unrelated language translations are updated", (done) => {
        translate.setTranslation("en", { TEST: "English" });
        translate.setTranslation("fr", { TEST: "French" });
        translate.use("en");

        let emitted = false;
        translate.onTranslationRefresh.subscribe(() => {
            emitted = true;
        });

        // Update French translations while English is current (and no fallback)
        translate.setTranslation("fr", { TEST: "Updated French" });

        // Give it a moment then check
        setTimeout(() => {
            expect(emitted).toBe(false);
            done();
        }, 50);
    });

    describe("onTranslationRefresh caching", () => {
        it("should return the same observable instance on multiple accesses", () => {
            const ref1 = translate.onTranslationRefresh;
            const ref2 = translate.onTranslationRefresh;
            expect(ref1).toBe(ref2);
        });
    });
});

describe("TranslateService.currentLang signal", () => {
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        translate = TestBed.inject(TranslateService);
    });

    it("should return a Signal that reflects the current language", () => {
        translate.use("en");
        const langSignal = translate.currentLang;
        expect(langSignal()).toBe("en");
    });

    it("should update when use() is called", fakeAsync(() => {
        translate.use("en");
        const langSignal = translate.currentLang;
        expect(langSignal()).toBe("en");

        translate.use("fr");
        tick();
        expect(langSignal()).toBe("fr");
    }));

    it("should be the same reference on repeated access", () => {
        expect(translate.currentLang).toBe(translate.currentLang);
    });
});

describe("TranslateService.fallbackLang signal", () => {
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        translate = TestBed.inject(TranslateService);
    });

    it("should return null initially", () => {
        expect(translate.fallbackLang()).toBeNull();
    });

    it("should update when setFallbackLang() is called", fakeAsync(() => {
        translate.setFallbackLang("en");
        tick();
        expect(translate.fallbackLang()).toBe("en");
    }));

    it("should be the same reference on repeated access", () => {
        expect(translate.fallbackLang).toBe(translate.fallbackLang);
    });
});

describe("error logging", () => {
    it("should warn when loader fails in use() with rollback context", () => {
        const spy = spyOn(console, "warn");
        const error = new Error("Load failed");

        const errorLoader = {
            getTranslation: () => throwError(() => error),
        };

        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService({
                    loader: { provide: TranslateLoader, useValue: errorLoader },
                }),
            ],
        });

        const service = TestBed.inject(TranslateService);
        // eslint-disable-next-line @typescript-eslint/no-empty-function
        service.use("en").subscribe({ error: () => {} });

        expect(spy).toHaveBeenCalledWith(
            '@ngx-translate/core: failed to load "en". currentLang was NOT ' +
                'changed; remains "null". Cause:',
            error,
        );
    });

    it("should not double-warn — loadAndCompileTranslations is silent now", () => {
        const spy = spyOn(console, "warn");
        const error = new Error("Load failed");

        const errorLoader = {
            getTranslation: () => throwError(() => error),
        };

        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService({
                    loader: { provide: TranslateLoader, useValue: errorLoader },
                }),
            ],
        });

        const service = TestBed.inject(TranslateService);
        // eslint-disable-next-line @typescript-eslint/no-empty-function
        service.use("en").subscribe({ error: () => {} });

        // Exactly one warn — use() emits the contextual message; the internal
        // subscription in loadAndCompileTranslations no longer logs.
        expect(spy).toHaveBeenCalledTimes(1);
    });
});

describe("TranslateService pre-initialization (no use() called)", () => {
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        translate = TestBed.inject(TranslateService);
    });

    it("getCurrentLang() should return null before use() is called", () => {
        expect(translate.getCurrentLang()).toBeNull();
    });

    it("currentLang signal should be null before use() is called", () => {
        expect(translate.currentLang()).toBeNull();
    });

    it("instant() should return the key before use() is called", () => {
        expect(translate.instant("TEST")).toEqual("TEST");
    });

    it("get() should return the key before use() is called", (done) => {
        translate.get("TEST").subscribe((result) => {
            expect(result).toEqual("TEST");
            done();
        });
    });
});

describe("TranslateService (explicit lang parameter)", () => {
    let translate: TranslateService;

    class MultiLangLoader implements TranslateLoader {
        getTranslation(lang: string): Observable<TranslationObject> {
            if (lang === "en") {
                return of({ GREETING: "Hello", ONLY_EN: "English only" });
            } else if (lang === "de") {
                return of({ GREETING: "Hallo", ONLY_DE: "Nur Deutsch" });
            }
            return of({});
        }
    }

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService({ loader: provideTranslateLoader(MultiLangLoader) }),
            ],
        });
        translate = TestBed.inject(TranslateService);
        translate.use("en");
        translate.setFallbackLang("de");
    });

    it("instant() should return translation from the specified language", () => {
        expect(translate.instant("GREETING", undefined, "de")).toEqual("Hallo");
        expect(translate.instant("GREETING")).toEqual("Hello");
    });

    it("instant() should return the key when lang is specified but key not found", () => {
        expect(translate.instant("MISSING_KEY", undefined, "de")).toEqual("MISSING_KEY");
    });

    it("instant() should return translation from specified lang even when it is not current or fallback", () => {
        translate.use("de");
        expect(translate.instant("ONLY_EN", undefined, "en")).toEqual("English only");
    });

    it("get() should return translation from the specified language", (done) => {
        translate
            .get("GREETING", undefined, "de")
            .pipe(first())
            .subscribe((result) => {
                expect(result).toEqual("Hallo");
                done();
            });
    });

    it("get() with array keys should return translations from the specified language", (done) => {
        translate
            .get(["GREETING", "ONLY_DE"], undefined, "de")
            .pipe(first())
            .subscribe((result) => {
                expect(result).toEqual({ GREETING: "Hallo", ONLY_DE: "Nur Deutsch" });
                done();
            });
    });

    it("stream() should return translation from the specified language", (done) => {
        translate
            .stream("GREETING", undefined, "de")
            .pipe(first())
            .subscribe((result) => {
                expect(result).toEqual("Hallo");
                done();
            });
    });

    it("stream() with per-call lang re-emits when that lang's translations change", (done) => {
        const emissions: Translation[] = [];
        const sub = translate.stream("GREETING", undefined, "de").subscribe((result) => {
            emissions.push(result);
            if (emissions.length === 2) {
                expect(emissions[0]).toEqual("Hallo");
                expect(emissions[1]).toEqual("Hallo (updated)");
                sub.unsubscribe();
                done();
            }
        });
        // Trigger a translation change for the per-call lang. With the v18 fix,
        // stream() should pick this up even though current lang ("en") didn't
        // change. Before the fix, the stream stayed stuck on the initial value.
        translate.setTranslation("de", { GREETING: "Hallo (updated)" });
    });

    it("getStreamOnTranslationChange() should return translation from the specified language", (done) => {
        translate
            .getStreamOnTranslationChange("GREETING", undefined, "de")
            .pipe(first())
            .subscribe((result) => {
                expect(result).toEqual("Hallo");
                done();
            });
    });

    it("translate() should return translation from the specified language (string)", () => {
        const result = translate.translate("GREETING", undefined, "de");
        expect(result()).toEqual("Hallo");
    });

    it("translate() should react to lang signal changes", () => {
        const lang = signal<string>("de");
        const result = translate.translate("GREETING", undefined, lang);
        expect(result()).toEqual("Hallo");

        lang.set("en");
        expect(result()).toEqual("Hello");
    });

    it("instant() with array keys should return translations from the specified language", () => {
        const result = translate.instant(["GREETING", "ONLY_DE"], undefined, "de");
        expect(result).toEqual({ GREETING: "Hallo", ONLY_DE: "Nur Deutsch" });
    });
});

describe("TranslateService (F3 — Subject completion on destroy)", () => {
    it("completes _onLangChange when the service is destroyed", (done) => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        const service = TestBed.inject(TranslateService);

        let completed = false;
        service.onLangChange.subscribe({
            complete: () => {
                completed = true;
                expect(completed).toBeTrue();
                done();
            },
        });

        // Destroying the TestBed injector triggers DestroyRef.onDestroy()
        TestBed.resetTestingModule();
    });

    it("completes _onFallbackLangChange when the service is destroyed", (done) => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        const service = TestBed.inject(TranslateService);

        let completed = false;
        service.onFallbackLangChange.subscribe({
            complete: () => {
                completed = true;
                expect(completed).toBeTrue();
                done();
            },
        });

        TestBed.resetTestingModule();
    });
});

describe("TranslateService (F6 — instant() warn dedup)", () => {
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        translate = TestBed.inject(TranslateService);
        // Pre-load "en" so we have at least one loaded lang
        translate.setTranslation("en", { KEY: "Value" });
        translate.use("en");
    });

    it("instant(_,_,lang) warns once per unloaded lang and not for loaded langs", () => {
        const warnSpy = spyOn(console, "warn");
        const warnCount = () =>
            warnSpy.calls
                .all()
                .filter((c) => (c.args[0] as string).includes("no translations are loaded")).length;

        // First call for unloaded "de" → should warn once
        translate.instant("KEY", undefined, "de");
        expect(warnCount()).toBe(1);

        // Second call for "de" → deduped, still 1
        translate.instant("KEY", undefined, "de");
        expect(warnCount()).toBe(1);

        // First call for unloaded "fr" → distinct lang, new warn → 2 total
        translate.instant("KEY", undefined, "fr");
        expect(warnCount()).toBe(2);

        // Call for loaded "en" → no warn → still 2
        translate.instant("KEY", undefined, "en");
        expect(warnCount()).toBe(2);
    });
});

describe("TranslateService (F7 — stream() emission-count lock-in)", () => {
    it("stream(_, _, currentLang) emission count on use(currentLang)", (done) => {
        TestBed.configureTestingModule({
            providers: [provideTranslateService({ loader: provideTranslateLoader(FakeLoader) })],
        });
        const service = TestBed.inject(TranslateService);
        service.setTranslation("en", { KEY: "Value" });
        service.use("en");

        let count = 0;
        // Subscribe to stream for a key with explicit current lang
        const sub = service.stream("KEY", undefined, "en").subscribe(() => {
            count++;
            if (count === 2) {
                // locks in current behavior; if you change to N, justify in PR
                expect(count).toBe(2);
                sub.unsubscribe();
                done();
            }
        });

        // Calling use() on the already-current lang re-emits onLangChange,
        // causing the stream to emit a second time
        service.use("en");
    });
});
