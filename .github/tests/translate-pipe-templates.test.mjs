import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { performCompilation, readConfiguration } from "@angular/compiler-cli";
import ts from "typescript";

// Requires `pnpm run build-all`: the fixture imports @ngx-translate/core from dist/.
test("TranslatePipe arguments are checked in strict templates", () => {
    const config = readConfiguration(
        fileURLToPath(new URL("./translate-pipe-templates/tsconfig.json", import.meta.url)),
    );
    assert.deepEqual(config.errors, []);

    const { diagnostics, program } = performCompilation(config);
    const actual = diagnostics.map(({ file, start, code, messageText }) => {
        const message = ts.flattenDiagnosticMessageText(messageText, "\n");
        assert.ok(file?.fileName.endsWith("fixture.ts"), message);
        return `${file.getLineAndCharacterOfPosition(start).line + 1}: TS${code}`;
    });

    const source = program.getTsProgram().getSourceFile(config.rootNames[0]).text;
    // `index` is zero-based, so it is the one-based number of the line before the comment.
    const expected = source.split("\n").flatMap((line, index) => {
        const code = line.match(/<!-- error (TS\d+) -->/)?.[1];
        return code ? [`${index}: ${code}`] : [];
    });
    assert.ok(expected.length > 0);
    assert.deepEqual(actual.sort(), expected.sort());
});
