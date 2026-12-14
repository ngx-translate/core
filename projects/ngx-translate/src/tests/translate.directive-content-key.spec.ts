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

    const makeTranslateServiceStub = (instant = (key: string) => key): TranslateService =>
        ({
            instant,
            onTranslationRefresh: { pipe: () => ({ subscribe: () => undefined }) },
        }) as unknown as TranslateService;

    const makeRenderer = (setValue: Renderer2["setValue"] = () => undefined): Renderer2 =>
        ({
            setValue,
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
        const renderer = makeRenderer(setValue);

        const svc = makeTranslateServiceStub((key) => (key === "HELLO" ? "Bonjour" : key));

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

    describe("ContentKeyHandler", () => {
        const translations: Record<string, string> = {
            KEY_A: "KEY_B",
            KEY_B: "Second",
            KEY_ONE: "KEY_ONE",
            TEST: "",
        };

        const makeHandler = (
            initialText: string,
            instant = (key: string) => translations[key] ?? key,
        ) => {
            const elementRef = makeElementRef();
            const el: HTMLElement = elementRef.nativeElement;
            const node = document.createTextNode(initialText);
            el.appendChild(node);
            const setValue = jasmine
                .createSpy("setValue")
                .and.callFake((text: Text, value: string) => {
                    text.data = value;
                });
            const handler = new ContentKeyHandler(
                elementRef,
                makeCdRef(),
                makeTranslateServiceStub(instant),
                makeRenderer(setValue),
            );
            return { handler, el, node, setValue };
        };

        const textOf = (el: HTMLElement) => el.textContent ?? "";

        beforeEach(() => {
            spyOn(console, "warn");
        });

        it("keeps the rendered translation across repeated idle checks without looking it up", () => {
            const instant = jasmine
                .createSpy("instant")
                .and.callFake((key: string) => translations[key] ?? key);
            const { handler, el } = makeHandler("KEY_A", instant);
            handler.checkNodes(undefined);
            expect(textOf(el)).toBe("KEY_B");
            instant.calls.reset();

            handler.checkNodes(undefined);
            handler.checkNodes(undefined);
            expect(textOf(el)).toBe("KEY_B");
            expect(instant).not.toHaveBeenCalled();
        });

        it("translates when the source key changes to a collision value", () => {
            const { handler, el } = makeHandler("KEY_A");
            handler.checkNodes(undefined);
            expect(textOf(el)).toBe("KEY_B");

            el.firstChild!.textContent = " KEY_B ";
            handler.checkNodes(undefined);
            expect(textOf(el)).toBe(" Second ");
        });

        it("clears the cached key when interpolation becomes whitespace-only", () => {
            const instant = jasmine
                .createSpy("instant")
                .and.callFake((key: string) => translations[key] ?? key);
            const { handler, el } = makeHandler("KEY_ONE", instant);
            handler.checkNodes(undefined);
            expect(textOf(el)).toBe("KEY_ONE");

            el.firstChild!.textContent = " ";
            handler.checkNodes(undefined);
            instant.calls.reset();

            handler.checkNodes(undefined, true);
            expect(instant).not.toHaveBeenCalled();
            expect(textOf(el)).toBe(" ");
        });

        it("uses the first key written to blank content during a forced refresh", () => {
            const { handler, el, node } = makeHandler("");
            handler.checkNodes(undefined);

            node.data = "KEY_B";
            handler.checkNodes(undefined, true);

            expect(textOf(el)).toBe("Second");
        });

        it("leaves a blank text node untouched on repeated checks", () => {
            const { handler, setValue } = makeHandler(" ");
            handler.checkNodes(undefined);
            handler.checkNodes(undefined);
            handler.checkNodes(undefined, true);

            expect(setValue).not.toHaveBeenCalled();
        });

        it("keeps the binding blank when it is cleared before a forced refresh", () => {
            const instant = jasmine.createSpy("instant").and.returnValue("First");
            const { handler, el } = makeHandler("KEY_ONE", instant);
            handler.checkNodes(undefined);
            expect(textOf(el)).toBe("First");

            el.firstChild!.textContent = "";
            instant.calls.reset();
            handler.checkNodes(undefined, true);

            expect(instant).not.toHaveBeenCalled();
            expect(textOf(el)).toBe("");
        });

        it("refreshes from the stored key when an empty translation leaves whitespace-only DOM", () => {
            const instant = jasmine
                .createSpy("instant")
                .and.callFake((key: string) => translations[key] ?? key);
            const { handler, el } = makeHandler(" TEST ", instant);

            handler.checkNodes(undefined);
            expect(textOf(el).trim()).toBe("");

            instant.calls.reset();
            handler.checkNodes(undefined, true);
            expect(instant).toHaveBeenCalledWith("TEST", undefined);
        });

        it("refreshes from the stored key when an empty translation clears non-padded DOM", () => {
            const instant = jasmine.createSpy("instant").and.returnValue("");
            const { handler, el } = makeHandler("TEST", instant);

            handler.checkNodes(undefined);
            expect(textOf(el)).toBe("");

            handler.checkNodes(undefined);
            expect(textOf(el)).toBe("");

            instant.calls.reset();
            handler.checkNodes(undefined, true);
            expect(instant).toHaveBeenCalledWith("TEST", undefined);
        });
    });
});
