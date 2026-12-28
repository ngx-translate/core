import { EnvironmentInjector, Injector } from "@angular/core";
import { fakeAsync, TestBed, tick } from "@angular/core/testing";
import { Observable, Subject, timer } from "rxjs";
import { map } from "rxjs/operators";
import {
    provideTranslateLoader,
    provideTranslateService,
    TranslateLoader,
    TranslateService,
    TranslationObject,
} from "../public-api";
import { provideTestableTranslateService } from "./test-helpers";

type PlainTranslations = Record<string, unknown>;

function destroyInjector(injector: Injector): void {
    // Angular <20 types Injector.create() as Injector, without destroy().
    (injector as EnvironmentInjector).destroy();
}

describe("TranslateService loader vs setTranslation race", () => {
    let translate: TranslateService;

    class SlowLoader implements TranslateLoader {
        getTranslation(lang: string): Observable<TranslationObject> {
            return timer(10).pipe(
                map(() => ({
                    FROM_LOADER: lang + "-from-loader",
                    TEST: "loader test",
                })),
            );
        }
    }

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTestableTranslateService({ loader: provideTranslateLoader(SlowLoader) }),
            ],
        });
        translate = TestBed.inject(TranslateService);
    });

    it("keeps setTranslation merges when the loader completes later", fakeAsync(() => {
        translate.use("en");
        translate.setTranslation("en", { FROM_MANUAL: "manual" }, true);
        expect(translate.instant("FROM_MANUAL")).toBe("manual");
        tick(10);
        expect(translate.instant("FROM_MANUAL")).toBe("manual");
        expect(translate.instant("FROM_LOADER")).toBe("en-from-loader");
    }));

    it("reloadLang still replaces translations when nothing was added during the load", fakeAsync(() => {
        translate.use("en");
        tick(10);
        translate.setTranslation("en", { EXTRA: "extra" }, true);
        translate.reloadLang("en");
        tick(10);
        expect(translate.instant("TEST")).toBe("loader test");
        expect(translate.instant("EXTRA")).toBe("EXTRA");
    }));

    it("drops obsolete loader keys when overlapping loads finish", () => {
        const first$ = new Subject<TranslationObject>();
        const reload$ = new Subject<TranslationObject>();
        const pending = [first$, reload$];
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => pending.shift()! },
                    },
                }),
            ],
        });
        try {
            const service = injector.get(TranslateService);
            service.use("en");
            service.reloadLang("en");
            first$.next({ OLD: "old" });
            first$.complete();
            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({ NEW: "new" });
        } finally {
            destroyInjector(injector);
        }
    });

    function createOverlappingEnLoads() {
        const first$ = new Subject<TranslationObject>();
        const reload$ = new Subject<TranslationObject>();
        const pending = [first$, reload$];
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => pending.shift()! },
                    },
                }),
            ],
        });
        const service = injector.get(TranslateService);
        service.use("en");
        service.reloadLang("en");
        return { service, first$, reload$, destroy: () => destroyInjector(injector) };
    }


    it("keeps manual merges across overlapping reload with manual write before stale response", () => {
        const { service, first$, reload$, destroy } = createOverlappingEnLoads();
        try {
            service.setTranslation("en", { MANUAL: "manual" }, true);
            first$.next({ OLD: "old" });
            first$.complete();
            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({
                MANUAL: "manual",
                NEW: "new",
            });
        } finally {
            destroy();
        }
    });

    it("keeps manual merges when the reload response arrives before the stale response", () => {
        const { service, first$, reload$, destroy } = createOverlappingEnLoads();
        try {
            service.setTranslation("en", { MANUAL: "manual" }, true);
            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({
                MANUAL: "manual",
                NEW: "new",
            });
            first$.next({ OLD: "old" });
            first$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({
                MANUAL: "manual",
                NEW: "new",
            });
        } finally {
            destroy();
        }
    });

    it("does not let a superseded load consume the merge flag for the replacement load", () => {
        const { service, first$, reload$, destroy } = createOverlappingEnLoads();
        try {
            service.setTranslation("en", { MANUAL: "manual" }, true);
            // Stale response is superseded but still had a registry token during overlap.
            first$.next({ OLD: "old" });
            first$.complete();
            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({
                MANUAL: "manual",
                NEW: "new",
            });
        } finally {
            destroy();
        }
    });

    it("keeps manual merges across overlapping reload with manual write after stale response", () => {
        const { service, first$, reload$, destroy } = createOverlappingEnLoads();
        try {
            first$.next({ OLD: "old" });
            first$.complete();
            service.setTranslation("en", { MANUAL: "manual" }, true);
            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({
                MANUAL: "manual",
                NEW: "new",
            });
        } finally {
            destroy();
        }
    });

    it("keeps manual merges when resetLang clears the registry but the load is still pending", () => {
        const pending$ = new Subject<TranslationObject>();
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => pending$ },
                    },
                }),
            ],
        });
        try {
            const service = injector.get(TranslateService);
            service.use("en");
            service.resetLang("en");
            service.setTranslation("en", { MANUAL: "manual" }, true);
            pending$.next({ FROM_LOADER: "loader" });
            pending$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({
                MANUAL: "manual",
                FROM_LOADER: "loader",
            });
        } finally {
            destroyInjector(injector);
        }
    });

    it("resetLang without reload still lets a pending loader response populate the store", () => {
        const pending$ = new Subject<TranslationObject>();
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => pending$ },
                    },
                }),
            ],
        });
        try {
            const service = injector.get(TranslateService);
            service.use("en");
            service.resetLang("en");
            pending$.next({ AFTER_RESET: "value" });
            pending$.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({
                AFTER_RESET: "value",
            });
        } finally {
            destroyInjector(injector);
        }
    });

    it("use() waits for a superseding reloadLang before activating the language", () => {
        const { service, first$, reload$, destroy } = createOverlappingEnLoads();
        try {
            const langChanges: PlainTranslations[] = [];
            service.onLangChange.subscribe((event) => {
                langChanges.push(event.translations as PlainTranslations);
            });
            first$.next({ OLD: "old" });
            first$.complete();
            expect(langChanges).toEqual([]);
            expect(service.hasTranslationKey("OLD", "en")).toBe(false);
            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(langChanges.at(-1)).toEqual({ NEW: "new" });
            expect(service.instant("NEW")).toBe("new");
        } finally {
            destroy();
        }
    });

    it("onFallbackLangChange carries manual keys merged during the load", () => {
        const pending$ = new Subject<TranslationObject>();
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => pending$ },
                    },
                }),
            ],
        });
        try {
            const service = injector.get(TranslateService);
            let eventTranslations: PlainTranslations | undefined;
            service.onFallbackLangChange.subscribe((event) => {
                eventTranslations = event.translations as PlainTranslations;
            });
            service.setFallbackLang("en");
            service.setTranslation("en", { MANUAL: "manual" }, true);
            pending$.next({ FROM_LOADER: "loader" });
            pending$.complete();
            expect(eventTranslations).toEqual(service.getTranslations("en") as PlainTranslations);
        } finally {
            destroyInjector(injector);
        }
    });

    it("use() returned observable waits for a superseding reloadLang before emitting", () => {
        const first$ = new Subject<TranslationObject>();
        const reload$ = new Subject<TranslationObject>();
        const pending = [first$, reload$];
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => pending.shift()! },
                    },
                }),
            ],
        });
        try {
            const service = injector.get(TranslateService);
            service.setTranslation("de", { HALLO: "hallo" });
            service.use("de");

            const received: PlainTranslations[] = [];
            service.use("en").subscribe((translations) => {
                received.push(translations as PlainTranslations);
            });
            service.reloadLang("en");

            first$.next({ OLD: "old" });
            first$.complete();
            expect(received).toEqual([]);
            expect(service.getCurrentLang()).toBe("de");
            expect(service.getTranslations("en")).toBeUndefined();

            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(received).toEqual([{ NEW: "new" }]);
            expect(service.getCurrentLang()).toBe("en");
            expect(service.getTranslations("en") as PlainTranslations).toEqual({ NEW: "new" });
        } finally {
            destroyInjector(injector);
        }
    });

    it("setFallbackLang waits for a superseding reloadLang before emitting onFallbackLangChange", () => {
        const first$ = new Subject<TranslationObject>();
        const reload$ = new Subject<TranslationObject>();
        const pending = [first$, reload$];
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => pending.shift()! },
                    },
                }),
            ],
        });
        try {
            const service = injector.get(TranslateService);
            const fallbackEvents: PlainTranslations[] = [];
            service.onFallbackLangChange.subscribe((event) => {
                fallbackEvents.push(event.translations as PlainTranslations);
            });

            service.setFallbackLang("en");
            service.reloadLang("en");

            first$.next({ OLD: "old" });
            first$.complete();
            expect(fallbackEvents).toEqual([]);

            reload$.next({ NEW: "new" });
            reload$.complete();
            expect(fallbackEvents).toEqual([{ NEW: "new" }]);
        } finally {
            destroyInjector(injector);
        }
    });

    it("does not mark completed loads for merge or retain obsolete generation IDs across reloads", () => {
        const loads = [
            new Subject<TranslationObject>(),
            new Subject<TranslationObject>(),
            new Subject<TranslationObject>(),
        ];
        const injector = Injector.create({
            providers: [
                provideTranslateService({
                    loader: {
                        provide: TranslateLoader,
                        useValue: { getTranslation: () => loads.shift()! },
                    },
                }),
            ],
        });
        try {
            const service = injector.get(TranslateService);
            const internal = service as unknown as {
                mergeLoaderResultAtGeneration: Map<string, Set<number>>;
                pendingLoadGenerations: Map<string, Set<number>>;
            };

            const load1 = loads[0];
            service.use("en");
            load1.next({ A: "a" });
            load1.complete();

            service.setTranslation("en", { Z: "z" }, true);
            expect(internal.mergeLoaderResultAtGeneration.size).toBe(0);
            expect(internal.pendingLoadGenerations.size).toBe(0);

            const load2 = loads[0];
            service.reloadLang("en");
            load2.next({ B: "b" });
            load2.complete();
            expect(service.getTranslations("en") as PlainTranslations).toEqual({ B: "b" });
            expect(internal.mergeLoaderResultAtGeneration.size).toBe(0);
            expect(internal.pendingLoadGenerations.size).toBe(0);

            const load3 = loads[0];
            service.reloadLang("en");
            service.setTranslation("en", { MANUAL: "m" }, true);
            service.deleteLanguage("en");
            load3.next({ C: "c" });
            load3.complete();
            expect(internal.mergeLoaderResultAtGeneration.size).toBe(0);
            expect(internal.pendingLoadGenerations.size).toBe(0);
        } finally {
            destroyInjector(injector);
        }
    });
});
