import { ChangeDetectorRef, ElementRef, Renderer2 } from "@angular/core";
import { ContentKeyHandler } from "../lib/translate-content-key";
import { TranslateService } from "../lib/translate.service";

describe("ContentKeyHandler", () => {
    const translations: Record<string, string> = {
        KEY_A: "KEY_B",
        KEY_B: "Second",
        KEY_ONE: "KEY_ONE",
        TEST: "",
    };

    const makeHandler = (initialText: string, instant = (key: string) => translations[key] ?? key) => {
        const el = document.createElement("div");
        el.appendChild(document.createTextNode(initialText));
        const elementRef = { nativeElement: el } as ElementRef;
        const cdRef = { markForCheck: jasmine.createSpy("markForCheck") } as unknown as ChangeDetectorRef;
        const translateService = { instant } as unknown as TranslateService;
        const renderer = {
            setValue: (node: Text, value: string) => {
                node.data = value;
            },
        } as Renderer2;
        const handler = new ContentKeyHandler(elementRef, cdRef, translateService, renderer);
        return { handler, el, cdRef, translateService };
    };

    const textOf = (el: HTMLElement) => el.textContent ?? "";

    beforeEach(() => {
        spyOn(console, "warn");
    });

    it("does not chain translated text into another lookup on the next check", () => {
        const { handler, el } = makeHandler("KEY_A");
        handler.checkNodes(undefined);
        expect(textOf(el)).toBe("KEY_B");

        handler.checkNodes(undefined);
        expect(textOf(el)).toBe("KEY_B");
    });

    it("keeps showing the translation while the source key is unchanged", () => {
        const { handler, el } = makeHandler("KEY_A");
        handler.checkNodes(undefined);
        expect(textOf(el)).toBe("KEY_B");

        handler.checkNodes(undefined);
        handler.checkNodes(undefined);
        expect(textOf(el)).toBe("KEY_B");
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
        const instant = jasmine.createSpy("instant").and.callFake((key: string) => translations[key] ?? key);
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

    it("does not look up rendered output on idle checks", () => {
        const instant = jasmine.createSpy("instant").and.callFake((key: string) => translations[key] ?? key);
        const { handler } = makeHandler("KEY_A", instant);
        handler.checkNodes(undefined);
        instant.calls.reset();

        handler.checkNodes(undefined);
        expect(instant).not.toHaveBeenCalled();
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
        const instant = jasmine.createSpy("instant").and.callFake((key: string) => translations[key] ?? key);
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
