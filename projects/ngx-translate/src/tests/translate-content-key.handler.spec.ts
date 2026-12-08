import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { ContentKeyHandler } from "../lib/translate-content-key";
import { TranslateService } from "../lib/translate.service";

describe("ContentKeyHandler", () => {
    const translations: Record<string, string> = {
        KEY_A: "KEY_B",
        KEY_B: "Second",
        TEST: "",
    };

    const makeHandler = (initialText: string, instant = (key: string) => translations[key] ?? key) => {
        const el = document.createElement("div");
        el.appendChild(document.createTextNode(initialText));
        const elementRef = { nativeElement: el } as ElementRef;
        const cdRef = { markForCheck: jasmine.createSpy("markForCheck") } as unknown as ChangeDetectorRef;
        const translateService = { instant } as unknown as TranslateService;
        const handler = new ContentKeyHandler(elementRef, cdRef, translateService);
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

    it("adopts a collision key on a later check", () => {
        const { handler, el } = makeHandler("KEY_A");
        handler.checkNodes(undefined);
        expect(textOf(el)).toBe("KEY_B");

        handler.checkNodes(undefined);
        handler.checkNodes(undefined);
        expect(textOf(el)).toBe("Second");
    });

    it("refreshes from the stored key when an empty translation leaves whitespace-only DOM", () => {
        const instant = jasmine.createSpy("instant").and.callFake((key: string) => translations[key] ?? key);
        const { handler, el } = makeHandler(" TEST ", instant);

        handler.checkNodes(undefined);
        expect(textOf(el).trim()).toBe("");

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

        handler.checkNodes(undefined, true);
        expect(instant).toHaveBeenCalledWith("TEST", undefined);
    });
});