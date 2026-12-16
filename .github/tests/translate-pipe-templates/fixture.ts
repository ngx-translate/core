// Compiled by translate-pipe-templates.test.mjs, never executed.
// Each "error TSxxxx" comment expects exactly that diagnostic on the previous line; no others
// are allowed (Angular templates have no equivalent of @ts-expect-error).
import { AsyncPipe } from "@angular/common";
import { Component } from "@angular/core";
import { InterpolationParameters, TranslatePipe } from "@ngx-translate/core";
import { Observable, of } from "rxjs";

interface User {
    name: string;
}

@Component({
    selector: "app-fixture",
    imports: [AsyncPipe, TranslatePipe],
    template: `
        <p>{{ "HELLO" | translate }}</p>
        <p>{{ key | translate }}</p>
        <p>{{ "HELLO" | translate: { name: "Ada" } }}</p>
        <p>{{ "HELLO" | translate: "{name:'Ada'}" }}</p>
        <p>{{ "HELLO" | translate: user }}</p>
        <p>{{ "HELLO" | translate: sharedParams }}</p>
        <p>{{ "HELLO" | translate: { name: makeParams, names: ["Ada"] } }}</p>
        <p>{{ "HELLO" | translate: { call: "a", bind: "b", length: 1 } }}</p>
        <p>{{ "HELLO" | translate: (enabled ? params : undefined) }}</p>
        <p>{{ "HELLO" | translate: params : (language$ | async) }}</p>
        <p>{{ "HELLO" | translate: null : null }}</p>

        <p>{{ "HELLO" | translate: enabled && params }}</p>
        <!-- error TS2345 -->
        <p>{{ "HELLO" | translate: ["Ada"] }}</p>
        <!-- error TS2345 -->
        <p>{{ "HELLO" | translate: names }}</p>
        <!-- error TS2345 -->
        <p>{{ "HELLO" | translate: makeParams }}</p>
        <!-- error TS2345 -->
        <p>{{ "HELLO" | translate: 42 }}</p>
        <!-- error TS2345 -->
        <p>{{ "HELLO" | translate: params : 42 }}</p>
        <!-- error TS2345 -->
        <p>{{ "HELLO" | translate: params : "fr" : "extra" }}</p>
        <!-- error TS2554 -->
        <p>{{ 42 | translate }}</p>
        <!-- error TS2345 -->
    `,
})
export class FixtureComponent {
    key: string | null | undefined = "HELLO";
    enabled = false as boolean;
    params = { name: "Ada" };
    user: User = { name: "Ada" };
    sharedParams: InterpolationParameters = { name: "Ada" };
    names: readonly string[] = ["Ada"];
    language$: Observable<string> = of("fr");
    makeParams = () => ({ name: "Ada" });
}
