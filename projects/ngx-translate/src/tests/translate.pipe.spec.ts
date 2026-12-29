import { fakeAsync, TestBed, tick } from "@angular/core/testing";
import {
    provideTranslateLoader,
    provideTranslateService,
    TranslatePipe,
    TranslateService,
} from "../public-api";
import { DelayedFakeLoader } from "./test-helpers";

describe("TranslatePipe (unit)", () => {
    let translate: TranslateService;
    let translatePipe: TranslatePipe;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService({
                    loader: provideTranslateLoader(DelayedFakeLoader),
                }),
                {
                    provide: TranslatePipe,
                    useClass: TranslatePipe,
                },
            ],
        });

        translate = TestBed.inject(TranslateService);
        translatePipe = TestBed.inject(TranslatePipe);
    });

    it("is defined", () => {
        expect(TranslatePipe).toBeDefined();
        expect(translatePipe).toBeDefined();
    });

    describe("transform()", () => {
        it("should translate a string", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.use("en");

            expect(translatePipe.transform("TEST")).toEqual("This is a test");
        });

        it("should return the translated value", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.use("en");

            const result = translatePipe.transform("TEST");
            expect(result).toEqual("This is a test");
        });

        it("should translate a string with object parameters", () => {
            translate.setTranslation("en", { TEST: "This is a test {{param}}" });
            translate.use("en");

            expect(translatePipe.transform("TEST", { param: "with param" })).toEqual(
                "This is a test with param",
            );
        });

        it("preserves colons in serialized JSON parameter values", () => {
            translate.setTranslation("en", { TEST: "Meet at {{time}} via {{url}}" });
            translate.use("en");

            const params = JSON.stringify({ time: "12:30", url: "https://example.org" });
            expect(translatePipe.transform("TEST", params)).toBe(
                "Meet at 12:30 via https://example.org",
            );
        });

        it("should translate a string with object as string parameters", () => {
            translate.setTranslation("en", { TEST: "This is a test {{param}}" });
            translate.use("en");

            expect(translatePipe.transform("TEST", '{param: "with param"}')).toEqual(
                "This is a test with param",
            );
            expect(translatePipe.transform("TEST", '{"param": "with param"}')).toEqual(
                "This is a test with param",
            );
            expect(translatePipe.transform("TEST", "{param: 'with param'}")).toEqual(
                "This is a test with param",
            );
            expect(translatePipe.transform("TEST", "{'param' : 'with param'}")).toEqual(
                "This is a test with param",
            );
        });

        it("should translate a string with object as multiple string parameters", () => {
            translate.setTranslation("en", { TEST: "This is a test {{param1}} {{param2}}" });
            translate.use("en");

            expect(
                translatePipe.transform("TEST", '{param1: "with param-1", param2: "and param-2"}'),
            ).toEqual("This is a test with param-1 and param-2");
            expect(
                translatePipe.transform(
                    "TEST",
                    '{"param1": "with param-1", "param2": "and param-2"}',
                ),
            ).toEqual("This is a test with param-1 and param-2");
            expect(
                translatePipe.transform("TEST", "{param1: 'with param-1', param2: 'and param-2'}"),
            ).toEqual("This is a test with param-1 and param-2");
            expect(
                translatePipe.transform(
                    "TEST",
                    "{'param1' : 'with param-1', 'param2': 'and param-2'}",
                ),
            ).toEqual("This is a test with param-1 and param-2");
        });

        it("should translate a string with object as nested string parameters", () => {
            translate.setTranslation("en", { TEST: "This is a test {{param.one}} {{param.two}}" });
            translate.use("en");

            expect(
                translatePipe.transform(
                    "TEST",
                    '{param: {one: "with param-1", two: "and param-2"}}',
                ),
            ).toEqual("This is a test with param-1 and param-2");
            expect(
                translatePipe.transform(
                    "TEST",
                    '{"param": {"one": "with param-1", "two": "and param-2"}}',
                ),
            ).toEqual("This is a test with param-1 and param-2");
            expect(
                translatePipe.transform(
                    "TEST",
                    "{param: {one: 'with param-1', two: 'and param-2'}}",
                ),
            ).toEqual("This is a test with param-1 and param-2");
            expect(
                translatePipe.transform(
                    "TEST",
                    "{'param' : {'one': 'with param-1', 'two': 'and param-2'}}",
                ),
            ).toEqual("This is a test with param-1 and param-2");
        });

        it("should update the value when the parameters change", () => {
            translate.setTranslation("en", { TEST: "This is a test {{param}}" });
            translate.use("en");

            expect(translatePipe.transform("TEST", { param: "with param" })).toEqual(
                "This is a test with param",
            );

            // same value, should return cached result
            expect(translatePipe.transform("TEST", { param: "with param" })).toEqual(
                "This is a test with param",
            );

            // different param: should return updated value
            expect(translatePipe.transform("TEST", { param: "with param2" })).toEqual(
                "This is a test with param2",
            );
        });

        it("should update when a Date parameter is replaced", () => {
            translate.setTranslation("en", { TEST: "Date: {{date}}" });
            translate.use("en");
            const first = new Date("2020-01-01T00:00:00Z");
            const second = new Date("2021-01-01T00:00:00Z");

            expect(translatePipe.transform("TEST", { date: first })).toBe(`Date: ${first}`);
            expect(translatePipe.transform("TEST", { date: second })).toBe(`Date: ${second}`);
        });

        it("should throw if you don't give an object parameter", () => {
            translate.setTranslation("en", { TEST: "This is a test {{param}}" });
            translate.use("en");
            const param = 'param: "with param"';

            expect(() => {
                translatePipe.transform("TEST", param);
            }).toThrowError(
                SyntaxError,
                `Wrong parameter in TranslatePipe. Expected a valid Object, received: ${param}`,
            );
            expect(() => translatePipe.transform("TEST", param)).toThrowMatching(
                (error) => error.cause instanceof SyntaxError,
            );
        });

        it("should return given falsy or non length query", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.use("en");

            /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
            expect(translatePipe.transform(null as any)).toBeNull();

            /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
            expect(translatePipe.transform(undefined as any)).toBeUndefined();

            /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
            expect(translatePipe.transform(1234 as any)).toBe(1234);
        });

        it("should still translate an array of keys (untyped callers)", () => {
            translate.setTranslation("en", { HELLO: "Hello", BYE: "Bye" });
            translate.use("en");

            /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
            expect(translatePipe.transform(["HELLO", "BYE"] as any)).toEqual({
                HELLO: "Hello",
                BYE: "Bye",
            });
        });

        /*
        it("translate text with 'default' message id" , () => {
            prepare();

            const fixture = TestBed.createComponent(AppTranslationIdDefaultComponent);

            translate.setTranslation("en", {"default": "This is some default text"});

            fixture.detectChanges();
            expect(fixture.debugElement.nativeElement.innerHTML).toEqual("default");
            translate.setFallbackLang('en');
            fixture.detectChanges();
            expect(fixture.debugElement.nativeElement.innerHTML).toEqual("This is some default text");
        });
         */
    });

    describe("updates - sync", () => {
        it("on default lang change", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.setTranslation("fr", { TEST: "C'est un test" });
            translate.setFallbackLang("en");

            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            translate.setFallbackLang("fr");

            expect(translatePipe.transform("TEST")).toEqual("C'est un test");
        });

        it("on lang change", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.setTranslation("fr", { TEST: "C'est un test" });
            translate.use("en");

            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            translate.use("fr");

            expect(translatePipe.transform("TEST")).toEqual("C'est un test");
        });

        it("should update the translation if the language is reloaded", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.use("en");

            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            translate.setTranslation("en", { TEST: "Another one!" });

            expect(translatePipe.transform("TEST")).toEqual("Another one!");
        });

        it("should update the translation if the default lang changes when using it as fallback", () => {
            translate.setTranslation("en", { TEST: "This is a test" });
            translate.setTranslation("fr", { "no-test": "C'est un test" });
            translate.setFallbackLang("en");
            translate.use("fr");

            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            translate.setTranslation("en", { TEST: "Another test" });

            expect(translatePipe.transform("TEST")).toEqual("Another test");
        });
    });

    describe("updates - async", () => {
        it("on default lang change", fakeAsync(() => {
            translate.setFallbackLang("en");
            tick(10);
            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            translate.setFallbackLang("fr");
            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            tick(10);
            expect(translatePipe.transform("TEST")).toEqual("C'est un test");
        }));

        it("on lang change", fakeAsync(() => {
            translate.use("en");
            tick(10);
            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            translate.use("fr");
            expect(translatePipe.transform("TEST")).toEqual("This is a test");

            tick(10);
            expect(translatePipe.transform("TEST")).toEqual("C'est un test");
        }));
    });
});
