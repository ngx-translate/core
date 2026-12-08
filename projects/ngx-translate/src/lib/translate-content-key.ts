import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { TranslateService } from "./translate.service";
import { InterpolationParameters, StrictTranslation } from "./translate.service.interface";
import { isDefinedAndNotNull, isString } from "./util";

interface ExtendedNode extends Text {
    originalContent: string;
    currentValue?: string;
    /** Full DOM text after the last `setContent`, including surrounding whitespace. */
    lastRenderedContent?: string;
    /** Last trimmed text observed while scanning this node. */
    lastObservedTrimmed?: string;
    deferredCollisionLastKey?: string | null;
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
            const trimmedChanged = trimmedContent !== node.lastObservedTrimmed;

            if (forceUpdate) {
                if (!trimmedContent.length) {
                    const storedKey = node.originalContent?.trim();
                    if (!storedKey || !node.lastKey) {
                        this.clearKeyState(node);
                        this.setContent(node, content);
                    } else if (node.lastKey === storedKey || content.length > 0) {
                        this.updateValue(storedKey, node, currentParams, true);
                    } else {
                        this.clearKeyState(node);
                        this.setContent(node, content);
                    }
                    this.syncObservedTrimmed(node);
                    return;
                }

                if (node.lastKey !== null && content !== node.lastRenderedContent) {
                    node.originalContent = content;
                    this.updateValue(trimmedContent, node, currentParams, true);
                    this.syncObservedTrimmed(node);
                    return;
                }

                node.lastKey = null;
                if (node.originalContent) {
                    const key = node.originalContent.trim();
                    if (key.length) {
                        this.updateValue(key, node, currentParams, true);
                    }
                }
                this.syncObservedTrimmed(node);
                return;
            }

            if (!trimmedContent.length) {
                const storedKey = node.originalContent?.trim();
                if (storedKey && content.length > 0) {
                    this.syncObservedTrimmed(node);
                    return;
                }
                if (
                    storedKey &&
                    node.lastKey === storedKey &&
                    content === node.lastRenderedContent
                ) {
                    this.syncObservedTrimmed(node);
                    return;
                }
                this.clearKeyState(node);
                this.setContent(node, content);
                this.syncObservedTrimmed(node);
                return;
            }

            const translatedFromLastKey =
                node.lastKey !== null
                    ? this.translateService.instant(node.lastKey, currentParams)
                    : null;
            const collisionAdopt =
                node.lastKey !== null &&
                trimmedContent !== node.lastKey &&
                isString(translatedFromLastKey) &&
                trimmedContent === translatedFromLastKey &&
                this.translateService.instant(trimmedContent, currentParams) !== trimmedContent;

            if (collisionAdopt) {
                if (node.deferredCollisionLastKey === node.lastKey) {
                    node.deferredCollisionLastKey = undefined;
                    node.lastRenderedContent = undefined;
                    node.originalContent = content;
                    this.updateValue(trimmedContent, node, currentParams, true);
                    this.syncObservedTrimmed(node);
                    return;
                }
                if (!trimmedChanged) {
                    node.deferredCollisionLastKey = node.lastKey;
                    this.syncObservedTrimmed(node);
                    return;
                }
                node.originalContent = content;
                this.updateValue(trimmedContent, node, currentParams, true);
                this.syncObservedTrimmed(node);
                return;
            }

            const showingTranslatedOutput =
                node.lastKey !== null &&
                content === node.lastRenderedContent &&
                isString(translatedFromLastKey) &&
                trimmedContent === translatedFromLastKey;

            if (showingTranslatedOutput) {
                this.syncObservedTrimmed(node);
                return;
            }

            if (content !== node.lastRenderedContent) {
                node.originalContent = content;
                if (!trimmedContent.length) {
                    this.clearKeyState(node);
                    this.setContent(node, content);
                    this.syncObservedTrimmed(node);
                    return;
                }
                const refreshLayout = trimmedContent === node.lastKey;
                this.updateValue(trimmedContent, node, currentParams, refreshLayout);
            } else if (
                trimmedChanged &&
                node.lastKey !== null &&
                trimmedContent !== node.lastKey &&
                this.translateService.instant(trimmedContent, currentParams) !==
                    this.translateService.instant(node.lastKey, currentParams)
            ) {
                node.originalContent = content;
                this.updateValue(trimmedContent, node, currentParams, true);
            }

            this.syncObservedTrimmed(node);
        });
    }

    private syncObservedTrimmed(node: ExtendedNode): void {
        node.lastObservedTrimmed = this.getContent(node).trim();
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
        node.lastObservedTrimmed = undefined;
        node.deferredCollisionLastKey = undefined;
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