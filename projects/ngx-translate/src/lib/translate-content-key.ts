import { ChangeDetectorRef, ElementRef, Renderer2 } from "@angular/core";
import { TranslateService } from "./translate.service";
import { InterpolationParameters, StrictTranslation } from "./translate.service.interface";
import { isDefinedAndNotNull, isString } from "./util";

/**
 * @deprecated Using element content as a translation key is deprecated and
 * will be removed in v19. Use `[translate]="'KEY'"` or `*translateBlock="let t"`
 * instead.
 */
export class ContentKeyHandler {
    private readonly renderedNodes = new WeakMap<Text, { source: string; output: string }>();

    constructor(
        private element: ElementRef,
        private changeDetectorRef: ChangeDetectorRef,
        private translateService: TranslateService,
        private renderer: Renderer2,
    ) {
        // Pass the offending element as a second `console.warn` arg so DevTools
        // can highlight it. Warn per element rather than once-per-page because
        // a single console line for an entire app of 50+ legacy elements is
        // not actionable; this matches the spirit of Angular's own
        // deprecation warnings (e.g. `provideHttpClient` migration warnings).
        console.warn(
            "@ngx-translate/core: Using element content as a translation key " +
                "is deprecated and will be removed in v19. " +
                'Use [translate]="\'KEY\'" or *translateBlock="let t" instead.',
            this.element?.nativeElement,
        );
    }

    checkNodes(currentParams: InterpolationParameters | undefined, forceUpdate = false): void {
        const nodes: NodeList = this.element.nativeElement.childNodes;

        nodes.forEach((node) => {
            if (node.nodeType !== 3) {
                return;
            }

            const textNode = node as Text;
            let source = textNode.textContent ?? textNode.data;
            const previous = this.renderedNodes.get(textNode);
            if (previous?.output === source) {
                if (!forceUpdate) {
                    return;
                }

                source = previous.source;
            }

            const key = source.trim();
            if (!key) {
                this.renderedNodes.delete(textNode);
                return;
            }

            const translation: StrictTranslation = this.translateService.instant(
                key,
                currentParams,
            );
            let value = source;
            if (isString(translation)) {
                value = translation;
            } else if (isDefinedAndNotNull(translation)) {
                value = JSON.stringify(translation);
            }

            const output = source.replace(key, value);
            this.renderer.setValue(textNode, output);
            this.renderedNodes.set(textNode, { source, output });
            this.changeDetectorRef.markForCheck();
        });
    }
}
