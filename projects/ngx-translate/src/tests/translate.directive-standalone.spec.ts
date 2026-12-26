import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    Injectable,
    Input,
    signal,
    ViewChild,
} from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import {
    InterpolationParameters,
    provideTranslateService,
    TranslateDirective,
    TranslateService,
} from "../public-api";

@Injectable()
@Component({
    selector: "app-hmx-app",
    standalone: true,
    imports: [TranslateDirective],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div #noKey translate>TEST</div>
        <div #contentAsKey translate>TEST.VALUE</div>
        <div #withKey [translate]="'TEST'">Some init content</div>
        <div #noContent [translate]="'TEST'"></div>
        <div #withOtherElements translate>TEST1 <span>Hey</span> TEST2</div>
        <div #withParams [translate]="'TEST'" [translateParams]="value">Some init content</div>
        <div #withParamsNoKey translate [translateParams]="value">TEST</div>
        <div #aliasWithKey ngxTranslate="TEST">Some init content</div>
        <div #aliasNoKey ngxTranslate>TEST</div>
        <div #aliasWithParams [ngxTranslate]="key" [translateParams]="value"></div>
        <!-- prettier-ignore -->
        <div #leadingSpaceNoKeyNoParams translate> TEST</div>
        <!-- prettier-ignore -->
        <div #trailingSpaceNoKeyNoParams translate>TEST </div>
        <!-- prettier-ignore -->
        <div #withSpaceAndLineBreakNoKeyNoParams translate>
          TEST
        </div>
        <div #interpolatedContentKey translate>{{ weekdayKey() }}</div>
        <div #paddedInterpolatedContentKey translate>{{ paddedWeekdayKey() }}</div>
        <!-- prettier-ignore -->
        <div #paddedContentKey translate> TEST </div>
    `,
})
class AppComponent {
    @ViewChild("noKey", { static: true }) noKey!: ElementRef;
    @ViewChild("contentAsKey", { static: true }) contentAsKey!: ElementRef;
    @ViewChild("withKey", { static: true }) withKey!: ElementRef;
    @ViewChild("withOtherElements", { static: true }) withOtherElements!: ElementRef;
    @ViewChild("withParams", { static: true }) withParams!: ElementRef;
    @ViewChild("withParamsNoKey", { static: true }) withParamsNoKey!: ElementRef;
    @ViewChild("noContent", { static: true }) noContent!: ElementRef;
    @ViewChild("aliasWithKey", { static: true }) aliasWithKey!: ElementRef;
    @ViewChild("aliasNoKey", { static: true }) aliasNoKey!: ElementRef;
    @ViewChild("aliasWithParams", { static: true }) aliasWithParams!: ElementRef;
    @ViewChild("leadingSpaceNoKeyNoParams") leadingSpaceNoKeyNoParams!: ElementRef;
    @ViewChild("trailingSpaceNoKeyNoParams") trailingSpaceNoKeyNoParams!: ElementRef;
    @ViewChild("withSpaceAndLineBreakNoKeyNoParams")
    withSpaceAndLineBreakNoKeyNoParams!: ElementRef;
    @ViewChild("interpolatedContentKey", { static: true })
    interpolatedContentKey!: ElementRef;
    @ViewChild("paddedInterpolatedContentKey", { static: true })
    paddedInterpolatedContentKey!: ElementRef;
    @ViewChild("paddedContentKey", { static: true })
    paddedContentKey!: ElementRef;
    @Input() value: InterpolationParameters = { value: "ok" };
    @Input() key = "TEST";
    readonly weekdayKey = signal("KEY_ONE");
    readonly paddedWeekdayKey = signal("KEY_ONE");
}

describe("TranslateDirective (standalone)", () => {
    let translate: TranslateService;
    let fixture: ComponentFixture<AppComponent>;

    beforeEach(() => {
        spyOn(console, "warn");
        TestBed.configureTestingModule({
            providers: [provideTranslateService({})],
        });
        translate = TestBed.inject(TranslateService);

        fixture = TestBed.createComponent(AppComponent);
        fixture.detectChanges();
    });

    it("should translate a string using the container value", () => {
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("TEST");

        translate.setTranslation("en", { TEST: "This is a test" });
        translate.use("en");

        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("This is a test");
    });

    it("should translate a string using the container value as a key", () => {
        expect(fixture.componentInstance.contentAsKey.nativeElement.innerHTML).toEqual(
            "TEST.VALUE",
        );

        translate.setTranslation("en", { TEST: { VALUE: "This is a test" } });
        translate.use("en");

        expect(fixture.componentInstance.contentAsKey.nativeElement.innerHTML).toEqual(
            "This is a test",
        );
    });

    it("should re-translate interpolated content-as-key after key and language changes", () => {
        const element = fixture.componentInstance.interpolatedContentKey.nativeElement;

        translate.setTranslation("en", { KEY_ONE: "First day", KEY_TWO: "Second day" });
        translate.setTranslation("fr", { KEY_ONE: "Premier jour", KEY_TWO: "Deuxième jour" });
        translate.use("en");
        expect(element.textContent).toBe("First day");

        fixture.componentInstance.weekdayKey.set("KEY_TWO");
        fixture.detectChanges();
        expect(element.textContent).toBe("Second day");

        translate.use("fr");
        expect(element.textContent).toBe("Deuxième jour");
    });

    it("should keep translating padded content-as-key when the language changes", () => {
        const element = fixture.componentInstance.paddedContentKey.nativeElement;

        translate.setTranslation("en", { TEST: "Hello" });
        translate.setTranslation("fr", { TEST: "Bonjour" });
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent).toBe(" Hello ");

        fixture.detectChanges();
        expect(element.textContent).toBe(" Hello ");

        translate.use("fr");
        fixture.detectChanges();
        expect(element.textContent).toBe(" Bonjour ");
    });

    it("should refresh padded content-as-key after an empty translation", () => {
        const element = fixture.componentInstance.paddedContentKey.nativeElement;

        translate.setTranslation("en", { TEST: "" });
        translate.setTranslation("fr", { TEST: "Bonjour" });
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent?.trim()).toBe("");

        translate.use("fr");
        fixture.detectChanges();
        expect(element.textContent).toBe(" Bonjour ");
    });

    it("should stay empty when interpolated content-as-key is cleared and the language changes", () => {
        const element = fixture.componentInstance.interpolatedContentKey.nativeElement;

        translate.setTranslation("en", { KEY_ONE: "First" });
        translate.setTranslation("fr", { KEY_ONE: "Premier" });
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent).toBe("First");

        fixture.componentInstance.weekdayKey.set("");
        fixture.detectChanges();
        expect(element.textContent).toBe("");

        translate.use("fr");
        fixture.detectChanges();
        expect(element.textContent).toBe("");
    });

    it("should translate when the new key matches the previous translation", () => {
        const element = fixture.componentInstance.paddedInterpolatedContentKey.nativeElement;

        translate.setTranslation("en", { KEY_A: "KEY_B", KEY_B: "Second" });
        fixture.componentInstance.paddedWeekdayKey.set("KEY_A");
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent).toBe("KEY_B");

        fixture.componentInstance.paddedWeekdayKey.set(" KEY_B ");
        fixture.detectChanges();
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent).toBe(" Second ");
    });

    it("should recover interpolated content-as-key after a missing translation", () => {
        const element = fixture.componentInstance.interpolatedContentKey.nativeElement;

        translate.setTranslation("en", { KEY_ONE: "First" });
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent).toBe("First");

        fixture.componentInstance.weekdayKey.set("MISSING");
        fixture.detectChanges();
        expect(element.textContent).toBe("MISSING");

        fixture.componentInstance.weekdayKey.set("KEY_ONE");
        fixture.detectChanges();
        expect(element.textContent).toBe("First");
    });

    it("should re-translate when padded interpolated content-as-key picks up spacing", () => {
        const element = fixture.componentInstance.paddedInterpolatedContentKey.nativeElement;

        translate.setTranslation("en", { KEY_ONE: "First" });
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent).toBe("First");

        fixture.componentInstance.paddedWeekdayKey.set(" KEY_ONE ");
        fixture.detectChanges();
        expect(element.textContent).toBe(" First ");
    });

    it("should use the updated interpolated key after a language change before the next view check", () => {
        const element = fixture.componentInstance.interpolatedContentKey.nativeElement;

        translate.setTranslation("en", { KEY_ONE: "First", KEY_TWO: "Second" });
        translate.setTranslation("fr", { KEY_ONE: "Premier", KEY_TWO: "Deuxième" });
        translate.use("en");
        fixture.detectChanges();
        expect(element.textContent).toBe("First");

        fixture.componentInstance.weekdayKey.set("KEY_TWO");
        translate.use("fr");
        fixture.detectChanges();
        expect(element.textContent).toBe("Deuxième");
    });

    it("should translate a string using the key value", () => {
        // replace the content with the key
        expect(fixture.componentInstance.withKey.nativeElement.innerHTML).toEqual("TEST");

        translate.setTranslation("en", { TEST: "This is a test" });
        translate.use("en");

        expect(fixture.componentInstance.withKey.nativeElement.innerHTML).toEqual("This is a test");
    });

    it("should translate a static key using ngxTranslate", () => {
        expect(fixture.componentInstance.aliasWithKey.nativeElement.textContent).toBe("TEST");

        translate.setTranslation("en", { TEST: "This is a test" });
        translate.use("en");

        expect(fixture.componentInstance.aliasWithKey.nativeElement.textContent).toBe(
            "This is a test",
        );
    });

    it("should translate the container value using ngxTranslate", () => {
        translate.setTranslation("en", { TEST: "This is a test" });
        translate.use("en");

        expect(fixture.componentInstance.aliasNoKey.nativeElement.textContent).toBe(
            "This is a test",
        );
    });

    it("should not translate the result again when an initially empty key becomes explicit", () => {
        translate.setTranslation("en", { ACTION: "Save", Save: "Save as" });
        translate.setTranslation("fr", { ACTION: "Enregistrer", Enregistrer: "Enregistrer sous" });
        translate.use("en");

        const view = TestBed.createComponent(AppComponent);
        view.componentRef.setInput("key", "");
        view.detectChanges();
        const element = view.componentInstance.aliasWithParams.nativeElement;
        expect(element.textContent).toBe("");

        view.componentRef.setInput("key", "ACTION");
        view.detectChanges();
        expect(element.textContent).toBe("Save");

        translate.use("fr");
        view.detectChanges();
        expect(element.textContent).toBe("Enregistrer");
    });

    it("should update ngxTranslate when the key, params, or language changes", () => {
        const element = fixture.componentInstance.aliasWithParams.nativeElement;
        expect(element.textContent).toBe("TEST");

        translate.setTranslation("en", { TEST: "It is {{value}}", OTHER: "Now {{value}}" });
        translate.setTranslation("fr", { OTHER: "Maintenant {{value}}" });
        translate.use("en");
        expect(element.textContent).toBe("It is ok");

        fixture.componentRef.setInput("key", "OTHER");
        fixture.detectChanges();
        expect(element.textContent).toBe("Now ok");

        fixture.componentRef.setInput("value", { value: "changed" });
        fixture.detectChanges();
        expect(element.textContent).toBe("Now changed");

        translate.use("fr");
        expect(element.textContent).toBe("Maintenant changed");
    });

    it("should translate first child strings with elements in the middle", () => {
        // replace the content with the key
        expect(fixture.componentInstance.withOtherElements.nativeElement.innerHTML).toEqual(
            "TEST1 <span>Hey</span> TEST2",
        );

        translate.setTranslation("en", { TEST1: "Awesome", TEST2: "it works" });
        translate.use("en");

        expect(fixture.componentInstance.withOtherElements.nativeElement.innerHTML).toEqual(
            "Awesome <span>Hey</span> it works",
        );
    });

    it("should translate first child strings without recursion", () => {
        // replace the content with the key
        expect(fixture.componentInstance.withOtherElements.nativeElement.innerHTML).toEqual(
            "TEST1 <span>Hey</span> TEST2",
        );

        translate.setTranslation("en", { TEST1: "TEST2", TEST2: "it works" });
        translate.use("en");

        expect(fixture.componentInstance.withOtherElements.nativeElement.innerHTML).toEqual(
            "TEST2 <span>Hey</span> it works",
        );
    });

    it("should translate a string with params and a key", () => {
        // replace the content with the key
        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual("TEST");

        translate.setTranslation("en", { TEST: "It is {{value}}" });
        translate.use("en");

        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual("It is ok");
    });

    it("should translate a string with params and no key", () => {
        // replace the content with the key
        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual("TEST");

        translate.setTranslation("en", { TEST: "It is {{value}}" });
        translate.use("en");

        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual(
            "It is ok",
        );
    });

    it("should update the translation when params change", () => {
        // replace the content with the key
        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual("TEST");
        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual("TEST");

        translate.setTranslation("en", { TEST: "It is {{value}}" });
        translate.use("en");

        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual("It is ok");
        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual(
            "It is ok",
        );
        fixture.componentInstance.value = { value: "changed" };
        fixture.detectChanges();

        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual(
            "It is changed",
        );
        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual(
            "It is changed",
        );
    });

    it("should update when a Date parameter is replaced", () => {
        translate.setTranslation("en", { TEST: "Date: {{date}}" });
        translate.use("en");
        const first = new Date("2020-01-01T00:00:00Z");
        const second = new Date("2021-01-01T00:00:00Z");

        for (const date of [first, second]) {
            fixture.componentRef.setInput("value", { date });
            fixture.detectChanges();
            expect(fixture.componentInstance.withParams.nativeElement.textContent).toBe(
                `Date: ${date}`,
            );
            expect(fixture.componentInstance.withParamsNoKey.nativeElement.textContent).toBe(
                `Date: ${date}`,
            );
        }
    });

    it("should update the DOM when the lang changes and the translation key starts with space", () => {
        expect(fixture.componentInstance.leadingSpaceNoKeyNoParams.nativeElement.innerHTML).toEqual(
            " TEST",
        );

        const en = "This is a test - with leading spaces in translation key";
        const fr = "C'est un test - avec un espace de tête dans la clé de traduction";
        const leadingSpaceFromKey = " ";
        translate.setTranslation("en", { TEST: en });
        translate.setTranslation("fr", { TEST: fr });

        translate.use("en");
        expect(fixture.componentInstance.leadingSpaceNoKeyNoParams.nativeElement.innerHTML).toEqual(
            leadingSpaceFromKey + en,
        );

        translate.use("fr");
        expect(fixture.componentInstance.leadingSpaceNoKeyNoParams.nativeElement.innerHTML).toEqual(
            leadingSpaceFromKey + fr,
        );
    });

    it("should update the DOM when the lang changes and the translation key has line breaks and spaces", () => {
        expect(
            fixture.componentInstance.withSpaceAndLineBreakNoKeyNoParams.nativeElement.innerHTML,
        ).toEqual(" TEST ");

        const en = "This is a test - with trailing spaces in translation key";
        const fr = "C'est un test - avec un espace de fuite dans la clé de traduction";
        const whiteSpaceFromKey = " ";
        translate.setTranslation("en", { TEST: en });
        translate.setTranslation("fr", { TEST: fr });

        translate.use("en");
        expect(
            fixture.componentInstance.withSpaceAndLineBreakNoKeyNoParams.nativeElement.innerHTML,
        ).toEqual(whiteSpaceFromKey + en + whiteSpaceFromKey);

        translate.use("fr");
        expect(
            fixture.componentInstance.withSpaceAndLineBreakNoKeyNoParams.nativeElement.innerHTML,
        ).toEqual(whiteSpaceFromKey + fr + whiteSpaceFromKey);
    });

    it("should update the DOM when the lang changes and the translation key ends with space", () => {
        expect(
            fixture.componentInstance.trailingSpaceNoKeyNoParams.nativeElement.innerHTML,
        ).toEqual("TEST ");

        const en = "This is a test - with spaces and line breaks in translation key";
        const fr = "C'est un test - avec des espaces et sauts de lignes dans la clé de traduction";
        const trailingSpaceFromKey = " ";
        translate.setTranslation("en", { TEST: en });
        translate.setTranslation("fr", { TEST: fr });

        translate.use("en");
        expect(
            fixture.componentInstance.trailingSpaceNoKeyNoParams.nativeElement.innerHTML,
        ).toEqual(en + trailingSpaceFromKey);

        translate.use("fr");
        expect(
            fixture.componentInstance.trailingSpaceNoKeyNoParams.nativeElement.innerHTML,
        ).toEqual(fr + trailingSpaceFromKey);
    });

    it("should update the DOM when the lang changes and the translation ends with space", () => {
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("TEST");
        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual("TEST");
        expect(fixture.componentInstance.noContent.nativeElement.innerHTML).toEqual("TEST");

        const en = "  This is a test - with spaces ";
        const fr = "  C'est un test - avec espaces ";

        translate.setTranslation("en", { TEST: en });
        translate.setTranslation("fr", { TEST: fr });

        translate.use("en");
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual(`${en}`);
        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual(en);
        expect(fixture.componentInstance.noContent.nativeElement.innerHTML).toEqual(en);

        translate.use("fr");
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual(`${fr}`);
        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual(fr);
        expect(fixture.componentInstance.noContent.nativeElement.innerHTML).toEqual(fr);
    });

    it("should update the DOM when the fallback lang changes", () => {
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("TEST");

        translate.setTranslation("en", { TEST: "This is a test" });
        translate.setTranslation("fr", { TEST: "C'est un test" });
        translate.setFallbackLang("en");
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("This is a test");

        translate.setFallbackLang("fr");
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("C'est un test");
    });

    it("should unsubscribe from lang change subscription on destroy", () => {
        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual("TEST");

        fixture.destroy();

        translate.setTranslation("en", { TEST: "This is a test" });
        translate.use("en");

        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual("TEST");
    });

    it("should unsubscribe from default lang change subscription on destroy", () => {
        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual("TEST");

        fixture.destroy();

        translate.setTranslation("en", { TEST: "This is a test" });
        translate.setFallbackLang("en");

        expect(fixture.componentInstance.withParamsNoKey.nativeElement.innerHTML).toEqual("TEST");
    });

    it("should update the DOM when the translation changes", () => {
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("TEST");
        expect(fixture.componentInstance.withParams.nativeElement.innerHTML).toEqual("TEST");
        expect(fixture.componentInstance.noContent.nativeElement.innerHTML).toEqual("TEST");

        translate.setTranslation("en", { TEST: "first text" });
        translate.use("en");
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("first text");

        translate.setTranslation("en", { TEST: "updated text" });
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("updated text");
    });

    it("should handle undefined translation result", () => {
        // Set up a scenario where translation returns undefined
        translate.setTranslation("en", { TEST: undefined });
        translate.use("en");

        // Should fall back to original content or key
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual("TEST");
    });

    it("should handle non-string translation result", () => {
        // Set up a scenario where translation returns an object
        translate.setTranslation("en", { TEST: { nested: "value" } });
        translate.use("en");

        // Should stringify the result
        expect(fixture.componentInstance.noKey.nativeElement.innerHTML).toEqual(
            '{"nested":"value"}',
        );
    });
});
