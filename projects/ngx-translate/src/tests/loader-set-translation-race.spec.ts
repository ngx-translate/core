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

/**
 * Regression for https://github.com/ngx-translate/core/issues/842
 */
describe("TranslateService loader vs setTranslation race (#842)", () => {
    let translate: TranslateService;

    class SlowLoader implements TranslateLoader {
        getTranslation(lang: string): Observable<TranslationObject> {
            return timer(10).pipe(
                map(() => ({
                    FROM_LOADER: `${lang}-from-loader`,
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
        expect(translate.instant("FROM_LOADER")).toBe("FROM_LOADER");

        tick(10);

        expect(translate.instant("FROM_MANUAL")).toBe("manual");
        expect(translate.instant("FROM_LOADER")).toBe("en-from-loader");
        expect(translate.instant("TEST")).toBe("loader test");
    }));

    it("reloadLang still replaces translations when nothing was added during the load", fakeAsync(() => {
        translate.use("en");
        tick(10);

        translate.setTranslation("en", { EXTRA: "extra" }, true);
        expect(translate.instant("EXTRA")).toBe("extra");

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

            expect(service.instant("NEW")).toBe("new");
            expect(service.instant("OLD")).toBe("OLD");
        } finally {
            injector.destroy();
        }
    });
});
