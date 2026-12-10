import { ChangeDetectorRef, ElementRef, Renderer2 } from "@angular/core";
import { ContentKeyHandler } from "../lib/translate-content-key";
import { TranslateService } from "../lib/translate.service";

/**
 * Regression spec for commit d5ba88e:
 * ContentKeyHandler changed from once-per-page console.warn to per-instance
 * console.warn that includes the offending element as the second argument.
 * These tests lock in that behavior so a future "deduplication" refactor
 * cannot silently revert it.
 */
describe("TranslateDirective — deprecated content-as-key", () => {
    const DEPRECATION_MSG = "Using element content as a translation key";

    const makeElementRef = (tagName = "DIV"): ElementRef => {
        const el = document.createElement(tagName);
        return { nativeElement: el } as ElementRef;
    };

    const makeCdRef = (): ChangeDetectorRef =>
        ({ markForCheck: () => undefined }) as unknown as ChangeDetectorRef;

    const makeTranslateServiceStub = (): TranslateService =>
        ({
            instant: (key: string) => key,
            onTranslationRefresh: { pipe: () => ({ subscribe: () => undefined }) },
        }) as unknown as TranslateService;

    const makeRenderer = (): Renderer2 =>
        ({
            setValue: () => undefined,
            setProperty: () => undefined,
        }) as unknown as Renderer2;

    it("warns once per element when content is used as key", () => {
        const spy = spyOn(console, "warn");

        const el1 = makeElementRef("DIV");
        const el2 = makeElementRef("SPAN");
        const cd = makeCdRef();
        const svc = makeTranslateServiceStub();

        const renderer = makeRenderer();
        new ContentKeyHandler(el1, cd, svc, renderer);
        new ContentKeyHandler(el2, cd, svc, renderer);

        const deprecationCalls = spy.calls
            .all()
            .filter((c) => typeof c.args[0] === "string" && c.args[0].includes(DEPRECATION_MSG));

        expect(deprecationCalls.length).toBe(2);
    });

    it("writes translated text via renderer without global Node", () => {
        spyOn(console, "warn");

        const textNode = {
            nodeType: 3,
            data: "HELLO",
            textContent: "HELLO",
            lookupKey: undefined as string | undefined,
            lastKey: null as string | null,
            originalContent: undefined as string | undefined,
            currentValue: undefined as string | undefined,
        };
        const textNodes = [textNode];
        const childNodes = {
            length: textNodes.length,
            forEach(cb: (n: unknown) => void) {
                textNodes.forEach(cb);
            },
        } as unknown as NodeList;
        const el = { nativeElement: { childNodes } } as ElementRef;

        const setValue = jasmine.createSpy("setValue");
        const renderer = {
            setValue,
            setProperty: jasmine.createSpy("setProperty"),
        } as unknown as Renderer2;

        const svc = {
            instant: (key: string) => (key === "HELLO" ? "Bonjour" : key),
            onTranslationRefresh: { pipe: () => ({ subscribe: () => undefined }) },
        } as unknown as TranslateService;

        const savedNode = (globalThis as { Node?: typeof Node }).Node;
        try {
            delete (globalThis as { Node?: typeof Node }).Node;

            const handler = new ContentKeyHandler(el, makeCdRef(), svc, renderer);
            handler.checkNodes(undefined);

            expect(setValue).toHaveBeenCalledWith(textNode, "Bonjour");
        } finally {
            if (savedNode !== undefined) {
                (globalThis as { Node: typeof Node }).Node = savedNode;
            }
        }
    });

    it("includes the offending element as the second console.warn arg", () => {
        const spy = spyOn(console, "warn");

        const el = makeElementRef("DIV");
        const cd = makeCdRef();
        const svc = makeTranslateServiceStub();

        new ContentKeyHandler(el, cd, svc, makeRenderer());

        const deprecationCall = spy.calls
            .all()
            .find((c) => typeof c.args[0] === "string" && c.args[0].includes(DEPRECATION_MSG));

        expect(deprecationCall).toBeDefined();
        expect(deprecationCall!.args[1]).toBeInstanceOf(HTMLElement);
        expect((deprecationCall!.args[1] as HTMLElement).tagName).toBe("DIV");
    });
});
