import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { TranslateService } from "./translate.service";
import { InterpolationParameters, StrictTranslation } from "./translate.service.interface";
import { isDefinedAndNotNull, isString } from "./util";

interface ExtendedNode extends Text {
    originalContent: string;
    currentValue?: string;
    /** Full DOM text after the last `setContent`, including surrounding whitespace. */
    lastRenderedContent?: string;
    lastKey: string | null;
    data: string;
}

/**
 * @deprecated Using element content as a translation key is deprecated and
 * will be removed in v19. Use `[translate]="'KEY'"` or `*translateBlock="let t"`
 * instead.
 */
export class ContentKeyHandler {
    private lastParams?: InterpolationParameters;

    constructor(
        private element: ElementRef,
        private changeDetectorRef: ChangeDetectorRef,
        private translateService: TranslateService,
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
        if (!nodes.length) {
            return;
        }

        nodes.forEach((n) => {
            const node = n as ExtendedNode;
            if (node.nodeType !== 3) {
                return;
            }

            const content = this.getContent(node);

            const trimmedContent = content.trim();

            if (forceUpdate) {
                if (!trimmedContent.length) {
                    if (!node.originalContent?.trim()) {
                        this.clearKeyState(node);
                    } else if (node.originalContent) {
                        const key = node.originalContent.trim();
                        this.updateValue(key, node, currentParams, true);
                    }
                    return;
                }

                const keyChanged = node.lastKey !== null && trimmedContent !== node.lastKey;
                if (keyChanged && content !== node.lastRenderedContent) {
                    node.originalContent = content;
                    this.updateValue(trimmedContent, node, currentParams, true);
                    return;
                }

                node.lastKey = null;
                if (node.originalContent) {
                    const key = node.originalContent.trim();
                    if (key.length) {
                        this.updateValue(key, node, currentParams, true);
                    }
                }
                return;
            }

            if (!trimmedContent.length) {
                const storedKey = node.originalContent?.trim();
                if (storedKey && content.length > 0) {
                    return;
                }
                this.clearKeyState(node);
                this.setContent(node, content);
                return;
            }

            if (content !== node.lastRenderedContent) {
                node.originalContent = content;
                const refreshLayout = trimmedContent === node.lastKey;
                this.updateValue(trimmedContent, node, currentParams, refreshLayout);
            } else if (
                node.lastKey !== null &&
                trimmedContent !== node.lastKey &&
                this.translateService.instant(trimmedContent, currentParams) !==
                    this.translateService.instant(node.lastKey, currentParams)
            ) {
                node.originalContent = content;
                this.updateValue(trimmedContent, node, currentParams, true);
            }
        });
    }

    private updateValue(
        key: string,
        node: ExtendedNode,
        currentParams: InterpolationParameters | undefined,
        forceUpdate = false,
    ): void {
        if (!key) {
            return;
        }

        if (!forceUpdate && node.lastKey === key && this.lastParams === currentParams) {
            return;
        }

        this.lastParams = currentParams;

        const res: StrictTranslation = this.translateService.instant(key, currentParams);

        node.lastKey = key;
        if (!node.originalContent) {
            node.originalContent = this.getContent(node);
        }

        if (isString(res)) {
            node.currentValue = res;
        } else if (!isDefinedAndNotNull(res)) {
            node.currentValue = node.originalContent || key;
        } else {
            node.currentValue = JSON.stringify(res);
        }

        const rendered = node.originalContent.replace(key, node.currentValue);
        this.setContent(node, rendered);
        node.lastRenderedContent = rendered;
        this.changeDetectorRef.markForCheck();
    }

    private clearKeyState(node: ExtendedNode): void {
        node.lastKey = null;
        node.originalContent = "";
        node.lastRenderedContent = undefined;
        node.currentValue = undefined;
    }

    private getContent(node: ExtendedNode): string {
        return (isDefinedAndNotNull(node.textContent) ? node.textContent : node.data) as string;
    }

    private setContent(node: ExtendedNode, content: string): void {
        if (isDefinedAndNotNull(node.textContent)) {
            node.textContent = content;
        } else {
            node.data = content;
        }
    }
}
