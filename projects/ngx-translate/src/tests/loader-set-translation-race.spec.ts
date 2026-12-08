import { Injector } from "@angular/core";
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

describe("TranslateService loader vs setTranslation race (#842)", () => {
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
            injector.destroy();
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
        return { service, first$, reload$, destroy: () => injector.destroy() };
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
            injector.destroy();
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
            injector.destroy();
        }
    });
});